const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

export function configurarTelegram(entorno) {
  const token = entorno.TELEGRAM_BOT_TOKEN?.trim() ?? ''
  const destinos = new Map([
    ['johan', entorno.TELEGRAM_CHAT_ID_JOHAN?.trim() ?? ''],
    ['familia', entorno.TELEGRAM_CHAT_ID_FAMILIA?.trim() ?? ''],
  ].filter(([, chat]) => chat))
  if (token && !/^\d+:[A-Za-z0-9_-]+$/.test(token)) throw new Error('Revisa el formato de TELEGRAM_BOT_TOKEN.')
  if ([...destinos.values()].some(chat => !/^[1-9]\d{0,15}$/.test(chat))) {
    throw new Error('Los chats privados de Telegram se configuran con su identificador numérico.')
  }
  if (new Set(destinos.values()).size !== destinos.size) throw new Error('Cada cuenta administrativa necesita un chat de Telegram distinto.')
  return { token, destinos: token ? destinos : new Map() }
}

export async function enviarTelegram(token, chat, texto, solicitar = fetch) {
  const respuesta = await solicitar(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: texto }),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  })
  const datos = await respuesta.json()
  if (respuesta.ok && datos.ok === true) return { estado: 'enviado' }
  if (respuesta.status === 429 && datos.ok === false) {
    const segundos = datos.parameters?.retry_after
    return { estado: 'fallido', retraso: Number.isSafeInteger(segundos) && segundos > 0 ? segundos * 1000 : 30000 }
  }
  if (respuesta.status >= 400 && respuesta.status < 500 && datos.ok === false) return { estado: 'fallido' }
  return { estado: 'incierto' }
}

export function crearAvisosTelegram(base, { token, destinos }, enviar = enviarTelegram) {
  let enviando = false

  async function procesar() {
    if (!destinos.size || enviando) return
    enviando = true
    try {
      // Limitamos el trabajo por ejecución para que el Worker pueda retomar la cola en la siguiente pasada.
      for (let n = 0; n < 8; n++) {
        const aviso = await base.tomarAviso(Date.now())
        if (!aviso) break
        let estado = 'fallido'
        let demora = 0
        if (destinos.get(aviso.destinatario) === aviso.chat) {
          const productos = aviso.productos.map(producto => `${producto.cantidad} × ${producto.nombre} 1 L`)
          const mensaje = [
            'Nuevo pedido de Natu·lac', `Referencia: ${aviso.pedido}`, `Entrega: ${aviso.fecha}`,
            ...productos, `Total: $${pesos.format(aviso.total)} COP`, 'Consulta el pedido en el panel de administración.',
          ].join('\n')
          try {
            const respuesta = await enviar(token, aviso.chat, mensaje)
            estado = respuesta.estado
            if (respuesta.retraso && aviso.intentos < 5) {
              estado = 'pendiente'
              demora = respuesta.retraso
            }
          } catch {
            // Un corte de red no permite saber si el mensaje ya llegó. El panel permite revisarlo antes de reintentar.
            estado = 'incierto'
          }
        }
        await base.terminarAviso(aviso, estado, Date.now() + demora)
        if (estado === 'fallido' || estado === 'incierto') {
          console.error('Aviso de Telegram pendiente de revisión', { pedido: aviso.pedido, destinatario: aviso.destinatario, estado })
        }
      }
    } catch {
      console.error('Fallo al procesar los avisos de Telegram')
    } finally {
      enviando = false
    }
  }

  return {
    destinos,
    procesar,
    async reintentar(pedido, destinatario) {
      const chat = destinos.get(destinatario)
      return Boolean(chat && await base.reintentarAviso(pedido, destinatario, chat, Date.now()))
    },
  }
}
