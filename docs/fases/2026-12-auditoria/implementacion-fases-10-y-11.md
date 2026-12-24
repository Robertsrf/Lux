# Lux by Emory · Fases 10 y 11

## Base vigente al 24/12/2026

Se verificó `f3524c0` como HEAD de `main` en GitHub y como commit del [último despliegue exitoso de Cloudflare](https://github.com/Robertsrf/Lux/actions/runs/51221417791). La implementación continúa desde `6627ace` en `lux/implementacion-fases`, con las fases 1 a 9 ya integradas.

Las vistas públicas de Supabase devolvieron 507 modelos disponibles, 4 en camino y 17 fichas de producto. Se consultaron también el perfil y catálogo publicados de Jadujoyas, el programa de reventa, los tramos, las reglas de pedido y los textos de marca. Estas lecturas se hicieron con el acceso público. Las pruebas de escritura usaron datos sintéticos.

## Fase 10 · Revendedores y enlaces

- **Vender.** La migración #95 valida la sesión de revendedor, vuelve a comprobar la tasa, el importe de la clienta y el importe a pagar a Lux, y recupera el resultado de una solicitud repetida. La llamada anterior sigue disponible. Desde el panel, ante un cambio de importes, usa **Actualizar importes** y revisa el cobro antes de confirmar otra vez.
- **Inicio y Pedidos.** El panel identifica el margen de las piezas que salen de Lux y muestra separadamente las ventas netas y el crédito por cobrar. Para un pedido propio, la confirmación indica que el revendedor coordina la entrega. Para un pedido con piezas de Lux, indica el monto y el plazo para pagarle a la tienda. El enlace de la clienta muestra el pago neto y el saldo a favor cuando corresponda.
- **Catálogo de cada revendedor.** La ficha compartida abre la variante correcta y combina la disponibilidad que publica su catálogo. El pedido identifica a quién se paga, explica el plazo vigente y el abono mínimo si el revendedor da crédito. La clienta puede volver al catálogo sin perder su selección.
- **Cloudflare.** El Worker entrega el título, la foto y la URL canónica antes de JavaScript. Usa la foto de la pieza si existe y el recurso de marca como respaldo. La portada de Lux es un JPEG versionado de 1200 × 630 y 131.110 bytes, preparado a partir del arte de la auditoría. Las tarjetas omiten precios para que la clienta consulte el precio vigente al abrir el enlace.
- **Índice y privacidad.** Los alias `www`, `/publico` y `/r/<usuario>` conservan la consulta al redirigir. El sitemap de Lux incluye portada y guía. El de un revendedor activo incluye su portada. Las fichas y las categorías que devuelven productos tienen canonical propio. Administración, panel, carrito y enlaces de pedido devuelven metadatos genéricos, `noindex`, `no-store` y política `no-referrer`. El Worker obtiene los datos de las vistas y RPC públicas del catálogo.
- **Pruebas.** En PGlite, sobre las 95 migraciones, se comprobaron stock propio, Lux y mixto, sesión inválida, acceso a clientas de otra cuenta, cambio de tasa e importe, repetición de la venta, deuda de la clienta, pago a Lux, aprobación y retiro. Se probaron las tarjetas antes de JavaScript con agentes de WhatsApp, Facebook y navegador, los alias, tipos MIME, privacidad y peticiones HEAD. En Edge a 320 px se abrió por enlace la variante de 55 cm, se comprobó su WhatsApp, se agregó al pedido y se revisaron las condiciones del revendedor. La compilación y las 197 pruebas de la suite pasaron. La auditoría de dependencias de producción devolvió cero vulnerabilidades. El dry-run de Wrangler 4.157.0 pasó. La validación del cliente WhatsApp queda pendiente de un acceso de ensayo autorizado.

## Fase 11 · Textos, fichas y operación

### Reglas comprobadas

| Recorrido | Qué dice el sistema |
| --- | --- |
| Comprar en Lux | Se puede comprar por unidad. Los tramos vigentes del corte son 6, 12 y 20 joyas elegibles con descuentos de 5 %, 10 % y 15 %. La cotización aplica las reglas vigentes y el código cuando corresponde. |
| Apartar en Lux | Reserva inicial de 60 minutos. Abono mínimo del 40 % y 15 días para completar el pago. |
| Apartar a un revendedor | El pago se reporta al revendedor. El programa da 2 horas para reportarlo y 24 horas para pagar a Lux tras confirmar, cuando hay inventario de Lux en el pedido. Si el revendedor da crédito, aplica el mínimo vigente y su plazo particular. Jadujoyas tenía 5 días en este corte. Sin crédito se paga el total. |
| Vencimiento con un abono | La clienta consulta con su revendedor cómo se resolverá el monto abonado. |
| Retiro y envío de Lux | La ficha de pedido distingue retiro en tienda y envío a agencia por Domesa o MRW. El flete se paga al retirar en la agencia. |
| Garantía y devoluciones | La compra y la pieza se verifican con la cédula. Consulta la cobertura de la pieza con la tienda. El sistema registra devolución, importe y reembolso cuando procede. |
| Dinero | `$ BCV` expresa precio, saldo y deuda. `Bs` muestra el equivalente con la tasa indicada. Un aviso por revisar se distingue de un pago comprobado. Un saldo a favor del cliente es distinto de un saldo por cobrar. |

### Cambios de contenido preparados para revisión

El catálogo ya presenta el texto local de compartir y los metadatos sin promesas absolutas de material. Los siguientes valores se revisan en **Configuración → Textos** junto con la publicación. `mensaje_whatsapp` configurado tiene prioridad sobre el texto local.

| Clave | Propuesta |
| --- | --- |
| `catalogo_intro` | Descubre joyas, perfumes y accesorios de Lux by Emory. Compra por unidad, consulta las opciones de cada pieza y arma tu pedido. Desde Sabana de Mendoza para toda Venezuela. |
| `materiales_largo` | Consulta la ficha de cada modelo para confirmar sus materiales y acabado. Te ayudamos a elegir y cuidar tu pieza en tienda o por WhatsApp. |
| `materiales_corto` | Consulta el material y el acabado de cada modelo. |
| `mensaje_whatsapp` | Hola, te comparto el catálogo de Lux by Emory. Puedes comprar por unidad, ver los precios y apartar lo que te guste. Si necesitas ayuda para elegir, escríbenos. |

Para la ficha de un modelo confirmado, usar **acero inoxidable 316L**, **titanio** o **baño de oro 18K PVD** según el respaldo del modelo. Para relojes, registrar el dato exacto de la ficha. Por ejemplo, **3 ATM** no se convierte en una promesa de uso bajo el agua. En perfumes, escribir concentración, capacidad y notas solo cuando consten para esa presentación.

### Correcciones de fichas listas para revisar en Inventario

| ID público | Campo | Propuesta y respaldo |
| ---: | --- | --- |
| 613 | Presentación | `Presentación: 100 ml`. La ficha vigente ya dice 100 ml; se normaliza el espacio. |
| 619 | Nombre | `Kit One Million de 3 perfumes en caja de regalo`. Conserva la cantidad y presentación del nombre vigente. |
| 623 | Nombre | `Nautica Voyage`. El nombre actual repite Nautica. |
| 648 | Nombre | `La Vie Est Belle`. Ajuste de mayúsculas del nombre registrado. |
| 650 | Nombre | `Agua de Sol · Escada`. Ajuste de mayúsculas y orden del nombre registrado. |
| 661 | Descripción | `Caja de aleación de zinc acerada.` Conserva el material indicado por la ficha vigente. La ficha también registra cuarzo, 3 ATM, correa de acero y estuche. |
| 663 | Descripción | `Pulsera y tapa trasera de acero inoxidable. Caja de aleación.` Corrige la errata y conserva el alcance de lo registrado. |

Confirmar con la etiqueta o el proveedor el nombre exacto de las referencias **620** y **647** antes de corregirlas. Dejar la concentración, capacidad, materiales y notas sin completar cuando falte evidencia. En el formulario de inventario, guarda la ficha del modelo sin hacer ajustes de existencias.

## Traspaso

1. Continúa la fase 12 en `lux/implementacion-fases`. Prueba los cuatro perfiles y anchos del plan con datos sintéticos.
2. Para publicar en la fase 13, verifica el [orden de migraciones](../../../INSTALACION.md) y aplica el SQL autorizado antes de publicar el navegador. Si la base de ensayo ya tenía una versión anterior del #89, vuelve a aplicar ese archivo para actualizar el saldo neto que ve la clienta. Comprueba las tarjetas HTTP y la vista real en WhatsApp de ensayo.
3. Revisa y aplica los textos y las fichas propuestos desde el panel cuando se autoricen los cambios de contenido en producción.
