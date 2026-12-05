const moneda = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const formatoFecha = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' })
const clavePedidoRecordado = 'natulac.ultimo-pedido'

export function tokenSeguimientoValido(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(token)
}

export function seguimientoRecordado() {
  try {
    const token = localStorage.getItem(clavePedidoRecordado)
    return tokenSeguimientoValido(token) ? token : null
  } catch {
    return null
  }
}

export function recordarSeguimiento(token) {
  if (!tokenSeguimientoValido(token)) return
  try {
    // Solo se conserva el enlace privado. El pedido y sus datos permanecen en el servidor.
    localStorage.setItem(clavePedidoRecordado, token)
  } catch {
    // El seguimiento por enlace sigue disponible si el navegador bloquea el almacenamiento.
  }
}

export function olvidarSeguimiento(token) {
  try {
    if (seguimientoRecordado() === token) localStorage.removeItem(clavePedidoRecordado)
  } catch {
    // Si no podemos acceder al almacenamiento tampoco se puede mostrar el acceso rápido.
  }
}

export function pesos(valor) {
  // El separador se conserva incluso en importes de cuatro cifras.
  return '$' + moneda.format(valor)
}

export function fechaLegible(fecha) {
  return formatoFecha.format(new Date(fecha + 'T12:00:00Z'))
}

export function elemento(tipo, texto, clase) {
  const nodo = document.createElement(tipo)
  if (texto) nodo.textContent = texto
  if (clase) nodo.className = clase
  return nodo
}

export async function api(ruta, datos, cabeceras) {
  const opciones = datos === undefined ? { headers: cabeceras } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabeceras },
    body: JSON.stringify(datos),
  }
  let respuesta
  try {
    respuesta = await fetch(ruta, opciones)
  } catch {
    throw new Error('No pudimos conectar con la tienda. Revisa tu conexión e intenta de nuevo.')
  }
  const resultado = await respuesta.json()
  if (respuesta.ok) return resultado
  const error = new Error(resultado.error)
  error.estado = respuesta.status
  throw error
}
