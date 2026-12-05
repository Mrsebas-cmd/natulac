const archivos = new Set([
  '/index.html', '/admin.html', '/pedido.html', '/estilos.css',
  '/interfaz.mjs', '/mapa.mjs', '/cliente.mjs', '/seguimiento.mjs', '/admin.mjs',
  '/imagenes/etiqueta-natulac.png', '/imagenes/fruta-y-color-escritorio.png',
  '/leaflet/leaflet.js', '/leaflet/leaflet.css',
])

export function archivoDeRuta(ruta) {
  if (ruta === '/') return '/index.html'
  if (ruta === '/admin' || ruta === '/pedido') return ruta + '.html'
  return archivos.has(ruta) ? ruta : null
}

export function tipoArchivo(archivo) {
  if (archivo.endsWith('.png')) return 'image/png'
  if (archivo.endsWith('.html')) return 'text/html; charset=utf-8'
  if (archivo.endsWith('.css')) return 'text/css; charset=utf-8'
  return 'text/javascript; charset=utf-8'
}
