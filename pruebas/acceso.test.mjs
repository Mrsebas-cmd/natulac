import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { crearServidor } from '../servidor.mjs'
import { configurarAcceso, crearAcceso, generarClave } from '../tienda/acceso.mjs'
import { abrirBase } from '../tienda/base.mjs'

test('el panel protegido usa claves distintas y la sesión se puede revocar', async contexto => {
  const johan = generarClave()
  const familia = generarClave()
  const entorno = { ADMIN_HUELLA_JOHAN: johan.huella, ADMIN_HUELLA_FAMILIA: familia.huella }
  assert.throws(() => configurarAcceso({}))
  assert.throws(() => configurarAcceso({ ...entorno, ADMIN_HUELLA_FAMILIA: johan.huella }, { permitirDemo: true }))
  const configuracion = configurarAcceso(entorno, { permitirDemo: true })
  const base = abrirBase(':memory:')
  const servidor = crearServidor({ base, administracion: configuracion })
  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  contexto.after(async () => {
    await new Promise(resolver => servidor.close(resolver))
    base.cerrar()
  })
  const origen = 'http://127.0.0.1:' + servidor.address().port
  const entrar = (usuario, clave) => fetch(origen + '/api/sesion', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, clave }),
  })
  assert.equal((await entrar('johan', 'natulac-demo')).status, 401)
  assert.equal((await entrar('familia', johan.clave)).status, 401)
  const [inicioJohan, inicioFamilia] = await Promise.all([entrar('johan', johan.clave), entrar('familia', familia.clave)])
  const atributos = inicioJohan.headers.get('Set-Cookie')
  assert.match(atributos, /^__Host-natulac=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=28800$/)
  const cookieJohan = atributos.split(';')[0]
  const cookieFamilia = inicioFamilia.headers.get('Set-Cookie').split(';')[0]
  const panel = cookie => fetch(origen + '/api/admin/panel', { headers: { Cookie: cookie } })
  assert.equal((await (await panel(cookieJohan)).json()).usuario, 'Johan')
  assert.equal((await (await panel(cookieFamilia)).json()).usuario, 'Familia')

  const rotado = configurarAcceso({ ...entorno, ADMIN_HUELLA_JOHAN: generarClave().huella })
  assert.equal(await crearAcceso(base, rotado).usuario(cookieJohan), null)
  assert.equal(await crearAcceso(base, rotado).usuario(cookieFamilia), 'Familia')
  assert.equal(await crearAcceso(base, configuracion, () => Date.now() + 9 * 60 * 60 * 1000).usuario(cookieJohan), null)

  const salida = await fetch(origen + '/api/salir', { method: 'POST', headers: { Cookie: cookieJohan } })
  assert.match(salida.headers.get('Set-Cookie'), /Secure; Max-Age=0$/)
  assert.equal((await panel(cookieJohan)).status, 401)
  assert.equal((await panel(cookieFamilia)).status, 200)
})
