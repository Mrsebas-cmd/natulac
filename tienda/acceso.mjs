import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { ErrorPedido } from './pedidos.mjs'

const duracionSesion = 8 * 60 * 60
const usuarios = new Map([['johan', 'Johan'], ['familia', 'Familia']])

function huella(texto) {
  return createHash('sha256').update(texto).digest('hex')
}

export function generarClave() {
  // La huella rápida se usa con claves de 192 bits generadas al azar, sin contraseñas elegidas por el usuario.
  const clave = randomBytes(24).toString('base64url')
  return { clave, huella: huella(clave) }
}

export function configurarAcceso(entorno, { permitirDemo = false } = {}) {
  const johan = entorno.ADMIN_HUELLA_JOHAN?.trim() ?? ''
  const familia = entorno.ADMIN_HUELLA_FAMILIA?.trim() ?? ''
  const demo = permitirDemo && !johan && !familia
  if (demo) return { demo, huellas: new Map([...usuarios.keys()].map(usuario => [usuario, huella('natulac-demo')])) }
  if (![johan, familia].every(valor => /^[a-f0-9]{64}$/.test(valor)) || johan === familia || [johan, familia].includes(huella('natulac-demo'))) {
    throw new Error('Configura dos huellas de acceso distintas generadas para el panel.')
  }
  return { demo, huellas: new Map([['johan', johan], ['familia', familia]]) }
}

export function crearAcceso(base, configuracion, reloj = Date.now) {
  const { demo, huellas } = configuracion
  const nombreCookie = demo ? 'natulac' : '__Host-natulac'
  const atributos = `Path=/; HttpOnly; SameSite=Strict${demo ? '' : '; Secure'}`
  const versiones = new Map([...huellas].map(([usuario, resumen]) => [usuario, huella('sesion:' + resumen)]))

  function huellaSesion(cookies) {
    const prefijo = nombreCookie + '='
    const token = cookies?.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(prefijo))?.slice(prefijo.length)
    return token && /^[\w-]{43}$/.test(token) ? huella(token) : null
  }

  return {
    async usuario(cookies) {
      const resumen = huellaSesion(cookies)
      const sesion = resumen && await base.consultarSesionAdmin(resumen, reloj())
      if (!sesion || versiones.get(sesion.usuario) !== sesion.version) return null
      return usuarios.get(sesion.usuario)
    },
    async iniciar(datos, cookies) {
      const usuario = typeof datos?.usuario === 'string' ? datos.usuario.trim().toLowerCase() : ''
      const esperada = huellas.get(usuario)
      const clave = typeof datos?.clave === 'string' && datos.clave.length <= 128 ? datos.clave : ''
      const coincide = timingSafeEqual(Buffer.from(huella(clave), 'hex'), Buffer.from(esperada ?? '0'.repeat(64), 'hex'))
      if (!esperada || !coincide) throw new ErrorPedido(401, 'Revisa el usuario y la clave.')

      const momento = reloj()
      const anterior = huellaSesion(cookies)
      const token = randomBytes(32).toString('base64url')
      await base.guardarSesionAdmin(huella(token), usuario, versiones.get(usuario), momento, momento + duracionSesion * 1000, anterior)
      return { usuario: usuarios.get(usuario), cookie: `${nombreCookie}=${token}; ${atributos}; Max-Age=${duracionSesion}` }
    },
    async salir(cookies) {
      const resumen = huellaSesion(cookies)
      if (resumen) await base.borrarSesionAdmin(resumen)
      return `${nombreCookie}=; ${atributos}; Max-Age=0`
    },
  }
}
