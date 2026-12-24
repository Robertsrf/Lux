# Implementación de inventario y cuentas

Fases 4 y 5 del plan de auditoría del 23/12/2026. Rama `lux/implementacion-fases`, sobre `13400bb`. El último despliegue exitoso y `main` de GitHub coincidían en `f3524c0`. Se cotejaron 32 definiciones de Supabase con las instaladas desde ese commit. En consulta de solo lectura, Supabase informó 868 piezas físicas, 410 líneas con recepción registrada y ausencia de #85 y #86. [Despliegue comprobado](https://github.com/Robertsrf/Lux/actions/runs/51221417791)

## Inventario

- La [migración #87](../../../esquema-inventario-fifo.sql) asigna una capa por variante, recepción y costo. El traslado conserva la capa, la venta toma primero la recepción más antigua de la ubicación que la sirve y la devolución revierte las últimas asignaciones de la línea. La compra para inventario propio del revendedor queda enlazada a los movimientos de Lux. Las cantidades históricas con evidencia insuficiente se conservan con origen y costo pendientes y un valor legado de referencia.
- Los cambios físicos en una ficha llevan la cantidad observada al abrirla. Una edición de datos sin cambios de cantidad mantiene el stock vigente. Recepción, venta, conteo y traslado comparten el bloqueo de las variantes. La aprobación y reversión de conteos se serializan en la cabecera y comprueban las reservas. La recepción conserva diferencias y asigna el flete por bulto hasta la diezmilésima.
- `v_stock_fifo_admin` y `v_inventario_conciliacion` exponen cobertura, saldos por conciliar y cantidades apartadas. La valoración de inventario activo y físico toma sus cantidades de las capas y muestra cuántas quedan con costo pendiente.

## Cuentas

- La [migración #88](../../../esquema-cuentas-historicas.sql) congela empaque en ventas, conserva su costo en la devolución salvo que se marque reutilizable y distingue el descuento recuperado de un extra cuyo costo falta. Las compras de lote reciben una fecha efectiva, tasa BCV y comprobante. En inversiones se pueden asentar las tasas de pago junto con su respaldo.
- Libro, flujo y Excel suman los mismos centavos de cada hecho. El saldo inicial del período conserva el signo de cada moneda. Las equivalencias sin respaldo quedan pendientes y los pagos sin verificar quedan fuera de la caja registrada. La facturación, las devoluciones de dinero, los aportes y el resultado registrado tienen lecturas diferenciadas.
- Inicio, Las cuentas, Reportes, Costos e Inversiones leen la contribución de las ventas de la misma fuente. Inversiones usa gasto registrado y muestra físico, en camino y saldo por conciliar. Costos conserva el presupuesto como referencia. El Excel refleja el período seleccionado y distingue conversiones pendientes.

## Ensayo y límites de cierre

- Se instaló la cadena de #1 a #88 sobre datos sintéticos, con repetición de #87 y #88. La [prueba de regresión](../../../scripts/pruebas/inventario-fifo.test.mjs) cubre costo de reposición, devolución, valores de apertura, edición, traspaso a revendedor, empaque, un saldo con tres monedas, redondeo por movimiento, pagos pendientes y acceso de la encargada.
- Con dos sesiones de PostgreSQL 17.6, aprobación y reversión del conteo devolvieron una aplicación y cero para el reintento. La reversión se rechazó mientras seis unidades estaban reservadas. Editar la ficha tras una venta concurrente conservó cuatro piezas de las cinco iniciales. El reparto de $1 Binance dio $0,6667 a dos piezas y $0,3333 al exhibidor.
- El pedido mixto comprobó una única salida en Lux y una del inventario propio del revendedor. Las 183 pruebas de `npm run pruebas` pasaron, la compilación terminó y `npm audit --omit=dev` reportó cero vulnerabilidades.
- El cruce de facturas y comprobantes de la fase 3 sigue abierto. La apertura no asigna a un lote el inventario que carece de evidencia inequívoca. El resultado con empaque o costo pendiente se presenta como parcial.
- Para cerrar el alcance completo aún faltan la devolución de una venta posterior del inventario propio del revendedor, la conciliación de caja por cuenta con saldos iniciales verificados y el cruce de desembolsos de capital fraccionados. La validación por API de `npm run verificar` requiere un Supabase de ensayo con sesiones.
- La cadena queda preparada para revisión y publicación desde la rama de implementación. Supabase y el despliegue vigente permanecen en la versión comprobada.
