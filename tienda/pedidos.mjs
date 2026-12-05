import { randomUUID } from 'node:crypto'
import { fechaColombia, fechaValida, precioPorLitro, sabores } from './catalogo.mjs'

export class ErrorPedido extends Error {
  constructor(estado, mensaje) {
    super(mensaje)
    this.estado = estado
  }
}

export function catalogoDesdeTanda(tanda) {
  return sabores.map(sabor => {
    const inventario = tanda.get(sabor.id)
    return {
      ...sabor, precio: precioPorLitro,
      disponibles: inventario ? inventario.cantidad - inventario.vendido : 0,
    }
  })
}

export async function catalogoDelDia(base, fecha) {
  return catalogoDesdeTanda(await base.tanda(fecha))
}

function errorDeBase(error, codigo) {
  return [error?.message, error?.cause?.message].some(mensaje => mensaje?.includes(codigo))
}

export async function programarTanda(base, fecha, cantidades, hoy) {
  if (!fechaValida(fecha) || fecha < hoy) {
    throw new ErrorPedido(400, 'Elige la fecha de hoy o una fecha futura.')
  }
  if (sabores.some(({ id }) => !Number.isInteger(cantidades?.[id]) || cantidades[id] < 0 || cantidades[id] > 9999)) {
    throw new ErrorPedido(400, 'Escribe una cantidad entera de 0 a 9999 por sabor.')
  }
  try {
    await base.guardarTanda(fecha, sabores, cantidades)
  } catch (error) {
    if (!errorDeBase(error, 'TANDA_INFERIOR_A_VENTAS')) throw error
    const tanda = await base.tanda(fecha)
    const sabor = sabores.find(({ id }) => cantidades[id] < (tanda.get(id)?.vendido ?? 0))
    throw new ErrorPedido(409, sabor
      ? `La cantidad de ${sabor.nombre} debe cubrir los pedidos ya confirmados.`
      : 'Revisa las cantidades. Deben cubrir los pedidos ya confirmados.')
  }
}

export async function confirmarPedido(base, datos, clave, ahora = new Date(), destinosAvisos = []) {
  if (typeof clave !== 'string' || !/^[a-f0-9-]{36}$/i.test(clave)) {
    throw new ErrorPedido(400, 'Vuelve a abrir el carrito e intenta de nuevo.')
  }
  const nombre = typeof datos?.nombre === 'string' ? datos.nombre.trim() : ''
  const telefono = typeof datos?.telefono === 'string' ? datos.telefono.trim() : ''
  const direccion = typeof datos?.direccion === 'string' ? datos.direccion.trim() : ''
  const barrio = typeof datos?.barrio === 'string' ? datos.barrio.trim() : ''
  const indicaciones = typeof datos?.indicaciones === 'string' ? datos.indicaciones.trim() : ''
  const { latitud, longitud } = datos?.ubicacion ?? {}
  const fecha = datos?.fecha
  if (nombre.length < 2 || nombre.length > 80 || !/^\+?[\d ()-]{7,22}$/.test(telefono) || telefono.replace(/\D/g, '').length < 7) {
    throw new ErrorPedido(400, 'Revisa el nombre y el número de teléfono.')
  }
  if (direccion.length < 5 || direccion.length > 180) {
    throw new ErrorPedido(400, 'Escribe la dirección de entrega en Armenia.')
  }
  if (barrio.length > 80 || indicaciones.length > 180) {
    throw new ErrorPedido(400, 'Revisa la extensión del barrio y las indicaciones.')
  }
  if (!Number.isFinite(latitud) || Math.abs(latitud) > 90 || !Number.isFinite(longitud) || Math.abs(longitud) > 180) {
    throw new ErrorPedido(400, 'Agrega un punto de ubicación válido para la entrega.')
  }
  if (!Array.isArray(datos.productos) || !datos.productos.length || datos.productos.length > sabores.length) {
    throw new ErrorPedido(400, 'Agrega al menos un sabor al carrito.')
  }
  const cantidades = new Map()
  for (const producto of datos.productos) {
    if (!producto || cantidades.has(producto.id) || !sabores.some(sabor => sabor.id === producto.id)
      || !Number.isSafeInteger(producto.cantidad) || producto.cantidad < 1) {
      throw new ErrorPedido(400, 'Revisa los sabores y las cantidades del carrito.')
    }
    cantidades.set(producto.id, producto.cantidad)
  }
  const seleccion = sabores.filter(sabor => cantidades.has(sabor.id))
  const contacto = { nombre, telefono, direccion, latitud, longitud }
  // Los pedidos anteriores conservan su firma para que un reintento siga siendo seguro.
  if (barrio) contacto.barrio = barrio
  if (indicaciones) contacto.indicaciones = indicaciones
  const firma = JSON.stringify([contacto, fecha, seleccion.map(sabor => [sabor.id, cantidades.get(sabor.id)])])

  async function pedidoAnterior(anterior) {
    if (anterior.firma !== firma) throw new ErrorPedido(409, 'El carrito cambió. Revisa y confirma el nuevo pedido.')
    return { ...anterior, seguimiento: anterior.seguimiento ?? await base.asegurarSeguimiento(anterior.id) }
  }

  // Un reintento conserva el pedido original, incluso si ya cambió el lote o la fecha.
  const anterior = await base.buscarPorClave(clave)
  if (anterior) return pedidoAnterior(anterior)
  if (fecha !== fechaColombia(ahora)) {
    throw new ErrorPedido(409, 'Los pedidos se reciben el día de la tanda. Actualiza el catálogo.')
  }
  const productos = seleccion.map(sabor => ({
    id: sabor.id, nombre: sabor.nombre, cantidad: cantidades.get(sabor.id), precio: precioPorLitro,
  }))
  const total = productos.reduce((suma, producto) => suma + producto.precio * producto.cantidad, 0)
  const pedido = { id: randomUUID(), clave, firma, contacto, fecha, productos, total, creado: ahora.toISOString() }
  let seguimiento
  try {
    seguimiento = await base.guardarPedido(pedido, destinosAvisos, Date.now())
  } catch (error) {
    if (!errorDeBase(error, 'STOCK_INSUFICIENTE')) throw error
    const tanda = await base.tanda(fecha)
    const agotado = productos.find(producto => {
      const inventario = tanda.get(producto.id)
      return !inventario || producto.cantidad > inventario.cantidad - inventario.vendido
    })
    const queCambio = agotado ? ' de ' + agotado.nombre : ''
    throw new ErrorPedido(409, `Cambió la disponibilidad${queCambio} para hoy. Revisa las unidades del carrito.`)
  }
  if (seguimiento) return { ...pedido, seguimiento }
  return pedidoAnterior(await base.buscarPorClave(clave))
}
