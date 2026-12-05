import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import { crearServidor } from '../servidor.mjs'
import { abrirBase } from '../tienda/base.mjs'
import { precioPorLitro } from '../tienda/catalogo.mjs'

test('dos administradores comparten pedidos y cada tanda conserva su inventario', async contexto => {
  const base = abrirBase(':memory:')
  let instante = new Date('2026-12-06T04:59:59Z') // Todavía es 5 de diciembre en Colombia.
  const servidor = crearServidor({ base, ahora: () => instante })
  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  contexto.after(async () => {
    await new Promise(resolver => servidor.close(resolver))
    base.cerrar()
  })
  const origen = 'http://127.0.0.1:' + servidor.address().port

  async function consultar(ruta, { datos, cookie, clave, seguimiento } = {}) {
    const headers = {}
    if (cookie) headers.Cookie = cookie
    if (clave) headers['Idempotency-Key'] = clave
    if (seguimiento) headers['X-Seguimiento'] = seguimiento
    if (datos) headers['Content-Type'] = 'application/json'
    const respuesta = await fetch(origen + ruta, {
      method: datos ? 'POST' : 'GET', headers, body: datos ? JSON.stringify(datos) : undefined,
    })
    return { estado: respuesta.status, cuerpo: await respuesta.json(), cookie: respuesta.headers.get('Set-Cookie')?.split(';')[0] }
  }

  const entrar = usuario => consultar('/api/sesion', { datos: { usuario, clave: 'natulac-demo' } })
  const johan = await entrar('johan')
  const familia = await entrar('familia')
  assert.equal(johan.estado, 200)
  assert.equal(familia.estado, 200)
  assert.notEqual(johan.cookie, familia.cookie)
  assert.equal((await consultar('/api/admin/panel')).estado, 401)

  const programar = (fecha, guanabana, fresa = 0) => consultar('/api/admin/tanda', {
    cookie: familia.cookie, datos: { fecha, cantidades: { guanabana, fresa, pina: 0 } },
  })
  assert.equal((await programar('2026-12-05', 0)).estado, 200)
  assert.equal((await programar('2026-12-06', 20, 4)).estado, 200)
  assert.equal((await programar('2026-12-07', 9)).estado, 200)
  const pedido = {
    nombre: 'Comprador de prueba', telefono: '3000000000', direccion: 'Dirección ficticia',
    barrio: 'Barrio de prueba', indicaciones: 'Timbre de prueba',
    ubicacion: { latitud: 4.53, longitud: -75.68 }, fecha: '2026-12-06',
    productos: [{ id: 'guanabana', cantidad: 2, precio: 1 }],
  }
  const comprar = (datos, clave = randomUUID()) => consultar('/api/pedidos', { datos, clave })
  const catalogo = async () => (await consultar('/api/catalogo')).cuerpo
  const unidades = sabores => sabores.map(sabor => sabor.disponibles)
  assert.equal((await comprar(pedido)).estado, 409)
  const antes = await catalogo()
  assert.equal(antes.whatsapp, 'https://wa.me/573151031736')
  assert.deepEqual(unidades(antes.sabores), [0, 0, 0])
  assert.equal(antes.manana.fecha, pedido.fecha)
  assert.deepEqual(unidades(antes.manana.sabores), [20, 4, 0])

  instante = new Date('2026-12-06T05:00:00Z')
  const disponible = await catalogo()
  assert.deepEqual(unidades(disponible.sabores), [20, 4, 0])
  assert.deepEqual(unidades(disponible.manana.sabores), [9, 0, 0])
  const clave = randomUUID()
  const [primero, segundo] = await Promise.all([comprar(pedido, clave), comprar(pedido, clave)])
  assert.equal(primero.estado, 200)
  assert.deepEqual(primero.cuerpo, segundo.cuerpo)
  assert.equal(primero.cuerpo.total, 2 * precioPorLitro)
  const seguimiento = primero.cuerpo.seguimiento
  assert.match(seguimiento, /^[A-Za-z0-9_-]{32}$/)
  assert.equal((await consultar('/api/seguimiento', { seguimiento: primero.cuerpo.id })).estado, 404)
  assert.equal((await consultar('/api/seguimiento')).estado, 404)
  const vistaCliente = (await consultar('/api/seguimiento', { seguimiento })).cuerpo
  assert.equal(vistaCliente.entregado, false)
  assert.equal(vistaCliente.total, 2 * precioPorLitro)
  assert.equal(vistaCliente.enCamino, null)
  assert.deepEqual(Object.keys(vistaCliente).sort(), ['comentario', 'enCamino', 'entregado', 'entregadoEn', 'estrellas', 'fecha', 'productos', 'total'])
  const opinar = datos => consultar('/api/opinion', { seguimiento, datos })
  const opinion = { estrellas: 5, comentario: 'Todo muy bien.' }
  assert.equal((await opinar(opinion)).estado, 409)
  const confirmado = await catalogo()
  assert.deepEqual(unidades(confirmado.sabores), [18, 4, 0])
  assert.deepEqual(unidades(confirmado.manana.sabores), [9, 0, 0])

  const panel = async (cookie, fecha) => (await consultar('/api/admin/panel?fecha=' + fecha, { cookie })).cuerpo
  const vistaJohan = await panel(johan.cookie, pedido.fecha)
  const vistaFamilia = await panel(familia.cookie, pedido.fecha)
  assert.equal(vistaJohan.usuario, 'Johan')
  assert.equal(vistaFamilia.usuario, 'Familia')
  assert.deepEqual(vistaJohan.pedidos, vistaFamilia.pedidos)
  assert.equal(vistaJohan.pedidos.length, 1)
  assert.equal(vistaJohan.pedidos[0].contacto.direccion, 'Dirección ficticia')
  assert.equal(vistaJohan.pedidos[0].contacto.barrio, 'Barrio de prueba')
  assert.equal(vistaJohan.pedidos[0].contacto.indicaciones, 'Timbre de prueba')
  assert.equal(vistaJohan.pedidos[0].contacto.latitud, 4.53)

  assert.equal((await programar(pedido.fecha, 1)).estado, 409)
  assert.equal((await programar(pedido.fecha, 3, 4)).estado, 200)
  const ultima = { ...pedido, productos: [{ id: 'guanabana', cantidad: 1 }] }
  const resultados = await Promise.all([comprar(ultima), comprar(ultima)])
  assert.deepEqual(resultados.map(resultado => resultado.estado).sort(), [200, 409])
  assert.deepEqual(unidades((await catalogo()).sabores), [0, 4, 0])
  const mixto = { ...pedido, productos: [{ id: 'fresa', cantidad: 1 }, { id: 'guanabana', cantidad: 1 }] }
  assert.equal((await comprar(mixto)).estado, 409)
  assert.deepEqual(unidades((await catalogo()).sabores), [0, 4, 0])
  assert.equal((await panel(johan.cookie, '2026-12-07')).inventario[0].disponibles, 9)

  const cambiarEstado = (ruta, cookie) => consultar('/api/admin/' + ruta, {
    cookie, datos: { id: primero.cuerpo.id },
  })
  assert.equal((await cambiarEstado('despacho')).estado, 401)
  assert.equal((await cambiarEstado('despacho', familia.cookie)).estado, 200)
  const salida = instante.toISOString()
  assert.equal((await consultar('/api/seguimiento', { seguimiento })).cuerpo.enCamino, salida)
  assert.equal((await panel(johan.cookie, pedido.fecha)).pedidos.find(item => item.id === primero.cuerpo.id).en_camino, salida)
  instante = new Date('2026-12-06T05:15:00Z')
  assert.equal((await cambiarEstado('despacho', johan.cookie)).estado, 200)
  assert.equal((await consultar('/api/seguimiento', { seguimiento })).cuerpo.enCamino, salida)
  assert.equal((await opinar(opinion)).estado, 409)
  assert.equal((await cambiarEstado('entrega', familia.cookie)).estado, 200)
  assert.equal((await cambiarEstado('despacho', familia.cookie)).estado, 409)
  const entregado = (await panel(johan.cookie, pedido.fecha)).pedidos.find(item => item.id === primero.cuerpo.id)
  assert.equal(entregado.entregado, instante.toISOString())
  const estadoCliente = (await consultar('/api/seguimiento', { seguimiento })).cuerpo
  assert.equal(estadoCliente.entregado, true)
  assert.equal(estadoCliente.entregadoEn, instante.toISOString())
  assert.equal((await opinar({ estrellas: 0 })).estado, 400)
  const opiniones = await Promise.all([opinar(opinion), opinar(opinion)])
  assert.ok(opiniones.every(respuesta => respuesta.estado === 200))
  assert.equal((await opinar({ estrellas: 4 })).estado, 409)
  const revisado = (await panel(familia.cookie, pedido.fecha)).pedidos.find(item => item.id === primero.cuerpo.id)
  assert.equal(revisado.estrellas, 5)
  assert.equal(revisado.comentario, 'Todo muy bien.')
})
