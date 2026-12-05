export const sabores = [
  { id: 'guanabana', nombre: 'Guanábana', descripcion: 'Suave y con un toque tropical.' },
  { id: 'fresa', nombre: 'Fresa', descripcion: 'El clásico de sabor frutal.' },
  { id: 'pina', nombre: 'Piña', descripcion: 'Dulce, fresca y tropical.' },
]

export const precioPorLitro = 15000
export const numeroWhatsAppComercial = '573151031736'

export function configurarNumeroWhatsApp(entorno) {
  const numero = entorno.WHATSAPP_COMERCIAL ?? numeroWhatsAppComercial
  if (numero && !/^57\d{10}$/.test(numero)) throw new Error('WHATSAPP_COMERCIAL debe tener el prefijo 57 y diez dígitos.')
  return numero
}

const fechaBogota = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function fechaColombia(ahora = new Date()) {
  return fechaBogota.format(ahora)
}

export function fechaSiguiente(fecha) {
  const siguiente = new Date(fecha + 'T00:00:00Z')
  siguiente.setUTCDate(siguiente.getUTCDate() + 1)
  return siguiente.toISOString().slice(0, 10)
}

export function fechaValida(fecha) {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false
  const instante = new Date(fecha + 'T00:00:00Z')
  return Number.isFinite(instante.getTime()) && instante.toISOString().slice(0, 10) === fecha
}
