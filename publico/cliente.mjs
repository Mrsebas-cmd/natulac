import { api, elemento, fechaLegible, pesos, recordarSeguimiento, seguimientoRecordado } from './interfaz.mjs'
import { coordenadasValidas, crearMapa, iconoPunto } from './mapa.mjs'

const buscar = selector => document.querySelector(selector)
const lista = buscar('#lista')
const estado = buscar('#estado-catalogo')
const dialogo = buscar('#pedido')
const formulario = buscar('#datos')
const mensaje = buscar('#mensaje-pedido')
const continuar = buscar('#continuar')
const continuarMovil = buscar('#continuar-movil')
const confirmar = buscar('#confirmar')
const pedidoRecordado = buscar('#pedido-recordado')
const carrito = new Map()
let catalogo = []
let siguienteTanda = new Map()
let hoy
let intento
let enviando = false
let consulta = 0
let catalogoVigente
let vistaEntrega
let pinEntrega

function cantidad(id) { return carrito.get(id) ?? 0 }

function mostrarAccesoPedido() {
  const token = seguimientoRecordado()
  pedidoRecordado.hidden = !token
  if (token) pedidoRecordado.href = '/pedido#' + token
  else pedidoRecordado.removeAttribute('href')
}

mostrarAccesoPedido()
window.addEventListener('pageshow', mostrarAccesoPedido)
window.addEventListener('storage', mostrarAccesoPedido)

function total() {
  return catalogo.reduce((suma, sabor) => suma + cantidad(sabor.id) * sabor.precio, 0)
}

function cambiar(sabor, cambio, boton) {
  const numero = cantidad(sabor.id) + cambio
  if (numero < 0 || numero > sabor.disponibles) return
  if (numero === 0) carrito.delete(sabor.id)
  else carrito.set(sabor.id, numero)
  intento = undefined
  mensaje.textContent = ''
  dibujar()
  const nuevo = document.getElementById(boton.id)
  const otro = document.getElementById(boton.id.replace(/(quitar|agregar)$/, cambio < 0 ? 'agregar' : 'quitar'))
  if (nuevo && !nuevo.disabled) nuevo.focus()
  else if (otro && !otro.disabled) otro.focus()
  else document.getElementById(`catalogo-${sabor.id}-agregar`)?.focus()
}

function controles(sabor, lugar) {
  const grupo = elemento('div', '', 'cantidad')
  const quitar = elemento('button', '−')
  const agregar = elemento('button', '+')
  quitar.type = agregar.type = 'button'
  quitar.id = `${lugar}-${sabor.id}-quitar`
  agregar.id = `${lugar}-${sabor.id}-agregar`
  quitar.setAttribute('aria-label', `Quitar ${sabor.nombre}`)
  agregar.setAttribute('aria-label', `Agregar ${sabor.nombre}`)
  quitar.disabled = cantidad(sabor.id) === 0
  agregar.disabled = cantidad(sabor.id) >= sabor.disponibles
  quitar.addEventListener('click', () => cambiar(sabor, -1, quitar))
  agregar.addEventListener('click', () => cambiar(sabor, 1, agregar))
  grupo.append(quitar, elemento('span', String(cantidad(sabor.id))), agregar)
  return grupo
}

function disponibilidad(unidades, dia, textoSinUnidades) {
  const texto = unidades === 1 ? '1 disponible' : `${unidades} disponibles`
  return elemento(
    'p', `${dia} · ${unidades ? texto : textoSinUnidades}`,
    unidades ? 'existencias' : 'existencias agotado',
  )
}

function dibujar() {
  const vendemosHoy = catalogo.some(sabor => sabor.disponibles)
  lista.replaceChildren(...catalogo.map(sabor => {
    const tarjeta = elemento('article', '', 'sabor ' + sabor.id)
    const foto = elemento('div', '', 'foto')
    foto.setAttribute('role', 'img')
    foto.setAttribute('aria-label', `Yogur de ${sabor.nombre.toLowerCase()} y fruta`)
    const contenido = elemento('div', '', 'sabor-contenido')
    contenido.append(
      elemento('h2', sabor.nombre + ' 1 L', 'nombre-sabor'),
      elemento('strong', pesos(sabor.precio), 'precio-sabor'),
      disponibilidad(sabor.disponibles, 'Hoy', vendemosHoy ? 'Agotado' : 'No disponible'),
    )
    if (siguienteTanda.size) contenido.append(disponibilidad(siguienteTanda.get(sabor.id) ?? 0, 'Mañana', 'Sin unidades'))
    tarjeta.append(contenido, foto, controles(sabor, 'catalogo'))
    return tarjeta
  }))
  buscar('#contador').textContent = String([...carrito.values()].reduce((suma, unidades) => suma + unidades, 0))
  const lineas = catalogo.filter(sabor => cantidad(sabor.id)).map(sabor => {
    const linea = elemento('div', '', 'linea')
    const titulo = elemento('div')
    titulo.append(elemento('strong', `${cantidad(sabor.id)} × ${sabor.nombre} 1 L`), elemento('div', pesos(cantidad(sabor.id) * sabor.precio)))
    linea.append(titulo, controles(sabor, 'carrito'))
    return linea
  })
  buscar('#lineas').replaceChildren(...(lineas.length ? lineas : [elemento('p', 'Agrega un sabor para comenzar tu pedido.')]))
  buscar('#total').textContent = pesos(total())
  continuar.disabled = !carrito.size
  continuar.textContent = carrito.size ? `Continuar · ${pesos(total())}` : 'Selecciona un sabor'
  continuarMovil.textContent = continuar.textContent
  buscar('#barra-movil').hidden = !carrito.size
  confirmar.textContent = `Confirmar pedido · ${pesos(total())}`
}

async function cargarCatalogo(automatica = false) {
  const numero = ++consulta
  const resultado = await api('/api/catalogo')
  if (numero !== consulta || (automatica && (enviando || intento || dialogo.open))) return
  const version = JSON.stringify(resultado)
  if (automatica && version === catalogoVigente) return
  catalogoVigente = version
  const cambioDia = hoy && hoy !== resultado.hoy
  hoy = resultado.hoy
  catalogo = resultado.sabores
  siguienteTanda = new Map(resultado.manana?.sabores.map(sabor => [sabor.id, sabor.disponibles]))
  const whatsapp = buscar('#whatsapp')
  whatsapp.hidden = !resultado.whatsapp
  if (resultado.whatsapp) whatsapp.href = resultado.whatsapp
  let carritoAjustado = Boolean(cambioDia && carrito.size)
  if (cambioDia) carrito.clear()
  for (const sabor of catalogo) {
    if (cantidad(sabor.id) > sabor.disponibles) {
      carritoAjustado = true
      if (sabor.disponibles) carrito.set(sabor.id, sabor.disponibles)
      else carrito.delete(sabor.id)
    }
  }
  const hayParaHoy = catalogo.some(sabor => sabor.disponibles)
  const aviso = hayParaHoy ? '' : 'No hay yogures disponibles hoy.'
  estado.textContent = carritoAjustado ? [aviso, 'Cambió la disponibilidad. Revisa tu pedido.'].filter(Boolean).join(' ') : aviso
  const encabezadoManana = buscar('#tanda-manana')
  encabezadoManana.hidden = !resultado.manana
  if (resultado.manana) {
    encabezadoManana.textContent = `Tanda de mañana · ${fechaLegible(resultado.manana.fecha)}. Podrás pedirla mañana.`
  }
  buscar('#fecha').textContent = (resultado.fechaDemo ? 'Fecha de prueba · ' : hayParaHoy ? 'Entrega hoy · ' : 'Hoy · ') + fechaLegible(hoy)
  buscar('#entrega').textContent = `Entrega gratis en Armenia · ${fechaLegible(hoy)}`
  const foco = document.activeElement?.id
  dibujar()
  if (foco && document.activeElement === document.body) document.getElementById(foco)?.focus({ preventScroll: true })
}

function abrirEntrega() {
  mensaje.textContent = ''
  buscar('#ver-seguimiento').hidden = true
  formulario.hidden = false
  buscar('#titulo-pedido').textContent = '¿Dónde entregamos?'
  dialogo.showModal()
  if (!vistaEntrega) {
    vistaEntrega = crearMapa(buscar('#mapa-entrega'), buscar('#mapa-entrega-estado'))
    vistaEntrega?.mapa.on('click', evento => guardarPunto(evento.latlng.lat, evento.latlng.lng))
    if (!vistaEntrega) buscar('#coordenadas-entrega').open = true
  }
  vistaEntrega?.mapa.invalidateSize()
}

buscar('#cerrar').addEventListener('click', () => dialogo.close())
dialogo.addEventListener('cancel', evento => { if (enviando) evento.preventDefault() })
buscar('#volver').addEventListener('click', () => dialogo.close())
continuar.addEventListener('click', abrirEntrega)
continuarMovil.addEventListener('click', abrirEntrega)

const { latitud, longitud } = formulario.elements
const ayudaUbicacion = buscar('#ubicacion-ayuda')
const botonUbicacion = buscar('#ubicacion')
let busquedaUbicacion = 0

function cancelarBusquedaUbicacion() {
  busquedaUbicacion++
  if (botonUbicacion.disabled) ayudaUbicacion.textContent = ''
  botonUbicacion.disabled = false
}

dialogo.addEventListener('close', cancelarBusquedaUbicacion)

function actualizarPin(lat, lng) {
  if (!vistaEntrega) return
  if (!pinEntrega) {
    const { hoja, mapa } = vistaEntrega
    pinEntrega = hoja.marker([lat, lng], {
      icon: iconoPunto(hoja), title: 'Punto de entrega', draggable: true,
    }).addTo(mapa)
    pinEntrega.on('dragend', () => {
      const punto = pinEntrega.getLatLng()
      guardarPunto(punto.lat, punto.lng)
    })
  } else {
    pinEntrega.setLatLng([lat, lng])
  }
}

function guardarPunto(lat, lng) {
  if (!coordenadasValidas(lat, lng)) return
  cancelarBusquedaUbicacion()
  latitud.value = lat.toFixed(6)
  longitud.value = lng.toFixed(6)
  actualizarPin(latitud.valueAsNumber, longitud.valueAsNumber)
  ayudaUbicacion.textContent = 'Punto de entrega agregado.'
}

function aplicarCoordenadas() {
  cancelarBusquedaUbicacion()
  const lat = latitud.valueAsNumber
  const lng = longitud.valueAsNumber
  if (coordenadasValidas(lat, lng)) {
    guardarPunto(lat, lng)
    vistaEntrega?.mapa.setView([lat, lng], 16)
  } else if (pinEntrega) {
    pinEntrega.remove()
    pinEntrega = undefined
    ayudaUbicacion.textContent = ''
  }
}

latitud.addEventListener('change', aplicarCoordenadas)
longitud.addEventListener('change', aplicarCoordenadas)
formulario.addEventListener('invalid', evento => {
  if (evento.target === latitud || evento.target === longitud) buscar('#coordenadas-entrega').open = true
}, true)

botonUbicacion.addEventListener('click', () => {
  if (!globalThis.isSecureContext) {
    ayudaUbicacion.textContent = 'La ubicación automática requiere una conexión segura. Puedes marcar el punto en el mapa.'
    return
  }
  if (!navigator.geolocation) {
    ayudaUbicacion.textContent = 'Este navegador no ofrece ubicación automática. Marca el punto en el mapa.'
    return
  }
  const numero = ++busquedaUbicacion
  const sigueAbierta = () => numero === busquedaUbicacion && dialogo.open && !formulario.hidden && !enviando
  botonUbicacion.disabled = true
  ayudaUbicacion.textContent = 'Buscando tu ubicación…'

  function solicitarUbicacion(precisa) {
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!sigueAbierta()) return
      guardarPunto(coords.latitude, coords.longitude)
      if (coords.accuracy > 100) {
        ayudaUbicacion.textContent = 'Ubicación aproximada. Revisa el pin y muévelo hasta el punto de entrega.'
      }
      vistaEntrega?.mapa.setView([coords.latitude, coords.longitude], coords.accuracy > 100 ? 15 : 17)
    }, error => {
      if (!sigueAbierta()) return
      // Algunos equipos consiguen una posición aproximada aunque falle la búsqueda precisa.
      if (precisa && (error.code === 2 || error.code === 3)) {
        ayudaUbicacion.textContent = 'Buscando una ubicación aproximada…'
        solicitarUbicacion(false)
        return
      }
      cancelarBusquedaUbicacion()
      if (error.code === 1) {
        ayudaUbicacion.textContent = 'El navegador bloqueó la ubicación. Permítela en los ajustes del sitio o marca el punto en el mapa.'
      } else if (error.code === 3) {
        ayudaUbicacion.textContent = 'La búsqueda tardó demasiado. Intenta de nuevo o marca el punto en el mapa.'
      } else {
        ayudaUbicacion.textContent = 'El dispositivo no encontró tu ubicación. Activa la ubicación del equipo o marca el punto en el mapa.'
      }
    }, { timeout: precisa ? 8000 : 6000, maximumAge: precisa ? 0 : 60000, enableHighAccuracy: precisa })
  }

  solicitarUbicacion(true)
})

formulario.addEventListener('submit', async evento => {
  evento.preventDefault()
  if (enviando || !carrito.size) return
  if (!coordenadasValidas(latitud.valueAsNumber, longitud.valueAsNumber)) {
    mensaje.textContent = 'Marca el punto de entrega en el mapa, usa tu ubicación o ingresa las coordenadas.'
    buscar('#ubicacion').focus()
    return
  }
  const campos = new FormData(formulario)
  const datos = {
    nombre: campos.get('nombre'), telefono: campos.get('telefono'), direccion: campos.get('direccion'),
    barrio: campos.get('barrio'), indicaciones: campos.get('indicaciones'),
    ubicacion: { latitud: latitud.valueAsNumber, longitud: longitud.valueAsNumber },
    fecha: hoy, productos: [...carrito].map(([id, cantidad]) => ({ id, cantidad })),
  }
  const firma = JSON.stringify(datos)
  // Si falla la conexión, reenviamos la misma clave para recuperar el pedido confirmado.
  if (intento?.firma !== firma) intento = { firma, clave: crypto.randomUUID() }
  cancelarBusquedaUbicacion()
  enviando = true
  confirmar.disabled = buscar('#cerrar').disabled = buscar('#volver').disabled = true
  mensaje.textContent = 'Confirmando pedido…'
  try {
    const pedido = await api('/api/pedidos', datos, { 'Idempotency-Key': intento.clave })
    intento = undefined
    carrito.clear()
    formulario.reset()
    pinEntrega?.remove()
    pinEntrega = undefined
    ayudaUbicacion.textContent = ''
    formulario.hidden = true
    buscar('#titulo-pedido').textContent = 'Pedido recibido'
    mensaje.textContent = `Pedido confirmado por ${pesos(pedido.total)}. Entrega el ${fechaLegible(pedido.fecha)}.`
    recordarSeguimiento(pedido.seguimiento)
    const enlace = buscar('#ver-seguimiento')
    enlace.href = '/pedido#' + pedido.seguimiento
    enlace.hidden = false
    dibujar()
    location.assign(enlace.href)
  } catch (error) {
    mensaje.textContent = error.message
    if (error.estado === 409) {
      formulario.hidden = true
      buscar('#titulo-pedido').textContent = 'Revisa tu pedido'
      await cargarCatalogo().catch(() => {})
      if (!carrito.size) mensaje.textContent += ' El carrito quedó vacío.'
    }
  } finally {
    enviando = false
    confirmar.disabled = buscar('#cerrar').disabled = buscar('#volver').disabled = false
  }
})

cargarCatalogo().catch(error => { estado.textContent = error.message })

function actualizarDisponibilidad() {
  // Esperamos a que termine el pedido para no alterar un carrito en proceso de confirmación o reintento.
  if (document.hidden || dialogo.open || intento || enviando) return
  cargarCatalogo(true).catch(() => {})
}

setInterval(actualizarDisponibilidad, 15000)
document.addEventListener('visibilitychange', actualizarDisponibilidad)
