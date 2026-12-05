import { fechaColombia, fechaSiguiente, fechaValida, numeroWhatsAppComercial } from './catalogo.mjs'
import { catalogoDelDia, catalogoDesdeTanda, confirmarPedido, ErrorPedido, programarTanda } from './pedidos.mjs'
import { consultarSeguimiento, guardarOpinion } from './seguimiento.mjs'
import { configurarTelegram, crearAvisosTelegram } from './telegram.mjs'
import { crearAcceso } from './acceso.mjs'

const cabecerasPrivadas = { 'Cache-Control': 'no-store' }
const cabecerasSeguridad = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https://tile.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
}

function json(estado, datos, cookie) {
  const headers = new Headers(cabecerasPrivadas)
  if (cookie) headers.set('Set-Cookie', cookie)
  return Response.json(datos, { status: estado, headers })
}

async function leerJson(peticion) {
  if (peticion.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    throw new ErrorPedido(415, 'La solicitud debe enviarse como JSON.')
  }
  const lector = peticion.body?.getReader()
  const decodificador = new TextDecoder()
  let texto = ''
  let tamano = 0
  try {
    if (lector) {
      for (let tramo = await lector.read(); !tramo.done; tramo = await lector.read()) {
        tamano += tramo.value.byteLength
        if (tamano > 8192) {
          await lector.cancel().catch(() => {})
          throw new ErrorPedido(413, 'La solicitud supera el tamaño permitido.')
        }
        texto += decodificador.decode(tramo.value, { stream: true })
      }
    }
    return JSON.parse(texto + decodificador.decode())
  } catch (error) {
    if (error instanceof ErrorPedido) throw error
    throw new ErrorPedido(400, 'Revisa los datos e intenta de nuevo.')
  } finally {
    lector?.releaseLock()
  }
}

const esIdPedido = id => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)

export function crearAplicacion({
  base, ahora = () => new Date(), fechaDemo = false, numeroWhatsApp = numeroWhatsAppComercial,
  telegram = configurarTelegram({}), enviarAviso, administracion, servirArchivo,
}) {
  const acceso = crearAcceso(base, administracion)
  const whatsapp = numeroWhatsApp ? 'https://wa.me/' + numeroWhatsApp : ''
  const avisos = crearAvisosTelegram(base, telegram, enviarAviso)

  async function resolver(peticion, diferir) {
    const { method: metodo, headers } = peticion
    const ruta = new URL(peticion.url)
    let paso = 'servir_pagina'
    let pedidoId
    try {
      if ((metodo === 'GET' || metodo === 'HEAD') && !ruta.pathname.startsWith('/api/')) {
        const archivo = await servirArchivo(peticion, ruta.pathname)
        if (archivo) return archivo
      }
      const origen = headers.get('origin')
      if (metodo === 'POST' && origen && origen !== ruta.origin) {
        throw new ErrorPedido(403, 'Abre la tienda en su propia pestaña e intenta de nuevo.')
      }
      const instante = ahora()
      const hoy = fechaColombia(instante)
      const cookies = headers.get('cookie')
      const seguimiento = headers.get('x-seguimiento')

      switch (`${metodo} ${ruta.pathname}`) {
        case 'GET /api/catalogo': {
          paso = 'consultar_catalogo'
          const fecha = fechaSiguiente(hoy)
          const [sabores, tandaSiguiente] = await Promise.all([catalogoDelDia(base, hoy), catalogoDelDia(base, fecha)])
          const manana = tandaSiguiente.some(sabor => sabor.disponibles) ? { fecha, sabores: tandaSiguiente } : null
          return json(200, { hoy, fechaDemo, whatsapp, sabores, manana })
        }
        case 'POST /api/pedidos': {
          paso = 'confirmar_pedido'
          const datos = await leerJson(peticion)
          const pedido = await confirmarPedido(base, datos, headers.get('idempotency-key'), instante, avisos.destinos)
          pedidoId = pedido.id
          diferir(avisos.procesar())
          return json(200, { id: pedido.id, fecha: pedido.fecha, total: pedido.total, seguimiento: pedido.seguimiento })
        }
        case 'GET /api/seguimiento':
          paso = 'consultar_seguimiento'
          return json(200, await consultarSeguimiento(base, seguimiento))
        case 'POST /api/opinion':
          paso = 'guardar_opinion'
          return json(200, await guardarOpinion(base, seguimiento, await leerJson(peticion), instante))
        case 'POST /api/sesion': {
          paso = 'iniciar_sesion'
          const sesion = await acceso.iniciar(await leerJson(peticion), cookies)
          return json(200, { usuario: sesion.usuario }, sesion.cookie)
        }
        case 'POST /api/salir':
          paso = 'cerrar_sesion'
          return json(200, {}, await acceso.salir(cookies))
      }

      if (!ruta.pathname.startsWith('/api/admin/')) throw new ErrorPedido(404, 'No encontramos esa página.')
      paso = 'verificar_sesion'
      const usuario = await acceso.usuario(cookies)
      if (!usuario) throw new ErrorPedido(401, 'Inicia sesión para abrir el panel.')

      switch (`${metodo} ${ruta.pathname}`) {
        case 'GET /api/admin/panel': {
          paso = 'consultar_panel'
          const fecha = ruta.searchParams.get('fecha') ?? hoy
          if (!fechaValida(fecha)) throw new ErrorPedido(400, 'Selecciona una fecha válida.')
          const [tanda, pedidos] = await Promise.all([base.tanda(fecha), base.listar(fecha)])
          const inventario = catalogoDesdeTanda(tanda).map(sabor => ({
            ...sabor, cantidad: tanda.get(sabor.id)?.cantidad ?? 0, vendidos: tanda.get(sabor.id)?.vendido ?? 0,
          }))
          return json(200, {
            usuario, hoy, manana: fechaSiguiente(hoy), fecha, inventario, pedidos,
            avisosTelegram: [...avisos.destinos.keys()],
          })
        }
        case 'POST /api/admin/tanda': {
          paso = 'guardar_tanda'
          const datos = await leerJson(peticion)
          await programarTanda(base, datos?.fecha, datos?.cantidades, hoy)
          return json(200, {})
        }
        case 'POST /api/admin/despacho':
        case 'POST /api/admin/entrega': {
          const esDespacho = ruta.pathname.endsWith('/despacho')
          paso = esDespacho ? 'marcar_despacho' : 'marcar_entrega'
          const datos = await leerJson(peticion)
          if (!esIdPedido(datos?.id)) throw new ErrorPedido(404, 'No encontramos ese pedido.')
          pedidoId = datos.id
          const fechaEstado = instante.toISOString()
          if (esDespacho && !await base.marcarEnCamino(pedidoId, fechaEstado)) {
            throw new ErrorPedido(409, 'El pedido ya fue entregado o no está disponible. Actualiza la lista.')
          }
          if (!esDespacho && !await base.marcarEntregado(pedidoId, fechaEstado)) {
            throw new ErrorPedido(404, 'No encontramos ese pedido.')
          }
          return json(200, {})
        }
        case 'POST /api/admin/aviso': {
          paso = 'reintentar_aviso'
          const datos = await leerJson(peticion)
          if (!esIdPedido(datos?.id)) throw new ErrorPedido(404, 'No encontramos ese pedido.')
          pedidoId = datos.id
          if (!await avisos.reintentar(pedidoId, datos.destinatario)) {
            throw new ErrorPedido(409, 'El aviso no está disponible para reintentar. Actualiza el panel o revisa la configuración de Telegram.')
          }
          diferir(avisos.procesar())
          return json(202, {})
        }
        default:
          throw new ErrorPedido(404, 'No encontramos esa página.')
      }
    } catch (error) {
      if (error instanceof ErrorPedido) return json(error.estado, { error: error.message })
      console.error('Fallo al procesar la solicitud', { paso, pedido: pedidoId, codigo: error.code ?? 'INESPERADO' })
      return json(500, { error: 'Ocurrió un error. Intenta de nuevo en un momento.' })
    }
  }

  return {
    async atender(peticion, diferir = () => {}) {
      const respuesta = await resolver(peticion, diferir)
      const headers = new Headers(respuesta.headers)
      for (const [nombre, valor] of Object.entries(cabecerasSeguridad)) headers.set(nombre, valor)
      return new Response(peticion.method === 'HEAD' ? null : respuesta.body, { status: respuesta.status, headers })
    },
    procesarAvisos: avisos.procesar,
    avisosActivos: avisos.destinos.size > 0,
  }
}
