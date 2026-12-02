# Piezas que van juntas, brazalete → pulsera, y editar pedidos y créditos — plan

> **Para quien lo ejecuta:** superpowers:executing-plans, en la sesión (preferencia del dueño: construyo yo, sin agentes). Pasos con `- [ ]`.

**Objetivo:** enlazar productos y sugerirlos en el Mostrador; unir brazalete en pulsera; agregar y cambiar piezas en pedidos, ventas por verificar y créditos, de las dos caras.

**Arquitectura:** un SQL (#78, `esquema-enlaces-y-editar.sql`): tabla `producto_enlaces` + `v_enlaces` + `admin_enlaces_de`; brazalete → pulsera con disparador; `agregar_a_pedido`/`agregar_a_venta` nuevas y `cambiar_en_*` que agregan y llaman a los `quitar_de_*` de siempre; el disparador del crédito se abre al personal. Navegador: "Va con" en el formulario, una franja en el Mostrador, una hoja de Agregar/Cambiar en Pedidos.

**Stack:** Postgres (Supabase), PGlite para probar (fuera del repo, en el scratchpad: el `instalar.mjs` + `orden.txt` de sesiones anteriores, base #1–#77), React 19 + TS estricto, `node --test`.

**Diseño:** `docs/superpowers/specs/2026-12-01-enlaces-pulsera-y-editar-pedidos-design.md`

## Restricciones

- Primero el SQL; ninguna función existente pierde parámetros (`quitar_de_*` no se tocan).
- La vendedora no ve costo: `v_enlaces` solo ids; las nuevas devuelven lo mismo que `quitar_de_*` (sin `costo`).
- Precio de la pieza nueva: `precio_de_linea(modelo, null, descuento_de_clienta(cliente_id) o 0, tasa)` → $ BCV; en venta, Bs = `round(precio × tasa_bcv_usada, 2)`; costo y operativo de hoy en sus `_snap`.
- Motivo obligatorio (≤ 300 letras), como Quitar.
- Ficheros en CRLF; `useMemo` antes de todo `return`; cifras con `lib/dinero.ts`; 4,5:1.

## A vigilar

1. Cambiar la ÚNICA pieza de un pedido o venta: agregar primero, después quitar; no debe decir "última pieza".
2. Agregar a un apartado confirmado al 40 % justo: sigue `confirmada`, `apartado_pct` baja (40 × 10/12 → 33,33), `pedido_al_dia` no lo suelta.
3. Agregar una pieza apartada por otro pedido o sin existencia libre: error claro, nada cambia.
4. Crédito con tope: agregar que pasa el tope → error; vendedora puede quitar/cambiar en un crédito; anular sigue siendo del admin.
5. Venta que salió de un pedido, verificada, anulada o nota de crédito; pedido entregado, vencido o de antes sin precio: Agregar/Cambiar rechazan con el mismo texto que Quitar.

---

### Tarea 1: SQL #78 — enlaces y pulsera

**Archivos:** crear `esquema-enlaces-y-editar.sql` (secciones 1 y 2); `INSTALACION.md` (fila 78).

**Produce:** tabla `producto_enlaces(familia_a bigint, familia_b bigint, creado_por uuid, creado_en timestamptz, primary key (familia_a, familia_b), check (familia_a < familia_b))`, revocada a todos; `admin_enlaces_de(p_familia bigint, p_familias bigint[]) returns int` (cuántos quedaron; solo admin; reemplaza la lista; ignora el propio y las familias sin modelo); `v_enlaces(familia bigint, enlazada bigint)` con `where es_personal()`, `grant select to authenticated`; disparador `modelo_brazalete_es_pulsera` (`before insert or update of categoria on modelos`).

- [ ] Prueba PGlite `prueba-78a.mjs` (scratchpad): como admin, `admin_enlaces_de(A, [B, C])` → 2; `v_enlaces` da A→B, A→C, B→A, C→A; `admin_enlaces_de(A, [C])` → 1 y B→A desaparece; como vendedora `admin_enlaces_de` falla y `v_enlaces` responde; sin sesión `v_enlaces` vacía o rechazada; un modelo con categoría 'Brazalete ' queda 'pulsera'; un insert nuevo con 'brazalete' queda 'pulsera'.
- [ ] Correrla sin el #78: falla.
- [ ] Escribir secciones 1–2 (con el `update` de los existentes y, si `landing_secciones.datos` o `textos` dicen `tipo=brazalete`, su `replace` a pulsera).
- [ ] Correrla con el #78: pasa.

### Tarea 2: SQL #78 — agregar y cambiar

**Archivos:** `esquema-enlaces-y-editar.sql` (sección 3).

**Produce (todas `security definer`, `es_personal()`, `revoke ... from public, anon; grant ... to authenticated`):**
- `agregar_a_pedido(p_reserva_id bigint, p_modelo_id bigint, p_cantidad int, p_motivo text) returns jsonb` → `{total_usd, falta_bcv}`.
- `agregar_a_venta(p_venta_id bigint, p_modelo_id bigint, p_ubicacion_id bigint, p_cantidad int, p_motivo text) returns jsonb` → `{total_bs, total_bcv, falta_bcv}`.
- `cambiar_en_pedido(p_reserva_id, p_quitar_modelo bigint, p_quitar_cantidad int, p_agregar_modelo bigint, p_agregar_cantidad int, p_motivo text, p_devolver boolean default null, p_metodo text default null, p_monto numeric default null) returns jsonb` → la respuesta de `quitar_de_pedido`.
- `cambiar_en_venta(p_venta_id, p_quitar_modelo, p_quitar_cantidad, p_agregar_modelo, p_ubicacion_id bigint, p_agregar_cantidad, p_motivo, p_devolver, p_metodo, p_monto) returns jsonb` → la de `quitar_de_venta`.
- `venta_item_credito_solo_admin()` reescrita: deja a cualquier `es_personal()` (sin sesión, SQL Editor, como antes); `venta_credito_solo_admin` (anular) no se toca.

Reglas de cada `agregar_*` (las mismas comprobaciones de estado que su `quitar_*`, con sus textos): candado `pg_advisory_xact_lock(modelo)`; libre (pedido: suma de `v_existencia_libre.libre` del modelo; venta: la fila de esa ubicación `for update` + su `libre`); la línea se inserta (no se suma a una existente: precio distinto); total recalculado como en `quitar_*`; fila en `pedido_cambios`/`venta_cambios` con `antes` = lo que había del modelo, `despues` = antes + cantidad, `dinero` null. Pedido: si `estado = 'confirmada'` y `apartado_pct` no es null y el total subió, `apartado_pct := floor(apartado_pct × total_antes / total_nuevo × 100) / 100`; después `pedido_al_dia`. Venta a crédito con tope: tras agregar, `deuda_comprobada_de(cliente) > credito_tope_usd + 0,005` → error "Con esa pieza pasa su tope de crédito…". Venta con `inventario_de`: nada especial.

- [ ] Prueba PGlite `prueba-78b.mjs` (base #1–#77 + #78): (a) pedido de una pieza de $10 al 40 % pagado y confirmado → `cambiar_en_pedido` a una de $12: sigue `confirmada`, `apartado_pct` 33,33, total 12, `falta_bcv` 8; (b) agregar a un pedido una pieza apartada por otro → error y total igual; (c) venta por verificar con tasa BCV 100 y luego tasa vigente 120: agregar una pieza de $20 → línea Bs 2.000,00, `total_bcv` sube 20; (d) clienta del 20 %: la agregada a $16, `motivo_rebaja` 'cliente'; (e) crédito como vendedora: `quitar_de_venta` y `cambiar_en_venta` pasan; `admin_anular_credito` como vendedora falla; (f) crédito con tope 30 que debe 20 → agregar $20 falla; (g) cambiar la única pieza de una venta pasa; (h) venta verificada → error; (i) existencia baja en la ubicación al agregar a venta y vuelve la quitada; (j) sin sesión, las cuatro rechazadas; (k) historia: fila con `antes` 0 y `despues` 1.
- [ ] Correrla: falla. Escribir la sección 3. Correrla: pasa; correr también la `prueba-78a`.

### Tarea 3: `verificar`

**Archivos:** `scripts/verificar.mjs`.

- [ ] Vendedora: `v_enlaces` responde con solo `familia, enlazada` (sin claves de costo); `admin_enlaces_de` rechazada; `agregar_a_pedido`/`agregar_a_venta`/`cambiar_en_*` con id −1 → "no existe" (la pudo ejecutar). Sin sesión: las cuatro y `admin_enlaces_de` rechazadas `42501`; `producto_enlaces` en crudo rechazada. Admin: `admin_enlaces_de(-1, '{}')` responde o dice que no existe.
- [ ] Actualizar la cuenta de comprobaciones en CLAUDE.md al terminar.

### Tarea 4: lógica pura

**Archivos:** crear `src/lib/vanCon.ts`, `scripts/pruebas/van-con.test.mjs`; `src/lib/dinero.ts`, `scripts/pruebas/rebaja-pct.test.mjs` (o un `agregar.test.mjs` nuevo).

**Produce:**
- `enlazadasDe(familia: number, enlaces: { familia: number; enlazada: number }[]): number[]` (sin repetir, sin la propia).
- `sugerencias<T extends { familia: number; modelo_id: number; cantidad: number }>(familias: number[], piezas: T[], enCarrito: Set<number>): T[]` — solo `cantidad > 0`, fuera las familias que ya tienen alguna medida en el carrito, en el orden de `familias`.
- `precioParaAgregar(listaUsd: number, pisoUsd: number | null, descuentoClientaPct: number | null, tasaBcv: number): { usd: number; bs: number }` — `usd = precioConTramo(lista, pct, piso)`, `bs` con `bsDesdeUsd`/la regla de céntimos de `dinero.ts`.

- [ ] Pruebas: `enlazadasDe(1, [{1,2},{1,3},{2,1}])` → [2,3]; `sugerencias` quita la familia ya puesta y la de cantidad 0; `precioParaAgregar(20, 15, 20, 100)` → {usd 16, bs 1600}; `(20, 18, 20, 100)` → {18, 1800}; `(20, null, null, 120,5)` → {20, 2410}.
- [ ] Fallan; implementar; pasan (`npm run pruebas`).

### Tarea 5: "Va con" en el formulario

**Archivos:** crear `src/componentes/VaCon.tsx`; `src/paginas/admin/FormularioModelo.tsx`; CSS en `base.css`.

**Consume:** `v_enlaces`, `v_catalogo_admin` (buscar por nombre: `familia, nombre, foto_thumb_path`, una por familia), `admin_enlaces_de`.

- [ ] Solo editando un producto guardado: lista de enlazados (miniatura, nombre, "Quitar"), buscador ("Busca la pieza que va con esta") que agrega; botón "Guardar lo que va con esta" con su propio aviso de guardado/error. Con el #78 sin correr (error de la vista), la sección no sale.
- [ ] `npm run build`; mirarlo como admin.

### Tarea 6: "¿Te interesan también estas?" en el Mostrador

**Archivos:** crear `src/componentes/TambienEstas.tsx`; `src/paginas/venta/Mostrador.tsx`; CSS.

**Consume:** `enlazadasDe`, `sugerencias`; `v_enlaces` (una vez al montar, todo: son pocas filas) y `v_venta_ubicacion` (columnas `COLUMNAS`, `ubicacion_id` actual, `familia in (...)`, `cantidad > 0`).

- [ ] Al agregar (en `alTocar`/`agregarPorId` y al elegir medida) se guarda la familia recién puesta; si tiene sugerencias, sale una franja sobre la barra del carrito: "¿Te interesan también estas?", hasta 4 piezas (foto, nombre, Bs y $ BCV del mismo tamaño), un toque agrega (con varias medidas abre `ElegirVariante`), ✕ la cierra; desaparece al ir al cobro. 56 px de toque, 18 px.
- [ ] Sin el #78 (error de `v_enlaces`), no sale nada y el Mostrador sigue igual.
- [ ] `npm run build`; mirarlo a 360 px.

### Tarea 7: Agregar y Cambiar en Pedidos

**Archivos:** crear `src/paginas/venta/EditarPieza.tsx`; `src/paginas/venta/Pedidos.tsx`; CSS.

**Consume:** `agregar_a_*`, `cambiar_en_*`, `precioParaAgregar`; `v_venta_ubicacion` (búsqueda de lo libre; en pedido una fila por modelo sumando ubicaciones, en venta por ubicación); `v_clientes.descuento_pct` del `cliente_id`. Tasa de la venta: `total_bs / total_bcv`; de un pedido, solo $ BCV.

- [ ] `EditarPieza({ modo: 'agregar' | 'cambiar', destino: { tipo: 'pedido'; id } | { tipo: 'venta'; id; tasaBcv }, quitar?: { modeloId; nombre; tiene }, clienteId, totalAntes, alCerrar, alTerminar })`: buscador, cantidad, "Entra a $16,00 BCV · Bs 1.600,00 a la tasa de la venta", total antes → después, motivo obligatorio, botón. El dinero que sobra al cambiar (admin) usa los mismos campos que `QuitarPieza` (devolver o a favor, método, monto): extraerlos a un componente común si se repiten.
- [ ] En `PedidoDeTienda` (donde hoy sale Quitar) y `VentaPorVerificar`: "Cambiar" junto a "Quitar" en cada línea (en venta, también con una sola pieza) y "Agregar una pieza" al pie. En crédito, `sePuedeQuitar` deja de pedir `esAdmin`.
- [ ] `CambiosDelPedido`/`CambiosDeLaVenta`: si `despues > antes`, "Agregó N"; si no, lo de hoy.
- [ ] `npm run build`; probarlo como vendedora y admin contra la base real después de correr el #78.

### Tarea 8: brazalete fuera del navegador

**Archivos:** `src/hooks/useCatalogos.ts` (fuera de `SEMILLA`), `src/paginas/Vitrina.tsx` (fuera de la etiqueta). `combinar.ts` se queda (lee nombres).

- [ ] `grep -ri brazalete src` solo deja `combinar.ts` y comentarios; `npm run build`.

### Tarea 9: cerrar

- [ ] CLAUDE.md: tabla `producto_enlaces`, vista `v_enlaces`, funciones nuevas, regla "Las piezas que van juntas" y "Editar un pedido o un crédito" (el precio, el apartado que no se suelta, el crédito abierto a la vendedora), brazalete; árbol de `src/` (`VaCon`, `TambienEstas`, `EditarPieza`, `lib/vanCon.ts`). INSTALACION.md fila 78 con "Debería dar". DESIGN.md si nacen componentes.
- [ ] `npm run pruebas`, `npm run build`; revisión simple del diff contra el diseño; commit (sin push hasta que el dueño corra el #78).
