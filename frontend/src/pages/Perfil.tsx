import { PanelPerfil } from '../paneles/PanelPerfil'

export function Perfil() {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6">
      <h2 className="titulo text-2xl font-extrabold">Perfil</h2>
      <PanelPerfil />
    </div>
  )
}
