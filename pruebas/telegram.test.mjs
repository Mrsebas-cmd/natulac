import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import { test } from 'node:test'
import { crearServidor } from '../servidor.mjs'
import { abrirBase } from '../tienda/base.mjs'
import { configurarTelegram, enviarTelegram } from '../tienda/telegram.mjs'

test('Telegram recibe un mensaje por chat y puede indicar cuánto esperar', async () => {
  const respuesta = await enviarTelegram('123:demo', '111', 'Pedido nuevo', async (url, opciones) => {
    assert.equal(url, 'https://api.telegram.org/bot123:demo/sendMessage')
    assert.equal(opciones.method, 'POST')
    assert.deepEqual(JSON.parse(opciones.body), { chat_id: '111', text: 'Pedido nuevo' })
    return Response.json({ ok: false, parameters: { retry_after: 2 } }, { status: 429 })
  })
  assert.deepEqual(respuesta, { estado: 'fallido', retraso: 2000 })
})

test('un pedido deja un aviso por chat y reintentar afecta solo al aviso fallido', async contexto => {
  const base = abrirBase(':memory:')
  const ahora = () => new Date('2026-12-05T17:00:00Z')
  const telegram = configurarTelegram({
    TELEGRAM_BOT_TOKEN: '123456:token_ficticio',
    TELEGRAM_CHAT_ID_JOHAN: '111111111',
    TELEGRAM_CHAT_ID_FAMILIA: '222222222',
  })
  const envios = []
  const enviarAviso = async (token, chat, mensaje) => {
    assert.equal(token, '123456:token_ficticio')
    envios.push({ chat, mensaje })
    if (chat === '222222222' && envios.filter(envio => envio.chat === chat).length === 1) {
      throw new Error('Corte de conexión simulado')
    }
    return { estado: 'enviado' }
  }
  const servidor = crearServidor({ base, ahora, telegram, enviarAviso })
  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  contexto.after(async () => {
    await new Promise(resolver => servidor.close(resolver))
    base.cerrar()
  })
  const origen = 'http://127.0.0.1:' + servidor.address().port
  async function api(ruta, datos, cabeceras = {}) {
    const respuesta = await fetch(origen + ruta, datos ? {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...cabeceras }, body: JSON.stringify(datos),
    } : { headers: cabeceras })
    return {
      estado: respuesta.status, datos: await respuesta.json(), cookie: respuesta.headers.get('Set-Cookie')?.split(';')[0],
    }
  }
  const acceso = await api('/api/sesion', { usuario: 'johan', clave: 'natulac-demo' })
  const sesion = { Cookie: acceso.cookie }
  const fecha = '2026-12-05'
  assert.equal((await api('/api/admin/tanda', { fecha, cantidades: { guanabana: 5, fresa: 0, pina: 0 } }, sesion)).estado, 200)
  const datos = {
    nombre: 'Cliente de prueba', telefono: '3000000000', direccion: 'Dirección ficticia',
    ubicacion: { latitud: 4.53, longitud: -75.68 }, fecha, productos: [{ id: 'guanabana', cantidad: 2 }],
  }
  const clave = { 'Idempotency-Key': randomUUID() }
  const pedido = await api('/api/pedidos', datos, clave)
  assert.equal(pedido.estado, 200)
  assert.deepEqual((await api('/api/pedidos', datos, clave)).datos, pedido.datos)

  async function esperarAvisos(estadoFamilia) {
    for (let intento = 0; intento < 30; intento++) {
      const { datos: panel } = await api('/api/admin/panel', undefined, sesion)
      assert.equal(panel.pedidos.length, 1)
      const avisos = panel.pedidos[0].avisos
      if (avisos.some(aviso => aviso.destinatario === 'familia' && aviso.estado === estadoFamilia)) return avisos
      await setTimeout(10)
    }
    assert.fail('El aviso no llegó al estado que esperaba la prueba.')
  }

  assert.deepEqual(await esperarAvisos('incierto'), [
    { destinatario: 'johan', estado: 'enviado' }, { destinatario: 'familia', estado: 'incierto' },
  ])
  assert.equal(envios.length, 2)
  assert.ok(envios.every(({ mensaje }) => mensaje.includes('2 × Guanábana') &&
    !mensaje.includes(datos.telefono) && !mensaje.includes(datos.direccion) && !mensaje.includes(datos.nombre) &&
    !mensaje.includes(pedido.datos.seguimiento)))
  const reintento = { id: pedido.datos.id, destinatario: 'familia' }
  assert.equal((await api('/api/admin/aviso', reintento)).estado, 401)
  assert.equal((await api('/api/admin/aviso', reintento, sesion)).estado, 202)
  await esperarAvisos('enviado')
  assert.equal((await api('/api/admin/aviso', reintento, sesion)).estado, 409)
  assert.equal(envios.filter(envio => envio.chat === '111111111').length, 1)
  assert.equal(envios.filter(envio => envio.chat === '222222222').length, 2)
  assert.equal((await api('/api/catalogo')).datos.sabores[0].disponibles, 3)
})
