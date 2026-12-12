/**
 * Configuración de Amazon Cognito con AWS Amplify
 */
import { Amplify } from 'aws-amplify'

export function configurarAuth() {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
        userPoolClientId: import.meta.env.VITE_COGNITO_CLIENT_ID,
        loginWith: {
          email: true,
        },
      },
    },
  })
}

export { signIn, signOut, signUp, fetchAuthSession, getCurrentUser } from 'aws-amplify/auth'
