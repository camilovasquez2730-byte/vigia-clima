import * as path from 'node:path'
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib'
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2'
import * as apigwInt from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import * as authorizers from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import * as budgets from 'aws-cdk-lib/aws-budgets'
import * as cognito from 'aws-cdk-lib/aws-cognito'
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch'
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import * as events from 'aws-cdk-lib/aws-events'
import * as targets from 'aws-cdk-lib/aws-events-targets'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as eventSources from 'aws-cdk-lib/aws-lambda-event-sources'
import * as ses from 'aws-cdk-lib/aws-ses'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as scheduler from 'aws-cdk-lib/aws-scheduler'
import * as sns from 'aws-cdk-lib/aws-sns'
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions'
import * as sqs from 'aws-cdk-lib/aws-sqs'
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs'
import * as logs from 'aws-cdk-lib/aws-logs'
import type { Construct } from 'constructs'

interface Props extends StackProps {
  entorno: 'dev' | 'prod'
  intervaloMinutos: number
  presupuestoUsd: number
  correoAlarmas?: string
  /** Correo remitente. SES le envía un enlace de verificación. */
  remitente?: string
  /** "true" permite enviar a autoridades reales. Por defecto solo pruebas. */
  envioOperativo: boolean
  urlApp: string
  /** Otras direcciones de la app permitidas por CORS. */
  origenesExtra?: string[]
  /** Cada cuántos minutos se consultan las fuentes oficiales de avisos. Por defecto 5. */
  intervaloOficialesMin: number
  /** Clave pública VAPID para notificaciones push (la privada vive en SSM Parameter Store, cifrada). */
  vapidPublica: string
}

export class VigiaStack extends Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props)
    const esProd = props.entorno === 'prod'
    const borrado = esProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY

    // --- Persistencia (pago por uso, sin costo fijo) ---
    const tabla = (nombre: string) =>
      new dynamodb.Table(this, nombre, {
        partitionKey: { name: 'ubigeo', type: dynamodb.AttributeType.STRING },
        billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
        timeToLiveAttribute: 'ttl',
        removalPolicy: borrado,
        pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: esProd },
      })
    const pronostico = tabla('Pronostico')
    const alertas = tabla('Alertas')
    const boletines = new dynamodb.Table(this, 'Boletines', {
      partitionKey: { name: 'codigo', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'version', type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: borrado,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: esProd },
    })

    const reportes = new dynamodb.Table(this, 'Reportes', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: borrado,
      stream: dynamodb.StreamViewType.NEW_IMAGE, // cada cambio avisa a los navegadores conectados
    })

    // --- Fotos de los reportes: bucket privado, cifrado, se borran solas a los 7 días ---
    const fotos = new s3.Bucket(this, 'Fotos', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: borrado,
      autoDeleteObjects: !esProd,
      lifecycleRules: [
        { id: 'fotos-de-reportes', prefix: 'reportes/', expiration: Duration.days(7), abortIncompleteMultipartUploadAfter: Duration.days(1) },
        { id: 'capturas-de-soporte', prefix: 'soporte/', expiration: Duration.days(90), abortIncompleteMultipartUploadAfter: Duration.days(1) },
        { id: 'poligonos-oficiales', prefix: 'oficiales/', expiration: Duration.days(90), abortIncompleteMultipartUploadAfter: Duration.days(1) },
      ],
      cors: [{
        allowedMethods: [s3.HttpMethods.POST],
        allowedOrigins: [...new Set([props.urlApp, ...(props.origenesExtra ?? []), 'http://localhost:5173'])], // desde el navegador de la app
        allowedHeaders: ['*'],
        maxAge: 600,
      }],
    })

    // --- Rutas: centros de atención, restricciones oficiales, rutas calculadas y conexiones en vivo ---
    const tablaId = (nombre: string, ttl = false, stream = false) =>
      new dynamodb.Table(this, nombre, {
        partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
        billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
        ...(ttl ? { timeToLiveAttribute: 'ttl' } : {}),
        ...(stream ? { stream: dynamodb.StreamViewType.NEW_IMAGE } : {}),
        removalPolicy: borrado,
      })
    const clima = tablaId('Clima', true)
    const soporte = new dynamodb.Table(this, 'Soporte', {
      partitionKey: { name: 'codigo', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl', // solo caduca el contador de límite por conexión; las solicitudes no llevan ttl
      removalPolicy: borrado,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: esProd },
    })
    const contactos = new dynamodb.Table(this, 'Contactos', {
      partitionKey: { name: 'clave', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: borrado,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: esProd },
    })
    // --- Boletines oficiales: avisos de SENAMHI, PHISIS e INDECI normalizados. Los polígonos van en S3 (oficiales/geo/). ---
    const oficiales = tablaId('Oficiales', true)
    oficiales.addGlobalSecondaryIndex({
      indexName: 'porLote',
      partitionKey: { name: 'lote', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'emitidoEn', type: dynamodb.AttributeType.STRING },
    })
    // --- Suscripciones push: solo código de distrito y etiqueta, nunca coordenadas ---
    const suscripciones = new dynamodb.Table(this, 'Suscripciones', {
      partitionKey: { name: 'huella', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'clave', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: borrado,
    })
    const parametroVapid = '/vigia/vapid/privada'
    const puntos = tablaId('Puntos')
    const restricciones = tablaId('Restricciones', true, true)
    const rutas = tablaId('Rutas', true)
    const conexiones = new dynamodb.Table(this, 'Conexiones', {
      partitionKey: { name: 'connectionId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: RemovalPolicy.DESTROY,
    })

    // --- Directorio y envíos de correo ---
    const destinatarios = new dynamodb.Table(this, 'Destinatarios', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: borrado,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: esProd },
    })
    const envios = new dynamodb.Table(this, 'Envios', {
      partitionKey: { name: 'clave', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: borrado,
    })
    envios.addGlobalSecondaryIndex({ indexName: 'porMensaje', partitionKey: { name: 'messageId', type: dynamodb.AttributeType.STRING } })

    const colaErrores = new sqs.Queue(this, 'EnviosErrores', { retentionPeriod: Duration.days(14), enforceSSL: true })
    const cola = new sqs.Queue(this, 'EnviosCola', {
      visibilityTimeout: Duration.seconds(90),
      enforceSSL: true,
      deadLetterQueue: { queue: colaErrores, maxReceiveCount: 3 },
    })

    // --- Autenticacion: cualquiera puede crear cuenta de ciudadano (con correo verificado).
    // Emisores y autoridades se asignan por grupo y solo los asigna el administrador. ---
    const pool = new cognito.UserPool(this, 'Usuarios', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: { minLength: 12, requireLowercase: true, requireUppercase: true, requireDigits: true, requireSymbols: false },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: borrado,
    })
    for (const g of ['admin', 'analista', 'autoridad']) new cognito.CfnUserPoolGroup(this, `Grupo-${g}`, { userPoolId: pool.userPoolId, groupName: g })
    const cliente = pool.addClient('Web', {
      authFlows: { userSrp: true },
      generateSecret: false,
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(7),
      preventUserExistenceErrors: true,
    })

    // --- Amazon SES: conjunto de configuración con eventos de entrega, rebote y queja ---
    const eventosSes = new sns.Topic(this, 'EventosSes', { enforceSSL: true })
    const configSes = new ses.ConfigurationSet(this, 'ConfigSes', {
      reputationMetrics: true,
      sendingEnabled: true,
    })
    configSes.addEventDestination('Eventos', {
      destination: ses.EventDestination.snsTopic(eventosSes),
      events: [ses.EmailSendingEvent.DELIVERY, ses.EmailSendingEvent.BOUNCE, ses.EmailSendingEvent.COMPLAINT],
    })
    if (props.remitente) {
      new ses.EmailIdentity(this, 'Remitente', {
        identity: ses.Identity.email(props.remitente),
        configurationSet: configSes,
      })
    }

    const comun = {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      logRetention: logs.RetentionDays.ONE_MONTH,
      environment: {
        TABLA_PRONOSTICO: pronostico.tableName,
        TABLA_ALERTAS: alertas.tableName,
        TABLA_BOLETINES: boletines.tableName,
        TABLA_REPORTES: reportes.tableName,
        BUCKET_FOTOS: fotos.bucketName,
        TABLA_CLIMA: clima.tableName,
        TABLA_SOPORTE: soporte.tableName,
        TABLA_CONTACTOS: contactos.tableName,
        TABLA_PUNTOS: puntos.tableName,
        TABLA_RESTRICCIONES: restricciones.tableName,
        TABLA_RUTAS: rutas.tableName,
        TABLA_CONEXIONES: conexiones.tableName,
        TABLA_DESTINATARIOS: destinatarios.tableName,
        TABLA_ENVIOS: envios.tableName,
        TABLA_OFICIALES: oficiales.tableName,
        TABLA_SUSCRIPCIONES: suscripciones.tableName,
        VAPID_PUBLICA: props.vapidPublica,
        VAPID_PARAMETRO: parametroVapid,
        COLA_URL: cola.queueUrl,
        REMITENTE: props.remitente ?? '',
        CONFIG_SET: configSes.configurationSetName,
        APP_URL: props.urlApp,
        MODO_OPERATIVO: props.envioOperativo ? 'true' : 'false',
        TZ: 'America/Lima',
      },
      projectRoot: path.join(__dirname, '../../backend'),
      depsLockFilePath: path.join(__dirname, '../../backend/package-lock.json'),
      // .gz como bytes: los límites distritales viajan dentro del paquete de la función
      bundling: { format: nodejs.OutputFormat.ESM, target: 'node22', mainFields: ['module', 'main'], loader: { '.gz': 'binary' }, banner: "import { createRequire as __crearRequire } from 'node:module'; const require = __crearRequire(import.meta.url);" },
    }
    const entrada = (f: string) => path.join(__dirname, '../../backend/src/handlers', f)

    // --- Actualización periódica ---
    const sync = new nodejs.NodejsFunction(this, 'WeatherSync', {
      ...comun,
      entry: entrada('weatherSync.ts'),
      timeout: Duration.minutes(2),
    })
    pronostico.grantWriteData(sync)
    alertas.grantWriteData(sync)
    clima.grantReadWriteData(sync) // la tarea programada renueva la rejilla de precipitación

    new events.Rule(this, 'SyncCadaN', {
      schedule: events.Schedule.rate(Duration.minutes(props.intervaloMinutos)),
      targets: [new targets.LambdaFunction(sync, { retryAttempts: 1 })],
    })

    // --- Boletines oficiales: consulta programada de SENAMHI, PHISIS e INDECI (EventBridge Scheduler) ---
    const oficialesSync = new nodejs.NodejsFunction(this, 'OficialesSync', {
      ...comun,
      entry: entrada('oficialesSync.ts'),
      timeout: Duration.minutes(4),
      memorySize: 1024, // descarga y simplifica polígonos de hasta varios MB
    })
    oficiales.grantReadWriteData(oficialesSync)
    suscripciones.grantReadWriteData(oficialesSync)
    fotos.grantReadWrite(oficialesSync)
    reportes.grantReadData(oficialesSync) // avisos de reportes de personas cercanos
    rutas.grantReadData(oficialesSync) // y sobre el recorrido activo
    oficialesSync.addToRolePolicy(new iam.PolicyStatement({ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter${parametroVapid}`] }))
    const rolScheduler = new iam.Role(this, 'RolScheduler', { assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com') })
    oficialesSync.grantInvoke(rolScheduler)
    const cadaMin = Math.max(1, Math.round(props.intervaloOficialesMin))
    new scheduler.CfnSchedule(this, 'OficialesCadaN', {
      description: 'Consulta las fuentes oficiales de avisos (SENAMHI, PHISIS, INDECI)',
      scheduleExpression: `rate(${cadaMin} ${cadaMin === 1 ? 'minute' : 'minutes'})`,
      flexibleTimeWindow: { mode: 'OFF' },
      target: { arn: oficialesSync.functionArn, roleArn: rolScheduler.roleArn, retryPolicy: { maximumRetryAttempts: 2, maximumEventAgeInSeconds: 300 } },
    })

    const oficialesApi = new nodejs.NodejsFunction(this, 'OficialesApi', {
      ...comun,
      entry: entrada('oficialesApi.ts'),
      timeout: Duration.seconds(20),
      memorySize: 1024,
    })
    oficiales.grantReadData(oficialesApi)
    suscripciones.grantReadWriteData(oficialesApi)
    fotos.grantRead(oficialesApi)
    // La notificación de prueba se firma en el servidor: la clave privada VAPID nunca sale de SSM al navegador
    oficialesApi.addToRolePolicy(new iam.PolicyStatement({ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter${parametroVapid}`] }))

    // --- API de lectura ---
    const apiFn = new nodejs.NodejsFunction(this, 'Api', {
      ...comun,
      entry: entrada('api.ts'),
      timeout: Duration.seconds(10),
    })
    pronostico.grantReadData(apiFn)
    alertas.grantReadData(apiFn)

    const bolFn = new nodejs.NodejsFunction(this, 'BoletinesApi', {
      ...comun,
      entry: entrada('boletinesApi.ts'),
      timeout: Duration.seconds(15),
    })
    boletines.grantReadWriteData(bolFn)
    alertas.grantReadData(bolFn)

    const repFn = new nodejs.NodejsFunction(this, 'ReportesApi', {
      ...comun,
      entry: entrada('reportesApi.ts'),
      timeout: Duration.seconds(25), // revisar hasta 3 fotos
    })
    reportes.grantReadWriteData(repFn)
    fotos.grantReadWrite(repFn)
    repFn.addToRolePolicy(new iam.PolicyStatement({ actions: ['rekognition:DetectModerationLabels'], resources: ['*'] }))

    // --- Envío de correos ---
    const envioFn = new nodejs.NodejsFunction(this, 'EnviosApi', {
      ...comun,
      entry: entrada('enviosApi.ts'),
      timeout: Duration.seconds(25),
    })
    destinatarios.grantReadWriteData(envioFn)
    envios.grantReadWriteData(envioFn)
    boletines.grantReadData(envioFn)
    cola.grantSendMessages(envioFn)

    const workerFn = new nodejs.NodejsFunction(this, 'EnvioWorker', {
      ...comun,
      entry: entrada('envioWorker.ts'),
      timeout: Duration.seconds(60),
    })
    envios.grantReadWriteData(workerFn)
    destinatarios.grantReadData(workerFn)
    boletines.grantReadData(workerFn)
    // SES exige permiso sobre el remitente y, en modo de prueba, sobre cada destinatario verificado.
    workerFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ses:SendEmail'],
      resources: [
        `arn:aws:ses:${this.region}:${this.account}:identity/*`,
        `arn:aws:ses:${this.region}:${this.account}:configuration-set/${configSes.configurationSetName}`,
      ],
    }))
    workerFn.addEventSource(new eventSources.SqsEventSource(cola, { batchSize: 5, reportBatchItemFailures: true, maxConcurrency: 2 }))

    const eventosFn = new nodejs.NodejsFunction(this, 'SesEventos', {
      ...comun,
      entry: entrada('sesEventos.ts'),
      timeout: Duration.seconds(30),
    })
    envios.grantReadWriteData(eventosFn)
    eventosSes.addSubscription(new subs.LambdaSubscription(eventosFn))

    // --- Clima: un punto cualquiera y la rejilla del mapa, con caché compartida ---
    const climaFn = new nodejs.NodejsFunction(this, 'ClimaApi', { ...comun, entry: entrada('climaApi.ts'), timeout: Duration.seconds(25) })
    clima.grantReadWriteData(climaFn)

    // --- Soporte de la aplicación y contactos de serenazgo ---
    const soporteFn = new nodejs.NodejsFunction(this, 'SoporteApi', { ...comun, entry: entrada('soporteApi.ts'), timeout: Duration.seconds(25) })
    soporte.grantReadWriteData(soporteFn)
    contactos.grantReadWriteData(soporteFn)
    fotos.grantReadWrite(soporteFn)

    // --- Rutas dinámicas ---
    const rutasFn = new nodejs.NodejsFunction(this, 'RutasApi', {
      ...comun,
      entry: entrada('rutasApi.ts'),
      timeout: Duration.seconds(28),
      memorySize: 512,
    })
    reportes.grantReadData(rutasFn)
    restricciones.grantReadWriteData(rutasFn)
    puntos.grantReadWriteData(rutasFn)
    rutas.grantReadWriteData(rutasFn)

    // --- Aviso en vivo por WebSocket: cuando cambia un reporte o una restricción, se avisa a los navegadores ---
    const wsConexionFn = new nodejs.NodejsFunction(this, 'WsConexion', { ...comun, entry: entrada('wsConexion.ts'), timeout: Duration.seconds(5) })
    conexiones.grantReadWriteData(wsConexionFn)
    const wsInt = new WebSocketLambdaIntegration('WsInt', wsConexionFn)
    const wsApi = new apigw.WebSocketApi(this, 'WsApi', {
      connectRouteOptions: { integration: wsInt },
      disconnectRouteOptions: { integration: wsInt },
      defaultRouteOptions: { integration: wsInt },
    })
    const wsStage = new apigw.WebSocketStage(this, 'WsStage', { webSocketApi: wsApi, stageName: 'v1', autoDeploy: true })
    const wsPublicarFn = new nodejs.NodejsFunction(this, 'WsPublicar', {
      ...comun,
      entry: entrada('wsPublicar.ts'),
      timeout: Duration.seconds(30),
      environment: { ...comun.environment, WS_ENDPOINT: `https://${wsApi.apiId}.execute-api.${this.region}.amazonaws.com/${wsStage.stageName}` },
    })
    conexiones.grantReadWriteData(wsPublicarFn)
    wsApi.grantManageConnections(wsPublicarFn)
    for (const t of [reportes, restricciones]) {
      wsPublicarFn.addEventSource(new eventSources.DynamoEventSource(t, {
        startingPosition: lambda.StartingPosition.LATEST,
        batchSize: 25,
        maxBatchingWindow: Duration.seconds(2), // agrupa cambios seguidos en un solo aviso
        retryAttempts: 2,
      }))
    }

    const api = new apigw.HttpApi(this, 'HttpApi', {
      corsPreflight: {
        allowOrigins: esProd
          ? [...new Set([props.urlApp, ...(props.origenesExtra ?? [])])]
          : [...new Set([props.urlApp, ...(props.origenesExtra ?? []), 'http://localhost:5173'])],
        allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST],
        allowHeaders: ['authorization', 'content-type'],
      },
    })
    const integ = new apigwInt.HttpLambdaIntegration('ApiInt', apiFn)
    api.addRoutes({ path: '/alertas', methods: [apigw.HttpMethod.GET], integration: integ })
    api.addRoutes({ path: '/pronostico', methods: [apigw.HttpMethod.GET], integration: integ })

    const bolInt = new apigwInt.HttpLambdaIntegration('BolInt', bolFn)
    api.addRoutes({ path: '/boletines', methods: [apigw.HttpMethod.GET], integration: bolInt })
    api.addRoutes({ path: '/boletines/{codigo}', methods: [apigw.HttpMethod.GET], integration: bolInt })
    // Todo lo de /gestion exige sesión válida. El rol se vuelve a revisar dentro de la función.
    const jwt = new authorizers.HttpJwtAuthorizer(
      'Jwt',
      `https://cognito-idp.${this.region}.amazonaws.com/${pool.userPoolId}`,
      { jwtAudience: [cliente.userPoolClientId] },
    )
    const climaInt = new apigwInt.HttpLambdaIntegration('ClimaInt', climaFn)
    api.addRoutes({ path: '/clima', methods: [apigw.HttpMethod.GET], integration: climaInt })
    api.addRoutes({ path: '/clima/rejilla', methods: [apigw.HttpMethod.GET], integration: climaInt })

    const soporteInt = new apigwInt.HttpLambdaIntegration('SoporteInt', soporteFn)
    for (const [p, metodo, auth] of [
      ['/soporte', apigw.HttpMethod.POST, false],
      ['/soporte/{codigo}/capturas/{accion}', apigw.HttpMethod.POST, false],
      ['/soporte/seguimiento', apigw.HttpMethod.GET, false],
      ['/contactos/serenazgo', apigw.HttpMethod.GET, false],
      ['/gestion/soporte', apigw.HttpMethod.GET, true],
      ['/gestion/soporte/{codigo}/estado', apigw.HttpMethod.POST, true],
      ['/gestion/contactos', apigw.HttpMethod.POST, true],
    ] as const) {
      api.addRoutes({ path: p, methods: [metodo], integration: soporteInt, ...(auth ? { authorizer: jwt } : {}) })
    }

    const rutasInt = new apigwInt.HttpLambdaIntegration('RutasInt', rutasFn)
    for (const [p, metodo, auth] of [
      ['/puntos', apigw.HttpMethod.GET, false],
      ['/restricciones', apigw.HttpMethod.GET, false],
      ['/ruta/calcular', apigw.HttpMethod.POST, false],
      ['/ruta/reevaluar', apigw.HttpMethod.POST, false],
      ['/ruta/elegir', apigw.HttpMethod.POST, false],
      ['/ayuda/buscar', apigw.HttpMethod.POST, false],
      ['/gestion/puntos', apigw.HttpMethod.POST, true],
      ['/gestion/puntos/{id}/estado', apigw.HttpMethod.POST, true],
      ['/gestion/restricciones', apigw.HttpMethod.POST, true],
      ['/gestion/restricciones/{id}/retirar', apigw.HttpMethod.POST, true],
    ] as const) {
      api.addRoutes({ path: p, methods: [metodo], integration: rutasInt, ...(auth ? { authorizer: jwt } : {}) })
    }

    // Rutas más específicas: tienen prioridad sobre /gestion/{proxy+}
    const envInt = new apigwInt.HttpLambdaIntegration('EnvInt', envioFn)
    for (const [p, metodos] of [
      ['/gestion/destinatarios', [apigw.HttpMethod.GET, apigw.HttpMethod.POST]],
      ['/gestion/destinatarios/{id}/{accion}', [apigw.HttpMethod.POST]],
      ['/gestion/boletines/{codigo}/enviar', [apigw.HttpMethod.POST]],
      ['/gestion/boletines/{codigo}/envios', [apigw.HttpMethod.GET]],
    ] as const) {
      api.addRoutes({ path: p, methods: [...metodos], integration: envInt, authorizer: jwt })
    }
    api.addRoutes({
      path: '/gestion/{proxy+}',
      methods: [apigw.HttpMethod.GET, apigw.HttpMethod.POST],
      integration: bolInt,
      authorizer: jwt,
    })

    const ofiInt = new apigwInt.HttpLambdaIntegration('OficialesInt', oficialesApi)
    for (const [p, metodo] of [
      ['/oficiales', apigw.HttpMethod.GET],
      ['/oficiales/detalle', apigw.HttpMethod.GET],
      ['/oficiales/ubicacion', apigw.HttpMethod.GET],
      ['/oficiales/fuentes', apigw.HttpMethod.GET],
      ['/oficiales/push/clave', apigw.HttpMethod.GET],
      ['/oficiales/ruta', apigw.HttpMethod.POST],
      ['/oficiales/suscripciones', apigw.HttpMethod.POST],
      ['/oficiales/suscripciones/baja', apigw.HttpMethod.POST],
      ['/oficiales/suscripciones/estado', apigw.HttpMethod.POST],
    ] as const) api.addRoutes({ path: p, methods: [metodo], integration: ofiInt })
    // La notificación de prueba exige sesión (y tiene su propio límite de frecuencia)
    api.addRoutes({ path: '/oficiales/push/prueba', methods: [apigw.HttpMethod.POST], integration: ofiInt, authorizer: jwt })

    const repInt = new apigwInt.HttpLambdaIntegration('RepInt', repFn)
    api.addRoutes({ path: '/reportes', methods: [apigw.HttpMethod.GET], integration: repInt })
    api.addRoutes({ path: '/reportes/{id}/fotos', methods: [apigw.HttpMethod.GET], integration: repInt })
    api.addRoutes({
      path: '/usuario/{proxy+}',
      methods: [apigw.HttpMethod.GET, apigw.HttpMethod.POST],
      integration: repInt,
      authorizer: jwt,
    })

    // Límite de solicitudes
    const etapa = api.defaultStage?.node.defaultChild as apigw.CfnStage
    etapa.defaultRouteSettings = { throttlingBurstLimit: 20, throttlingRateLimit: 10 }
    // Las rutas deben existir antes de configurar su límite.
    for (const r of api.node.findAll().filter((c) => c instanceof apigw.HttpRoute)) etapa.node.addDependency(r)
    // El cálculo de rutas usa un servicio externo con uso justo: se limita más.
    etapa.routeSettings = { 'POST /ruta/calcular': { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 }, 'POST /ruta/reevaluar': { ThrottlingBurstLimit: 10, ThrottlingRateLimit: 5 }, 'POST /ayuda/buscar': { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 }, 'POST /soporte': { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 }, 'POST /oficiales/suscripciones': { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 }, 'POST /oficiales/ruta': { ThrottlingBurstLimit: 10, ThrottlingRateLimit: 5 }, 'POST /oficiales/push/prueba': { ThrottlingBurstLimit: 2, ThrottlingRateLimit: 1 } }

    // --- Alarmas y presupuesto ---
    new cloudwatch.Alarm(this, 'EnviosFallidos', {
      metric: colaErrores.metricApproximateNumberOfMessagesVisible({ period: Duration.minutes(5) }),
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: 'Hay correos que no se pudieron enviar tras 3 intentos (cola de errores).',
    })
    for (const [nombre, fn] of [['Sync', sync], ['Api', apiFn], ['Worker', workerFn], ['Rutas', rutasFn], ['WsPublicar', wsPublicarFn], ['Clima', climaFn], ['Soporte', soporteFn], ['OficialesSync', oficialesSync], ['OficialesApi', oficialesApi]] as const) {
      new cloudwatch.Alarm(this, `Errores${nombre}`, {
        metric: fn.metricErrors({ period: Duration.hours(1) }),
        threshold: 3,
        evaluationPeriods: 1,
        alarmDescription: `La función ${nombre} tuvo errores repetidos en la última hora.`,
      })
    }
    if (props.correoAlarmas) {
      new budgets.CfnBudget(this, 'Presupuesto', {
        budget: {
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: props.presupuestoUsd, unit: 'USD' },
        },
        notificationsWithSubscribers: [
          {
            notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold: 80, thresholdType: 'PERCENTAGE' },
            subscribers: [{ subscriptionType: 'EMAIL', address: props.correoAlarmas }],
          },
        ],
      })
    }

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint })
    new CfnOutput(this, 'WsUrl', { value: wsStage.url })
    new CfnOutput(this, 'UserPoolId', { value: pool.userPoolId })
    new CfnOutput(this, 'UserPoolClientId', { value: cliente.userPoolClientId })
  }
}

