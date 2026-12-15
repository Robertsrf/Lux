# Las cuentas: todo el dinero en un sitio

Pedido del dueño del 15/12/2026: "las estadísticas, el flujo de caja, los
reportes... mucho de esto no se entiende. Me gustaría verlo línea por línea,
por día, completo de gastos: qué hay, qué no hay, de dónde sale el dinero,
cuánto se ha ganado de cada pieza, cuánto se ha reinvertido con los nuevos
envíos. Más visual, filtrable, y en Excel. Es difícil saber cuánto quedó de
cada mes y de cada día, en qué se ha gastado y reinvertido."

Maquetas aprobadas: https://claude.ai/artifact/8WiyutzBRCSvDa2RjHY87Q
(con cifras de ejemplo).

## Por qué

Hoy el dinero está repartido en cinco pantallas: Flujo, Caja, Reportes,
Costos e Inversiones. Cada una contesta su parte, pero ninguna responde las
preguntas sencillas: qué entró y qué salió cada día, cuánto quedó cada mes,
cuánto dejó cada pieza y cuánto de eso volvió a comprar mercancía. Para
entender un mes hay que saltar entre ellas, y cada una usa sus propias
palabras ("contribución", "sin rastro", "cubierto").

**Lo logramos si** el dueño abre una sola pantalla y, sin ayuda, puede decir
cuánto dinero quedó en noviembre y en qué se fue, qué pieza le deja más y si
el último lote se pagó con lo que devolvieron las ventas. También tiene que
poder llevarlo a Excel y seguir sacando cuentas allí.

## Decisiones del dueño (15/12/2026)

1. **Una sola pantalla nueva, "Las cuentas".** Flujo y Caja se funden en
   ella. Reportes se queda para lo de ventas (rebajas, grupos, modelos
   dormidos, ofertas) y Costos para fijar los precios.
2. **Reinvertido = lo que devolvieron las piezas contra lo que pagó en
   lotes.** Cada pieza vendida devuelve lo que costó: mercancía y flete.
   Eso se compara con lo gastado en lotes nuevos.
3. **El Excel es un solo archivo `.xlsx` con varias hojas.**
4. **Las cuentas las hace la base** con un SQL nuevo. La pantalla solo
   filtra, dibuja y arma el Excel.
5. **Las cuatro partes de las maquetas**: Día por día, Mes a mes, Cada
   pieza y Reinvertido. Tienen arriba el resumen del período.
6. **"Ganaste" resta los gastos que se pagaron**, los anotados en la Caja,
   y no los de Costos. Así los meses pasados salen bien aunque las cifras de
   Costos hayan cambiado.

## Qué es y qué no

**Es:**
- Una pantalla del administrador, `/admin/cuentas` ("Las cuentas" en el
  menú, grupo del dinero). Reemplaza en el menú a Flujo y a Caja.
- Un SQL nuevo, el **#80** (`esquema-las-cuentas.sql`), que va después del
  #79. No crea tablas: solo funciones de lectura. La única escritura
  sigue siendo la de siempre: anotar y anular en la Caja.
- Un botón **"Descargar Excel"**.

**No es:**
- No cambia cómo se registra el dinero: ventas, abonos, lotes, la Caja e
  Inversiones siguen igual.
- No toca Reportes ni Costos, salvo quitar de Reportes lo que pase a Las
  cuentas si quedara repetido (ver "Lo que queda al constructor").
- La vendedora no ve nada de esto. Todo es del administrador.
- No hay Excel hecho en un servidor ni un enlace compartido: el archivo se
  arma en el navegador del dueño.

**Lo que haría que fallara aunque funcione (anti-objetivos):**
- Que una cifra diga distinto que otra pantalla para lo mismo: lo que
  entró en Las cuentas tiene que ser lo de la Caja y lo de `caja_flujo`.
- Que aparezca un número inventado o de ejemplo. Lo que falta se dice ("no
  hay gastos anotados este mes") y no se rellena.
- Que la pantalla vuelva a hablar en jerga. Se dice "Te dejó" y no
  "contribución", y "Piezas que no aparecen" y no "sin rastro".
- Que la vendedora pueda leer un costo por alguna de estas funciones.

## Las cuatro partes

### Arriba: el resumen del período

- **Período:** Este mes · Mes pasado · Este año · Desde el principio ·
  Elegir fechas (desde–hasta). Va en la ruta (`?desde=&hasta=`), así
  "atrás" lo conserva.
- **La banda** (el `Banda` de siempre). La cifra grande es **"Quedó en
  dinero"** = entró − salió en el período. Debajo van cuatro cuadritos:
  Entró · Salió · Ganaste · Te deben.
- **El gráfico día por día:** lo que entró hacia arriba y lo que salió
  hacia abajo, un par de barras por día. En un período de más de 62 días
  va una barra por mes. Se hace con recharts, que ya está instalado.
- **"Ver en":** $ BCV · $ Binance · Bs. Cambia todas las cifras de la
  pantalla. Empieza en $ BCV y el Excel lleva las tres monedas.

### Día por día (el libro)

- Cada movimiento en su renglón: Día · Qué · Detalle · Forma de pago ·
  Entra · Sale · Saldo.
- **Qué** puede ser: Venta, Abono, Gasto (con su categoría de la Caja),
  Lote (mercancía con su flete, y aparte los exhibidores), Inversión,
  Retiro del dueño, Aporte del dueño, Devolución u Otro ingreso.
- **Detalle**:
  - de una venta, sus piezas ("Anillo Luna ×1") y la clienta si la tiene;
  - de un abono, a qué pedido o venta va y cuánto falta;
  - de un lote, su código y "mercancía $240 + flete $60 Binance";
  - de un gasto, su concepto.
- El primer renglón es **"Venías con"**: el saldo de todo lo anterior al
  período. Después de cada día va el renglón **"El día"** con lo que entró,
  lo que salió y la diferencia.
- **Un saldo negativo se enseña tal cual**, con una línea que lo explica:
  "Salió más de lo que entró: falta anotar un aporte del dueño o una
  venta". Pasa, por ejemplo, con los primeros lotes, pagados del bolsillo y
  nunca anotados.
- **Filtros:** Todo · Ventas · Abonos · Gastos · Lotes · Inversiones ·
  Retiros y aportes, más la forma de pago. Con un filtro puesto, el saldo
  no se enseña: solo tiene sentido con todo.
- Tocar un renglón abre lo suyo. Una venta o un abono abre su pedido o su
  venta en Pedidos o en la ficha de la clienta, según ya exista ese
  enlace. Un lote abre `/admin/lotes/:id`. Un gasto se puede **anular** con
  su motivo, como hoy en la Caja.
- **"Anotar un gasto o un aporte"**: el formulario de la Caja de hoy, con
  sus categorías (`CATEGORIAS_CAJA`), su moneda y su forma de pago. Se
  reutiliza su componente, no se reescribe.
- **"Cuadrar la gaveta"**: por forma de pago y en su moneda, lo que hoy da
  la Caja con `admin_caja_por_metodo`. Va plegado bajo el libro.
- Se cargan de a 200 renglones, con "Ver más". El Excel los lleva todos.

### Mes a mes

- **La tabla:** Mes · Entró · Gastos de la tienda · Mercancía (lotes) ·
  Inversiones · Retiros · Quedó · Ganaste, con el total abajo. Los aportes
  del dueño suman en Entró y se dicen aparte en su renglón del Excel.
- **"Dónde está el dinero de <mes>"**: una cascada que empieza en Entró,
  resta cada salida (gastos de la tienda, mercancía nueva, inversiones,
  retiros) y termina en "= Quedó en dinero". Se elige el mes tocando su
  fila; empieza en el último.
- **"De cada $100 que vendiste"**: una barra con cuatro partes. Mercancía y
  flete · Empaque · Gastos de la tienda pagados · Ganancia. Si los gastos
  pasan lo que dejaron las piezas, la ganancia no se dibuja y la barra dice
  "faltaron $X".
- **Si falta pagar algo**: en el mes en curso se compara lo anotado contra
  las partidas de Costos (`gastos_fijos_partidas`). Si una partida de
  Costos no tiene nada anotado, sale el aviso "En Costos el alquiler es
  $320 y este mes no has anotado ninguno". Es un aviso, nunca una cifra
  que se suma.

### Cada pieza

- **Una fila por producto** (agrupado por familia, como todo el sistema):
  Pieza · Vendidas · Cobrado · Mercancía + flete · Empaque · **Te dejó** ·
  "De cada $100", que es una barra de tres partes con el % de lo que dejó.
- **Te dejó** = lo cobrado − la mercancía y el flete (el costo congelado al
  vender, pasado a $ BCV con las tasas de esa venta) − el empaque. Es la
  misma cuenta de `plan_ventas`. Las notas de crédito restan y un dije no
  lleva empaque.
- Debajo de la tabla: "Entre todas te dejaron $X. Con eso se pagan los
  gastos de la tienda ($Y pagados) y lo que sobra es la ganancia ($Z)".
  Así la tabla de piezas y "Ganaste" cuadran a la vista.
- **Filtros:** buscar por nombre, tipo (categoría) y orden (lo que más te
  dejó, las más vendidas, lo que menos te dejó, el % más bajo).
- Tocar una pieza abre cada venta suya: fecha, cantidad, precio, motivo de
  la rebaja si la hubo y lo que dejó.

**Cambio frente a la maqueta (decisión del constructor):** la maqueta
repartía "su parte de la tienda" pieza por pieza. Esa parte sale de la meta
de piezas: sumada, no da los gastos de verdad, y CLAUDE.md ya prohíbe
enseñarla como ganancia. Por eso la pieza dice lo que dejó, y los gastos de
la tienda se restan una sola vez, en el mes.

### Reinvertido (en $ Binance)

- Va en **$ Binance** porque así se paga la mercancía y así no la distorsiona
  la brecha. "Ver en" también lo deja ver en $ BCV.
- **Arriba, en una frase:** "Pagaste $4.650 en mercancía. Las piezas que
  vendiste devolvieron $3.270 de eso. Los $1.380 que faltan están hoy en la
  tienda ($1.210, a lo que costaron), en camino ($0) y en piezas que no
  aparecen ($170)".
- **La tabla por mes:** Mes · Las ventas devolvieron · Pagaste en lotes ·
  Qué pasó ("Quedaron $X para reponer" o "Pusiste $X de la ganancia o de tu
  bolsillo"). El primer renglón es "Antes de vender": los lotes anteriores
  a la primera venta.
- **Devolvieron** = la suma de `costo_puesto_usd_snap × cantidad` de lo
  vendido en el mes, sin anuladas y con las notas de crédito en negativo.
- **Pagaste en lotes** = mercancía + su flete de cada lote, con la misma
  regla y la misma fecha que usa `flujo_negocio` (la más temprana entre la
  llegada y cuándo se cargó). Los exhibidores no cuentan: van a Inversiones.
- **"Piezas que no aparecen, lote por lote"**: la tabla que hoy abre el
  Flujo (`admin_sin_rastro_lotes`), dentro de esta parte.

## La base: el #80 `esquema-las-cuentas.sql`

Todas las funciones son de definidor y llevan `if not es_admin() then
raise`. Las de adentro, que no tienen guardián, quedan revocadas a todos.
Las que usa la pantalla se abren solo a `authenticated` y se cierran a
`anon`. El día es el de Venezuela (`dia_ve`, `hoy_ve`).

1. **`libro_movimientos(desde, hasta)`**, interna y revocada: una fila por
   movimiento, con fecha, momento, tipo, categoría, método, signo, bs,
   binance, bcv, `por_verificar` y un detalle que se puede leer (ids para
   enlazar: venta, reserva, lote, caja; textos: piezas, clienta, código).
   Lo que entra sale de **`caja_flujo`**, que la llama y no la copia, y se
   le suma el detalle. Lo que sale por lotes e inversiones usa la regla de
   `flujo_negocio`.
   - **Prueba obligatoria (PGlite):** para cualquier período, sus sumas
     por grupo son iguales a las filas `salio`/`entro` de `flujo_negocio`.
   - **Decisión del constructor:** si `flujo_negocio` se puede reescribir
     para que sume el libro y las pruebas dan lo mismo, se reescribe. Así
     queda una sola regla. Si no da lo mismo, se queda con la prueba de
     igualdad.
2. **`admin_libro(desde, hasta)`**: el libro con el renglón "Venías con".
   Los totales por día los saca la pantalla, porque son sumas de lo que ya
   tiene.
3. **`admin_cuentas_meses(desde, hasta)`**: por mes, entró, gastos de la
   tienda, mercancía, inversiones, retiros, aportes, quedó, lo que
   dejaron las piezas (con empaque aparte) y ganaste.
   - **Gastos de la tienda** = salidas de la Caja menos `mercancia`,
     `retiro` y `devolucion`, y menos `empaque`: el empaque ya se resta
     pieza por pieza, y si se restara también aquí contaría dos veces. Lo
     que se anota como empaque en la Caja sale en el libro como dinero que
     se fue, pero no resta otra vez en la ganancia.
   - **Ganaste** = lo que dejaron las piezas − los gastos de la tienda.
4. **`admin_cuentas_piezas(desde, hasta)`**: por producto (familia),
   vendidas (sin dijes, como toda cuenta de piezas), cobrado, mercancía,
   empaque y lo que dejó. Con `p_familia`, cada venta suya.
   - **Prueba obligatoria:** en el mes en curso, la suma de lo que dejaron
     es la `contribucion_mes_bcv` de `plan_ventas`.
   - "Te dejó" es una sola fórmula por línea, una función interna que
     llaman esta y `admin_cuentas_meses`. Si `plan_ventas` se puede pasar a
     ella sin cambiar su resultado (probado), se pasa.
5. **`admin_reinvertido()`**: por mes, lo que devolvieron las ventas, lo que
   se pagó en lotes, y "antes de vender". Lo que hay hoy (en la tienda, en
   camino y sin rastro) sale de las filas `queda` de `flujo_negocio`.
   - **Prueba obligatoria:** lotes − devolvieron = en la tienda + en camino
     + sin rastro (en $ Binance, desde el principio). Si no cuadra, se
     busca el porqué antes de publicar (piezas sin lote, ajustes de
     conteo, el inventario del revendedor) y se escribe en este documento.
6. `verificar` gana las comprobaciones de siempre: cada función nueva
   rechaza a la vendedora y a `anon`, ninguna se abre a `anon`, y las
   internas siguen revocadas.

**Lo que no se toca:** `caja_flujo`, `admin_caja_*`, `admin_anotar_caja` y
`admin_anular_caja` siguen como están. Inicio sigue leyendo `admin_flujo`.

## La pantalla

- `src/paginas/admin/Cuentas.tsx` es la ruta y el resumen. Cada parte va en
  `src/paginas/admin/cuentas/` (`Libro`, `Meses`, `Piezas`, `Reinvertido`),
  la lógica pura en `src/lib/cuentas.ts` (agrupar por día, la cascada, las
  partes de la barra, el período) y sus pruebas en `npm run pruebas`.
- Estilo Estuche, dentro de `.armazon`, con densidad de administrador.
  Texto a 4,5:1 medido. En las barras y en la cascada, los colores se
  distinguen también por claridad (oro arena, salvia y verde profundo,
  como en la maqueta).
- En el teléfono las tablas se deslizan de lado dentro de su caja, y los
  filtros y el período se acomodan en varias líneas.
- **Rutas viejas:** `/admin/flujo` y `/admin/caja` llevan a
  `/admin/cuentas`, a la parte que les corresponde (Mes a mes y Día por
  día). Los archivos `Flujo.tsx` y `Caja.tsx` se borran una vez movido lo
  que se reutiliza (el formulario de anotar, la anulación y la gaveta).
  Inicio, que enlaza al Flujo, pasa a enlazar a Las cuentas.
- **Todos los `useMemo` antes del primer `return`** (error 310).

## El Excel

- **"Descargar Excel"** baja `lux-cuentas-<desde>-a-<hasta>.xlsx` con el
  período elegido, sin los filtros de la pantalla: en Excel se filtra
  allí.
- **Hojas:** Resumen · Libro diario · Meses · Piezas (una fila por cada
  pieza vendida: fecha, venta, pieza, tipo, cantidad, cobrado, mercancía,
  empaque, te dejó) · Reinvertido · Gastos por categoría.
- Las cifras van como números y no como texto, y las fechas como fechas.
  Cada columna dice su moneda en la cabecera ("Entra · $ BCV"), lleva las
  tres monedas, cabecera fija y anchos legibles.
- **Librería:** hace falta una que escriba `.xlsx`. La candidata es
  `write-excel-file`: es pequeña y su licencia es MIT, pero falta
  comprobarlo al instalar. Se carga solo al tocar el botón (`import()`),
  así no pesa en ninguna otra pantalla, y se fija la versión. **Instalarla
  necesita el permiso del dueño** (va en la aprobación de este diseño). Si
  no sirve, se descarta `xlsx` de npm, que está abandonada y tiene avisos
  de seguridad, y se usa la que se elija con el dueño.

## Lo que queda al constructor

- Los nombres exactos de las columnas de cada función, dentro de lo dicho.
- Si Reportes repite algo que ya esté en Las cuentas ("El mes" con lo
  cubierto), se deja o se cambia por un enlace. Se pregunta antes de
  quitar.
- La primera vez, la cascada elige el mes con más movimiento o el último.
  Se elige el último.
- Cómo se ve "Ver más" y el detalle de una pieza: con las piezas comunes
  (`Piezas`, `Ayuda`, `Vacio`).

## Cómo se comprueba

- PGlite, con la instalación entera más el #80: las tres pruebas
  obligatorias de arriba, más el día de Venezuela (una venta de las 22:30
  cae en su día), las notas de crédito, una venta por partes (cuenta sus
  abonos y no su total), un abono reportado sin verificar (no entra) y lo
  anulado (no sale).
- `npm run pruebas` (lib/cuentas.ts), `npm run build` y `npm run
  verificar`.
- Mirarla en el banco de fotos de la fase 9 (Vite con Supabase falso) a
  360 px y en escritorio.
- Que el dueño la abra con su sesión y compare un mes contra lo que él sabe
  que pasó.
