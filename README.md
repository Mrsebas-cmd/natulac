# Natu·lac

Primera versión local de la tienda familiar de yogures en Armenia. Incluye el diseño «Fruta y color» para celular y computador, catálogo, carrito, datos de entrega y un panel compartido para programar tandas y gestionar pedidos. La cabecera muestra el logo de la etiqueta entregada por Johan. Las vistas de las botellas se toman de la maqueta aprobada.

## Ejecutar en local

Requiere Node.js 24 o posterior. Desde esta carpeta, ejecuta `npm ci` la primera vez para instalar Leaflet. Luego ejecuta `npm start` y abre [la tienda local](http://127.0.0.1:3000/). El servidor imprime la dirección activa.

Abre [Administración](http://127.0.0.1:3000/admin) e inicia sesión con `johan` o `familia`, ambos con la clave ficticia `natulac-demo`. Usa perfiles de navegador distintos o una ventana privada para probar las dos cuentas a la vez.

## Probar el pedido

1. En el panel, selecciona mañana. Programa 20 guanábanas, 0 fresas y 0 piñas.
2. Verifica el aviso de la tanda de mañana y la cantidad por sabor. Esas unidades solo se podrán pedir el día de la entrega. Para probar un día sin venta, guarda 0 en cada sabor de hoy antes de recibir pedidos. El catálogo muestra «No hay yogures disponibles hoy».
3. Para simular que llegó la fecha, detén el servidor. Pon esa fecha en `FECHA_DEMO` en el archivo `.env` y vuelve a ejecutar `npm start`. Conserva la misma base de datos.
4. Agrega dos guanábanas. En **Tu pedido** o en la barra inferior del celular, el botón debe mostrar **Continuar · $30.000**.
5. Completa el formulario con datos ficticios. Toca el mapa o ingresa las coordenadas `4.53` y `-75.68`. Al confirmar, deben quedar 18 unidades.
6. Al confirmar, la tienda abre **Mi pedido** automáticamente. Vuelve a la tienda en el mismo navegador y pulsa **Ver mi pedido** en el encabezado. Puedes copiar el enlace desde el seguimiento para consultarlo en otro navegador.
7. Revisa el mismo pedido desde las dos cuentas, en la fecha de la tanda. Abre **Mapa de domicilios**, filtra por barrio o estado y toca el pin para ver la ruta disponible. Pulsa **Marcar en camino** al despachar el domicilio y **Marcar como entregado** al completarlo. El seguimiento consulta los cambios cada 15 segundos mientras está visible.
8. Actualiza el seguimiento, selecciona una calificación y envíala. En el panel, pulsa **Actualizar** para ver la opinión y el promedio del día.

Ejecuta `npm test` para verificar el cambio de día en Colombia, la separación por fecha, el cálculo del total en el servidor, un doble envío, dos pedidos simultáneos por la última unidad y la visibilidad del pedido para ambos administradores. También comprueba el enlace de seguimiento y que la encuesta solo se acepte después de la entrega y una vez por pedido.

## Archivos

- `publico/` contiene las páginas, los estilos y el código del navegador.
- `servidor.mjs` recibe las solicitudes.
- `tienda/acceso.mjs` valida los accesos de administración y administra las sesiones.
- `tienda/catalogo.mjs` define los sabores, el precio por litro y el cálculo de la fecha en Colombia. Cambia `precioPorLitro` para actualizar el precio. Edita `sabores` para cambiar el catálogo y añade el color correspondiente en `publico/estilos.css` si incorporas un sabor.
- `tienda/pedidos.mjs` valida tandas, cantidades, pedidos y totales.
- `tienda/seguimiento.mjs` limita los datos que se muestran en el enlace y valida la encuesta.
- `tienda/base.mjs` guarda tandas y pedidos en SQLite. El panel indica las cantidades producidas, vendidas y disponibles.
- `tienda/repositorio.mjs` reúne las consultas para SQLite y D1. `migraciones/` define la estructura y las reglas que protegen el inventario al confirmar un pedido.
- `worker.mjs` recibe las solicitudes en Cloudflare y procesa los avisos pendientes con el disparador programado. Comparte las rutas y reglas de la tienda local.
- `pruebas/` verifica el flujo mediante las mismas rutas que usan el catálogo y el panel.

## Configuración privada

Copia `.env.example` a `.env` si necesitas ajustar un valor. Los valores iniciales funcionan en el mismo equipo.

| Variable | Uso | Ejemplo |
| --- | --- | --- |
| `HOST` | Dirección local del servidor | `127.0.0.1` |
| `PORT` | Puerto de la demo | `3000` |
| `BASE_DATOS` | Ruta de SQLite | `datos/tienda.sqlite` |
| `WHATSAPP_COMERCIAL` | Cambia el número del enlace de contacto con prefijo de Colombia y sin signos. Si no se configura, se usa el número de pedidos de la etiqueta. Un valor vacío oculta el enlace. | `573000000000` |
| `FECHA_DEMO` | Fecha colombiana simulada para la prueba local. Quita la variable para volver al reloj real. | `2026-12-05` |
| `TELEGRAM_BOT_TOKEN` | Clave privada del bot | `123456:token_de_ejemplo` |
| `TELEGRAM_CHAT_ID_JOHAN` | Identificador del chat privado de Johan con el bot | `111111111` |
| `TELEGRAM_CHAT_ID_FAMILIA` | Identificador del chat privado de la otra administradora con el bot | `222222222` |
| `ADMIN_HUELLA_JOHAN` | Huella de la clave individual de Johan, generada por el proyecto | Valor hexadecimal ficticio de 64 caracteres |
| `ADMIN_HUELLA_FAMILIA` | Huella de la clave individual de la otra administradora | Valor hexadecimal ficticio de 64 caracteres |

## Diagnóstico y publicación

Para confirmar que un pedido quedó guardado, abre el panel y selecciona la fecha de entrega. Si falla una solicitud, revisa la terminal del servidor. Los errores técnicos indican el paso y, cuando está disponible, el identificador del pedido.

El mapa usa Leaflet y calles de OpenStreetMap. Si no cargan las calles, el cliente puede ingresar coordenadas y los administradores conservan el enlace para abrir la ruta. [Documentación del mapa](https://leafletjs.com/reference-1.9.4.html) · [Política de teselas de OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)

**Usar mi ubicación** requiere permiso del navegador y que el dispositivo pueda determinar su posición. Tras desplegar por HTTPS, prueba en un celular con el permiso concedido y con el permiso bloqueado. En ambos casos debe poder marcarse el punto manualmente en el mapa.

### Activar y revisar avisos de Telegram

Johan y su mamá deben abrir el bot de Natu·lac y pulsar **Iniciar** en sus respectivos chats. Para identificar los destinatarios, el método `getUpdates` de Telegram devuelve el identificador en `message.chat.id` a partir de cada inicio de conversación. Conserva el token y esos valores en la configuración privada. En local usa `.env`; en publicación, los secretos del entorno. [Documentación de Telegram](https://core.telegram.org/bots/api#getupdates)

Al confirmar un pedido, se registran los avisos junto con el pedido y el inventario. El aviso incluye referencia, fecha, productos y total. El servidor lo envía después de guardar el pedido. Los teléfonos, direcciones y enlaces privados de seguimiento quedan en la tienda. Cuando un aviso falle, busca el pedido en **Administración**, abre **Avisos de Telegram** y revisa a qué destinatario le falló. Si figura **Sin confirmación de Telegram**, revisa primero si el mensaje ya llegó al chat. **Reintentar aviso** vuelve a procesar solo ese aviso. Si Telegram solicita esperar por su límite de envíos, se respeta el tiempo indicado antes de volver a intentar. [API de envío y límites](https://core.telegram.org/bots/api#sendmessage)

### Preparar los accesos para publicar

Ejecuta `npm run claves:admin` en una terminal privada para generar las dos claves aleatorias y sus huellas. Entrega a cada persona su propia clave. Configura únicamente las dos huellas en los secretos del entorno, junto con la configuración de Telegram. Si cambias una huella, la sesión de esa cuenta deja de servir y la otra conserva la suya.

La demo local admite su clave compartida cuando ambas huellas están vacías. El modo protegido requiere dos huellas distintas, rechaza la clave de la demo y usa una cookie de sesión segura para HTTPS. Las sesiones vencen a las ocho horas y se revocan al cerrar sesión.

### Probar Cloudflare en este equipo

La tienda puede probarse con Workers y D1 local mediante Wrangler. El comando `--local` usa una base de prueba separada de `datos/tienda.sqlite`. Usa claves de administración ficticias y deja Telegram sin configurar para que ese entorno no envíe alertas.

```powershell
npm run cloudflare:assets
$env:CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV='false'
$env:CLOUDFLARE_INCLUDE_PROCESS_ENV='false'
$env:CLOUDFLARE_CF_FETCH_ENABLED='false'
node node_modules/wrangler/bin/wrangler.js d1 migrations apply NATULAC_DB --local --persist-to datos/cloudflare-prueba
node node_modules/wrangler/bin/wrangler.js dev --local --ip 127.0.0.1 --port 3012 --persist-to datos/cloudflare-prueba --var "ADMIN_HUELLA_JOHAN:<huella de prueba>" --var "ADMIN_HUELLA_FAMILIA:<huella de prueba distinta>"
```

Genera esas huellas con `npm run claves:admin` y abre [la prueba local con D1](http://127.0.0.1:3012/). Cada archivo en `migraciones/` se aplica por orden. Cuando cambie el esquema, agrega una migración numerada para conservar los datos de las instalaciones existentes. [Desarrollo local con Cloudflare](https://developers.cloudflare.com/workers/local-development/bindings-per-env/) · [Operaciones por lote en D1](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)

### Publicar

La tienda está publicada en [Natu·lac](https://natulac.natulac.workers.dev/). El [panel de producción](https://natulac.natulac.workers.dev/admin) usa las claves individuales que se entregaron por separado. Las huellas y la conexión de Telegram se guardan como secretos del Worker. El [QR para etiquetas](QR-Natulac.png) lleva al catálogo público.

Para próximas publicaciones, usa la configuración privada `wrangler.produccion.jsonc`, que identifica la cuenta y base D1 de producción. El `wrangler.jsonc` del repositorio contiene valores para pruebas locales. Si hay migraciones nuevas, confirma el destino y aplícalas con `wrangler d1 migrations apply natulac --remote --config wrangler.produccion.jsonc`. Prepara los archivos con `npm run cloudflare:assets` y ejecuta `wrangler deploy --config wrangler.produccion.jsonc`. Los pedidos e inventario de la vista local requieren un traslado explícito si deben conservarse.

Tras una actualización, prueba la dirección HTTPS, el acceso al panel y el flujo afectado desde celular. La tienda arrancó con la base vacía. Publica la primera tanda desde administración para habilitar las compras. GitHub conserva el código y las migraciones. Los pedidos se guardan en D1 y solo los administradores autenticados pueden consultar los datos de entrega. [Secretos en Cloudflare Workers](https://developers.cloudflare.com/workers/configuration/secrets/) · [Migraciones de D1](https://developers.cloudflare.com/d1/reference/migrations/)

## Acuerdos de «Fruta y color»

El diseño elegido fue la segunda propuesta de la conversación. La versión ajustada muestra el logo con la vaquita, «Elige tu sabor», la fecha de la tanda, domicilio gratis y tarjetas con las botellas y frutas de guanábana, fresa y piña. En computador, el resumen queda junto al catálogo. En el celular, las tarjetas se apilan y el botón con el total se mantiene a mano. La maqueta de referencia muestra ejemplos de fecha y cantidades. La tienda toma los valores de la tanda y del carrito.

- [Maqueta de escritorio](publico/imagenes/fruta-y-color-escritorio.png). Las referencias originales y las maquetas complementarias se conservan en la carpeta privada del proyecto.

| Área | Acuerdo y estado |
| --- | --- |
| Catálogo y compra | Guanábana, fresa y piña de 1 L a $15.000 COP. Domicilio gratis en Armenia, Quindío. Una unidad basta. El cliente compra sin cuenta, ve existencias y total, y coordina el pago directamente. La demo incluye este flujo. |
| Tandas | Cada fecha conserva su inventario. Desde administración se programan las cantidades por sabor para hoy y para mañana. El catálogo indica si hoy no hay yogures y anuncia las cantidades para mañana cuando hay una tanda programada. Los pedidos solo se habilitan el día de entrega, con hora de Colombia. Agregar al carrito no reserva y confirmar descuenta una vez. La página consulta el stock cada 15 segundos mientras se consulta el catálogo. |
| Datos de domicilio | Nombre, celular, barrio, dirección, indicaciones opcionales y punto de entrega. La demo admite un marcador ajustable, GPS o coordenadas manuales. |
| Administración | Cada administrador tiene su cuenta y ambos ven el mismo inventario y los mismos pedidos. El panel muestra pedidos por fecha, cuenta pendientes y permite marcar entregado. El mapa privado filtra por fecha, barrio y estado e incluye un enlace a la ruta. |
| Seguimiento y opinión | Al confirmar el pedido se abre su enlace individual sin registro. Muestra los estados recibido, en camino y entregado, la fecha de entrega, los productos y el total. El enlace no contiene los datos de contacto ni el domicilio. Tras la entrega, el cliente puede enviar una opinión voluntaria de una a cinco estrellas, con comentario opcional y una pregunta según su calificación. El panel muestra las opiniones junto a los pedidos y el promedio por fecha. |
| Contacto y avisos | El ícono de WhatsApp abre el chat del número de pedidos de la etiqueta. El negocio responde personalmente. Las alertas privadas de Telegram se activan al configurar el bot y los dos chats. La demo sin credenciales permite hacer pedidos y muestra el aviso como sin configurar. |
| Publicación | Alojamiento y datos en Cloudflare Workers y D1. Repositorio público con el código y la documentación. QR estático para las etiquetas y accesos individuales para administración. |

En la conversación también se plantearon la instalación como PWA, la edición de productos y fotos desde el panel, estadísticas de ventas y estados adicionales del pedido. Son mejoras descritas fuera de la primera prueba. El plan guardado deja por decidir el recaudo diario y los horarios exactos. El interruptor de reservas que aparece en una maqueta es ilustrativo. El plan indica que las reservas anticipadas requieren confirmación de Johan.
