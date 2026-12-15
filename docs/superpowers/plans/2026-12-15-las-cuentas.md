# Las cuentas · plan de construcción

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una pantalla del administrador, "Las cuentas" (`/admin/cuentas`),
que reemplaza a Flujo y Caja: el resumen del período, el libro día por día,
mes a mes, lo que dejó cada pieza y lo reinvertido, con un Excel de varias
hojas.

**Architecture:** El SQL #80 da renglones ya contados (funciones de
definidor solo del administrador) sobre las reglas que ya existen:
`caja_flujo` gana sus ids, una función interna de lotes e inversiones la
comparten el libro y `flujo_negocio`, y una fórmula por línea de "te dejó"
la comparten meses y piezas. El navegador solo agrupa (`lib/cuentas.ts`,
puro y probado), dibuja y arma el `.xlsx` con `write-excel-file`, cargado
al tocar el botón.

**Tech Stack:** Postgres (Supabase), Vite + React 19 + TypeScript estricto,
CSS plano, recharts (ya está), `write-excel-file` (nueva, aprobada por el
dueño), `node --test`, PGlite.

**Spec:** `docs/superpowers/specs/2026-12-15-las-cuentas-design.md`
(maquetas: https://claude.ai/artifact/8WiyutzBRCSvDa2RjHY87Q)

## Global Constraints

- Todo en español, con la voz de PRODUCT.md. Nada de jerga en pantalla:
  "Te dejó" (no "contribución"), "Piezas que no aparecen" (no "sin
  rastro").
- Ninguna cifra inventada; lo que falta se dice ("Nada en este período").
- Solo el administrador: toda función nueva `admin_*` lleva `if not
  es_admin() then raise exception 'Solo un administrador...'`; las internas
  se revocan a `public, anon, authenticated`; las `admin_*` se revocan a
  `public, anon` y se otorgan a `authenticated`.
- El día y el mes, de Venezuela: `dia_ve()`, `hoy_ve()`; nunca
  `current_date` ni `fecha::date`.
- "Ganaste" = lo que dejaron las piezas − los gastos de la tienda pagados
  (Caja, sin `mercancia`, `retiro`, `devolucion` ni `empaque`).
- Reinvertido se enseña primero en $ Binance.
- Primero el SQL, después el navegador. Sin el #80 la pantalla dice "Falta
  instalar el SQL #80 (esquema-las-cuentas.sql)" (`PGRST202` o `42883`),
  como hace hoy el Flujo con el #76.
- No se cambia ninguna función que el navegador ya llame salvo
  `caja_flujo` (interna) y `flujo_negocio` (interna), y las dos devuelven
  lo mismo de antes (probado).
- Ficheros del repo en CRLF: editar con la herramienta de edición, nunca
  con `sed -i`.
- Todos los `useMemo` antes del primer `return`.
- Texto a 4,5:1 medido. Las barras se distinguen por claridad: mercancía
  `--oro-arena`, empaque `--salvia`, gastos de la tienda `--alerta`,
  ganancia `--verde-profundo`.
- Commits en la rama `las-cuentas`; sin push ni publicar sin permiso.

## Review Focus

1. **Período vacío o base recién instalada:** la pantalla dice "Nada en
   este período" en cada parte, ninguna cifra sale como NaN y el Excel
   baja con sus cabeceras.
2. **Venta por partes y a crédito:** el libro trae cada abono el día que
   llegó (nunca el total), y Cada pieza cuenta la venta el día que se hizo.
3. **Devolución (nota de crédito) y venta anulada:** la nota resta en Cada
   pieza y en "Te dejó" y no sale en el libro. La anulada no sale en
   ninguna parte.
4. **Una venta a las 22:30 de Venezuela** cae en su día y en su mes en las
   cuatro partes.
5. **Libro filtrado o muy largo:** con un filtro no hay saldo. "Desde el
   principio" pinta de a 200 renglones con "Ver más", y el Excel los lleva
   todos.

---

### Task 1: El libro en la base (#80, primera parte)

**Files:**
- Create: `esquema-las-cuentas.sql` (cabecera como la del #79: QUÉ HACE,
  DEBERÍA DAR, "Depende del 79", "Se puede correr varias veces")
- Test: `<scratchpad>/pg/prueba-80.mjs`. Se copia `pg/` (monta.mjs,
  node_modules, base78) de
  `C:/Users/WF/AppData/Local/Temp/claude/s/057482806112/scratchpad/pg`, se
  monta el #79 encima de `base78` y después el #80. Se siembra como en
  `prueba-79.mjs` (tasas, lote, modelos, `registrar_venta`, `abonar_venta`,
  `admin_anotar_caja`, `inversiones`).

**Interfaces:**
- Produces:
  - `caja_flujo(p_desde date, p_hasta date)`: mismas columnas y mismas
    filas de antes, con cuatro más al final, `momento timestamptz, venta_id
    bigint, abono_id bigint, caja_id bigint`. Se borra y se crea con los
    mismos permisos (revocada a todos).
  - `salidas_capital(p_desde date, p_hasta date)` (interna) → `(dia date,
    concepto text, lote_id bigint, inversion_id bigint, detalle text, bs
    numeric, binance numeric, bcv numeric)`, con `concepto` en
    `'mercancia' | 'exhibidores' | 'mobiliario'`. Da una fila por lote y
    concepto, y una por inversión activa, con la regla de día y tasas de
    hoy en `flujo_negocio`.
  - `flujo_negocio`: misma firma; `salio_lotes` y `salio_inv` suman de
    `salidas_capital`.
  - `libro_movimientos(p_desde date, p_hasta date)` (interna) → `(dia
    date, momento timestamptz, tipo text, categoria text, metodo text,
    signo int, bs numeric, binance numeric, bcv numeric, por_verificar
    boolean, venta_id bigint, reserva_id bigint, apartado_id bigint,
    lote_id bigint, caja_id bigint, inversion_id bigint, detalle text)`.
    `tipo` es uno de `venta, abono, gasto, retiro, aporte, devolucion,
    otro_ingreso, lote_mercancia, lote_exhibidores, inversion`. Los montos
    van siempre positivos y `signo` es +1 si entra y −1 si sale.
    `detalle`:
    - venta: sus piezas ("Anillo Luna ×1, Cadena cubana 45 cm ×2") y
      " · <clienta>";
    - abono: "Pedido LX-XXXXXX" (la referencia de `lib/enlaces.ts`: las
      seis primeras del token en mayúsculas; mírala antes) o "Venta #id";
    - gasto: su concepto;
    - lote: "<codigo> · mercancía $X + flete $Y Binance".
  - `admin_libro(p_desde date, p_hasta date)` → las columnas de
    `libro_movimientos`, ordenadas por `momento, tipo`. Con `p_desde`, el
    primer renglón es `tipo = 'saldo_anterior'`, con `signo` +1 o −1 y los
    montos de todo lo anterior a `p_desde`.

- [ ] **Step 1:** Montar la base de prueba y guardar la salida de
  `flujo_negocio()`, `flujo_negocio('<mes>','<hoy>')` y `caja_flujo(...)`
  sobre los datos sembrados, ANTES del #80.
- [ ] **Step 2:** Escribir en `prueba-80.mjs` las comprobaciones del libro
  y correrlas: fallan, porque no hay #80.
  - `flujo_negocio` da exactamente lo guardado en el Step 1;
  - `caja_flujo` da las mismas filas en sus nueve primeras columnas;
  - para tres períodos (todo, un mes, un día), `sum(bs|binance|bcv)` de
    `libro_movimientos` por `signo` es igual a `entro` y `salio` de
    `flujo_negocio`;
  - una venta por partes aparece como sus abonos, nunca como su total;
  - una venta de las 22:30 de Venezuela (02:30 UTC del día siguiente) cae
    en su `dia`;
  - un abono reportado sin verificar no sale, y una venta anulada tampoco;
  - `saldo_anterior` + la suma del período = la suma de "todo";
  - como vendedora y como `anon`, `admin_libro` falla con "Solo un
    administrador";
  - `libro_movimientos`, `salidas_capital` y `caja_flujo` no se pueden
    ejecutar con `authenticated`.
- [ ] **Step 3:** Escribir la primera parte de `esquema-las-cuentas.sql`.
  Antes de borrar `caja_flujo`, mirar en el repo quién la lee: `grep -n
  "caja_flujo(" *.sql`. Las que hacen `select *` hay que crearlas otra vez
  con sus columnas.
- [ ] **Step 4:** Correr `node pg/prueba-80.mjs`. Debe dar todas bien, 0
  mal.
- [ ] **Step 5:** Commit `#80: el libro de las cuentas (caja_flujo con sus
  ids, salidas_capital, admin_libro)`.

### Task 2: Meses, piezas y reinvertido en la base (#80, segunda parte)

**Files:**
- Modify: `esquema-las-cuentas.sql`
- Test: `<scratchpad>/pg/prueba-80.mjs`

**Interfaces:**
- Consumes: `libro_movimientos`, `salidas_capital` (Task 1).
- Produces:
  - `te_dejo_lineas(p_desde date, p_hasta date)` (interna) → `(venta_id
    bigint, item_id bigint, dia date, momento timestamptz, modelo_id
    bigint, familia bigint, cantidad int, es_dije boolean, motivo_rebaja
    text, cobrado_bs, cobrado_binance, cobrado_bcv, mercancia_bs,
    mercancia_binance, mercancia_bcv, empaque_bs, empaque_binance,
    empaque_bcv, te_dejo_bs, te_dejo_binance, te_dejo_bcv numeric)`. Cubre
    las ventas sin anular, con las notas de crédito incluidas (cantidad
    negativa) y las líneas en cero fuera.
    - cobrado = `precio_unitario_bs × cantidad`, a $ BCV con la
      `tasa_bcv_usada` de la venta y a $ Binance con su `tasa_venta_usada`;
    - mercancía = `costo_puesto_usd_snap × cantidad`, que está en $
      Binance;
    - empaque = `empaque_por_pieza_usd` (de `configuracion`, en $ BCV) ×
      cantidad, solo si no es dije;
    - te dejó = cobrado − mercancía − empaque;
    - `extra_bs` no entra: es la regla de `v_ventas_por_dia`.
  - `admin_cuentas_meses(p_desde date, p_hasta date)` → `(mes date,
    concepto text, bs numeric, binance numeric, bcv numeric)`, con
    `concepto` uno de: `entro, aportes, gastos_tienda, empaque_pagado,
    mercancia, inversiones, retiros, devoluciones, quedo, vendido,
    mercancia_vendida, empaque, te_dejo, gastos_ganancia, ganaste`.
    - `mercancia` = lotes + caja `mercancia`;
    - `inversiones` = exhibidores + mobiliario;
    - `gastos_tienda` = las salidas de caja sin `mercancia`, `retiro` ni
      `devolucion` (con el empaque);
    - `gastos_ganancia` = `gastos_tienda` − `empaque_pagado`;
    - `quedo` = entró − todo lo que salió;
    - `ganaste` = `te_dejo` − `gastos_ganancia`.
  - `admin_cuentas_piezas(p_desde date, p_hasta date)` → `(familia bigint,
    nombre text, categoria text, vendidas int, cobrado_bs, cobrado_binance,
    cobrado_bcv, mercancia_bs, mercancia_binance, mercancia_bcv,
    empaque_bs, empaque_binance, empaque_bcv, te_dejo_bs, te_dejo_binance,
    te_dejo_bcv numeric)`. El nombre es el del producto, sin la medida
    (mirar cómo lo hace `v_catalogo_admin`).
  - `admin_cuentas_lineas(p_desde date, p_hasta date, p_familia bigint
    default null)` → las columnas de `te_dejo_lineas` más `nombre text,
    variante text, cliente text`.
  - `admin_reinvertido()` → `(mes date, devolvieron_binance,
    devolvieron_bcv, lotes_binance, lotes_bcv numeric)`, todos los meses
    desde el primer lote o la primera venta, también los que están en
    cero.

- [ ] **Step 1:** Escribir las comprobaciones y ver que fallan:
  - en el mes en curso, `sum(te_dejo_bcv)` = `contribucion_mes_bcv` de
    `plan_ventas()`, a medio centavo;
  - por mes, `quedo` = la fila `dinero` de `flujo_negocio(<mes>)`;
  - `entro` y el total de las salidas = lo de `flujo_negocio`;
  - una nota de crédito resta en `te_dejo`;
  - un dije no lleva empaque;
  - una línea con 0 piezas no sale;
  - en $ Binance, desde el principio: Σ `lotes_binance` − Σ
    `devolvieron_binance` = `mercancia_costo` + `mercancia_en_camino` +
    `mercancia_sin_rastro` de `flujo_negocio()`;
  - el empaque anotado en caja suma en `gastos_tienda` y no en
    `gastos_ganancia`;
  - las cuatro `admin_*` rechazan a la vendedora y a `anon`; `te_dejo_lineas`
    no se ejecuta con `authenticated`.
- [ ] **Step 2:** Escribirlas en `esquema-las-cuentas.sql`. Al final del
  archivo va `notify pgrst, 'reload schema';`.
- [ ] **Step 3:** Correr `node pg/prueba-80.mjs` dos veces seguidas con el
  #80 montado dos veces, para probar que se puede correr varias veces.
  Las dos deben dar 0 mal.
- [ ] **Step 4:** Commit `#80: meses, piezas y reinvertido`.

### Task 3: Vigilar el #80 y escribirlo en los documentos

**Files:**
- Modify: `scripts/verificar.mjs` (sumar las nuevas a sus listas, con el
  patrón de `admin_sin_rastro_lotes`: rechaza a la vendedora, no se abre a
  `anon`), `INSTALACION.md` (fila 80, con "Debería dar" y las
  comprobaciones de PGlite), `CLAUDE.md` (las funciones en "Las funciones
  que escriben" o en una sección "Las cuentas", y el conteo de
  `verificar`).

- [ ] **Step 1:** Sumar las comprobaciones. Con `node --check
  scripts/verificar.mjs` no debe salir nada.
- [ ] **Step 2:** Escribir los documentos. "Debería dar": `select count(*)
  from admin_libro(null, null)` como administrador responde; como
  vendedora, "Solo un administrador"; y Σ `quedo` de
  `admin_cuentas_meses(null, null)` = `bcv` de la fila `dinero` de
  `admin_flujo()`.
- [ ] **Step 3:** Commit `#80: verificar y documentos`.

### Task 4: `lib/cuentas.ts`, lo puro

**Files:**
- Create: `src/lib/cuentas.ts`, `scripts/pruebas/cuentas.test.mjs`

**Interfaces:**
- Produces:
  - `type Moneda = 'bcv' | 'binance' | 'bs'`
  - `interface Movimiento` (las columnas de `admin_libro`; los numeric
    llegan como `number | string`)
  - `periodoDeRuta(params: URLSearchParams, hoy: string): { clave:
    'mes' | 'mes_pasado' | 'anio' | 'todo' | 'fechas'; desde: string |
    null; hasta: string | null }`. Usa `?periodo=` y `?desde=&hasta=`; una
    fecha mal escrita vuelve a 'mes'.
  - `librePorDias(movs: Movimiento[], moneda: Moneda, conSaldo: boolean):
    { dia: string; filas: (Movimiento & { saldo: number | null })[];
    entra: number; sale: number }[]`. El renglón `saldo_anterior` va
    aparte, como `venias: number | null`; el tipo de retorno es `{ venias,
    dias }`.
  - `filtrarLibro(movs, filtro: 'todo' | 'ventas' | 'abonos' | 'gastos' |
    'lotes' | 'inversiones' | 'dueno', metodo: string | null)`. `dueno` es
    retiro y aporte; `lotes` es mercancía y exhibidores; `gastos` es
    gasto, devolución y otro ingreso.
  - `porMes(filas: FilaMes[], moneda): Map<string, Record<Concepto,
    number>>`
  - `cascada(m: Record<Concepto, number>): { texto: string; valor: number;
    desde: number; tipo: 'entra' | 'sale' | 'total' }[]`. Va en el orden
    Entró, Gastos de la tienda, Mercancía nueva, Inversiones, Retiros,
    Devoluciones, = Quedó. Si un paso está en cero se queda, porque dice
    que no hubo.
  - `cadaCien(m): { mercancia: number; empaque: number; gastos: number;
    ganancia: number; faltaron: number }`. Son % de lo `vendido` que suman
    100. Si los gastos pasan `te_dejo`, `ganancia` es 0 y `faltaron` es la
    diferencia en dinero. Con `vendido` 0 todo es 0.
  - `reinvertidoPorMes(filas): { filas: { mes: string | null; devolvieron:
    number; lotes: number; quePaso: string }[]; total: { devolvieron:
    number; lotes: number } }`. Los meses anteriores al primero con
    `devolvieron > 0` se juntan en `mes: null` ("Antes de vender").
    `quePaso` dice "Quedaron $X para reponer" o "Pusiste $X de la ganancia
    o de tu bolsillo".
  - `faltaPagar(partidas: { partida: string; monto_bcv: number }[],
    anotado: Map<string, number>): string[]`, con la forma "En Costos el
    alquiler es $320,00 BCV y este mes no has anotado ninguno". Solo para
    alquiler, sueldos y servicios. Antes de escribirla, mirar las columnas
    de `v_gastos_desglose` en Reportes.

- [ ] **Step 1:** Escribir las pruebas con estos valores (de la maqueta):
  - cascada de {entro 2140, gastos_tienda 420, mercancia 600, inversiones
    0, retiros 360, devoluciones 0} → el último paso es `total` 760, y
    "Mercancía nueva" tiene `desde` 1120;
  - `cadaCien` de {vendido 2370, mercancia_vendida 1040 (empaque 0),
    gastos_ganancia 450, te_dejo 1330} → mercancía 43,88, gastos 18,99,
    ganancia 37,13 (a dos decimales) y faltaron 0;
  - con te_dejo 300 y gastos 450 → ganancia 0 y faltaron 150;
  - `reinvertidoPorMes` con agosto {0, 2400} y sep {610, 0} → la primera
    fila es `mes: null` con lotes 2400, y en sep `quePaso` es "Quedaron
    $610,00 para reponer";
  - el saldo de `librePorDias` acumula desde `venias` 342 → 360, 406, 416,
    391, y "El día" del 12/12 da entra 74, sale 25;
  - con `conSaldo` en false, todos los saldos son null;
  - `periodoDeRuta` con `desde=2026-13-01` → 'mes'.
- [ ] **Step 2:** Correr `npm run pruebas`. Debe FALLAR (no existe el
  módulo).
- [ ] **Step 3:** Escribir `src/lib/cuentas.ts`, con las sumas por
  `sumarCifras` de `lib/dinero.ts` y las cifras por `formatearBcv` y
  `formatearBinance`.
- [ ] **Step 4:** Correr `npm run pruebas`. Todo debe pasar.
- [ ] **Step 5:** Commit.

### Task 5: El Excel

**Files:**
- Modify: `package.json` (`"write-excel-file": "4.1.17"`, versión fija)
- Create: `src/lib/excelCuentas.ts`, `scripts/pruebas/excel-cuentas.test.mjs`

**Interfaces:**
- Consumes: `Movimiento`, `FilaMes` y los tipos de piezas y reinvertido de
  Task 4.
- Produces:
  - `hojasDeCuentas(d: DatosCuentas): { nombre: string; columnas: {
    titulo: string; tipo: 'texto' | 'numero' | 'fecha'; ancho: number }[];
    filas: (string | number | Date | null)[][] }[]`. Es puro. Las hojas, en
    orden: Resumen, Libro diario, Meses, Piezas, Reinvertido, Gastos por
    categoría. Cada columna de dinero lleva su moneda en el título ("Entra
    · $ BCV") y van las tres monedas.
  - `descargarCuentas(d: DatosCuentas, desde: string | null, hasta:
    string): Promise<void>`. Hace `import('write-excel-file/browser')`,
    convierte las hojas a su formato (cabecera en negrita, la primera fila
    fija) y baja `lux-cuentas-<desde|inicio>-a-<hasta>.xlsx`.
  - `interface DatosCuentas { libro: Movimiento[]; meses: FilaMes[];
    lineas: Linea[]; reinvertido: FilaReinv[]; resumen: { ... } }`

- [ ] **Step 1:** `npm install write-excel-file@4.1.17 --save-exact`.
  Revisar que su entrada `browser` no arrastre `archiver-node`: `npm run
  build` y buscar "archiver" en `dist/`. No debe aparecer.
- [ ] **Step 2:** Escribir las pruebas de `hojasDeCuentas` y verlas fallar:
  - sale una hoja por nombre, en el orden dicho;
  - el Libro diario tiene una fila por movimiento, con sus números como
    `number` (no texto) y su fecha como `Date`;
  - con datos vacíos, cada hoja trae solo sus columnas y ninguna fila.
- [ ] **Step 3:** Escribir `src/lib/excelCuentas.ts`.
- [ ] **Step 4:** Correr `npm run pruebas` (debe pasar) y `npm run build`
  (debe salir bien). Con `dist/index.html`, revisar que el trozo de
  write-excel-file no esté en los `modulepreload`.
- [ ] **Step 5:** Commit, y anotar la dependencia en ESTADO.md.

### Task 6: La pantalla: resumen y Día por día

**Files:**
- Create: `src/paginas/admin/Cuentas.tsx`,
  `src/paginas/admin/cuentas/Libro.tsx`,
  `src/paginas/admin/cuentas/CajaPiezas.tsx`, `src/estilos/cuentas.css`
  (importado desde `Cuentas.tsx`, todo bajo `.cuentas`)
- Modify: `src/paginas/admin/Caja.tsx`: se le saca a `CajaPiezas.tsx` el
  formulario de anotar (línea ~540), la anulación (~201) y la gaveta por
  forma de pago (`admin_caja_por_metodo`), sin cambiarlos.

**Interfaces:**
- Consumes: `lib/cuentas.ts` (Task 4), `descargarCuentas` (Task 5), las RPC
  `admin_libro`, `admin_cuentas_meses`, `admin_flujo`.
- Produces:
  - `Cuentas()`, exportada, que lee `?parte=dia|mes|pieza|reinv`
    (empieza en `dia`), `?periodo=` y `?moneda=`.
  - De `CajaPiezas.tsx`: `<AnotarCaja alGuardar={() => void} />`,
    `<AnularCaja id={number} alAnular={() => void} />` y `<Gaveta
    desde hasta />`.

- [ ] **Step 1:** Mover las tres piezas a `CajaPiezas.tsx` y que `Caja.tsx`
  las importe. `npm run build` debe salir bien. Commit.
- [ ] **Step 2:** Escribir `Cuentas.tsx`:
  - el encabezado ("Las cuentas" y su frase de la maqueta), el período y
    "Ver en";
  - "Descargar Excel", que pide `admin_cuentas_lineas` y
    `admin_reinvertido` en ese momento y llama a `descargarCuentas`;
  - la `Banda` con "Quedó en dinero" y sus cuatro cuadritos ("Te deben"
    sale de la fila `te_deben` de `admin_flujo()`);
  - el gráfico de recharts: barras por día de entró (arriba) y salió
    (abajo), y por mes si el período pasa de 62 días;
  - las pestañas. Sin el #80, un `Aviso` con el texto de Global
    Constraints.
- [ ] **Step 3:** Escribir `Libro.tsx`:
  - las fichas de filtro, la forma de pago y la tabla de la maqueta, con
    "Venías con" y "El día";
  - el saldo negativo con su línea "Salió más de lo que entró: falta
    anotar un aporte del dueño o una venta";
  - "Ver más" de a 200;
  - el renglón que se toca: una venta o un abono van a
    `/venta/pedidos` (o a la ficha de la clienta, según el enlace que ya
    exista: mirar `Pedidos.tsx`); un lote va a `/admin/lotes/:id`; un
    gasto abre `AnularCaja`;
  - "Anotar un gasto o un aporte" (`AnotarCaja`) y "Cuadrar la gaveta"
    plegado (`Gaveta`).
- [ ] **Step 4:** `npm run build` debe salir bien y `npm run pruebas`
  pasar. Commit.

### Task 7: Mes a mes, Cada pieza y Reinvertido

**Files:**
- Create: `src/paginas/admin/cuentas/Meses.tsx`, `Piezas.tsx`,
  `Reinvertido.tsx`
- Modify: `src/estilos/cuentas.css`

**Interfaces:**
- Consumes: `porMes`, `cascada`, `cadaCien`, `reinvertidoPorMes`,
  `faltaPagar` (Task 4); RPC `admin_cuentas_meses`, `admin_cuentas_piezas`,
  `admin_cuentas_lineas`, `admin_reinvertido`, `admin_flujo`,
  `admin_sin_rastro_lotes`, y `v_gastos_desglose` (para `faltaPagar`).

- [ ] **Step 1:** `Meses.tsx`:
  - la tabla con su total;
  - tocar una fila elige el mes de la cascada (empieza en el último);
  - "Dónde está el dinero de <mes>" y "De cada $100 que vendiste", con la
    leyenda escrita y `role="img"` con su `aria-label`; con `faltaron > 0`,
    "Faltaron $X para cubrir los gastos";
  - los avisos de `faltaPagar`, solo en el mes en curso.
- [ ] **Step 2:** `Piezas.tsx`:
  - buscar, tipo y orden (lo que más te dejó, las más vendidas, lo que
    menos te dejó, el % más bajo);
  - la tabla con la barra de tres partes y el %;
  - la frase de debajo: "Entre todas te dejaron $X. Con eso se pagan los
    gastos de la tienda ($Y pagados) y lo que sobra es la ganancia ($Z)",
    con la cifra de `admin_cuentas_meses`;
  - tocar una fila abre sus ventas (`admin_cuentas_lineas` con
    `p_familia`): fecha, cantidad, precio, motivo de la rebaja y lo que
    dejó.
- [ ] **Step 3:** `Reinvertido.tsx`:
  - la frase de arriba, con `mercancia_costo`, `mercancia_en_camino` y
    `mercancia_sin_rastro` de `admin_flujo()`;
  - la tabla por mes con "Qué pasó" y su total;
  - "Piezas que no aparecen, lote por lote", que se pasa del Flujo con su
    texto explicativo;
  - empieza en $ Binance aunque "Ver en" diga otra cosa, y se puede
    cambiar.
- [ ] **Step 4:** `npm run build` debe salir bien y `npm run pruebas`
  pasar. Commit.

### Task 8: Rutas, menú y despedir Flujo y Caja

**Files:**
- Modify: `src/App.tsx` (la ruta `/admin/cuentas`; `/admin/flujo` →
  `<Navigate to="/admin/cuentas?parte=mes" replace />` y `/admin/caja` →
  `?parte=dia`), `src/lib/menu.ts` (una entrada `{ a: '/admin/cuentas',
  texto: 'Las cuentas', icono: 'flujo', grupo: 'Dinero' }` en lugar de las
  dos), `scripts/pruebas/menu.test.mjs`, `src/paginas/admin/Inicio.tsx`
  (enlaza a `/admin/cuentas`)
- Delete: `src/paginas/admin/Flujo.tsx`, `src/paginas/admin/Caja.tsx`, y
  `lib/flujo.ts` con su prueba si ya nadie los importa (`grep -rn
  "lib/flujo"`). Quitar de `base.css` las clases `flujo__*` y `caja*` que
  ya no use nadie (`grep` antes de borrar cada bloque).
- Modify docs: `CLAUDE.md` (el árbol de `src/`, "Las cuentas" en las
  reglas, el menú), `DESIGN.md` si `cuentas.css` trae un componente nuevo.

- [ ] **Step 1:** Escribir la prueba del menú y verla fallar: tiene
  `/admin/cuentas` y ya no tiene `/admin/flujo` ni `/admin/caja`.
- [ ] **Step 2:** Hacer los cambios. `npm run pruebas` y `npm run build`
  deben salir bien.
- [ ] **Step 3:** Commit.

### Task 9: Mirarla y cerrar

- [ ] **Step 1:** En el banco de fotos de la fase 9
  (`.superpowers/sdd/2026-11-24-administrativo/banco/`, Vite con Supabase
  falso), sumar respuestas falsas para las RPC nuevas con las cifras de la
  maqueta. Fotografiar cada parte a 360 px y a 1280 px con
  `foto.mjs`:
  - nada se sale de lado más que las tablas en su caja;
  - el texto se lee;
  - las barras se distinguen.
- [ ] **Step 2:** Medir el contraste de lo nuevo: el texto sobre las
  barras y la letra secundaria. Todo a 4,5:1 o más.
- [ ] **Step 3:** Revisión simple propia del diff contra el diseño y el
  Review Focus, sin agente, como prefiere el dueño. Correr `npm run
  pruebas` y `npm run build`, que deben salir bien.
- [ ] **Step 4:** Commit. Actualizar la memoria (`las-cuentas-2026-12-15`)
  y decirle al dueño lo que falta de su lado: correr el #79 y el #80 en
  Supabase, `npm run verificar` y publicar (push a `main`), con su permiso.
