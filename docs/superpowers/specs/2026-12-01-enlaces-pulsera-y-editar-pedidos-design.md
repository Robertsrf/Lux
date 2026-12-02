# Piezas que van juntas, brazalete → pulsera, y editar pedidos y créditos

Pedido del dueño del 01/12/2026. Un solo SQL (#78, `esquema-enlaces-y-editar.sql`)
y tres cambios de pantalla.

## Por qué

1. **Sets separados en sus piezas.** Hay juegos (collar + aretes + pulsera) que
   se cargan como productos aparte. La clienta pregunta por uno y no sabe que
   existen los otros. Al tocar una pieza en el Mostrador, la vendedora (o el
   dueño) debe ver "¿Te interesan también estas?" y enseñárselas: más piezas
   por venta.
2. **"Brazalete" y "pulsera" son lo mismo.** Dos categorías parten el catálogo
   en dos estantes, dos tipos de la landing y dos filas de la vitrina.
3. **Nos equivocamos al cargar un pedido o un crédito.** Cualquiera, vendedora
   o administrador, tiene que poder quitar una pieza, cambiarla por otra o
   agregar una, y que el total se recalcule con los precios del momento del
   pedido.

## Metas, no-metas, anti-metas

- Metas: enlazar productos desde su formulario; sugerirlos en el Mostrador;
  unir brazalete en pulsera para siempre; Agregar y Cambiar en Pedidos (pedidos
  sin entregar, ventas por verificar y créditos), de las dos caras.
- No-metas: enlaces en el catálogo en línea, la vitrina o el panel del
  revendedor (después, si sirve); editar ventas ya verificadas (eso es
  "Devolver"); editar los pedidos de revendedores; precio a mano en la pieza
  agregada.
- Anti-metas: que un cambio suelte un apartado; que la pieza nueva salga bajo
  su mínimo; que la vendedora vea un costo; que una pieza se apriete en un
  pedido sin estar libre; que la caja cuente dos veces.

## Enfoques (elegido: A)

- **A. Agregar y Cambiar como funciones nuevas junto al Quitar de siempre.**
  `agregar_a_pedido`, `agregar_a_venta`, y `cambiar_en_*` que agrega y después
  llama al `quitar_de_*` existente en la misma transacción. Reusa lo resuelto
  (códigos rotos, dinero a favor, historial). **Elegido por el dueño.**
- B. Un "Editar" que recibe la lista nueva completa y la base calcula la
  diferencia. Más flexible, pero rehace todo lo que Quitar ya resuelve.

## 1. Piezas enlazadas

- **Tabla `producto_enlaces (familia_a, familia_b, creado_por, creado_en)`**,
  por PRODUCTO (`coalesce(familia_id, id)`), nunca por medida;
  `check (familia_a < familia_b)`, clave primaria en las dos. Un enlace vale en
  los dos sentidos. Revocada a todos.
- **`admin_enlaces_de(familia, familias bigint[])`** (solo administrador):
  reemplaza la lista entera de enlaces de ese producto. Ignora el producto
  mismo y los que no existen.
- **`v_enlaces (familia, enlazada)`** (vendedora y admin, sin una sola columna
  de costo): una fila por sentido. El Mostrador cruza con lo que ya tiene de
  `v_venta_ubicacion`.
- **Formulario del producto** (solo editando uno ya guardado): sección "Va con"
  con un buscador de productos por nombre, la lista de los enlazados (foto
  pequeña, nombre, "Quitar") y se guarda con su propio botón o junto al
  guardar del producto (decisión del constructor; nunca se pierde lo marcado).
- **Mostrador:** al agregar una pieza al carrito, si su producto tiene enlaces
  con algo LIBRE, aparece "¿Te interesan también estas?" con esas piezas (foto,
  nombre, precio en Bs y $ BCV, del mismo tamaño), un toque las agrega (con
  varias medidas abre `ElegirVariante`, como siempre). No tapa el cobro ni
  frena el flujo: se cierra con un toque y desaparece al cobrar. Las que ya van
  en el carrito no se repiten. Densidad táctil (56 px, 18 px), contraste 4,5:1.

```
┌ Collar Luna dorado agregado ─────────────── ✕ ┐
│ ¿Te interesan también estas?                  │
│ [foto] Aretes Luna    Bs 820 · $20,00 BCV  [+]│
│ [foto] Pulsera Luna   Bs 615 · $15,00 BCV  [+]│
└───────────────────────────────────────────────┘
```

## 2. Brazalete → pulsera

- El #78: `update modelos set categoria = 'pulsera' where lower(btrim(categoria)) = 'brazalete'`.
- Un disparador `before insert or update of categoria on modelos` convierte
  'brazalete' en 'pulsera': no vuelve aunque alguien la escriba.
- Navegador: fuera de `SEMILLA` (`useCatalogos.ts`) y de las etiquetas de la
  Vitrina. `combinar.ts` puede seguir reconociendo "brazalete" en un NOMBRE.
- El constructor revisa `landing_secciones.datos` y `textos` por enlaces
  `?tipo=brazalete` y los pasa a pulsera en el mismo SQL.

## 3. Editar pedidos y créditos

**Qué se edita:** un pedido sin entregar (las fases que hoy acepta
`quitar_de_pedido`) y una venta por verificar, a crédito o no, que no salió de
un pedido ni de un apartado de revendedor (lo que hoy acepta
`quitar_de_venta`). Lo hacen las dos caras. Siempre con motivo, que queda en la
historia (`pedido_cambios`, `venta_cambios`; una pieza agregada es una fila con
`antes` 0, o lo que había, y `despues` mayor).

**El precio de lo que se queda no se toca:** está congelado. No se recalcula el
tramo de nadie.

**El precio de la pieza nueva:** su etiqueta de HOY en $ BCV, con el descuento
fijo de la clienta si el pedido o la venta tiene su ficha (`cliente_id`),
nunca bajo `piso_margen_de`. Sin tramo ni código. La cuenta es la de siempre:
`partes_de_linea(modelo, cantidad, null, descuento_de_clienta, null, 0, tasa)`.
- En un pedido se guarda en $ BCV (`reserva_items.precio_usd`,
  `precio_lista_usd`, `motivo_rebaja`).
- En una venta, en bolívares **a la tasa BCV de esa venta**
  (`round(precio × tasa_bcv_usada, 2)`), con el costo de hoy en su
  `costo_puesto_usd_snap`. `total_bs` y `total_usd` se recalculan como en
  `quitar_de_venta`.

**Funciones (de las dos caras, `es_personal()`, de definidor, candado por
pieza):**
- `agregar_a_pedido(reserva, modelo, cantidad, motivo)`: la pieza tiene que
  estar LIBRE sumando ubicaciones (`v_existencia_libre`), como `crear_reserva`.
- `agregar_a_venta(venta, modelo, ubicacion, cantidad, motivo)`: sale de esa
  ubicación, libre, y descuenta existencia como `registrar_venta`. El
  disparador `venta_items_dije` congela `es_dije`.
- `cambiar_en_pedido(reserva, quitar_modelo, quitar_cantidad, agregar_modelo,
  agregar_cantidad, motivo, devolver, metodo, monto)` y `cambiar_en_venta(...,
  ubicacion, ...)`: agregan primero (así se cambia hasta la única pieza) y
  después llaman al `quitar_de_*` de siempre, que decide el dinero que sobra.
- Devuelven lo mismo que `quitar_de_*` (total, `falta_bcv`, `dinero`,
  `codigo_roto`).

**Reglas que se conservan:**
- Si después del cambio lo pagado y comprobado pasa del total nuevo, decide el
  administrador (devolver por la caja o a favor), como en Quitar hoy.
- **El apartado no se suelta al editar** (decisión del dueño): cuando agregar
  sube el total de un pedido confirmado con `apartado_pct`, se baja ese % para
  que el mínimo en dinero quede igual
  (`apartado_pct := floor(pct × total_antes / total_nuevo, 2 decimales)`).
  Así `pedido_al_dia`, el tope de pedidos sin pagar y `apartadas_de` no cambian.
  El plazo tampoco. Lo que falta sube con la pieza nueva.
- **Crédito:** se abre a la vendedora quitar y cambiar (hoy el disparador
  `venta_credito_quitar` es solo del administrador): ahora deja a cualquier
  personal activo. Anular un crédito sigue siendo del administrador. Agregar o
  cambiar a algo más caro mira el tope de la clienta (`deuda_comprobada_de`)
  igual que `vender_a_credito`; si lo pasa, no se hace y se dice.
- Una venta para el inventario de un revendedor: agregar suma a su inventario
  sola (la regla `rv_inventario` lee las ventas); quitar conserva su regla de
  "solo si las tiene libres".
- La caja no cambia: cuenta abonos (venta por partes) o el total de la venta
  completa cuando se verifica.

**Pedidos (pantalla, las dos caras):** junto a "Quitar" de cada línea,
"Cambiar"; al pie de cada pedido o venta editable, "Agregar una pieza". Las dos
abren una hoja con buscador sobre lo libre (en una venta, la pieza por
ubicación, como el Mostrador), el precio que tendrá ("Entra a $20,00 BCV ·
Bs 820 a la tasa de la venta") y el total antes → después, con el motivo
obligatorio. Las mismas advertencias de Quitar (código que se rompe, dinero
que sobra).

```
Collar Luna · 1        Bs 820    [Cambiar] [Quitar]
Aretes Sol · 1         Bs 615    [Cambiar] [Quitar]
[ + Agregar una pieza ]
```

## Verificar

`verificar` gana: `v_enlaces` sin columnas de costo; `admin_enlaces_de`,
`agregar_*` y `cambiar_*` no ejecutables por `anon`; como vendedora,
`admin_enlaces_de` falla; `producto_enlaces` revocada. Prueba en PGlite del
#78: precio de la pieza agregada a la tasa de la venta, apartado que sigue
apartado, cambiar la única pieza, tope de crédito, brazalete convertido.

## Lo que queda al constructor

Dónde exactamente va el aviso del Mostrador; si "Va con" guarda aparte o con el
producto; los textos exactos; la forma de la hoja de Cambiar/Agregar. Actualizar
CLAUDE.md (tabla, vista, funciones, reglas, árbol), INSTALACION.md (#78) y
DESIGN.md si nace un componente.
