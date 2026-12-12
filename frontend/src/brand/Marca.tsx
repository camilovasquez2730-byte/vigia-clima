/**
 * Marca propia de Vigía Clima Perú: un ojo atento (vigía) cuya pupila es una gota de lluvia.
 * Dibujo original, sin recursos de terceros.
 */
export function Isotipo({ tamaño = 32 }: { tamaño?: number }) {
  return (
    <svg width={tamaño} height={tamaño} viewBox="0 0 32 32" role="img" aria-label="Vigía Clima Perú">
      <rect width="32" height="32" rx="9" fill="#1565ff" />
      <path d="M4.5 16C8.6 9.6 23.4 9.6 27.5 16C23.4 22.4 8.6 22.4 4.5 16Z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 11.4c2.3 2.7 3.3 4.1 3.3 5.5a3.3 3.3 0 0 1-6.6 0c0-1.4 1-2.8 3.3-5.5Z" fill="#fff" />
    </svg>
  )
}

export function Marca({ compacta = false }: { compacta?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Isotipo />
      {!compacta && (
        <span className="leading-none">
          <span className="titulo block text-[1.05rem] font-extrabold text-tinta">Vigía</span>
          <span className="block text-[0.62rem] font-bold uppercase tracking-[0.12em] text-apagado">Clima Perú</span>
        </span>
      )}
    </span>
  )
}
