import { api, elemento, fechaLegible, pesos } from './interfaz.mjs'
import { coordenadasValidas, crearMapa, enlaceRuta, iconoPunto } from './mapa.mjs'

const buscar = selector => document.querySelector(selector)
const estado = buscar('#estado')
const acceso = buscar('#acceso')
const panel = buscar('#panel')
const fecha = buscar('#fecha-admin')
const tanda = buscar('#tanda')
const panelMapa = buscar('#panel-mapa')
const filtroBarrio = buscar('#barrio-mapa')
const filtroEstado = buscar('#estado-mapa')
let consulta = 0
let fechaCargada
let hoy
let manana
let pedidosDelDia = []
let vistaDomicilios
let pinesDomicilios
const nombresEstado = { pendiente: 'Pendiente', 'en-camino': 'En camino', entregado: 'Entregado' }
const destinatariosTelegram = { johan: 'Johan', familia: 'Familia' }
const estadosAviso = {
  pendiente: 'Pendiente', enviando: 'Enviando', enviado: 'Enviado',
  fallido: 'Falló el envío', incierto: 'Sin confirmación de Telegram',
}

function estadoPedido(pedido) {
  if (pedido.entregado) return 'entregado'
  return pedido.en_camino ? 'en-camino' : 'pendiente'
}

function rutaDomicilio(contacto) {
  const enlace = elemento('a', 'Abrir ruta en Google Maps')
  enlace.href = enlaceRuta(contacto.latitud, contacto.longitud)
  enlace.target = '_blank'
  enlace.rel = 'noopener noreferrer'
  return enlace
}

function mostrarDomicilios() {
  if (!panelMapa.open) return
  if (!vistaDomicilios) {
    vistaDomicilios = crearMapa(buscar('#mapa-domicilios'), buscar('#mapa-admin-estado'))
    if (vistaDomicilios) pinesDomicilios = vistaDomicilios.hoja.featureGroup().addTo(vistaDomicilios.mapa)
  }
  const seleccion = pedidosDelDia.filter(pedido => {
    const { barrio, latitud, longitud } = pedido.contacto
    const estado = estadoPedido(pedido)
    return coordenadasValidas(latitud, longitud) &&
      (!filtroBarrio.value || filtroBarrio.value === barrio) &&
      (!filtroEstado.value || filtroEstado.value === estado)
  })
  buscar('#conteo-mapa').textContent = seleccion.length === 1 ? '1 domicilio' : `${seleccion.length} domicilios`
  if (!vistaDomicilios) return
  pinesDomicilios.clearLayers()
  const { hoja, mapa } = vistaDomicilios
  mapa.invalidateSize()
  const porPunto = new Map()
  for (const pedido of seleccion) {
    const punto = `${pedido.contacto.latitud},${pedido.contacto.longitud}`
    if (!porPunto.has(punto)) porPunto.set(punto, [])
    porPunto.get(punto).push(pedido)
  }
  for (const pedidos of porPunto.values()) {
    const { latitud, longitud } = pedidos[0].contacto
    const contenido = elemento('div')
    for (const pedido of pedidos) {
      const { contacto } = pedido
      contenido.append(
        elemento('p', [contacto.nombre, nombresEstado[estadoPedido(pedido)]].join(' · ')),
        elemento('p', [contacto.direccion, contacto.barrio].filter(Boolean).join(' · ')),
      )
    }
    contenido.append(rutaDomicilio(pedidos[0].contacto))
    const estados = pedidos.map(estadoPedido)
    const estado = estados.find(estado => estado === 'pendiente') ?? estados.find(estado => estado === 'en-camino') ?? 'entregado'
    hoja.marker([latitud, longitud], { icon: iconoPunto(hoja, 'pin-' + estado), title: 'Domicilio' })
      .bindPopup(contenido).addTo(pinesDomicilios)
  }
  if (seleccion.length) mapa.fitBounds(pinesDomicilios.getBounds(), { padding: [35, 35], maxZoom: 16 })
}

function cambiarPedidosMapa(pedidos, nuevaFecha) {
  pedidosDelDia = pedidos
  const barrio = nuevaFecha ? '' : filtroBarrio.value
  if (nuevaFecha) filtroEstado.value = ''
  const barrios = [...new Set(pedidos.map(pedido => pedido.contacto.barrio).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es-CO'))
  const todos = elemento('option', 'Todos')
  todos.value = ''
  filtroBarrio.replaceChildren(todos, ...barrios.map(nombre => elemento('option', nombre)))
  if (barrios.includes(barrio)) filtroBarrio.value = barrio
  mostrarDomicilios()
}

function botonEstadoPedido(pedido, ruta, texto, confirmacion) {
  const boton = elemento('button', texto, 'boton boton-borde')
  boton.type = 'button'
  boton.addEventListener('click', async () => {
    const botones = boton.parentElement.querySelectorAll('button')
    for (const control of botones) control.disabled = true
    try {
      await api('/api/admin/' + ruta, { id: pedido.id })
      await cargarPanel()
      estado.textContent = confirmacion
    } catch (error) {
      mostrarError(error)
    } finally {
      for (const control of botones) control.disabled = false
    }
  })
  return boton
}

function mostrarAvisos(pedido, destinos) {
  const grupo = elemento('details', '', 'avisos-pedido')
  grupo.append(elemento('summary', 'Avisos de Telegram'))
  for (const { destinatario, estado: resultado } of pedido.avisos) {
    grupo.append(elemento('p', `${destinatariosTelegram[destinatario]} · ${estadosAviso[resultado]}`))
    if (resultado === 'incierto') {
      grupo.append(elemento('p', 'Revisa si llegó al chat antes de reintentar.', 'nota'))
    }
    if (destinos.includes(destinatario) && ['fallido', 'incierto'].includes(resultado)) {
      const boton = elemento('button', `Reintentar aviso a ${destinatariosTelegram[destinatario]}`, 'boton boton-borde')
      boton.type = 'button'
      boton.addEventListener('click', async () => {
        boton.disabled = true
        try {
          await api('/api/admin/aviso', { id: pedido.id, destinatario })
          await cargarPanel()
          estado.textContent = 'Aviso solicitado. Pulsa Actualizar para consultar el resultado.'
        } catch (error) {
          mostrarError(error)
        } finally {
          boton.disabled = false
        }
      })
      grupo.append(boton)
    }
  }
  return grupo
}

function mostrarPedidos(pedidos, destinos) {
  const pendientes = pedidos.filter(pedido => estadoPedido(pedido) === 'pendiente').length
  const enCamino = pedidos.filter(pedido => estadoPedido(pedido) === 'en-camino').length
  buscar('#pendientes').textContent = `Pendientes: ${pendientes} · En camino: ${enCamino} · Total: ${pedidos.length}`
  const opiniones = pedidos.filter(pedido => pedido.estrellas !== null)
  const promedio = opiniones.length
    ? (opiniones.reduce((suma, pedido) => suma + pedido.estrellas, 0) / opiniones.length).toLocaleString('es-CO', { maximumFractionDigits: 1 })
    : ''
  buscar('#opiniones-fecha').textContent = promedio
    ? `Opiniones: ${opiniones.length} · Promedio: ${promedio} / 5` : 'Sin opiniones para esta fecha.'
  buscar('#configuracion-telegram').textContent = destinos.length
    ? 'Avisos de Telegram activos para ' + destinos.map(destino => destinatariosTelegram[destino]).join(' y ') + '.'
    : 'Avisos de Telegram sin configurar.'
  const fichas = pedidos.map(pedido => {
    const ficha = elemento('article', '', 'ficha')
    const { nombre, telefono, direccion, latitud, longitud, barrio, indicaciones } = pedido.contacto
    const productos = pedido.productos.map(producto => `${producto.cantidad} × ${producto.nombre}`).join(' · ')
    ficha.append(
      elemento('h3', nombre),
      elemento('p', productos + ' · ' + pesos(pedido.total)),
      elemento('p', [telefono, direccion, barrio].filter(Boolean).join(' · ')),
      elemento('p', `Punto de entrega: ${latitud}, ${longitud}`),
      elemento('p', nombresEstado[estadoPedido(pedido)], 'existencias'),
    )
    if (indicaciones) ficha.append(elemento('p', indicaciones))
    if (pedido.estrellas !== null) {
      ficha.append(elemento('p', `Calificación: ${pedido.estrellas} / 5`))
      if (pedido.comentario) ficha.append(elemento('p', pedido.comentario))
    }
    if (coordenadasValidas(latitud, longitud)) ficha.append(rutaDomicilio(pedido.contacto))
    if (!pedido.entregado) {
      const acciones = elemento('div', '', 'acciones-pedido')
      if (!pedido.en_camino) acciones.append(botonEstadoPedido(pedido, 'despacho', 'Marcar en camino', 'Pedido marcado en camino.'))
      acciones.append(botonEstadoPedido(pedido, 'entrega', 'Marcar como entregado', 'Pedido marcado como entregado.'))
      ficha.append(acciones)
    }
    if (pedido.avisos.length) ficha.append(mostrarAvisos(pedido, destinos))
    return ficha
  })
  buscar('#pedidos').replaceChildren(...(fichas.length ? fichas : [elemento('p', 'Todavía no hay pedidos para esta fecha.')]))
}

async function cargarPanel() {
  const numero = ++consulta
  const filtro = fecha.value ? '?fecha=' + encodeURIComponent(fecha.value) : ''
  const datos = await api('/api/admin/panel' + filtro)
  if (numero !== consulta) return
  acceso.hidden = true
  panel.hidden = false
  buscar('#usuario').textContent = `${datos.usuario} · Hoy: ${fechaLegible(datos.hoy)}`
  hoy = datos.hoy
  manana = datos.manana
  const nuevaFecha = fechaCargada !== datos.fecha
  fecha.value = fechaCargada = datos.fecha
  buscar('#hoy').setAttribute('aria-pressed', String(fecha.value === hoy))
  buscar('#manana').setAttribute('aria-pressed', String(fecha.value === manana))
  const editable = datos.fecha >= datos.hoy
  const campos = datos.inventario.map(sabor => {
    const etiqueta = elemento('label', sabor.nombre)
    const entrada = elemento('input')
    entrada.name = sabor.id
    entrada.type = 'number'
    entrada.required = true
    entrada.min = sabor.vendidos
    entrada.max = 9999
    entrada.value = sabor.cantidad
    entrada.disabled = !editable
    etiqueta.append(entrada, elemento('small', `${sabor.disponibles} disponibles · ${sabor.vendidos} vendidos`))
    return etiqueta
  })
  buscar('#cantidades').replaceChildren(...campos)
  tanda.querySelector('button').disabled = !editable
  mostrarPedidos(datos.pedidos, datos.avisosTelegram)
  cambiarPedidosMapa(datos.pedidos, nuevaFecha)
}

function mostrarError(error) {
  estado.textContent = error.message
  if (error.estado === 401) {
    limpiarMapa()
    panel.hidden = true
    acceso.hidden = false
  }
}

function limpiarMapa() {
  panelMapa.open = false
  pinesDomicilios?.clearLayers()
  pedidosDelDia = []
}

panelMapa.addEventListener('toggle', mostrarDomicilios)
filtroBarrio.addEventListener('change', mostrarDomicilios)
filtroEstado.addEventListener('change', mostrarDomicilios)

acceso.addEventListener('submit', async evento => {
  evento.preventDefault()
  const boton = acceso.querySelector('button')
  boton.disabled = true
  try {
    await api('/api/sesion', Object.fromEntries(new FormData(acceso)))
    acceso.reset()
    await cargarPanel()
    estado.textContent = ''
  } catch (error) {
    mostrarError(error)
  } finally {
    boton.disabled = false
  }
})

function cambiarFecha() {
  tanda.querySelector('button').disabled = true
  cargarPanel().catch(mostrarError)
}
fecha.addEventListener('change', cambiarFecha)
buscar('#hoy').addEventListener('click', () => {
  fecha.value = hoy
  cambiarFecha()
})
buscar('#manana').addEventListener('click', () => {
  fecha.value = manana
  cambiarFecha()
})
buscar('#actualizar').addEventListener('click', () => cargarPanel().catch(mostrarError))
buscar('#salir').addEventListener('click', async () => {
  try {
    await api('/api/salir', {})
    consulta++
    limpiarMapa()
    buscar('#pedidos').replaceChildren()
    panel.hidden = true
    acceso.hidden = false
    fecha.value = ''
    estado.textContent = 'Sesión cerrada.'
  } catch (error) {
    mostrarError(error)
  }
})

tanda.addEventListener('submit', async evento => {
  evento.preventDefault()
  if (fecha.value !== fechaCargada) return
  const boton = tanda.querySelector('button')
  const cantidades = {}
  for (const [id, valor] of new FormData(tanda)) cantidades[id] = Number(valor)
  boton.disabled = true
  try {
    await api('/api/admin/tanda', { fecha: fecha.value, cantidades })
    await cargarPanel()
    estado.textContent = 'Tanda guardada.'
  } catch (error) {
    mostrarError(error)
    if (fecha.value === fechaCargada) boton.disabled = false
  }
})

cargarPanel().catch(error => {
  if (error.estado === 401) acceso.hidden = false
  else mostrarError(error)
})
