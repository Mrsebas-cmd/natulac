import { api, elemento, fechaLegible, olvidarSeguimiento, pesos, recordarSeguimiento, seguimientoRecordado, tokenSeguimientoValido } from './interfaz.mjs'

const buscar = selector => document.querySelector(selector)
const aviso = buscar('#aviso-seguimiento')
const resumen = buscar('#resumen-seguimiento')
const panelOpinion = buscar('#panel-opinion')
const opinion = buscar('#opinion')
const recibida = buscar('#opinion-recibida')
const actualizar = buscar('#actualizar-seguimiento')
const formatoHora = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit',
})
let entregado = false
let guardandoOpinion = false
const preguntas = [
  '¿Qué podemos mejorar?',
  '¿Qué no cumplió tus expectativas?',
  '¿Qué podríamos mejorar para tu próxima compra?',
  '¿Qué nos faltó para conseguir las cinco estrellas?',
  '¿Qué fue lo que más te gustó?',
]

function claveSeguimiento() { return location.hash.slice(1) }

function mostrar(pedido) {
  resumen.hidden = false
  entregado = pedido.entregado
  const estadoPedido = pedido.entregado ? 'Entregado' : pedido.enCamino ? 'En camino' : 'Pedido recibido'
  const encabezado = buscar('#estado-pedido')
  if (encabezado.textContent !== estadoPedido) encabezado.textContent = estadoPedido
  buscar('#fecha-pedido').textContent = `Entrega · ${fechaLegible(pedido.fecha)}`
  const hora = buscar('#hora-pedido')
  const momento = pedido.entregadoEn || pedido.enCamino
  hora.hidden = !momento
  if (momento) {
    hora.textContent = `${entregado ? 'Entregado a las' : 'Salió a las'} ${formatoHora.format(new Date(momento))} · hora de Colombia`
  }
  buscar('#productos-pedido').replaceChildren(...pedido.productos.map(producto =>
    elemento('li', `${producto.cantidad} × ${producto.nombre} 1 L`)))
  buscar('#total-pedido').textContent = pesos(pedido.total)
  panelOpinion.hidden = !pedido.entregado
  opinion.hidden = Boolean(pedido.estrellas)
  recibida.hidden = !pedido.estrellas
  if (pedido.estrellas) {
    const calificacion = pedido.estrellas === 1 ? '1 estrella' : `${pedido.estrellas} estrellas`
    recibida.textContent = `Gracias por tu opinión. Tu calificación fue de ${calificacion}.`
  }
}

async function cargar(automatica = false) {
  const token = claveSeguimiento()
  actualizar.disabled = true
  if (!automatica) aviso.textContent = 'Cargando pedido…'
  try {
    if (!tokenSeguimientoValido(token)) throw new Error('No encontramos el pedido. Revisa que el enlace esté completo.')
    const pedido = await api('/api/seguimiento', undefined, { 'X-Seguimiento': token })
    if (token !== claveSeguimiento() || (automatica && guardandoOpinion)) return
    if (!seguimientoRecordado()) recordarSeguimiento(token)
    mostrar(pedido)
    if (!automatica) aviso.textContent = ''
  } catch (error) {
    if (error.estado === 404) olvidarSeguimiento(token)
    if (!automatica && token === claveSeguimiento()) aviso.textContent = error.message
  } finally {
    actualizar.disabled = false
  }
}

actualizar.addEventListener('click', () => cargar())
window.addEventListener('hashchange', () => {
  entregado = false
  resumen.hidden = panelOpinion.hidden = true
  buscar('#enlace-manual').hidden = true
  opinion.reset()
  dibujarEstrellas()
  cargar()
})

buscar('#copiar-seguimiento').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href)
    aviso.textContent = 'Enlace copiado.'
  } catch {
    buscar('#enlace-manual').hidden = false
    const enlace = buscar('#enlace-pedido')
    enlace.value = location.href
    enlace.select()
  }
})

function dibujarEstrellas() {
  const estrellas = Number(opinion.elements.estrellas.value)
  for (const entrada of opinion.querySelectorAll('[name="estrellas"]')) {
    entrada.nextElementSibling.textContent = Number(entrada.value) <= estrellas ? '★' : '☆'
  }
  buscar('#pregunta-opinion').textContent = estrellas ? preguntas[estrellas - 1] + ' (opcional)' : 'Comentario (opcional)'
}

buscar('#estrellas').addEventListener('change', dibujarEstrellas)

opinion.addEventListener('submit', async evento => {
  evento.preventDefault()
  const token = claveSeguimiento()
  const boton = opinion.querySelector('button')
  guardandoOpinion = true
  boton.disabled = true
  actualizar.disabled = true
  aviso.textContent = 'Guardando tu opinión…'
  try {
    const pedido = await api('/api/opinion', {
      estrellas: Number(opinion.elements.estrellas.value), comentario: opinion.elements.comentario.value,
    }, { 'X-Seguimiento': token })
    if (token !== claveSeguimiento()) return
    mostrar(pedido)
    aviso.textContent = 'Tu opinión quedó guardada.'
  } catch (error) {
    if (token !== claveSeguimiento()) return
    if (error.estado === 409) await cargar()
    aviso.textContent = error.message
  } finally {
    guardandoOpinion = false
    boton.disabled = false
    actualizar.disabled = false
  }
})

cargar()

function actualizarEstadoVisible() {
  if (!document.hidden && !entregado && !resumen.hidden && !actualizar.disabled) cargar(true)
}

setInterval(actualizarEstadoVisible, 15000)
document.addEventListener('visibilitychange', actualizarEstadoVisible)
