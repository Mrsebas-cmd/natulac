import { randomBytes } from 'node:crypto'

// D1 y SQLite local comparten consultas. Los cambios que deben ser indivisibles usan un lote.
export function crearRepositorio(db, cerrar = () => {}) {
  const consulta = (sql, ...parametros) => {
    const sentencia = db.prepare(sql)
    return parametros.length ? sentencia.bind(...parametros) : sentencia
  }
  const crearSeguimiento = (id, token) => consulta(`
    INSERT INTO seguimientos (pedido, token)
    SELECT id, ? FROM pedidos WHERE id = ?
    ON CONFLICT (pedido) DO NOTHING
  `, token, id)

  return {
    async tanda(fecha) {
      const filas = await consulta(`
        SELECT t.sabor, t.cantidad, COALESCE(SUM(v.cantidad), 0) AS vendido
        FROM tandas t LEFT JOIN ventas v ON v.fecha = t.fecha AND v.sabor = t.sabor
        WHERE t.fecha = ? GROUP BY t.sabor, t.cantidad
      `, fecha).all()
      return new Map(filas.results.map(fila => [fila.sabor, fila]))
    },
    guardarTanda(fecha, sabores, cantidades) {
      return db.batch(sabores.map(({ id }) => consulta(`
        INSERT INTO tandas (fecha, sabor, cantidad) VALUES (?, ?, ?)
        ON CONFLICT (fecha, sabor) DO UPDATE SET cantidad = excluded.cantidad
      `, fecha, id, cantidades[id])))
    },
    buscarPorClave(clave) {
      return consulta(`
        SELECT p.id, p.firma, p.fecha, p.total, s.token AS seguimiento
        FROM pedidos p LEFT JOIN seguimientos s ON p.id = s.pedido WHERE p.clave = ?
      `, clave).first()
    },
    async guardarPedido(pedido, destinos, momento) {
      const { id, clave, firma, contacto, fecha, productos, total, creado } = pedido
      const token = randomBytes(24).toString('base64url')
      const [resultado] = await db.batch([
        consulta(`
          INSERT INTO pedidos (id, clave, firma, contacto, fecha, productos, total, creado)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (clave) DO NOTHING
        `, id, clave, firma, JSON.stringify(contacto), fecha, JSON.stringify(productos), total, creado),
        crearSeguimiento(id, token),
        ...[...destinos].map(([destinatario, chat]) => consulta(`
          INSERT INTO avisos_telegram (pedido, destinatario, chat, actualizado)
          SELECT id, ?, ?, ? FROM pedidos WHERE id = ?
        `, destinatario, chat, momento, id)),
      ])
      // Un reintento simultáneo usa otro identificador. El lote solo agrega seguimiento y avisos si creó ese pedido.
      return resultado.meta.changes ? token : null
    },
    async asegurarSeguimiento(id) {
      await crearSeguimiento(id, randomBytes(24).toString('base64url')).run()
      return (await consulta('SELECT token FROM seguimientos WHERE pedido = ?', id).first()).token
    },
    async consultarSeguimiento(token) {
      const pedido = await consulta(`
        SELECT p.fecha, p.productos, p.total, p.entregado, d.salido AS en_camino, s.estrellas, s.comentario
        FROM seguimientos s JOIN pedidos p ON p.id = s.pedido
        LEFT JOIN despachos d ON p.id = d.pedido WHERE s.token = ?
      `, token).first()
      if (!pedido) return null
      return {
        fecha: pedido.fecha, productos: JSON.parse(pedido.productos), total: pedido.total,
        enCamino: pedido.en_camino, entregadoEn: pedido.entregado,
        entregado: Boolean(pedido.entregado), estrellas: pedido.estrellas,
        comentario: pedido.estrellas ? pedido.comentario : null,
      }
    },
    async calificarPedido(token, estrellas, comentario, fecha) {
      // La condición también se evalúa al escribir, para que dos reseñas simultáneas no se sobrescriban.
      const resultado = await consulta(`
        UPDATE seguimientos SET estrellas = ?, comentario = ?, respondido = ?
        WHERE token = ? AND estrellas IS NULL
          AND EXISTS (SELECT 1 FROM pedidos p WHERE p.id = seguimientos.pedido AND p.entregado IS NOT NULL)
      `, estrellas, comentario, fecha, token).run()
      return resultado.meta.changes > 0
    },
    async listar(fecha) {
      const [pedidos, avisos] = await db.batch([
        consulta(`
          SELECT p.id, p.contacto, p.fecha, p.productos, p.total, p.creado, p.entregado,
            d.salido AS en_camino, s.estrellas, s.comentario
          FROM pedidos p LEFT JOIN seguimientos s ON p.id = s.pedido
          LEFT JOIN despachos d ON p.id = d.pedido
          WHERE p.fecha = ? ORDER BY p.creado DESC, p.id
        `, fecha),
        consulta(`
          SELECT a.pedido, a.destinatario, a.estado FROM avisos_telegram a
          JOIN pedidos p ON p.id = a.pedido WHERE p.fecha = ? ORDER BY a.destinatario DESC
        `, fecha),
      ])
      const porPedido = new Map()
      for (const { pedido, ...aviso } of avisos.results) {
        if (!porPedido.has(pedido)) porPedido.set(pedido, [])
        porPedido.get(pedido).push(aviso)
      }
      return pedidos.results.map(pedido => ({
        ...pedido, contacto: JSON.parse(pedido.contacto), productos: JSON.parse(pedido.productos),
        avisos: porPedido.get(pedido.id) ?? [],
      }))
    },
    async marcarEntregado(id, fecha) {
      const resultado = await consulta('UPDATE pedidos SET entregado = COALESCE(entregado, ?) WHERE id = ?', fecha, id).run()
      return resultado.meta.changes > 0
    },
    async marcarEnCamino(id, fecha) {
      const resultado = await consulta(`
        INSERT INTO despachos (pedido, salido)
        SELECT id, ? FROM pedidos WHERE id = ? AND entregado IS NULL
        ON CONFLICT (pedido) DO UPDATE SET salido = despachos.salido
      `, fecha, id).run()
      return resultado.meta.changes > 0
    },
    guardarSesionAdmin(huella, usuario, version, momento, vence, anterior) {
      const sentencias = [consulta('DELETE FROM sesiones_admin WHERE vence <= ?', momento)]
      if (anterior) sentencias.push(consulta('DELETE FROM sesiones_admin WHERE huella = ?', anterior))
      sentencias.push(consulta('INSERT INTO sesiones_admin (huella, usuario, version, vence) VALUES (?, ?, ?, ?)', huella, usuario, version, vence))
      return db.batch(sentencias)
    },
    consultarSesionAdmin(huella, momento) {
      return consulta('SELECT usuario, version FROM sesiones_admin WHERE huella = ? AND vence > ?', huella, momento).first()
    },
    borrarSesionAdmin(huella) {
      return consulta('DELETE FROM sesiones_admin WHERE huella = ?', huella).run()
    },
    async tomarAviso(momento) {
      const [, tomado] = await db.batch([
        // Una interrupción durante el envío requiere comprobar el chat antes de reintentar.
        consulta(`UPDATE avisos_telegram SET estado = 'incierto' WHERE estado = 'enviando' AND actualizado < ?`, momento - 60000),
        consulta(`
          UPDATE avisos_telegram SET estado = 'enviando', intentos = intentos + 1, actualizado = ?
          WHERE rowid = (
            SELECT rowid FROM avisos_telegram WHERE estado = 'pendiente' AND actualizado <= ? ORDER BY actualizado, rowid LIMIT 1
          )
          RETURNING pedido, destinatario, chat, intentos
        `, momento, momento),
      ])
      const aviso = tomado.results[0]
      if (!aviso) return null
      const datos = await consulta('SELECT fecha, productos, total FROM pedidos WHERE id = ?', aviso.pedido).first()
      return { ...aviso, ...datos, productos: JSON.parse(datos.productos) }
    },
    terminarAviso({ pedido, destinatario, intentos }, estado, momento) {
      return consulta(`
        UPDATE avisos_telegram SET estado = ?, actualizado = ?
        WHERE pedido = ? AND destinatario = ? AND intentos = ? AND estado = 'enviando'
      `, estado, momento, pedido, destinatario, intentos).run()
    },
    async reintentarAviso(pedido, destinatario, chat, momento) {
      const resultado = await consulta(`
        UPDATE avisos_telegram SET estado = 'pendiente', actualizado = ?
        WHERE pedido = ? AND destinatario = ? AND chat = ? AND estado IN ('fallido', 'incierto')
      `, momento, pedido, destinatario, chat).run()
      return resultado.meta.changes > 0
    },
    cerrar,
  }
}
