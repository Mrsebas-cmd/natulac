import { crearAplicacion } from './tienda/http.mjs'
import { crearRepositorio } from './tienda/repositorio.mjs'
import { configurarAcceso } from './tienda/acceso.mjs'
import { configurarNumeroWhatsApp } from './tienda/catalogo.mjs'
import { configurarTelegram } from './tienda/telegram.mjs'
import { archivoDeRuta, tipoArchivo } from './tienda/archivos.mjs'

function aplicacionWorker(entorno) {
  return crearAplicacion({
    // Usamos la base primaria para leer el pedido inmediatamente después de guardarlo.
    base: crearRepositorio(entorno.NATULAC_DB),
    administracion: configurarAcceso(entorno),
    numeroWhatsApp: configurarNumeroWhatsApp(entorno),
    telegram: configurarTelegram(entorno),
    async servirArchivo(peticion, ruta) {
      const archivo = archivoDeRuta(ruta)
      if (!archivo) return null
      const url = new URL(archivo, peticion.url)
      const recurso = await entorno.ASSETS.fetch(new Request(url, peticion))
      const headers = new Headers(recurso.headers)
      headers.set('Content-Type', tipoArchivo(archivo))
      return new Response(recurso.body, { status: recurso.status, headers })
    },
  })
}

export default {
  async fetch(peticion, entorno, contexto) {
    try {
      return await aplicacionWorker(entorno).atender(peticion, promesa => contexto.waitUntil(promesa))
    } catch {
      console.error('Fallo al iniciar la tienda en Cloudflare. Revisa los accesos y la base configurada.')
      return Response.json({ error: 'La tienda aún no está disponible.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }
  },
  async scheduled(_evento, entorno) {
    await aplicacionWorker(entorno).procesarAvisos()
  },
}
