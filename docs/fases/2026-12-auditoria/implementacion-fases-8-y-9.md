# Lux by Emory · Fases 8 y 9

Verificación del 24/12/2026 en la rama **lux/implementacion-fases**.

## Base comprobada

GitHub confirmó **f3524c0** en **origin/main**. Las fases continúan sobre el commit **e1645d7**, que contiene la implementación de las fases 1 a 7. Una consulta de solo lectura en Supabase confirmó las vistas vigentes de productos disponibles y en camino, las 18 secciones de la portada y las reglas de Lux. El pago inicial es de 40 %, el plazo del apartado es de 15 días y la reserva inicial dura 60 minutos.

## Fase 8 · Encargada

- Mostrador conserva la navegación táctil y permite consultar por ubicación, tipo, nombre, SKU o medida. Distingue las unidades disponibles de las apartadas. Los precios, pisos y el carrito conservan las monedas de la operación.
- Cobrar reúne piezas y descuentos, clienta, modalidad, método de pago, referencia y revisión. Usa la cotización y las operaciones de venta ya protegidas contra reintentos.
- Pedidos agrupa por tarea y muestra saldo neto y plazo antes de abrir el detalle. Los permisos de comprobación, entrega y devolución se mantienen en el detalle y en las operaciones de Supabase.
- La migración **#93** registra cada solicitud de cierre o conteo una sola vez. El cierre sigue el orden visible y retira de la lista de guardado cada ubicación confirmada. El conteo semanal muestra diferencias y conserva la autorización del administrador.

## Fase 9 · Primera visita y compra

- La portada usa la primera foto configurada por Lux y una foto local de Lux si la configuración tarda o falla. La guía ofrece caminos para uso personal, regalo, perfumes y catálogo completo, con presupuesto en dólares BCV.
- La migración **#94** ofrece IDs de familias disponibles. Las novedades usan el alta del producto. Las más compradas usan 30 días de ventas de detal comprobadas, descontando devoluciones y exigiendo al menos dos compras. El catálogo muestra las selecciones cuando hay datos.
- Los filtros de presupuesto y variantes se conservan en la URL. La ficha mantiene la búsqueda y el carrito al volver, encuadra la galería completa y usa nombres de opciones cuando falta una etiqueta. Las fotos ya asociadas a cada producto se administran en su ficha.
- La compra explica pago móvil, plazos, garantía, retiro, envío y uso de los datos. Para confirmar se exige la cotización vigente de Supabase. La portada conserva la edición de secciones y la opción de letra grande.

## Evidencia de ensayo

- Edge y PostgreSQL 17 aislado con sesión de encargada simulada y datos sintéticos. Se probaron venta de contado, venta por verificar, apartado con pago parcial, crédito, entrega, cierre y conteo. Se simuló la pérdida de una respuesta de cierre después de guardar: al reintentar quedaron exactamente dos registros para dos ubicaciones.
- Mostrador se comprobó a 320, 390 y 1440 px. A 390 px se revisaron Cobrar, Pedidos, Cierre y Conteo. A 320 px se comprobó la primera visita, presupuesto, variantes, vuelta desde la ficha, error y recuperación de cotización, y reserva por el monto cotizado. También quedó comprobado que esas vistas caben sin desplazamiento horizontal.
- La suite del repositorio aprobó 196 pruebas, incluidas las de permisos, reintentos y selección pública. Compilación exitosa con el aviso de tamaño del paquete principal. Auditoría de dependencias de producción con cero vulnerabilidades.

La fase 12 conserva la validación integral de todos los perfiles, y la fase 13 conserva el orden de aplicación de migraciones y publicación. Las migraciones #93 y #94 están preparadas en la rama de implementación. La producción de Supabase se consultó en solo lectura.
