# Natu·lac | Guía de desarrollo y mantenimiento

Construir la tienda para que Johan pueda leer el código, hacer cambios y encontrar la causa de una falla. Mantener las instrucciones y los comentarios en español claro.

## Organización del código

- Organizar los cambios por responsabilidad. La interfaz muestra el catálogo y recibe los datos del pedido. La lógica de negocio calcula el total y valida inventario y fecha de entrega. La base de datos guarda los cambios. La integración con Telegram envía los avisos.
- Mantener una fuente de verdad para las reglas compartidas, como precios, cantidades, disponibilidad y fechas. El servidor confirma los datos del pedido antes de guardarlo. El catálogo, el carrito y el panel deben mostrar resultados coherentes con esas reglas.
- Usar nombres que expliquen qué hace cada función. Mantener los cambios localizados para que ajustar un sabor, un precio o un mensaje de Telegram se pueda hacer desde un lugar fácil de encontrar. Añadir dependencias o capas cuando resuelvan una necesidad concreta del proyecto.

## Comentarios y documentación

- Comentar en el código el motivo de una regla, una validación delicada o una decisión que importe al modificarla. Colocar el comentario junto al bloque que explica y actualizarlo cuando cambie el comportamiento. Un comentario útil sería «Validamos el inventario de la fecha elegida porque cada día tiene su propio lote».
- Mantener un `README.md` desde la primera versión de la tienda. Incluir cómo ejecutarla en local, la función de las carpetas principales, cómo configurar las variables de entorno, cómo verificar los cambios y cómo desplegar cuando corresponda. Incluir los pasos para cambiar un sabor o un precio y dónde revisar si un pedido se guardó pero el aviso no llegó.
- Documentar el nombre y el propósito de las variables, como `TELEGRAM_BOT_TOKEN`, con valores ficticios en los ejemplos. Guardar los valores reales en la configuración privada del entorno correspondiente.

## Verificación y diagnóstico

- Mostrar errores que permitan al cliente actuar, por ejemplo, elegir otro sabor si se agota al confirmar. Registrar los fallos técnicos con suficiente contexto para ubicar el paso y, cuando exista, el identificador del pedido. Mantener las credenciales y los datos personales fuera de los registros de diagnóstico.
- Proteger los flujos que pueden fallar a mitad de camino. Verificar que dos compras simultáneas respeten el inventario y que reintentar una confirmación o recuperar un aviso fallido no duplique el pedido ni el descuento de stock.
- Probar el cambio desde el flujo normal que usa el cliente o el administrador. Al modificar carrito, inventario o notificaciones, comprobar los casos afectados, incluidos los errores previsibles. Añadir una prueba automatizada cuando cubra una regresión que las pruebas existentes no detecten.
- Al entregar un cambio, explicar en pocas líneas qué cambió, en qué archivos se puede editar y cómo se verificó.
