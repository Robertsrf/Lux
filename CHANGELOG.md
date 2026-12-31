# Registro de cambios (Changelog) · Sistema Lux by Emory

Todas las modificaciones visibles y reglas de negocio del sistema de inventario, mostrador y catálogo de Lux by Emory se registran aquí.

## [2026-12-30] — Descuento especial de cliente en Mostrador sin tope del 10 % (#96)

### Cambios en Mostrador y Base de Datos
- **Descuento especial sin tope del 10 % (`esquema-descuento-especial-mostrador.sql`, `Mostrador.tsx`, `useCarrito.ts`):**
  - Al seleccionar un cliente registrado con descuento especial asignado (`clientes.descuento_pct`), el Mostrador y Postgres ignoran la regla de máximo 10 % (`descuento_max_mostrador_pct` / `precio_minimo_de`) y aplican íntegro el porcentaje asignado sobre el total real de lista.
  - También se permite ajustar manualmente el precio o porcentaje de cada línea (o de toda la venta) hasta el porcentaje asignado de ese cliente, sin quedar bloqueado en el 10 %.
  - Se añadió `descuento_especial_sin_tope` al final de `v_clientes` (compatible hacia atrás si el navegador carga antes de correr el SQL `#96`).
  - Los clientes sin descuento especial mantienen sin cambios el tope del 10 % en regateo manual y el piso de margen en tramos.

### Correcciones operativas de datos (scripts locales no versionados)
- `correccion-josue-espinoza-1-mirar.sql` / `correccion-josue-espinoza-2-cambiar.sql`: ajuste de la pieza de $30 a su precio real de $15 en el pedido/venta del 30/12/2026 de Josué Espinoza.
- `correccion-jadu-joyas-1-mirar.sql` / `correccion-jadu-joyas-2-cambiar.sql`: aplicación del 20 % real sobre el total de lista en el último pedido/venta de Jadu Joyas y fijación de su 20 % en su ficha.
