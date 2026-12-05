import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { abrirBase } from './tienda/base.mjs'
import { fechaValida, configurarNumeroWhatsApp } from './tienda/catalogo.mjs'
import { configurarAcceso } from './tienda/acceso.mjs'
import { configurarTelegram } from './tienda/telegram.mjs'
import { crearAplicacion } from './tienda/http.mjs'
import { archivoDeRuta, tipoArchivo } from './tienda/archivos.mjs'

async function servirArchivo(peticion, ruta) {
  const archivo = archivoDeRuta(ruta)
  if (!archivo) return null
  const desdeLeaflet = archivo.startsWith('/leaflet/')
  const origen = desdeLeaflet ? './node_modules/leaflet/dist/' + archivo.slice(9) : './publico' + archivo
  const contenido = peticion.method === 'HEAD' ? null : await readFile(new URL(origen, import.meta.url))
  return new Response(contenido, {
    headers: { 'Content-Type': tipoArchivo(archivo), 'Cache-Control': 'no-store' },
  })
}

export function crearServidor(opciones) {
  const aplicacion = crearAplicacion({
    administracion: configurarAcceso({}, { permitirDemo: true }),
    ...opciones, servirArchivo,
  })
  const servidor = createServer(async (entrada, salida) => {
    const host = entrada.headers.host ?? ''
    try {
      const hostLocal = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
      if (!hostLocal || !entrada.url?.startsWith('/') || entrada.url.startsWith('//')) {
        salida.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
        salida.end(JSON.stringify({ error: 'Abre la demo desde la dirección local que muestra el servidor.' }))
        return
      }
      const headers = new Headers()
      for (let indice = 0; indice < entrada.rawHeaders.length; indice += 2) {
        headers.append(entrada.rawHeaders[indice], entrada.rawHeaders[indice + 1])
      }
      const soloLectura = entrada.method === 'GET' || entrada.method === 'HEAD'
      const opcionesPeticion = {
        method: entrada.method, headers,
        ...(soloLectura ? {} : { body: Readable.toWeb(entrada), duplex: 'half' }),
      }
      const respuesta = await aplicacion.atender(new Request('http://' + host + entrada.url, opcionesPeticion))
      salida.writeHead(respuesta.status, Object.fromEntries(respuesta.headers))
      if (respuesta.body) await pipeline(Readable.fromWeb(respuesta.body), salida)
      else salida.end()
    } catch (error) {
      if (salida.destroyed) return
      console.error('Fallo en el servidor local', { codigo: error.code ?? 'INESPERADO' })
      if (!salida.headersSent) salida.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
      salida.end(JSON.stringify({ error: 'Ocurrió un error. Intenta de nuevo en un momento.' }))
    }
  })
  if (aplicacion.avisosActivos) {
    const repasarCola = setInterval(() => void aplicacion.procesarAvisos(), 5000)
    repasarCola.unref()
    servidor.on('listening', () => void aplicacion.procesarAvisos())
    servidor.on('close', () => clearInterval(repasarCola))
  }
  return servidor
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST ?? '127.0.0.1'
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('La demo solo escucha en este equipo.')
  const port = Number(process.env.PORT ?? 3000)
  const fecha = process.env.FECHA_DEMO
  if (fecha && !fechaValida(fecha)) throw new Error('FECHA_DEMO debe ser una fecha válida con formato AAAA-MM-DD.')
  const numeroWhatsApp = configurarNumeroWhatsApp(process.env)
  const telegram = configurarTelegram(process.env)
  const administracion = configurarAcceso(process.env, { permitirDemo: true })
  const ahora = fecha ? () => new Date(fecha + 'T17:00:00Z') : () => new Date()
  const base = abrirBase(process.env.BASE_DATOS ?? 'datos/tienda.sqlite')
  const servidor = crearServidor({ base, ahora, fechaDemo: Boolean(fecha), numeroWhatsApp, telegram, administracion })
  servidor.listen(port, host, () => {
    const direccion = host.includes(':') ? `[${host}]` : host
    console.log(`Natu·lac disponible en http://${direccion}:${servidor.address().port}`)
  })
}
