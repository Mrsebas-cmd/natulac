import { ErrorPedido } from './pedidos.mjs'

export async function consultarSeguimiento(base, token) {
  const pedido = typeof token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(token) && await base.consultarSeguimiento(token)
  if (!pedido) throw new ErrorPedido(404, 'No encontramos el pedido. Revisa que el enlace esté completo.')
  return pedido
}

export async function guardarOpinion(base, token, datos, ahora) {
  const estrellas = datos?.estrellas
  const comentario = typeof datos?.comentario === 'string' ? datos.comentario.trim() : ''
  if (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5 || comentario.length > 500) {
    throw new ErrorPedido(400, 'Elige de 1 a 5 estrellas y usa máximo 500 caracteres para el comentario.')
  }
  const pedido = await consultarSeguimiento(base, token)
  if (!pedido.entregado) throw new ErrorPedido(409, 'Podrás enviar tu opinión cuando el pedido esté entregado.')
  if (pedido.estrellas === null && await base.calificarPedido(token, estrellas, comentario, ahora.toISOString())) {
    return { ...pedido, estrellas, comentario }
  }
  const anterior = await consultarSeguimiento(base, token)
  if (anterior.estrellas === estrellas && anterior.comentario === comentario) return anterior
  throw new ErrorPedido(409, 'Ya recibimos una opinión para este pedido.')
}
