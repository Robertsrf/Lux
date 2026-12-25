# Validación y publicación de Lux · 25/12/2026

## Fase 12

Edge con PostgreSQL aislado, transporte de ensayo y datos sintéticos. Se ampliaron los 84 casos originales a 159. Por cada ancho de 320, 390 y 1440 px se comprobaron 29 rutas de administración, 12 de encargada, 5 públicas y 7 del panel de revendedor. La matriz final no registró desborde de página, alertas, errores HTTP ni pantallas vacías. Las capturas y la matriz se conservan fuera del repositorio público.

- Administración. Inicio, reportes, filtros de período y moneda, carga lenta, fallo de red, reintento y descarga de Excel. Se ajustaron espacios y singular de una pieza.
- Encargada. Venta, referencia, pago pendiente, apartado, crédito, Pedidos y recuperación tras perder la respuesta del cierre. Se comprobó el bloqueo de las rutas de administración.
- Público. Guía, variante, navegación de regreso, cotización fallida, bloqueo de confirmación y reserva al reintentar.
- Revendedor. Venta propia confirmada, panel, márgenes, ficha directa y enlace para compartir. Se corrigieron los desbordes a 320 px de la guía y de Inicio.
- Se probaron tarjetas HTTP con agentes de navegador, Facebook y WhatsApp. Quedan pendientes el cliente nativo de WhatsApp y un teléfono físico.

## Fase 13

La referencia de GitHub fue f3524c0. Las 287 funciones del ensayo hasta el SQL 84 coincidieron con Supabase. Las cuatro funciones adicionales de inventario del esquema se conservaron. El respaldo lógico cifrado de las tablas públicas se restauró en memoria antes de migrar. El libro completo, incluidas las salidas del local, coincidió al centavo con el flujo en las tres monedas. Las equivalencias, costos y empaques sin soporte siguen marcados como pendientes.

| Hallazgo | Evidencia |
| --- | --- |
| S01, S03, S04 | Personal activo, permisos de escritura, alta pública cerrada y auditoría npm sin alertas. |
| S02 | Por decisión del dueño se conserva el acceso actual durante la transición. La rotación se coordina por separado según INSTALACION.md. |
| F01, F02, F06, I03 | Pagos netos, crédito y carreras entre devoluciones, anulaciones y confirmaciones en PostgreSQL. |
| I01, I02, I04 | Apertura FIFO confrontada con existencias por ubicación, edición de ficha y reintento de conteo. |
| F03 a F05, F07 a F09 y F11 | Libro, exportación y capital con redondeo por hecho, signo por moneda y cobertura histórica. Las partidas sin comprobante requieren revisión del dueño. |
| F10 | Cotización compartida, última unidad, reintento y exclusión de categorías. |

Pasaron 197 pruebas y 501 comprobaciones de API con PostgREST 14.5, PostgreSQL 17.6 y autenticación simulada. Se corrigieron los permisos efectivos de las vistas de recuperación y abonos. El verificador ahora usa la firma vigente de tipos de producto y revisa los cuatro campos públicos del pago móvil. Se comprobaron la compilación, Wrangler y el Worker.

## Aplicación y recuperación

Se aplicaron en orden los SQL 85 a 95 de INSTALACION.md en una transacción con bloqueo acotado y comprobación de las existencias antes de confirmar. Se ensayaron tanto reversión como confirmación. Se verificó en producción que la apertura FIFO coincidía por variante y ubicación y que la API carecía de escritura directa en ventas.

El despliegue se activa desde main. Comprobar el resultado en Actions, el catálogo y su ficha, el acceso de personal, el panel, el sitemap y la privacidad de los enlaces. Ante una regresión web, recuperar la versión previa del Worker desde Cloudflare y conservar las protecciones SQL. Ante una inconsistencia de datos, suspender la operación afectada, conservar los movimientos posteriores y probar la reparación contra el respaldo aislado antes de aplicarla. El respaldo lógico cubre datos públicos y definiciones de la aplicación. Auth y archivos de Storage se administran por separado.
