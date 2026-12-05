import { copyFile, cp, mkdir } from 'node:fs/promises'

const publico = new URL('../dist/publico/', import.meta.url)
await cp(new URL('../publico/', import.meta.url), publico, { recursive: true })
await mkdir(new URL('leaflet/', publico), { recursive: true })
for (const archivo of ['leaflet.js', 'leaflet.css']) {
  await copyFile(new URL('../node_modules/leaflet/dist/' + archivo, import.meta.url), new URL('leaflet/' + archivo, publico))
}
