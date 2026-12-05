const centroArmenia = [4.535, -75.676]
const imagenesMapa = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export function crearMapa(contenedor, estado) {
  const hoja = globalThis.L
  if (!hoja) {
    estado.textContent = 'No se pudo cargar el mapa.'
    estado.hidden = false
    contenedor.hidden = true
    return null
  }
  const mapa = hoja.map(contenedor, { scrollWheelZoom: false }).setView(centroArmenia, 13)
  mapa.attributionControl.setPrefix(false)
  const calles = hoja.tileLayer(imagenesMapa, {
    maxZoom: 19,
    // El proveedor recibe el origen de la página, sin la ruta ni los datos del pedido.
    referrerPolicy: 'origin',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(mapa)
  calles.on('tileerror', () => {
    estado.textContent = 'Algunas calles del mapa no están disponibles.'
    estado.hidden = false
  })
  return { hoja, mapa }
}

export function iconoPunto(hoja, clase = '') {
  return hoja.divIcon({
    className: `pin-mapa ${clase}`, html: '',
    iconSize: [24, 24], iconAnchor: [12, 24], popupAnchor: [0, -24],
  })
}

export function coordenadasValidas(latitud, longitud) {
  return Number.isFinite(latitud) && Math.abs(latitud) <= 90 &&
    Number.isFinite(longitud) && Math.abs(longitud) <= 180
}

export function enlaceRuta(latitud, longitud) {
  const url = new URL('https://www.google.com/maps/dir/')
  url.searchParams.set('api', '1')
  url.searchParams.set('destination', `${latitud},${longitud}`)
  return url.href
}
