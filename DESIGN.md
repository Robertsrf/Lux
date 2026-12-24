---
name: Lux by Emory
description: El estuche de la joya. Sistema de inventario y venta de una joyería, con la pieza como protagonista y la interfaz callada alrededor.
colors:
  verde-profundo: "#1F4045"
  oro-arena: "#D0AE8A"
  crema: "#EDE5D3"
  salvia: "#7F9492"
  tinta: "#14292C"
  blanco: "#FFFFFF"
  papel: "#F4EFE4"
  panel: "#FAF6EE"
  panel-hondo: "#EFE8DA"
  linea: "#E0D8C7"
  linea-suave: "#EDE7DA"
  verde-suave: "#F0F4F3"
  salvia-texto: "#506664"
  oro-texto: "#835D35"
  alerta-texto: "#875C2D"
  exito: "#4A6B52"
  alerta: "#A8763E"
  error: "#8C3A32"
typography:
  display:
    fontFamily: "Fraunces, Bagind, Georgia, serif"
    fontSize: "56px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Fraunces, Bagind, Georgia, serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Fraunces, Bagind, Georgia, serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  price:
    fontFamily: "Fraunces, Bagind, Georgia, serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "tnum"
  body:
    fontFamily: "Jost, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  body-mostrador:
    fontFamily: "Jost, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.55
  prose:
    fontFamily: "EB Garamond, Georgia, serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Jost, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.12em"
  label-small:
    fontFamily: "Jost, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.12em"
  label-print:
    fontFamily: "Jost, system-ui, sans-serif"
    fontSize: "10px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.12em"
rounded:
  xs: "6px"
  base: "12px"
  md: "16px"
  lg: "22px"
  pill: "999px"
spacing:
  e-1: "4px"
  e-2: "8px"
  e-3: "12px"
  e-4: "16px"
  e-5: "24px"
  e-6: "32px"
  e-7: "48px"
  e-8: "64px"
components:
  button-primary:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.crema}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "42px"
  button-primary-hover:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.crema}"
  button-secondary:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.verde-profundo}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "42px"
  button-secondary-hover:
    backgroundColor: "{colors.verde-suave}"
    textColor: "{colors.tinta}"
  button-confirm:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.crema}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 32px"
    height: "42px"
  button-danger:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.error}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "42px"
  button-mostrador:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.crema}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "56px"
  input:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.base}"
    padding: "0 16px"
    height: "42px"
  card:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.verde-profundo}"
    rounded: "{rounded.lg}"
    padding: "24px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.verde-profundo}"
    rounded: "{rounded.md}"
    padding: "16px"
  chip:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.verde-profundo}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "3px 12px"
  chip-alerta:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.alerta-texto}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "3px 12px"
  table-header:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.crema}"
    typography: "{typography.label}"
    padding: "12px 16px"
  nav-item-active:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.crema}"
    rounded: "{rounded.base}"
    padding: "0 12px"
    height: "40px"
  cart-bar:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.crema}"
    rounded: "{rounded.pill}"
    padding: "12px 12px 12px 24px"
---

# Design System: Lux by Emory

Este archivo refleja lo que hay en `src/estilos/tokens.css` y `base.css`, que son
la fuente. Si un valor cambia allí, cambia aquí en el mismo commit. El porqué de
cada regla, con las medidas que la justifican, vive en
`.claude/skills/lux-ui/SKILL.md`; este archivo dice qué es, aquel dice por qué.

## Overview

**Creative North Star: "El estuche"**

La joya es la protagonista y la interfaz es el estuche que la sostiene: cálido,
redondeado, callado. La referencia es Rolex, autoridad silenciosa: el lujo se
demuestra, no se grita. Mucho aire, poco ruido, un solo elemento protagonista por
pantalla. Nada de degradados, sombras dramáticas, emojis ni animación de relleno.

Hay dos caras con densidades opuestas y se diseñan distinto. El **mostrador** es
táctil, grande, de una mano, en un Android de gama baja bajo luz fuerte de tienda:
objetivos de 56 px, texto de 18 px, lo crítico abajo al alcance del pulgar. La
**administración** es densa y tabular en escritorio, pero desde septiembre de 2026
también funciona entera desde el teléfono: donde una tabla no cabe se enseña
menos, no lo mismo reacomodado. La única superficie con alma de pieza de marca es
el catálogo PDF; la vitrina del televisor es su hermana a pantalla completa.

**Key Characteristics:**
- Cuatro colores de marca y nada más; el oro se gasta con avaricia (≤ 5 % de una pantalla).
- Tres familias con roles fijos: Fraunces para títulos y precios, EB Garamond para prosa, Jost para toda la interfaz.
- Formas redondeadas en una sola escala; todos los botones son píldoras.
- Elevación teñida de verde, nunca gris; profundidad por capas de superficie, no por bordes duros.
- Contraste medido, no estimado: todo texto a 4,5:1 o más.

## Colors

Cuatro colores de marca en proporción 60 % crema · 25 % verde profundo · 10 % salvia
· 5 % oro, más los apagados de sistema que la paleta no cubre.

### Primary
- **Verde profundo** (`verde-profundo`): el ancla. Barra lateral, cabeceras de tabla, botón primario, barra del carrito, fondo a sangre de la vitrina y de la portada del catálogo. Es también el color del texto de cuerpo sobre crema.

### Secondary
- **Oro arena** (`oro-arena`): el acento precioso. Solo luce sobre verde profundo: barra de la sección activa, borde de confirmación, precio en la vitrina, regla ornamental con el monograma. Sobre claro da 2,08 en blanco y 1,66 en crema: prohibido como texto ahí.
- **Oro de texto** (`oro-texto`): el mismo tono (31°) y saturación (43 %) a 36 % de luminosidad. Es el único oro permitido sobre fondo claro, 4,68 sobre crema y 5,86 sobre blanco. Material de la ficha del catálogo impreso.

### Tertiary
- **Salvia** (`salvia`): apoyo. Bordes de control al pasar por encima, barra de desplazamiento, líneas. Da 2,56 sobre crema: **no es un color de texto**.
- **Salvia de texto** (`salvia-texto`): la misma familia oscurecida hasta 4,89 sobre crema y 6,13 sobre blanco. Es `--texto-secundario`: etiquetas de campo, pistas, SKU, existencia, metadatos.

### Neutral
- **Tinta** (`tinta`): texto de máximo contraste. Títulos, precios, nombre de la pieza, hover del botón primario.
- **Crema** (`crema`): el papel de marca. Texto sobre verde profundo, portada, fondo de la foto en la vitrina.
- **Papel** (`papel`): fondo de toda la aplicación. Ligeramente más claro que la crema para que las tarjetas blancas no deslumbren.
- **Blanco** (`blanco`): `--superficie`. Tarjetas, campos, tablas, fichas del PDF.
- **Panel** (`panel`) y **Panel hondo** (`panel-hondo`): bloques de resumen dentro de una tarjeta y fondo de campos deshabilitados. Se distinguen por fondo, nunca por borde.
- **Línea** (`linea`) y **Línea suave** (`linea-suave`): bordes de control y de tarjeta. Línea da 3,20 sobre blanco, que es lo que un borde necesita para verse.
- **Verde suave** (`verde-suave`): hover de fila de tabla y de botón secundario.

### System states
Apagados, nunca saturados. Ningún otro color existe; si hace falta uno nuevo, no hace falta.
- **Éxito** (`exito`): venta registrada, cuadre correcto.
- **Alerta** (`alerta`) para fondos y bordes; **Alerta de texto** (`alerta-texto`, 4,65 sobre crema) para leer: existencia baja, descuadre menor.
- **Error** (`error`): descuadre, validación fallida, margen negativo.

### Named Rules
**La regla del oro.** El oro solo se lee sobre verde profundo. Sobre claro, `oro-texto` o nada. Si el oro ocupa más del 5 % de una pantalla, quítale oro a algo.

**La regla del color medido.** Un color de marca no es automáticamente un color de texto. Antes de usarlo para leer se mide contra el fondo real; salvia, alerta y oro tienen su variante de texto por eso.

**Su catálogo, fuera de este sistema (fase 6, 23/11/2026).** El catálogo de un revendedor (`src/paginas/revendedor/catalogo/`) y el pedido de su clienta tienen su propio sistema, por decisión del dueño: tres plantillas (Editorial, Tienda, Lookbook), color libre de principal y fondo, cinco letras de títulos y tres formas de esquina, todo en variables `--rvc-*` que pone `tema.ts`. Lo que NO cambia es el contraste: `tema.ts` deriva cada color de texto para que se lea a 4,5:1 con cualquier color guardado. Lux sale solo en el pie y en la ficha de cada pieza («Joyería hipoalergénica Lux by Emory · acero 316L, titanio y baño de oro 18K · certificada SGS»). Desde la fase 7 su PANEL también se viste con su tema (ver "El panel del revendedor"); las seis paletas de abajo son los temas listos y el de quien no tiene uno.

**La regla de la paleta del revendedor.** Hasta la fase 7 la única excepción a "ningún otro color"; hoy su catálogo y su panel van con su tema (color libre medido). Las seis paletas (`lux`, `noche`, `vino`, `grafito`, `ciruela`, `oliva`, en `estilos/revendedor.css`), cada una con los mismos papeles que la de Lux y cada par de texto medido a 4,5:1; el peor de cada una va anotado en la cabecera del archivo. No hay selector de color libre. Debajo de su nombre siempre dice "Joyas Lux by Emory".

**La regla de las dos monedas.** En este negocio hay dos dólares y valen distinto. Todo "$" en pantalla dice cuál es: "$20,00 BCV" (el de la etiqueta) o "$14,50 Binance" (el que se compra afuera). En una tabla la moneda va en la cabecera ("Costo · $ Binance") y la celda lleva la cifra sola. Un "$" pelado es un defecto.

## Typography

**Display Font:** Fraunces (sustituto de Bagind, la fuente de marca; Georgia de reserva)
**Body Font:** Jost (system-ui de reserva)
**Prose Font:** EB Garamond (Georgia de reserva)

**Character:** serif de alto contraste para lo que tiene que sentirse de joyería, sans
geométrica y silenciosa para todo el trabajo. Un panel de administración es casi todo
etiquetas y cifras: aplicarle la serif lo envejece, así que EB Garamond se reserva
para prosa de verdad.

Escala cerrada: 12 · 14 · 16 · 20 · 28 · 40 · 56 px. No se inventan tamaños
intermedios. Se cargan solo los pesos usados (Fraunces 600, EB Garamond 400/500,
Jost 400/500) con `font-display: swap`.

### Hierarchy
- **Display** (600, 56 px, 1.0): nombre y precio en la vitrina; wordmark de la portada. En televisores de más de 1600 px sube con `clamp(56px, 4.4vw, 92px)`.
- **Headline** (600, 28 px, 1.2, −0,015 em): `h1` de cada pantalla; total del carrito y del cobro.
- **Title** (600, 20 px / 16 px, 1.2): `h2` de tarjeta y `h3` de sección; precio en la tarjeta de modelo.
- **Price** (600, tabular): cualquier cifra de dinero va en display serif con `tabular-nums`. Es lo que hace que una cifra se sienta de joyería y no de ferretería.
- **Body** (400, 15 px escritorio / 18 px mostrador, 1.55): Jost. Formularios, tablas, avisos, controles.
- **Prose** (400, 16 px, 1.45, máx. 68 ch): EB Garamond. Nombre de la pieza, descripciones, estados vacíos, frases de marca, catálogo impreso.
- **Label** (500, 12 px, 1.3, 0,12 em, MAYÚSCULAS): etiquetas de campo, cabeceras de tabla, botones, píldoras, categoría, existencia.
- **Label pequeña** (500, 11 px): botones pequeños, píldoras de estado, existencia en la tarjeta de modelo. Es el único paso por debajo de la escala, y existe porque a 12 px esas piezas obligaban a partir la palabra en dos líneas.
- **Label de impresión** (500, 10 px): SKU, material, existencia y ubicación en la ficha del catálogo PDF, donde caben tres por fila. Solo en `impresion.css`.

### Named Rules
**La regla del precio.** Todo precio va en display serif. Sin excepción, ni en una celda de tabla.

**La regla de la sans.** Jost es la fuente de trabajo de la interfaz. La serif de lectura nunca va en una etiqueta, un botón o un dato.

## Layout

Escritorio: armazón de dos columnas, barra lateral fija de 244 px en verde profundo y
contenido con `max-width: 1180px` y relleno de 32 px (`e-6`). Las páginas de
formulario usan `.pagina--angosta` a 700 px. Rejillas fluidas con
`repeat(auto-fit, minmax(280px, 1fr))` para paneles y `minmax(160px, 1fr)` para
cifras de tablero.

Ritmo de espaciado en ocho pasos (4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 px). Entre
tarjetas, 16 px en escritorio y 20 px en el mostrador (`--hueco-campos`). Las
etiquetas de campo viven en una caja de 34 px anclada abajo, así dos campos vecinos
nunca quedan a distinta altura aunque una etiqueta ocupe dos líneas.

Por debajo de 900 px la barra lateral desaparece y **la navegación vive abajo**:
barra fija de cuatro columnas (tres secciones diarias y un botón "Más" que abre una
hoja con todas), 52 px de objetivo táctil, cabe en 320 px. El contenido reserva su
sitio con `padding-bottom` y la barra del carrito flota por encima de la navegación,
no sobre sus botones. Puntos de quiebre reales: 900 (navegación y vitrina), 720,
560 (rejilla del PDF a una columna), 380.

Mostrador: cuadrícula de tarjetas `repeat(auto-fill, minmax(158px, 1fr))`, texto base
de 18 px, controles de 56 px, acciones principales abajo. Inventario en teléfono:
fichas de siete datos en vez de tabla de trece columnas. Filtros plegados en
`<details>` con el número de filtros activos en el título; abiertos en escritorio.
Paginación arriba y abajo cuando la lista es larga.

Catálogo PDF: `@page { margin: 14mm }`, portada a sangre en verde profundo, fichas en
rejilla de tres columnas con `break-inside: avoid`, una franja de frase de marca cada
nueve fichas. Vitrina: rejilla de dos columnas foto/ficha a pantalla completa, una
pieza por pantalla; en angosto la ficha baja debajo de la foto.

## Elevation & Depth

Híbrido de capas y sombra suave. La profundidad sale primero de tres superficies
cálidas de atrás hacia adelante: papel (fondo), superficie blanca (tarjetas, campos)
y panel (bloques de resumen dentro de una tarjeta). Un panel no lleva borde propio:
se distingue por su fondo.

Las sombras existen en tres pasos y **siempre teñidas del verde de marca**, nunca
grises ni dramáticas. Sobre fondo verde (vitrina) la sombra se tiñe aún más oscura
del propio verde para no ensuciar.

### Shadow Vocabulary
- **Reposo** (`--sombra-1`: `0 1px 2px rgba(31,64,69,.05), 0 2px 8px rgba(31,64,69,.04)`): tarjetas, campos, botones en reposo.
- **Hover** (`--sombra-2`: `0 2px 4px rgba(31,64,69,.06), 0 8px 24px rgba(31,64,69,.07)`): botón al pasar por encima.
- **Flotante** (`--sombra-3`: `0 4px 8px rgba(31,64,69,.08), 0 16px 40px rgba(31,64,69,.10)`): barra del carrito y tarjeta de modelo levantada.
- **Foco** (`--anillo-foco`: `0 0 0 3px rgba(31,64,69,.18)`): campos con foco. **Foco oro** (`--anillo-oro`: `0 0 0 3px rgba(208,174,138,.40)`): hover del botón de confirmación.

Movimiento: una sola curva de salida `cubic-bezier(0.22, 1, 0.36, 1)` en dos
duraciones, 150 ms (`--rapido`) para color y borde, 240 ms (`--medio`) para sombra y
desplazamiento. Una tarjeta tocable sube 3 px al pasar y vuelve al presionar; un
botón sube 1 px. Con `prefers-reduced-motion` se cae el `transform` y se conserva la
respuesta de color a 120 ms: quien pide menos movimiento no pide quedarse sin saber
si el sistema lo leyó.

### Named Rules
**La regla de la sombra verde.** Ninguna sombra gris. Toda elevación lleva el verde profundo en su rgba.

**La regla de la tarjeta única.** Tarjeta dentro de tarjeta está prohibido. Dentro de una tarjeta, un panel de fondo; nunca otro borde.

## Shapes

La marca es redondeada y cálida: el estuche, no la caja. Una sola escala, sin valores
intermedios: 6 px (anillos de foco, detalles), 12 px (campos, contadores, píldoras
pequeñas, elementos de navegación), 16 px (paneles, monograma, avisos, teclado del
PIN), 22 px (tarjetas, tablas, estados vacíos, fotos de la vitrina) y píldora para
todos los botones, etiquetas y filtros. Bordes de 1 px en línea suave para tarjetas y
en línea para controles; el único borde de 2 px es el de confirmación en oro.

Ornamento de la casa: dos líneas finas horizontales flanqueando el monograma "L". Se
reutiliza como divisor en la vitrina, la portada y las franjas del catálogo. El
wordmark LUX no se deforma, rota, sombrea ni se pone sobre fondos cargados.

## Components

### Buttons
Píldoras con respuesta al tacto. Jost 12 px, mayúsculas, tracking 0,12 em, 42 px de alto en escritorio y 56 px en el mostrador (36 px la variante pequeña, a 11 px).
- **Shape:** píldora (999 px).
- **Primary:** verde profundo con texto crema y sombra de reposo; al pasar, tinta, sube 1 px y gana la sombra de hover; al presionar vuelve.
- **Secondary:** blanco con borde línea y texto verde; al pasar, fondo verde suave y borde salvia.
- **Confirm:** el primario con borde de oro de 2 px y relleno más ancho (32 px). El oro es borde de confirmación, nunca relleno.
- **Danger:** blanco con texto y borde en error al 35 %; al pasar se rellena de error con texto crema.
- **Sobre verde** (barra lateral, vitrina, carrito): el secundario pasa a crema al 12 % con borde crema al 26 %; el primario del carrito es oro con texto tinta, y al pasar se vuelve crema.
- **Disabled:** opacidad 0,42 y sin sombra.

### Inputs / Fields
- **Style:** blanco, borde línea de 1 px, radio 12 px, 42 px de alto (56 en mostrador), Jost 16 px en tinta. Etiqueta arriba en label anclada abajo de una caja de 34 px.
- **Hover:** borde salvia.
- **Focus:** borde verde profundo y anillo de foco de 3 px.
- **Error:** borde error, anillo de error al 18 %, mensaje en error de 12 px justo debajo del campo, junto a él. Disabled: fondo panel hondo y texto secundario.
- **Select:** flecha propia dibujada con dos degradados en salvia de texto; **file:** fondo panel, borde discontinuo y botón interno vestido como el secundario.

### Cards / Containers
- **Corner Style:** 22 px.
- **Background:** blanco sobre papel, borde línea suave de 1 px.
- **Shadow Strategy:** reposo; una tarjeta tocable sube a flotante al pasar.
- **Internal Padding:** 24 px.
- **Panel** (dentro de tarjeta): fondo panel, radio 16 px, relleno 16 px, título en label secundario. Sin borde.

### Chips
- **Style:** `.etiqueta`, píldora con borde de 1 px en `currentColor`, 11 px en mayúsculas.
- **State:** alerta, éxito y error tiñen texto y fondo al 8 % del color de estado. **Próximamente / En camino** (`.etiqueta--proxima`) va en oro de texto sobre oro arena al 8 %: 5,58 sobre blanco, 4,95 sobre papel, 4,52 sobre crema. No es una alerta, es una promesa, y por eso no usa el color de alerta. Los filtros de categoría son botones secundarios pequeños que se envuelven en dos líneas, nunca se deslizan a escondidas.
- **Para quién** (`.para-quien`, catálogo en línea): tres partes iguales a todo el ancho (hasta 520 px) dentro de una píldora blanca con borde salvia (3,20:1), 48 px de alto, Jost 14 px en mayúsculas; la elegida en verde profundo con texto crema. Bajo 360 px se aprieta el espaciado para que "Caballero" quepa en 320. En el Inventario es una lista desplegable pequeña (`.selector-para`, 40 px) bajo el nombre de cada producto.
- **Las píldoras de elegir** (`.selector-ubicacion`, 46 px, verde profundo la elegida): en el teléfono las de las ubicaciones del mostrador y del conteo se cambian por una lista desplegable. Las de los momentos de la Guía llevan `.selector-ubicacion--fija`, que no se oculta nunca y reparte el ancho (tres por renglón a 390 px): no tienen lista, y sin el modificador la Guía se quedaba fija en "Recibir" en el teléfono.

### Tables
Cabecera pegajosa en verde profundo con texto crema en label, esquinas superiores a 22 px. **Dentro del armazón con sesión, desde la fase 9 (Estuche), la cabecera es clara**: fondo panel, Jost 12 px medio en mayúsculas `--salvia-texto` (4,5:1 medido) y una línea suave debajo; la envoltura sin borde, solo la sombra. El verde queda para la Banda y las barras: un protagonista por pantalla. Las páginas públicas de Lux salen de este sistema desde la fase 10 (ver abajo). Cuerpo Jost 14 px; fila resaltada en verde suave al pasar, sin filas alternas. Cifras a la derecha con `tabular-nums`, negativas en error, positivas en tinta. Primera columna anclada para que las acciones no se vayan al desplazar. Envoltura con borde línea suave, sombra de reposo y barra de desplazamiento visible en salvia. En el teléfono la tabla no se reacomoda: se cambia por fichas.

**Un producto con medidas, en el Inventario.** Una fila por producto: el SKU de la primera medida con "y 2 más" debajo, el nombre y, debajo del nombre, una píldora `.boton-medidas` (Jost 12 px medio, fondo verde suave, borde línea, 32 px de alto; 40 en la ficha del teléfono) con un galón que gira al abrir: "3 medidas: 16 cm · 18 cm · 20 cm". Abrir va ahí y no entre los botones anclados, que con "Ocultar medidas" ensanchaban la columna fija a media pantalla. Cada cifra va de la medida más baja a la más alta ("$5,30 – $6,80"); grupo y lote dicen el suyo o "varios"; la existencia es la suma, con dónde están, lo apartado y, en alerta de texto, "Una medida sin piezas" (cerrada, la suma la escondía). Las acciones del producto son Editar (abre el formulario con todas sus medidas) y Mover (con elegir la medida). Abiertas, las medidas van debajo sobre verde suave, con el nombre de la medida en Jost 14 px seminegrita tras un filete salvia de 2 px; cada una con Mover y Retirar, sin Editar. La columna del nombre mide al menos 15rem y el lote no se parte. En el teléfono, la ficha del producto dice "desde" el precio más bajo (el rango entero se salía) y sus medidas se abren dentro, cada una en un recuadro verde suave con su foto de 56 px, su precio en las tres monedas, su mínimo, su margen y su existencia.

### Miniatura que se toca
`MiniaturaTocable`: la foto pequeña de una pieza como botón, con cursor de lupa, que crece un 6 % al pasar y abre el visor. Va donde hay que asegurarse de QUÉ pieza es: el Inventario, el conteo, las piezas de un pedido y las compras de la ficha de la clienta. Sin foto, el cuadro vacío de siempre, que no se toca. Si se toca la foto de una medida, el visor abre en esa medida.

### Navigation
- **Escritorio:** barra lateral de 244 px en verde profundo. Cada sección con icono y nombre, Jost 14 px medium, crema al 72 %; al pasar, fondo crema al 10 %. **Desde la fase 9 (Estuche) la activa es una píldora crema con letra e icono verde** (9,4:1), y el menú del administrador va **por grupos** (`lib/menu.ts`): Inicio solo arriba, y Vender, Dinero, Mercancía, Gente, En línea y Sistema, cada título en Jost 12 px medio, mayúsculas, oro (5,38:1 sobre el verde). Sin grupos (la vendedora, el revendedor), un solo bloque como antes.
- **Teléfono (≤ 900 px):** barra abajo en verde profundo que **flota a 12 px de los bordes, redondeada a 22 px y con la sombra de lo flotante** (80 px de alto; el contenido reserva 92). Cuatro columnas de 52 px con icono y nombre corto en Jost 12 px. La activa en oro sobre `--verde-hondo` (el verde llevado hacia la tinta: el oro da 6,70; sobre crema al 10 % daba 4,13). Las tres secciones son las diarias, no las primeras de la lista (las del administrador: Inicio, Mostrador y Pedidos desde la fase 9); "Más" abre una hoja verde desde abajo con todas, por los mismos grupos y en dos columnas, y devuelve el foco al cerrar.
- **Iconos:** SVG propios de trazo 1,5 y `viewBox` 24, color heredado, siempre con texto y `aria-hidden`. Nunca emojis.

### Avisos
Borde completo y fondo teñido, sin franja lateral de color. Radio 16 px, Jost 14 px con título en label. Éxito, alerta y error tiñen borde al 38 % y fondo al 6–8 % de su color; el texto va en la variante legible.

### Tarjeta de modelo (mostrador)
La tarjeta táctil de la cuadrícula de venta, y la del catálogo público. Foto cuadrada arriba sobre panel hondo; debajo nombre en EB Garamond 16 px, **dos precios del mismo tamaño**, bolívares y $ BCV, uno sobre otro en Fraunces 20 px tabular, existencia en label de 11 px (alerta si ≤ 2; con existencia cero no aparece) y un contador en píldora verde. Sube 3 px y pasa a sombra flotante al pasar, borde salvia; vuelve al presionar.

**En el mostrador lleva dos líneas más, que el catálogo público no lleva.** Debajo de los dos precios, el **tercer precio**: lo que se cobra si pagan en dólares, "$14,50 Binance", en Fraunces 16 px salvia de texto (5,9:1 sobre blanco). Un paso más chico porque es para ella, no lo primero que lee la clienta; en serif porque es un precio. Y el **mínimo**: "Mínimo Bs 1.215,00" en Jost 12 px oro de texto (5,86:1), o "Precio fijo" si la pieza no admite rebaja.

**Con variantes es una sola tarjeta.** Bajo el nombre, las medidas en Jost 14 px secundario ("45 cm · 60 cm"); si los precios difieren, la tarjeta enseña el más bajo con "desde" en label encima. Tocarla abre la hoja de elegir variante en vez de agregar. **La lista va en corto y en dos renglones como mucho** (22/10/2026): enteras si caben, y si no las primeras y cuántas más ("Azul · Negra · Roja y 2 más", "A DORADO y 51 más"). Las 52 letras de un dije, enteras, hacían una tarjeta de 1.316 px, y la de al lado, estirada a la misma fila, quedaba chiquita en medio del blanco. Ahora mide 407, como su vecina.

**Es un `<article>` con botones hermanos** (14/10/2026). Antes la tarjeta era un botón con la lupa y "Mover" dentro, que HTML no permite y que un lector de pantalla no sabe leer. Ahora el botón principal (`.tarjeta-modelo__principal`) ocupa foto y datos, y las acciones son botones aparte, con la misma ropa. Agotada o sin tasa, la tarjeta entera va al 45 % (`.tarjeta-modelo--agotada`).

**Desde la fase 10 (24/11/2026), el catálogo público de Lux, su landing, la página de cada pieza y el pedido viven FUERA de este sistema**, en el estilo A · Editorial cálido (`src/estilos/publico.css` y `landing.css`, todo bajo `.pub`): de Lux solo conservan la paleta y las tres letras. Su tarjeta, su barra y su pedido se describen ahí y en `CLAUDE.md` ("Lo público, en el estilo A"), no en este documento. Lo que sigue vale para el mostrador y el catálogo del revendedor.

**En el catálogo de cada revendedor, tocar la pieza abre su detalle** (el visor), y debajo de los datos va un botón "Agregar" a todo el ancho, píldora secundaria de 44 px; con la pieza ya en el pedido se vuelve un contador `− 1 +` de botones de 44 px, y con variantes dice "Elegir" (o "Llevas 2 · elegir") y abre la hoja. Los botones de una fila quedan alineados abajo aunque los nombres midan distinto. En el mostrador un toque sigue agregando, porque ahí manda la velocidad.

### Hoja para elegir variante
Sube desde abajo, al alcance del pulgar, sobre un fondo de tinta al 58 %. Clara (papel), no verde: lo que se elige son piezas con su precio y se leen igual que en la cuadrícula. Nombre del producto en Fraunces 20 px, una línea de ayuda y el botón de cerrar de 48 px. Cada opción es una fila táctil de 64 px como mínimo: la medida en Fraunces 20 px y debajo lo que queda y el mínimo en Jost 14 px; a la derecha los precios apilados, bolívares y $ BCV del mismo tamaño y Binance un paso abajo. Si ya lleva de esa, un contador verde en la esquina. Un toque agrega y cierra. En escritorio es la misma hoja, centrada, de 520 px.

**Por qué una hoja y no fichas en la tarjeta.** Un blanco de 56 px por medida no cabe tres veces en una tarjeta de 160 px sin volverla una lista. Dos toques, abrir y elegir, es lo mínimo cuando hay que decidir algo.

**Con más de ocho opciones del mismo precio, fichas y no filas** (`.ficha-variante`). Las 52 letras de un dije en filas de 64 px eran una hoja de 3.700 px; en fichas, 1.240. El precio se dice una vez arriba (Fraunces 20 px los dos, con el mínimo debajo en el mostrador), o sobre cada grupo si cada uno tiene el suyo; cada ficha, blanca, de 64 px de alto y 68 de ancho como mínimo (cuatro por fila a 360 px, tres a 320, seis en escritorio), lleva la opción en Fraunces 20 px y "Quedan 3" en Jost 12 px secundario, en minúsculas porque en mayúsculas no cabe. Si las opciones son un cuadro de dos ejes (letra × color), van partidas bajo "DORADO" y "PLATEADO" (label secundario, h3) con una letra por ficha; el lector de pantalla oye la opción entera y el precio. Una ficha que ya no se puede elegir no se vuelve transparente (dejaba "Quedan 3" a 2,03:1): pierde el relleno y la sombra y su borde pasa a punteado, con la letra en salvia de texto.

### Visor de la pieza
A pantalla completa sobre tinta al 88 %. Foto hasta 60 vh; debajo categoría en oro, nombre en EB Garamond 20 px, SKU, las variantes como píldoras de 44 px (56 en el mostrador; la elegida en crema con texto verde; si son un cuadro de letra × color, partidas bajo su color en label oro, una letra por píldora redonda, con 44 px libres a cada lado para que las flechas no tapen ninguna: de 1.344 px a 769), bolívares y $ BCV en Fraunces 28 px crema, Binance en 16 px donde se enseña, lo que queda, materiales y un botón de agregar en **oro relleno con texto verde** (5,38:1): sobre el fondo oscuro del visor el oro es relleno legítimo, igual que en la barra del carrito.

**Se pasa de pieza sin salir**: flechas del teclado en la computadora, deslizar el dedo a un lado en el teléfono, y en los dos **botones de flecha siempre visibles** de 48 px a media altura, en tinta al 62 % para leerse encima de la foto. El gesto sin botón es invisible, y quien no puede deslizar se queda sin camino. La pieza nueva entra 32 px desde el lado hacia el que se pasó, en 200 ms; con movimiento reducido solo aparece. Debajo, "3 de 40" en label. Deslizar solo vive dentro del visor: en la cuadrícula, deslizar de lado sigue siendo mover la página.

### Barra del carrito
Píldora flotante en verde profundo con sombra flotante, fija abajo por encima de la navegación. Piezas en label crema al 72 %, total en Fraunces 28 px, tramo alcanzado en oro y lo que falta en crema al 66 %. Botón de cobrar en oro con texto tinta.

En el teléfono (≤ 560 px) lleva el radio de las tarjetas (22 px) y no el de píldora: con el resumen en dos renglones, el radio 999 se comía las esquinas del texto. En las páginas sin navegación abajo (el catálogo público y el de un revendedor) va pegada al fondo, sin el hueco de 76 px, y por debajo de 420 px "Vaciar" sale de la barra y vive en "Tu pedido". La página que la tiene reserva su alto (`.pagina--con-barra`), para que la barra no tape lo último de la cuadrícula. La cifra y su unidad nunca se separan de renglón ("Bs 12.290,60", "5 %"): los formateadores usan un espacio que no se parte.

La misma barra sirve al **conteo**: "12 de 40 contadas", la ubicación en Fraunces y el botón "Revisar" en oro.

### ¿Te interesan también estas? (mostrador)
Al poner una pieza que forma juego con otras ("Va con", en su formulario), flota justo encima de la barra del carrito y con su ancho una tarjeta clara (superficie, borde `--linea`, radio 22 px, sombra flotante): el título en label Jost 14 px secundario y hasta cuatro productos libres en esa ubicación, cada uno una fila táctil de 56 px en panel con la miniatura, el nombre en EB Garamond 16 px y los precios en Fraunces 16 px, Bs encima de $ BCV, del mismo tamaño ("desde" si sus medidas cuestan distinto). Un toque agrega; con medidas, abre la hoja. Se cierra con ✕, no sale en el cobro y entra subiendo 8 px (sin movimiento con `prefers-reduced-motion`). Clara y no verde: no compite con la barra.

### Va con (formulario del producto)
Tarjeta propia debajo del formulario, con su botón "Guardar lo que va con esta" y "Sin guardar" mientras no se guarde: las piezas enlazadas en filas de panel (miniatura, nombre, quitar) y un buscador por nombre o código que ofrece "Va con esta". No sale sin el #78.

### Ficha del perfume (formulario del producto)
Solo con la categoría "perfume" (#79), tarjeta propia encima de "Va con" y con su botón "Guardar la ficha". Primero "Pegar desde Fragrantica": un cuadro de texto y "Leer lo pegado"; lo leído se revisa antes de guardar. Acordes en filas de panel con su color en un círculo de 44 px que se toca para cambiarlo, "Subir", "Bajar" y quitar; notas por nivel (Salida, Corazón, Fondo, Notas) con su foto redonda de 44 px o su inicial, "Poner foto" (se sube y se guarda en el acto: la biblioteca es de todos los perfumes), el nivel en un select y quitar. Lo nuevo dice "· nuevo" / "· nueva" y lo que no tiene foto "· sin foto", en Jost 14 px secundario. Perfil con dos selects y casillas de 44 px. Nunca un costo.

### Cómo huele (página de la pieza, estilo A)
Bajo los datos de la pieza, tras una línea suave: "Cómo huele" en Fraunces 300 (h3 del estilo A), la descripción en EB Garamond 18 px, y etiquetas en mayúsculas Jost 13 px salvia con 0,12 em. Los acordes son barras píldora de 32 px del color de cada uno, de 100 % la primera a 40 % la última; el nombre va dentro en Jost 500, en blanco o verde profundo según mida 4,5:1, y fuera de la barra si ninguno mide. Las notas, círculos de 72 px en una rejilla que se parte (mínimo 84 px por nota) con el nombre debajo; sin foto, la inicial en Fraunces sobre el color del primer acorde (o sobre papel con un aro de ese color si no mide). El perfil en una rejilla de datos con icono de trazo 1,5 en oro texto. En un perfume no sale el texto de materiales de las joyas.

### Imagen para vender (perfume)
Un JPG dibujado en el navegador, en 1440 × 2560 (estado) o 1080 × 1350 (publicación), centrado sobre papel: el wordmark verde (o, la del revendedor, su logo en círculo, su nombre en Fraunces 300 y "Lux by Emory" pequeño en salvia), el frasco entero con esquinas suaves, el nombre en Fraunces 300, "ACORDES PRINCIPALES" y "NOTAS DE …" en Jost 500 oro texto con 0,16 em, las barras como en la página y las notas en círculos centrados en filas parejas, y el perfil en una línea salvia. Sin precio ni contacto. Si no cabe, cede en orden: la foto, los acordes (hasta 3), el tamaño de las notas, más notas por fila, y solo al final notas desde la última.

### Descargar foto
"Descargar foto" baja la foto guardada (1800 px) como JPG; en un perfume con ficha suman "Imagen para estado" e "Imagen para publicación". Botón secundario, en el visor de la administración y del Mostrador, en el formulario junto a la foto y en Precios del revendedor (pequeño). Nunca en el catálogo público.

### Agregar y cambiar en Pedidos
"Cambiar" va junto a "Quitar" en cada pieza y abre el mismo panel de Quitar con un buscador arriba ("La pieza que entra"): filas blancas de 56 px con el nombre, cuántas quedan libres y el precio en Fraunces; elegida, dice "Entra a $20,00 BCV · Bs 2.000,00 a la tasa de la venta". El botón de cambiar es primario, no de peligro. "Agregar una pieza" va al pie de cada pedido o venta editable, en su propio panel con el mismo buscador, cuántas, el motivo y el total antes → después.

### Vitrina (televisor)
**El estuche que se abre** (15/10/2026). La vitrina es la única superficie del sistema con movimiento de exhibición, pedido por el dueño para que capte la mirada desde la puerta. Es un guion de escenas (nueve tipos desde el 27/10/2026) que se repite hasta que salen todas las piezas, y cada escena entra a su manera. Lo que la rige, de lo que se probó en pantallas de tienda: una idea por escena, pocas palabras y grandes, la pieza como protagonista, movimiento que se ve de reojo y una sola llamada a hacer algo, dicha paso a paso (el riel del QR):
- **Pieza estelar.** La foto dentro de un arco de vitrina, 3:4, con medio círculo arriba; el arco de oro se dibuja por fuera, en dos líneas. Entra con un telón que se abre desde el centro (`clip-path`, 1,1 s). La foto se acerca un 8 % durante toda la escena y un destello de luz la cruza una vez. Alterna de lado: una vez la foto a la izquierda, la siguiente a la derecha.
- **Para quién** (17/11/2026). La línea de la categoría de la pieza estelar dice también para quién es: "Collar · Caballero", "Próximamente · Dama"; lo unisex, "Dama y caballero". Los controles llevan "Todas · Dama · Caballero" (botones secundarios pequeños, como los segundos), recordado por televisor: una pantalla puede quedarse con lo de caballero. Con un filtro y nada que enseñar, la pantalla vacía ofrece "Enseñar todas": sin escenas no hay controles.
- **Arma tu conjunto** (antes "Para combinar", rehecha el 27/10/2026). Un conjunto de verdad, de `armarConjunto` (`lib/combinar.ts`): una pieza para cada parte del cuerpo (cuello, orejas, muñeca, mano), del mismo tono si el nombre lo dice, en tres arcos que suben una tras otra. Encima de cada una, dónde se lleva ("Para el cuello") en label oro; debajo, su nombre y sus dos precios. Al pie, tras una línea de oro al 45 %, "Las 3" en label crema y lo que cuesta todo junto en Fraunces oro, bolívares y $ BCV del mismo cuerpo: la suma de las etiquetas, sin prometer descuento.
- **Colección.** El nombre de la categoría en Fraunces enorme ("Anillos") arriba, a todo el ancho (al lado, en la mitad, "Collares" no cabía), "N para elegir en la vitrina" y cuatro baldosas en fila que se revelan de abajo arriba. Entra con un barrido de izquierda a derecha.
- **Para regalar** (27/10/2026). La composición de la colección con las piezas del cuarto más barato del catálogo (de 4 a 12 productos, rotando de a cuatro) y "Desde Bs 7.985,70 · $9,00 BCV", la menor de las cuatro. Sale si hay al menos ocho productos. Entra con el barrido.
- **De cerca.** La foto ampliada (de 1,3 a 1,55), paseándose despacio, junto al texto largo de materiales en EB Garamond grande.
- **Frase.** Las frases de marca, palabra por palabra, entre cuatro esquinas de filigrana que se dibujan.
- **Qué joya va con tu escote.** Un busto de exhibición dibujado a línea crema, con la tapa del cuello, sobre un arco más hondo. Se dibuja en tres tiempos: el cuerpo, el borde de la prenda y, al final, en oro, el collar que le va. Al lado, el escote en Fraunces, el consejo en una frase y hasta tres piezas reales. **Un escote es una pregunta de collar** (27/10/2026, `lib/escotes.ts`): salen primero los collares del largo que le va (por la medida, la nota "Largo: 45 cm" o la forma: gargantilla, en Y, largo), y cada pieza dice por qué está, en label oro encima con dos renglones reservados para que queden alineadas: "Le va este collar", "O este" y, de complemento, unos aretes con "Y para completar". Si no hay collar que le vaya, salen aretes en su lugar con "Estos aretes combinan" (y "O estos") y el consejo de aretes de ese escote, y el dibujo no pinta la cadena. Antes salían tres aretes en esos escotes: llegaban antes que los collares por el orden alfabético. Son seis escotes: en V, redondo, alto, barco, corazón y camisero.
- **Así de fácil** (27/10/2026). Cómo se compra, para quien entra por primera vez: "Comprar en Lux" en label oro, "Así de fácil" en Fraunces y tres pasos uno debajo del otro, cada uno con su número en un círculo oro relleno con el verde encima (5,38:1), el paso en EB Garamond del tamaño del titular y una línea más chica debajo: elige la que te guste, pídesela a la vendedora, o pídela desde tu teléfono con el código de la derecha (sin el QR: llévatela hoy, o te la enviamos).
- **Un brillo de gema** en la pieza estelar: cuando el destello termina de cruzar la foto, dos estrellas de cuatro puntas en oro se encienden y se apagan una vez en el borde del arco. Con movimiento reducido no salen.

"Últimas piezas" se pensó como escena y no entró: 93 de 128 productos tienen una sola pieza (27/10/2026). Una escena que dice "queda una" de casi todo no avisa de nada.

Las filigranas (divisor con volutas y rombo, esquinas, arco) son SVG de línea oro con `pathLength="1"` que se dibujan solas. El movimiento es lento y sin rebote: curva fuerte de entrada y salida para lo que se desplaza, y la de salida de la casa para lo que entra. Solo `transform`, `opacity`, `clip-path` y el trazo, para que el navegador de un televisor no se trabe. La escena que se va se funde debajo mientras entra la nueva. Con movimiento reducido, todo se funde y las líneas salen ya dibujadas.

Lo de siempre sigue: verde profundo a sangre. Categoría en label oro, nombre en EB Garamond crema, **dos precios del mismo tamaño**, bolívares y $ BCV, los dos en Fraunces oro, materiales en prosa separados por línea de oro al 45 %. Cada cuatro piezas, una frase de marca centrada en EB Garamond. Clave de ubicación ("V1 · BG") en la esquina superior derecha, Jost crema al 66 % (4,86:1): para la vendedora, no para la clienta. Controles que se esconden a los 4 s y barra de progreso de 3 px en oro.

Un producto con variantes es una sola pantalla: si cuestan lo mismo, las medidas en corto en la línea de nota y un precio; si no, una fila por precio con sus medidas en corto y sus dos precios (con un precio por medida, una fila por medida, como siempre).

**Todo se mide contra la pantalla, no en píxeles.** Probada en un Daewoo de 32" (septiembre de 2026), el precio quedaba por debajo del borde: el navegador del televisor dibuja la página como si la pantalla fuera más chica, y el logotipo y los controles reservaban una fila arriba y otra abajo aunque estuvieran ocultos. Ahora:
- las letras son una fracción del alto (`vh`) con un tope por el ancho (`vw`): nombre ≈ 6,2 % del alto, precio ≈ 7,4 %, con topes de 96 y 112 px;
- el logotipo y los controles flotan encima: la pieza usa la pantalla entera;
- todo lo importante queda dentro de un margen de seguridad del 5 %, porque muchos televisores recortan los bordes;
- si aun así la ficha no cabe (un nombre muy largo, cinco medidas), `Vitrina.tsx` mide lo que se dibujó y baja su letra (`--escala`, hasta la mitad) hasta que entra entera. Se achica la letra; nunca se corta el precio.

En vertical (un teléfono) la foto va arriba y la ficha debajo, por orientación y no por ancho: un televisor que el navegador dibuja a 900 px sigue siendo horizontal.

**El riel del QR** (27/10/2026; antes, el QR flotaba en la esquina y una pieza del escote pasaba por debajo). La pantalla tiene dos partes que no se pisan: el **escenario**, donde pasan las escenas y que recorta lo que se salga, y el **riel**, a la derecha y a todo el alto, de `clamp(240px, 22vw, 440px)`, un tono más hondo (tinta al 55 % sobre el verde) con un filete de oro al 45 % del lado de la escena. De arriba abajo, centrado: el wordmark crema, el divisor de filigrana, "Míralo todo en tu teléfono" en EB Garamond crema, el código (módulos verde profundo sobre un recuadro crema de radio 16 px, tan grande como deje el riel y hasta 32 vh: mientras más grande, de más lejos lo lee un teléfono), los tres pasos para escanear ("Abre la cámara", "Apunta al código", "Toca el enlace") en Jost crema con su número en un círculo oro, y tras una línea de oro al 35 % un mensaje que cambia cada siete segundos fundiéndose ("Todo lo que ves está aquí, en la tienda.", "Pídesela a la vendedora…", los materiales de Textos, "Enviamos a toda Venezuela."). Lo que depende del ancho en las escenas se mide contra `--v-ancho`, el ancho que de verdad le queda al escenario. Con el riel, la marca vive en él y no flota arriba, y la clave de ubicación y la barra de progreso van en el escenario. Un botón "QR" en los controles quita el riel, por televisor, y el escenario vuelve a la pantalla entera. En vertical no sale: ya se está en un teléfono. Probado a 1920 × 1080 y a 1366 × 768 (el de un 32").

**"Última pieza"** en label oro (5,38:1 sobre el verde) bajo los precios, cuando solo queda una. Las categorías se intercalan, una pieza de cada una por turno, y las piezas sin foto no salen si hay alguna con foto. Sin conexión al empezar, la pantalla es verde con el wordmark y "Volviendo a conectar con el catálogo…", y se reintenta sola.

### Catálogo PDF
Portada a página completa en verde profundo con el wordmark verde dentro de un recuadro crema, regla de oro con monograma, intro y materiales. Fichas en crema con fondo blanco, borde de 1 px, radio 12 px: foto cuadrada, SKU y existencia en Jost 10 px secundario, nombre en EB Garamond 16 px, material en oro de texto, bolívares y $ BCV en Fraunces 20 px los dos, ubicación en el mismo tono que la existencia. Con variantes, una ficha por producto: medidas del mismo precio en corto en la nota, y los SKU en corto (los primeros y cuántos más); de precios distintos, una fila por precio con los dos precios en Fraunces 16 px. Pie "Lux by Emory · Desde Sabana de Mendoza para toda Venezuela".

En pantalla, antes del enlace para WhatsApp y fuera de la impresión, **Visitas al catálogo en línea** (de las dos caras: la vendedora también tiene "Catálogo" en su menú): título de sección y tres celdas del tablero de "Mi día" (Hoy, Últimos 7 días, Últimos 30 días), cada una con las personas en la cifra del tablero y debajo, en su meta, "ayer 5" o "2 pedidos por el catálogo". Al pie, una pista que dice qué cuenta: un teléfono por día, sin la tienda. Sin gráfico: son tres números, y la librería de gráficos no se le carga al teléfono de la vendedora por tres números.

### La Banda (Estuche, fase 9)
`componentes/Banda.tsx`: la cifra que manda en una pantalla del administrador, sobre el verde profundo, radio 22 px y sombra de hover. Etiqueta en Jost 12 px mayúsculas en oro; la cifra en Fraunces 56 px (40 en el teléfono) crema, con su moneda detrás en Jost 16 px ("$2.200,00 BCV vendido"); una barra de avance opcional en oro sobre crema al 22 %; un detalle en Jost 14 px; y hasta cuatro cuadritos sobre `--verde-hondo` con su etiqueta en oro y su cifra en Fraunces 20 px. **Una por pantalla como mucho**, y solo si hay una cifra que mande: Inicio (lo vendido en el mes), Flujo (si se vende todo), Caja (lo que quedó en el período), Crédito (lo que te deben) e Inversiones (lo que ha vuelto). Reportes y Costos no la llevan: ya abren con su cifra. Cada par medido en `scripts/pruebas/estuche.test.mjs`.

### Acordes de un perfume
Nombre a la izquierda, en su columna (34 %, tinta, alineado a la derecha) y la barra de su color a la derecha, de 100 % la primera a 40 % la última. Nunca texto dentro de la barra: no depende del color para leerse ni se sale (lo reportó el dueño el 15/12/2026). Igual en la página de la pieza y en la imagen para vender, donde la foto del frasco manda y es lo último que se achica.

### Las cuentas (#80)
`paginas/admin/Cuentas.tsx` y `estilos/cuentas.css` (todo bajo `.cuentas`): la Banda con "Quedó en dinero" y cuatro cuadritos, debajo el gráfico de entró (verde `#2E5A61`, arriba) y salió (salvia, abajo) de `GraficoEntroSalio`, y las cuatro partes en un `selector-periodo`. **Las tablas largas se deslizan de lado dentro de su caja** (`.cuentas__tabla`, mínimo 760 px), no se cambian por fichas: es un libro que se compara renglón por renglón, y el dueño lo mira también en Excel. **La cascada** ("Dónde está el dinero") son barras de 22 px sobre `--panel-hondo`: lo que entra en éxito, lo que sale en alerta y lo que quedó en verde profundo, cada una con su cifra a la derecha y nunca texto encima. **"De cada $100"** es una pila de 36 px (12 px en la fila de cada pieza) que se distingue por claridad, no solo por tono: mercancía oro arena (clara), empaque salvia (media), gastos alerta (media-oscura) y ganancia verde profundo (oscura), con la leyenda escrita al lado y el porcentaje en Fraunces 20 px.

### Inicio y "Para hoy" (fase 9)
El administrador entra al Inicio: la Banda del mes y debajo "Para hoy", una fila tocable de 64 px por cada cosa pendiente (enlace, no div), con el número en un cuadrito de 44 px (verde suave; lo vencido en `--urgente-fondo`, error al 10 % sobre blanco, con el número y el detalle en error, 6,48:1), dos renglones y una flecha. Dos columnas desde 900 px. Sin nada: "Nada pendiente por ahora." en una tarjeta.

### Flujo (fase 9)
Selector de período (píldoras dentro de una píldora blanca, la elegida en verde con crema), la Banda "Si se vende todo, hoy" y tres tarjetas, Salió, Entró y Queda: el total en Fraunces 28 px en $ BCV y debajo $ Binance y bolívares; los renglones en una tabla sin caja con $ Binance y $ BCV lado a lado y los bolívares con "Ver en bolívares". Dos columnas desde 1000 px con Queda a todo el ancho; tres desde 1500. "Mercancía sin rastro" abre su detalle por lote en su propia tarjeta.

### Costos: la cifra que manda
La única pantalla con una cifra protagonista de verdad: las piezas que hay que vender en el mes, en Fraunces 56 px (40 px en teléfono), con su unidad en label debajo y para qué alcanzan en EB Garamond 20 px. A su lado, en un panel, la mitad secundaria de la respuesta (las piezas para no perder). Debajo, una barra de avance del mes y una frase con el ritmo. La cuenta se enseña entera más abajo como cadena de pasos ("se vende en − mercancía − empaque = deja"), para que el número no se crea por fe.

### Tus datos (pedido del catálogo)
Empieza por la cédula, sola, con la pista "Si ya compraste con nosotros, no tienes que escribir nada más". Si ya es clienta, aparece un panel sin borde: "Ya compraste con nosotros" en label, su nombre enmascarado ("María G.") en Fraunces 28 px, "Te escribimos al número que termina en 67" y dos botones, "Sí, soy yo" y "Cambiar mis datos". Si no, una línea de bienvenida y los campos de siempre. El botón de apartar dice debajo qué falta mientras está apagado. Enmascarado a propósito: el catálogo lo abre cualquiera.

### Tabla de variantes (formulario del producto)
Una fila por variante con cuatro casillas: nombre, cantidad, costo en $ Binance y "Sale en". La primera fila es la pieza misma, sobre fondo de panel, con el costo "el de arriba" como texto y su cantidad atada a la de la tarjeta de existencias. El costo vacío muestra "igual: $4,2000" como marcador. "Sale en" da el precio en Fraunces 16 px y debajo los bolívares, el grupo y lo que deja, en Jost 12 px secundario; si ningún grupo alcanza, una línea en alerta de texto. Quitar es un botón de 44 px con una cruz; la fila quitada queda al 50 % con "Deshacer" y un aviso de que sale del catálogo al guardar. Una lista arriba dice de qué ubicación son las cantidades. En el teléfono la cabecera desaparece, cada casilla lleva su etiqueta, y la fila se acomoda en tres renglones: nombre y quitar; cantidad y costo; precio.

### Conteo de inventario
Una fila por pieza (`.conteo-fila`): miniatura de 56 px, nombre con su medida en EB Garamond 16 px y SKU en Jost 12 px secundario; a la derecha un contador `− [ ] +` de botones de 56 px y un campo de 76 px con la cifra en Fraunces 20 px. Vacío dice "—", que es "no la conté", distinto de cero. Contada, la fila gana un borde y un fondo apenas verdes (éxito al 40 % y al 5 %) y la palabra "contada": el color solo no basta. Por debajo de 480 px el contador baja a su renglón. Arriba, el progreso ("12 de 40") con la barra de `.progreso` y tres pestañas píldora (Por contar, Contadas, Todas) con su cuenta. **A ciegas**: mientras se cuenta no sale lo que espera el sistema. La lista no salta mientras se escribe; se reacomoda al cambiar de pestaña o de búsqueda.

**Un producto con medidas se cuenta junto** (`.conteo-familia`): una tarjeta con la foto de 56 px y el nombre arriba, tras una línea suave, y debajo una fila por medida (`.conteo-variante`) con la medida en Fraunces 20 px, su SKU y su contador. Contada, la medida gana un filete verde de 3 px a la izquierda y la palabra "contada"; con todas contadas, la tarjeta gana el borde verde. Una pieza suelta sigue siendo `.conteo-fila`. La foto de cada medida se toca para verla en grande, también en la revisión. Una medida con foto propia, distinta de la del producto (otro color, otro baño), lleva su miniatura de 44 px a la izquierda, que abre el visor en esa medida. Cada rejilla declara sus áreas (`foto`, `quien`, `paso`): sin eso, la foto de la cabeza caía encima del nombre y la medida se partía en tres renglones.

La revisión es una pantalla aparte: lo que no cuadra con "Faltan 2" en Fraunces error o "Sobran 6" en tinta, un "Contar otra vez" pequeño, y si una pieza de un pedido no aparece, la línea en alerta de texto ("2 son de un pedido: búscalas donde guardan los pedidos y cuéntalas también"). **Guardar no cambia el inventario** (28/10/2026): lo que no cuadra queda "Por revisar". En los conteos anteriores, la fila lleva la etiqueta en alerta "3 por revisar"; abierta, cada línea dice su estado en label secundario (Por revisar, Inventario ajustado, Se dejó como estaba, Ajuste deshecho) con quién, la alerta de texto si hay piezas apartadas por pedidos y, para el administrador, "Ajustar" y "Dejar como está" (secundarios pequeños). Arriba de las líneas, "Ajustar el inventario en todas" (confirmación) y "Dejar todas como están", y en un conteo que ajustó algo, "Deshacer el ajuste de este conteo" (peligro). Lo que no se pudo ajustar sale en un aviso de alerta con su porqué. Al administrador, arriba de la pantalla, un aviso de alerta le dice qué conteos esperan su revisión y uno neutro, "¿Un conteo dejó mal el inventario?", lista los cuatro últimos que ajustaron algo; cada uno es un botón secundario pequeño ("Bodega · 26/10 · ajustó 4") que cambia a esa ubicación, abre el conteo y baja hasta él (`scroll-margin-top` de `--e-5`, sin animación si se pide menos movimiento). En la fila de un conteo que ajustó algo, la etiqueta neutra "Ajustó 4", y bajo el título de los conteos anteriores, en Jost 14 px, qué se hace al tocarlos. Antes "Deshacer" solo se alcanzaba bajando al final de la lista de piezas y abriendo la fila: el dueño no lo encontró (28/10/2026). Las que no se contaron van en un panel con dos salidas: seguir contando, o ponerlas en cero (con confirmación). Abajo, los conteos anteriores: fecha y quién en label, qué faltó o sobró, y al tocarlo el detalle.

### Lote en camino (administración)
La pantalla "Lo que viene" de un lote que no ha llegado usa las filas del conteo (`.conteo-fila`), porque revisar lo que llegó **es** contar. Arriba, la píldora "En camino" y la llegada estimada; un panel "Lo que viene" con el resumen en EB Garamond 16 px ("18 piezas: 13 de 2 productos nuevos y 5 de reposición") y dos botones, "Cargar producto nuevo" (primario) y "Sumar a uno que ya vendes" (secundario), que abre la búsqueda de reposición con los resultados de `.conteo-resultados`. Cada línea: miniatura de 56 px, nombre con su medida, "SKU · va a Bodega · nueva" o "reposición, hay 3" en Jost 12 px secundario, y a la derecha "llegan 5" en Fraunces 16 px con Editar y **Eliminar** (nueva, desde el 27/10/2026: peligro pequeño, con un cuadro que dice cuántas medidas se borran y que el código queda libre) o Cambiar y Quitar (reposición). Las nuevas cargadas sin cantidad van en un aviso de alerta, una por renglón con su enlace y un "Eliminar" de texto. Al final, "Revisar y liberar" (confirmación).

En la revisión cada línea empieza en lo esperado y lleva el contador `− [ ] +` de 56 px del conteo; la que cuadra gana el verde de "contada" y la que no dice "Falta 1" o "Llegaron 2 de más" en alerta de texto. Abajo, un panel "Antes de liberar" con "Esperabas 18 · contaste 17 · falta 1" y la lista de diferencias, y los botones "Liberar lote" (confirmación, con un cuadro que dice cuántas salen a la venta) y "Volver sin liberar". Ya liberado, cada línea dice "5 de 6" en Fraunces, en error si faltó.

En Lotes, la píldora "En camino", "llegan 18" y el botón "Lo que viene" van bajo el código del lote, no en la última columna: esa queda fuera de la pantalla hasta deslizar la tabla. En el Inventario, una pieza próxima dice "—" y debajo la píldora con "llegan 6 · L2611-01", nunca un 0 en alerta; una que se repone dice "+5 en camino".

### Próximamente (catálogo en línea, PDF y vitrina)
Se enseña para antojar, nunca para pedir. **En el PDF**, en su propia página al final: una franja verde como las de las frases, con "Próximamente" en Fraunces 28 px oro arena (20 pt al imprimir) y debajo "Vienen en camino. Todavía no se pueden pedir: en cuanto lleguen, se pueden apartar."; las mismas fichas, con un sello píldora "Próximamente" en oro de texto (5,86:1 sobre el blanco de la ficha) donde las demás dicen cuántas quedan, y sin ubicación. La portada suma "· 2 próximamente". **En la vitrina**, una escena propia con la composición de la pieza estelar (arco, filigrana, los dos precios en oro) y la misma entrada de telón: donde va la categoría, un sello de filete oro con "Próximamente"; donde iría "Última pieza", "Viene en camino". Sin la clave de ubicación. Nunca entra en un conjunto, una colección, "Para regalar" o un escote: esas escenas son lo que se lleva hoy.

**En el catálogo en línea:**
Va después de "Cómo pedir", como un estante: el título "Próximamente" con cuántas vienen, una línea en EB Garamond secundario ("Vienen en camino. Todavía no se pueden pedir…"), cuatro tarjetas y "Ver las 41 que vienen". Antes eran todas de una vez, el 27 % de la página. Las mismas tarjetas de modelo, sin "Agregar": el pie lleva la píldora "Próximamente". Tocarla abre el visor sin botón de acción, con la nota "Próximamente: todavía no se puede pedir". El enlace que había bajo el título se quitó (24/10/2026): era lo primero que se tocaba y llevaba a lo que no se puede pedir.

### La vitrina en línea (el catálogo de la tienda y la base del de cada revendedor)
Rehecha el 24/10/2026 (`VitrinaPublica.tsx`, `LaTienda.tsx`). Medido antes a 360 px: el 62 % de la primera pantalla se iba antes de la primera foto, las categorías vivían plegadas y la página no decía dónde estaba la tienda ni cómo se pedía. De arriba abajo:

- **Portada**, un panel verde profundo de radio 22 px (el sello de materiales que reemplaza): "Desde Sabana de Mendoza para toda Venezuela" en label oro arena (5,38:1), "Joyas para usar todos los días" en Fraunces 28 px crema (8,92:1), los materiales en EB Garamond 16 px crema y, tras un filete de oro, **"Así pides"**: tres pasos de una línea con su número en un círculo de oro relleno de 28 px y el verde encima, y el enlace "Cómo funciona, paso a paso" subrayado en oro. En escritorio, dos columnas: el texto a la izquierda y los pasos a la derecha tras un filete vertical.
- **Buscar una pieza**, siempre en el mismo sitio: si cambiara de lugar al pasar a la lista, el teléfono cerraría el teclado a media palabra.
- **Elige por tipo**: un cuadro por categoría con la foto de una de sus piezas (cuadrada, radio 16 px, elevación 1 que sube al pasar), su nombre con mayúscula inicial en Jost 14 px (12 en el teléfono) y "21 piezas" en 12 px secundario. Tres por fila en el teléfono.
- **Un estante por tipo**: el nombre en Fraunces 20 px con cuántas hay en Jost 14 secundario, un filete de línea debajo y, a la derecha, "Ver todas" en label con subrayado de oro de texto (44 px de alto). Cuatro tarjetas: dos filas de dos en el teléfono, una de cuatro en escritorio.
- **Cómo pedir**: una tarjeta blanca con cuatro pasos, el número en un círculo verde de 36 px con Fraunces crema, el título en Jost 16 px y el texto en EB Garamond 16 px. Las cifras (el 40 %, los 15 días, la hora, los tramos) salen de la base; sin ellas, los mismos pasos sin cifras.
- **Próximamente**, como estante (ver arriba).
- **La tienda**, en verde como la portada para que el final de la página se reconozca: "Dónde estamos" con "Cómo llegar" (secundario blanco), "Horario" (un renglón por línea), "Escríbenos" con WhatsApp en oro relleno (sobre verde es legítimo) e Instagram como enlace subrayado en oro. Debajo, **"Cómo pagar"** plegado sobre el panel, con el pago móvil y su titular: pagar va después de apartar, cuando se sabe el monto. Lo vacío no sale. **Nunca en el catálogo de un revendedor.**
- **Pie** con las dos líneas finas de la casa a los lados.

La cabecera lleva la marca, que vuelve al inicio, **"Letra grande"** y "Escríbenos" (secundarios, 44 px) si hay WhatsApp. **La lista** (un tipo, "Todas las joyas", una búsqueda o el orden por precio) cambia la portada por "‹ Volver al inicio" y el título en Fraunces 28 px; debajo, en pantallas anchas, los tipos en fichas píldora que se envuelven ("Todas", "Anillo"…; la elegida en verde), y debajo del buscador, a la vista y lado a lado, "Ver" (el tipo, solo en el teléfono, donde las fichas eran cuatro renglones antes de la primera joya) y "Ordenar" ("Por tipo", "Más baratas primero", "Más caras primero").

**Para todos** (27/10/2026, pedido del dueño: "piensa que eres una persona mayor o que maneja poco la tecnología"). Lo que guía a quien entra por primera vez:
- **Por dónde empezar**, en la portada, bajo "Así pides": "Ver todas las joyas" en oro relleno con el verde encima (52 px; sobre verde es legítimo) y "O elige por tipo" como enlace subrayado en oro. Debajo, si hay WhatsApp, "¿Prefieres que te ayudemos? Escríbenos por WhatsApp y te ayudamos a pedir." en EB Garamond crema: quien no se siente cómodo pidiendo solo sabe que no hace falta.
- **Todas las joyas**, juntas y sin separar: primero entre los tipos, con un cuadro de cuatro fotos (las de los primeros cuatro tipos, separadas por 2 px de verde) y "128 piezas"; y al final de los estantes, una tarjeta blanca con "¿Prefieres verlas todas juntas, sin separar por tipo?" en EB Garamond 20 y el botón "Ver todas las joyas · 128". Va en la ruta (`?ver=todas`): atrás vuelve al inicio.
- **Tras la primera pieza**, un aviso que flota justo encima de la barra del pedido, en papel con el borde de oro de confirmar: "**Listo, está en tu pedido.** Sigue eligiendo; cuando termines, toca «Ver mi pedido» aquí abajo." Se va solo a los siete segundos y no tapa ningún botón. El botón de la barra dice "Ver mi pedido".
- **Letra grande**, en la cabecera del catálogo y de la página del pedido: lo que se lee sube un paso de la escala de la casa (12→14, 14→16, 16→20; los títulos y los precios se quedan, que un precio de 28 en una tarjeta de 360 px se sale del borde) y lo que estaba en 11 px fijos ("Quedan 3", "desde", la cuenta de la barra, botones pequeños) pasa a 14; la píldora "Próximamente" se queda en 11, que a 14 en mayúsculas ensanchaba la tarjeta de 360 px. Puesta, el botón va en oro relleno sobre el verde. Se recuerda en el teléfono y vale solo en las páginas de la clienta (la clase vive en `<html>` y se quita al salir). A 390 px la marca y los dos botones caben en un renglón (sin la "A" de adorno).

**La tarjeta de vitrina** es la de modelo sin lo que era de la tienda: ni el material (se dice una vez arriba y en el detalle) ni la clave de bodega (pasa al detalle: "En tienda: V1 · BG"). "Quedan 11" y "Última pieza" en label secundario, sin alerta: "Quedan 2" en alerta salía en 82 de cada 100 tarjetas, y "Última pieza" en 25 de las 42 del inicio. Una alerta en todas no avisa de nada.

**"Tu pedido"** vuelve arriba al entrar, conserva la cabecera y numera sus partes con un círculo verde de 32 px ("1 Tus piezas", "2 Tus datos", "3 Cómo lo recibes"). Antes del botón, el panel "Qué pasa al apartar" con las cifras. "Vaciar el pedido" es un enlace de texto secundario, lejos del botón: antes pesaba lo mismo que "Seguir viendo".

**La página del pedido** dice su referencia ("LX-3F9A2C", Jost medio) junto al nombre, y bajo el estado un panel verde suave con "Avisar a la tienda por WhatsApp" a todo el ancho, con el borde de confirmación: el mensaje va escrito, la clienta solo toca Enviar.

### Mover de ubicación
Un botón "Mover" con su icono (una flecha que llega a una pared) junto a Editar en el Inventario, y en el Mostrador un círculo de 38 px arriba a la izquierda de cada tarjeta, frente a la lupa y con su misma ropa. Abre la misma hoja de elegir variante con un formulario corto: si la pieza está en un solo sitio, lo dice en una frase ("Está en Vitrina 1: 3 piezas"); si está en varios, pregunta de cuál. Después "Llevar a" y "Cuántas" (por defecto, todas las que hay ahí) y el botón Mover. Con variantes, primero "Cuál".

### Pago móvil, para copiar
En la página del pedido, antes de "Cómo pagaste": un panel "Pago móvil Lux" con tres renglones separados por una línea suave. Cada uno lleva a la izquierda su etiqueta en mayúsculas (Cédula, Teléfono, Banco) y el dato en Fraunces 20 px con números tabulares, y a la derecha un botón secundario "Copiar" de 112 px de ancho y 56 de alto, al alcance del pulgar. Al tocarlo dice "Copiado" con borde y letra en verde de éxito durante dos segundos y medio, y un aviso oculto lo dice al lector de pantalla. Debajo, "Copiar los tres juntos" (44 px de alto) para mandárselos a quien paga por ella, y la pista "Toca Copiar y pégalo en la aplicación de tu banco." Si el navegador no deja copiar, la pista cambia a cómo copiarlo a mano.

### El crédito en la ficha de la clienta
Si tiene ventas por verificar, un panel "Pago por verificar" con la frase "2 ventas por Bs 1.240,00." en la letra del servicio. En cada venta del histórico: la etiqueta en alerta "Pago por verificar" junto a la del servicio; si ya se comprobó, un renglón propio "Quedó por verificar. Pago comprobado el 20 sep, 12 días después."; si se anuló porque el pago no llegó, solo la etiqueta en error "Anulada: el pago no llegó". La referencia del pago va en la línea de datos.

### Apartar (mostrador)
Reemplazó a "Pagó una parte" el 30/09/2026. En el cobro, justo debajo de la forma de pago y con sus mismos botones, "Pagó todo" y "Lo aparta". Con "Lo aparta", en la franja verde suave del cobro en dólares: "Para apartar paga al menos el 40 %: **Bs 400,00** ($4,00 BCV). Tiene 15 días para pagar lo demás; si no, pierde lo abonado y las piezas vuelven a la venta." Debajo "Cuánto paga ahora · Bs" (o "· $"), la referencia ("Referencia de este pago") y una frase viva: "Faltarán **$6,00 BCV**, hoy **Bs 600,00**. Queda en Pedidos, y ahí se carga cada abono con su referencia." Si no llega al mínimo o ya es el total, lo dice en error junto al campo. Los botones: "Apartar" (confirmación), "Apartar, pago por verificar" (solo si la forma de pago no es en persona) y "Seguir agregando". Un apartado va a nombre de alguien: sin la clienta, el botón se apaga y la pista lo dice. El 40 % y los 15 días salen de la configuración; sin ellos, "Lo aparta" no aparece.

### Fuera del catálogo (mostrador)
Pedido por el dueño el 02/10/2026: sumar al cobro algo que no está en el catálogo, como el dije de una cadena. En el cobro, entre las líneas de las piezas y el total, porque es eso: algo más en la cuenta. Cerrado es un botón secundario a todo el ancho, con el icono de agregar: "Sumar algo fuera del catálogo"; puede bajar de línea (a 320 px no cabe en una). Abierto, un panel (sin borde, fondo `--panel`) titulado "Fuera del catálogo" con dos campos en `.fila` (lado a lado en escritorio, uno sobre otro en el teléfono): "Cuánto suma · Bs" y "Qué es", con la pista "Por ejemplo: dije para la cadena. Queda escrito en la venta." Debajo, en la franja verde suave del cobro en dólares: "Suma **Bs 200,00**, que son **$5,43 BCV** a la tasa de hoy. Ya está en el total." (y en $ Binance entre paréntesis si paga en dólares). Al pie, "Quitar" (secundario). Una cifra que no se entiende da su error junto al campo; sin "Qué es", los botones de cobrar se apagan y la pista lo dice. Con "Lo aparta", un error en lugar de la pista: lo de fuera del catálogo no se aparta. En Pedidos y en la ficha de la clienta sale como un renglón más de la venta, sin foto, con lo que se escribió y "Fuera del catálogo" debajo; en Reportes, bajo "Vendiste", "$4,12 BCV fuera del catálogo, que no cuenta en lo que te dejaron".

### Abonos de un pedido
Un panel "Abonos" en la tarjeta del pedido ("Lo que le ha pagado a Lux" en la de un revendedor, "Tus pagos" en el enlace de la clienta). Cada pago en un renglón: el monto en Fraunces 16 px y a la derecha su estado en una píldora (Por verificar en alerta, Llegó en éxito, No llegó en error); el que no llegó se tacha en salvia de texto y se queda. Debajo, fecha y hora, forma de pago, referencia, los datos de quien pagó si los reportó, y quién lo cargó o lo reportó. En su propia línea, lo que faltaba después de él: "Después de este, faltaban **$6,00 BCV**". En Pedidos, bajo cada pago que la tienda puede tocar, Llegó, Corregir y No llegó (peligro, con confirmación) en botones pequeños de 44 px; Corregir abre el formulario dentro del renglón, tras una línea (forma de pago, cuánto, referencia y "Por qué lo corriges", con la frase viva de cuánto faltaría), y "Se corrigió una vez" despliega quién cambió qué y por qué. Al final, "Faltan $6,00 BCV, hoy Bs 660,00 ($4,40 Binance)" o, en verde de éxito, que está pagado. Al pie, tras una línea, "Cargar otro abono" con la casilla "Ya lo vi en el banco" (44 px) para lo que se paga a distancia.

### Reportar un pago (sin sesión)
En el enlace del pedido, tras el panel de pago móvil: las formas de pago a distancia con la ropa de siempre (pago móvil, transferencia, Binance; el efectivo no se reporta), "Cuánto pagaste · Bs" con dos atajos de 44 px pegados al campo ("Todo lo que falta", "El mínimo para apartar"), la referencia, la fecha y, por pago móvil o transferencia, la cédula y el teléfono de quien pagó. Una frase viva dice cuánto faltará, o que todavía no llega al mínimo ("si pagaste en dos partes, reporta la otra enseguida"). El botón es de confirmación y debajo, mientras está apagado, qué falta.

### Guía para revendedores (pública)
Una página para leer en el teléfono desde un enlace de WhatsApp, con la densidad del mostrador (controles de 56 px). Cabecera del catálogo público con "Guía para revendedores". **Portada** en verde profundo a lo ancho: antetítulo en label oro, "Vende joyas Lux con tu propio catálogo" en Fraunces 28 (40 en tableta y escritorio), la entrada en EB Garamond 20 crema, una línea fina y tres claves ("25 % menos", "Con tu nombre", "Sin comprar antes") en Fraunces 28 con su label oro encima; "Empezar la guía" en oro relleno (legítimo sobre verde) y "Quiero ser revendedor" con borde crema. **Índice** agrupado en siete partes numeradas ("2 · Tu dinero" en label oro de texto), plegable en el teléfono y fijo al lado en escritorio (272 px); el tema actual con fondo verde suave, sin franja lateral. Cada salto lleva `?ir=` en la dirección, para mandar una sección. **Secciones** separadas por una línea fina, con su parte en label oro de texto y el título en Fraunces 28; la prosa en EB Garamond **20 px** (a 16 se queda chica en un teléfono de gama baja) y las instrucciones en Jost 16, la letra del panel. Notas en panel crema. Las piezas que se tocan: la **calculadora** (tres campos y cuatro cuentas en paneles de dos columnas, "Ganas por pieza" y "Con 10 al mes" en verde suave), los **niveles** del tope en paneles, el **manual** (catorce pasos plegables de 64 px con su número en un círculo verde, que pasa a éxito con un trazo de check al marcar "Ya lo entendí"; arriba la barra de avance, guardada en el teléfono), el **recorrido** de un pedido (seis fases en píldoras envueltas, la actual en verde con su número en oro, y la fase en un panel con la píldora real del panel y "Anterior"/"Siguiente"), las **preguntas** con un buscador y la **solicitud** (los campos de Revendedores, las seis paletas, el logo, "Leí la guía" y "Mandar mis datos por WhatsApp" con borde de confirmación). En el teléfono, abajo y fijos, "Índice" y "Quiero ser revendedor". Pie con la regla de líneas finas y el monograma.

### Capacitación revendedores (administración)
Página angosta: "Abrir la guía" arriba, el enlace con "Enviar por WhatsApp" y "Copiar enlace" (el mismo bloque que el del catálogo), y "De dónde saca la guía cada dato" en dos tarjetas de renglones (label a la izquierda, dato a la derecha): a dónde llegan las solicitudes y dónde se retira, con enlace a Textos (y un aviso de alerta si falta el WhatsApp), y las cifras del programa con enlace a Revendedores. Al final, los cuatro pasos para crear la cuenta de quien la pidió.

**Las casillas** (`.casilla`) deshacen la regla general de `input` (sin apariencia y con alto de campo): sin eso salían como cajas vacías de 56 px, también la de "Ya lo vi en el banco" en Pedidos.

### Pedidos: apartados, por verificar y de revendedores
Tres secciones con su cuenta en el título, y arriba, en alerta, cuántos pagos esperan que alguien los compruebe en el banco. **Pedidos y apartados** (del catálogo y del mostrador): la tarjeta de siempre con su origen ("Apartado en el mostrador por Dariana" o "Del catálogo"), su fase en una píldora ("Esperando el pago · 42:10", "Apartado · 12 días", "Pagado, por entregar", "Venció"), el panel "Pago" con "Pagó $4,50 de $10,00 BCV" y hasta cuándo, las piezas con su precio congelado, los abonos y, al pie, "Cargar el pago". Los botones: "Entregar" (confirmación, apagado mientras falte dinero o quede algo por verificar, con la pista de qué hacer), "Mandarle su enlace" por WhatsApp, "Cancelar pedido" (peligro, solo sin dinero), "Archivar" en un apartado vencido y, para el administrador, "Cancelar con dinero": se abre en su renglón y pregunta "Se le devuelve" o "Se queda", cuánto y por qué. Un pedido de antes del apartado conserva "Cerrar el pedido" con "Cobrar y entregar". **Por verificar el pago**: como antes, con los abonos de las ventas por partes; en las que se cobraron completas, "Cargar un pago" (secundario, junto a "Pago verificado") abre el formulario del abono, ya lleno con la forma de pago y la referencia del cobro, y el primer abono la vuelve una venta por partes. **De revendedores**: el revendedor, "Para" su clienta con su cédula, la fase ("Por pagar · 23 h 10 min", "Pagó todo · por aprobar", "Aprobado · por entregar"), lo que le paga a Lux en las tres monedas, las piezas, sus pagos a Lux y "Cargar un pago" (secundario, abre el formulario; en un pedido vencido, solo el administrador); "Aprobar" (confirmación, con un segundo paso que dice que registra la venta a nombre de su clienta) y, aprobado, "Se lo llevó".

### Quitar una pieza de un pedido
En las piezas de un pedido sin entregar con más de una pieza, cada renglón lleva "Quitar" (secundario pequeño) **debajo del nombre de la pieza, no en una última columna**: en el teléfono la tabla se desliza a lo ancho y esa columna quedaba fuera de la pantalla. Abre en el mismo sitio un panel "Quitar del pedido: Anillo de flor…" con "Cuántas" (si lleva más de una) y "Por qué" ("La devolvió, cambió de idea…"), y una frase viva: "El pedido queda en **$40,00 BCV**, hoy Bs 4.000,00." Si el pedido tenía descuento por cantidad, añade que las demás conservan su precio. La última pieza no se quita: el error lo dice y manda a cancelar. Si lo pagado y comprobado pasa del total nuevo, el administrador ve "Sobran $0,40 de lo que pagó" y dos botones de forma de pago ("Se le devuelve", "Queda a su favor"); al devolver, cómo y cuánto, con "Todo lo que sobra"; la vendedora ve en pista que eso lo hace el administrador. Botones: "Quitar del pedido" (peligro) y "No quitar". Debajo de las piezas, "Cambios del pedido": cada quitada con el total antes → después, qué pasó con el dinero y, en pista, cuándo, quién y por qué. Si hay pagos reportados sin revisar que pasarían del total nuevo, el botón se apaga y un error dice que primero se marquen como que llegaron o no.

**En una venta por verificar**, lo mismo con su ropa: "Quitar" bajo el nombre (si la venta lleva más de una pieza), el panel "Quitar de la venta: …" con la frase "La venta queda en **Bs 4.200,00** ($42,00 BCV): es lo que tienes que ver en el banco para verificarla. La pieza vuelve a Vitrina 1.", y en una venta por partes las mismas dos salidas del dinero, con "Se queda" en lugar de "Queda a su favor". Debajo, "Cambios de la venta", con los totales en bolívares.

### Devolver una pieza ya entregada (ficha de la clienta)
Cada compra lleva su foto tocable. Para el administrador, en cada pieza que se puede devolver (ni por verificar ni anulada), "Devolver" (secundario pequeño) abre un panel a todo el ancho de la compra: cuántas (si se llevó más de una), "A dónde vuelve" (por defecto, de donde salió), "Por qué la devuelve" y el título "¿Se le devuelve el dinero? Valía $11,00 BCV, hoy Bs 1.100,00" con dos botones de forma de pago, "Sí, se le devuelve" y "No"; con sí, cómo y cuánto, con "Todo lo que valía", y en error si pasa de lo que valía. Una pista dice que en Reportes las ventas de hoy bajan lo que esa pieza sumó y el día de la venta no cambia. Botones: "Devolver la pieza" (peligro) y "No devolver". Ya devuelta, la pieza lleva la etiqueta de alerta "Devuelta" (o "1 devuelta", "Devueltas todas") y deja de ofrecer el botón.

### Confirmar la tasa
La única acción que cambia todos los precios de un toque pide un segundo paso en la misma tarjeta, no en una ventana: un panel que dice cada tasa "antes → después" con cuánto sube o baja en oro de texto, y dos botones, "Sí, fijarla" y "Corregir". Un cero de más se ve antes de que cueste.

### Tu día (tablero de la vendedora)
La misma forma que la cifra de Costos, a la escala de ella: lo vendido hoy en Fraunces 56 px con "de 4" a 28 px en salvia de texto al lado, una barra de avance y una frase con lo que falta. Debajo, el mes con su barra y el ritmo. Lo de ella (premium, vendido hoy, ticket) en celdas de tablero, con bolívares y $ BCV del mismo tamaño en las de dinero. En el Mostrador, la meta es una sola línea bajo el título, en éxito cuando se cumple.

### Barra de guardar (Costos)
La barra flotante del carrito, reutilizada: aparece en cuanto cambia un campo, esté donde esté, con Descartar y Guardar. La página reserva su alto abajo mientras está a la vista.

### Indicador con comparación (Reportes)
Celda de tablero: etiqueta, valor y una línea que lo compara con el período anterior del mismo largo ("+12 % contra los 30 días anteriores"). El signo y las palabras cargan el mensaje; el color (éxito si sube, alerta de texto si baja) solo acompaña. Si la cifra lleva su moneda detrás, el valor baja a 28 px para caber en 160.

### El catálogo de un revendedor
El catálogo de la tienda con su ropa: la paleta que él eligió va en `<html>` (`useTemaRv`), así también se visten la hoja de variantes y el visor. En la cabecera, su logo tal como es, en su proporción y sin recortarlo ni encerrarlo en una forma, de 48 px de alto (56 en escritorio; el ancho sale solo, hasta 160 px; en su ficha y en "Mi catálogo" la muestra va a 96), el nombre de su catálogo en Fraunces crema y debajo "Joyas Lux by Emory" en label del acento; a la derecha "Escribir a María", el secundario sobre el ancla. Desde el 24/10/2026 es la misma vitrina en línea que la de la tienda (portada, tipos con foto, estantes y "Cómo pedir" con SUS horas, su mínimo y sus días), con "Joyas Lux by Emory · con María" en la portada y, al final, su contacto en lugar de "La tienda". Las tarjetas son las de vitrina. Apartar pide la cédula igual que el pedido de la tienda, pero habla por él ("Ya compraste con María"), y antes del botón un panel "Cómo funciona" en EB Garamond: las horas que se guardan las piezas mientras le paga a él, y si da crédito, el mínimo y sus días.

La página del pedido de su clienta lleva su misma cabecera y un aviso por fase: "Apartado por 1 h 42 min" en alerta mientras le paga, "María está revisando tu pago" cuando lo reportó, "Pedido confirmado" en éxito (con su plazo si le dio crédito). Lo que le falta en bolívares de hoy y en $ BCV, del mismo tamaño; "Tus pagos"; el panel "Pago móvil de María" para copiar y "Avisarle a María que pagué". Nada de lo que él le paga a Lux.

### El panel del revendedor
**Fuera del sistema de Lux desde la fase 7 (24/11/2026):** el armazón de la tienda (`Armazon`: barra lateral en escritorio, abajo en el teléfono con Inicio, Pedidos, Vender y Más) vestido con el tema de su catálogo (`panel/temaPanel.ts`: sus colores derivados a los tokens de Lux y medidos a 4,5:1 contra todos los fondos, su letra de títulos y de texto, sus esquinas; lo que en Lux es el verde es su color llevado hasta que la crema al 62 % se lea encima, y el oro es la crema) y con densidad táctil (controles de 48 px, texto de 17 px en el teléfono, 18 px en Vender), y su marca arriba de la barra lateral: el logo arriba, centrado y a 72 px de alto en su proporción, y su nombre debajo en Fraunces 20 px. **Inicio** empieza por lo que espera algo de él: una tarjeta por cosa (pagos por confirmar, lo que debe a Lux y cuándo vence, aprobados por retirar, lo que le deben), con una franja de 6 px de su color a la izquierda, el título en 16 px y su botón; debajo, "Vender" relleno y "Mandar mi catálogo" secundario, dos columnas de 56 px. Después repite la forma de Costos: lo que ganó en el mes en Fraunces 56 px con "ganaste este mes" en label, y al lado, en un panel, lo que sus clientas le deben. Debajo, su tope como barra de avance con una frase del nivel ("Cuando hayas retirado $77,50 BCV más, tu tope sube a $150,00 BCV"), su enlace para compartir y sus meses en tabla (en el teléfono se cae "Vendiste").

**Pedidos**: pestañas envueltas (Por hacer, Te deben, Todos), y cada pedido en una tarjeta con su fase en una píldora ("Esperando su pago · 1 h 42 min", "Te reportó un pago", "Págale a Lux · 23 h", "Lux revisa tu pago", "Aprobado · retíralo en la tienda"), las piezas como líneas de cobro ("A tu clienta $22,00 BCV · te sale $15,00 BCV", ×2), "Lo que te ha pagado María" con "Me llegó" / "No me llegó" bajo cada pago que ella reportó, y "Confirmar el pedido" (confirmación, con un segundo paso que dice sus horas para pagarle a Lux). Confirmado, "Lo que le pagas a Lux" con sus pagos y, mientras le falte, el pago móvil de Lux y "Avisar que le pagué a Lux". Lo que le paga su clienta se carga con "Cargar un pago" (el principal de la tarjeta cuando no hay que confirmar; abre el formulario dentro de ella y se vuelve "No cargar pago"): abierto en cada tarjeta, la lista medía tres pantallas en el teléfono. Sigue ahí después de retirar la pieza, mientras ella le deba. Bajo cada pago ya recibido, "Quitar" (peligro, pequeño, con confirmación): el que cargó mal queda tachado. En "Te deben", arriba, cuánto le deben entre todas en $ BCV y en Bs de hoy; si a una clienta se le pasó el plazo que él le dio, su tarjeta lo dice en error sin dejar de recibir pagos. En Inicio, bajo "Tus clientas te deben", "Cargar lo que te pagan" lleva a esa pestaña. **Vender**, en tres pasos con los pasos arriba en píldoras (los de atrás se tocan para volver) y una barra fija abajo (la del carrito, con radio de tarjeta: lo que falta en su primer renglón, piezas, total en $ BCV y Bs del mismo tamaño y el botón del paso en crema). ① Piezas: buscador arriba, "Tuyas · Todas", cuadrícula de fotos cuadradas de 150 px mínimo (dos por fila en el teléfono), la foto suma una, "Tuyas: 2" en una píldora sobre la foto y lo que lleva en un círculo; con la pieza elegida, borde de 2 px de su color y el contador de 48 px debajo. ② Clienta: buscador y sus clientas en botones de 56 px (sin buscar, las cinco más recientes); la elegida en una tarjeta con borde de 2 px y "Cambiar"; "Clienta nueva" con Nombre y Teléfono y "Más datos" (apellido y cédula, opcionales); "Es María G., ¿es ella?" en verde suave. ③ Cobro: "Pagó todo · Una parte · Todavía no" en botones de 64 px, las formas de pago en fichas, el monto ya puesto, la referencia opcional y "Le pagas a Lux $X · ganas $Y". **Listo**: el titular en 40 px ("Venta anotada.", "Confirmado.", "Pedido hecho."), qué sigue en 20 px y los botones a todo el ancho de 56 px. **Mi catálogo** suma "Cómo te pagan": su pago móvil y sus días de crédito. **Mis precios**: una fila por pieza con "Te sale" en Fraunces y su precio en un campo que dice debajo cuánto gana y en qué por ciento; lo cambiado queda en borrador con la barra de guardar de Costos.

### Elegir paleta
Seis radios de verdad, vestidos, en rejilla de 132 px: una muestra de 16 px de radio con el ancla arriba (44 px) y una raya del acento, el papel abajo (18 px), y el nombre en label. Cada muestra lleva la clase de su paleta y dibuja con los tokens, así los colores no se repiten en TypeScript. La elegida lleva borde de 2 px en tinta y la sombra de hover; con el teclado, el anillo de foco.

### El código de entrada (revendedores y vendedoras)
`.codigo-entrada`: se enseña una sola vez, al crear la cuenta o al darle uno nuevo, en Fraunces 28 px con números tabulares y 0,08 em entre letras, seleccionable de un toque, para dictarlo por teléfono sin confundir un 8 con una B. El de un revendedor son doce letras y números, con "Mandárselo por WhatsApp" (confirmación) que manda su catálogo, su panel y el código en un solo mensaje. El de una vendedora del local son ocho dígitos partidos en su número y su PIN ("03 482915"), con "Copiar el código" y "Ya se lo di". No se guarda: si lo pierde, se le da otro.

### Las fichas del equipo (Vendedoras y Revendedores)
`.ficha-persona`: una tarjeta por persona con el nombre en EB Garamond 20 px, sus datos debajo en Jost 12 px y su estado en una píldora a la derecha (activa, en pausa, nivel). Cómo va, en tres celdas de tablero que dentro de la ficha son paneles sin borde, y al pie las acciones en secundario, con Pausar en peligro. **Vendedoras** y **Revendedores** son dos pantallas: son dos cosas aparte, y la de Vendedoras lo dice en su primera línea.

### La caja: anotar y el libro
Dos columnas desde 1240 px: a la izquierda (340 px) la tarjeta **Anotar**, que se queda a la vista al bajar si la pantalla pasa de 860 px de alto; a la derecha las cuentas. Por debajo, anotar va primero (es a lo que se entra) a 700 px como máximo. **Anotar**: "Salió dinero" / "Entró dinero" con la ropa de las formas de pago, y debajo una frase de qué va en cada una; qué fue (con las que ya se escribieron sugeridas), categoría, qué día, cómo se pagó, cuánto (· Bs o · $ según la forma de pago) y la referencia si la forma la lleva. Una línea viva dice "Son Bs 2.100,00, $12,47 BCV a la tasa de hoy"; con otro día, que se usa la tasa de ese día. El botón dice "Anotar salida" o "Anotar entrada", y mientras está apagado, debajo, qué falta.
Arriba de las cuentas, "Un día" / "Un mes" y la fecha o el mes. **El libro** (`.libro`) es una tabla sin cabecera verde, porque vive dentro de una tarjeta: cabecera en label secundario sobre una línea, un renglón por forma de pago con el nombre en Jost medium y debajo, en 12 px, "En dólares Binance" si es en dólares, cuántos cobros y lo que falta verificar en alerta de texto. Entró, salió y queda en Fraunces 16 px tabular, cada renglón en su moneda (la de dólares, cifra sola: el renglón ya lo dice). El pie, en fondo panel con las esquinas de abajo redondeadas: "En dólares BCV" y "En bolívares". Debajo, en alerta de texto, cuánto de lo que entró falta verificar, con enlace a Pedidos. En el teléfono se caen entró y salió: bajan a una línea bajo el nombre, el pie dice solo lo que queda y una frase repite lo que entró y salió en $ BCV. Si una cifra no cabe, el libro se desliza dentro de su tarjeta; la página nunca.
En el mes, además: **En qué se fue**, un renglón por categoría con cuántas veces, el monto en $ BCV y su parte en por ciento, y en un panel lo que entró sin ser venta; y **Día por día**, el libro con Día, Entró, Salió y Queda en $ BCV (la moneda en la cabecera, que puede partirse en dos líneas), cada día un enlace a ese día. **Lo anotado**: el concepto en EB Garamond 16 px, el monto con su signo en Fraunces 16 px, debajo categoría, forma de pago, referencia, quién y su valor en $ BCV, y "Anular" en peligro pequeño. Lo anulado se queda tachado en salvia de texto, con la etiqueta "Anulado" y quién y por qué.

### La landing (inicio del catálogo en línea)
Pedida el 09/11/2026: el inicio del catálogo es una vitrina que se recorre bajando, hecha de secciones que el dueño ordena en el panel Landing. Lujo silencioso: crema y verde profundo, el oro solo en líneas finas y detalles. Todo en `landing.css`, sobre los tokens de siempre; ninguna sombra ni color nuevos. Medido: crema sobre verde profundo 8,92:1, oro arena sobre verde profundo 5,38:1, verde profundo sobre oro arena 5,38:1 (botón de la portada), oro-texto sobre blanco 5,86:1.

- **Las puertas.** Una barra pegada arriba (`position: sticky; top: 0`, 48 px de alto, fondo papel) con tres botones de píldora de 48 px: las secciones a las que se salta ("Joyas", "Ofertas", "Lo que viene"). "Ofertas" solo sale si hay una sección de oferta que se dibuje y las ofertas están encendidas; "Lo que viene", solo con próximas. Cada sección deja 72 px arriba al saltar a ella.
- **La portada.** Un slider de fotos 3:2 (`scroll-snap`), que pasa cada 6 s y se detiene al tocar, deslizar, teclear, al salir de la vista, en segundo plano o con movimiento reducido. Puntos de 44 px y un botón de pausa abajo a la izquierda. **El texto nunca va sobre la foto**: en el teléfono, foto arriba y texto abajo sobre verde profundo liso; desde 900 px, dos columnas (texto a la izquierda, foto a la derecha). Un velo corto funde la foto con el verde en el borde y no lleva texto. Así el contraste (8,92 y 5,38) no depende de la foto que ponga el dueño. Titular en Fraunces crema, texto en EB Garamond, botón de oro con texto verde profundo, 52 px. La primera foto carga `eager`; el acercamiento lento (`scale`, solo la diapositiva visible) es el único movimiento de fondo.
- **Las cintas.** Una banda de verde profundo con borde fino de oro arriba y abajo y frases en Jost 14 px oro arena (5,38:1) que corren de derecha a izquierda en 45 s, con un rombo fino de oro entre frase y frase. Se detiene al pasar el cursor. Dice lo que está pasando ("Dos piezas, 5 %"), nunca una cifra que la base no haya dado. Sin ofertas, no sale.
- **El título de sección.** Fraunces con dos líneas finas de oro debajo: el ornamento de la casa. Las secciones entran una vez con un fundido de 600 ms y 14 px de subida (`lp-aparece`).
- **El estuche** ("Abre tu estuche"). Un estuche dibujado en línea (SVG, 280 px como máximo, 240 × 150): cuerpo en panel con borde de oro-texto, filigrana y broche de oro arena. Al tocarlo la tapa gira (`rotateX`, 1 s), la joya aparece a línea y un destello de oro arena crece y se apaga. Debajo, el código de hoy en Fraunces con 0,08 em entre letras, en oro-texto. Una vez al día por visitante; solo `transform` y `opacity`, y quieto con movimiento reducido.
- **La cinta "Oferta".** Sobre la foto de una tarjeta con oferta: una píldora de oro arena con texto verde profundo (5,38:1), Jost 12 px en mayúsculas, pegada al borde izquierdo (radio solo a la derecha), a 12 px de arriba. Dice el porcentaje; el precio de oferta va debajo, del mismo tamaño en bolívares y en $ BCV, con el de siempre tachado.
- **La ventana del código** (`VentanaOferta`, `Dialogo`). Una hoja centrada sobre un fondo de verde profundo velado: las fotos de las piezas juntas, cada línea con su precio tachado y el de oferta, el total y **el código grande** en una caja de panel con borde de oro arena: rótulo en label secundario, `LUX-XXXXXX` en Fraunces 28 px con 0,12 em entre letras, "Guárdalo con una captura: sirve también en la tienda" y "Vence el…" en hora de Caracas. Atrapa el foco, cierra con Escape, devuelve el foco y bloquea el scroll de abajo. Dos botones: "Ver mi pedido" y "Seguir viendo".
- **Las demás secciones.** Quiénes somos (foto con marco fino de oro por dentro y texto), Lo que buscamos (banda verde con texto grande; la foto, si la hay, va de fondo y muy apagada), Materiales (tres tarjetas con foto y un icono de verde con oro a caballo entre la foto y el texto), Galería (carrusel con dos flechas y barra visible), Video (`muted loop`, play solo visible) y Redes. Todas respetan que **una sección no lleva dinero escrito a mano**.
- **Quieta.** Con `prefers-reduced-motion` no se mueve nada: ni la portada, ni la cinta, ni el estuche, ni el fundido.

### El panel Landing (administración)
`/admin/landing`, en el menú junto a Textos, con la densidad del administrador (`panel-landing.css`, 40 px, texto 15 px) y usable en el teléfono: una columna bajo 640 px. Tres pestañas: **Secciones** (una fila por sección con el interruptor "Sale", Subir, Bajar, Editar y Borrar con confirmación; la que está escondida va sobre fondo `panel`), **Ofertas** (el interruptor general, las nueve cifras con lo que hace cada una y qué deja de salir si queda vacía, las ofertas de la casa, la Selección y los combos) y **Resultados** (el mes, los códigos con "Anular" y lo más mirado). Cada foto lleva su vista previa y su texto alternativo. "Ver la landing" la abre en otra pestaña.

### Código (mostrador)
`/venta/codigo`, de las dos caras, con la densidad táctil (`codigo.css`): campo de 56 px y texto de 18 px en Fraunces 600 con 0,08 em entre letras y mayúsculas, un botón de 56 px, y el resultado en un aviso con el estado dicho en palabras ("Sirve", "Ya se usó…", "Venció el…", "La tienda lo anuló", "Una pieza ya no está", "No existe: revisa las letras"). Cuando sirve: cada pieza con su foto de 72 px, dónde hay libres y el precio de oferta en bolívares y en $ BCV del mismo tamaño, y "Pasar al cobro". Nunca la palabra piso, margen ni costo.

## Do's and Don'ts

### Do:
- **Do** poner todo precio en Fraunces 600 con `tabular-nums`.
- **Do** decir de qué dólar es cada "$": BCV o Binance.
- **Do** poner el precio en bolívares y en $ BCV del mismo tamaño en todo catálogo y en la vitrina.
- **Do** poner el tercer precio, el de $ Binance, solo en el mostrador y en la administración, un paso más chico. Nunca en lo que ve la clienta: el catálogo público, el PDF y la vitrina.
- **Do** acompañar todo gesto con un botón visible que haga lo mismo.
- **Do** medir el contraste contra el fondo real antes de usar un color para leer; 4,5:1 mínimo, sin excepción.
- **Do** usar la variante de texto (`salvia-texto`, `oro-texto`, `alerta-texto`) sobre fondo claro.
- **Do** hacer píldora todo botón, etiqueta y filtro.
- **Do** teñir toda sombra de verde profundo y limitarla a los tres pasos.
- **Do** cambiar una tabla por fichas en el teléfono y decidir qué datos se caen.
- **Do** poner la navegación y las acciones principales abajo en el teléfono.
- **Do** envolver un juego pequeño de pestañas o filtros; si no cabe en dos líneas, deslizarlo con la barra visible.
- **Do** escribir el error junto a su campo, diciendo qué pasó y cómo se arregla.
- **Do** quitarle un elemento a cada pantalla antes de darla por terminada.
- **Do** poner el texto de la portada de la landing sobre verde profundo liso, debajo o al lado de la foto, y la ventana de un código con foco atrapado y el código grande para guardarlo.

### Don't:
- **Don't** usar oro como texto sobre crema o blanco.
- **Don't** usar salvia (`#7F9492`) como color de texto: es de líneas y bordes.
- **Don't** inventar un color, un tamaño de letra ni un radio fuera de las escalas.
- **Don't** meter tarjeta dentro de tarjeta ni franjas laterales de color como acento.
- **Don't** usar degradados decorativos, sombras grises o dramáticas, emojis ni animación de relleno.
- **Don't** aplicar EB Garamond a etiquetas, botones o datos, ni Fraunces a párrafos.
- **Don't** usar filas alternas en tablas: compiten con el hover.
- **Don't** poner nada crítico en la esquina superior izquierda del teléfono.
- **Don't** poner el logo de SGS ni reproducir certificados del proveedor en piezas de la marca.
- **Don't** poner texto encima de una foto de la landing: el contraste dependería de la foto que suba el dueño.
- **Don't** mover nada en la landing con otra propiedad que `transform` y `opacity`, ni dejarla moverse con `prefers-reduced-motion`.

## Administración

La barra lateral reúne Inicio, Dinero, Ventas y pedidos, Mercancía, Clientes y cobros, Plan y precios, y Configuración. En móvil aparecen Inicio, Dinero, Ventas, Stock y Más. Los enlaces de cada destino van junto al contenido.

Inicio presenta cifras enlazadas y tareas ordenadas por urgencia. Dinero muestra el período, la moneda y el resumen antes de los controles de fecha y Excel. Los enlaces de una banda oscura usan crema y reciben foco en oro arena. Los controles de Dinero mantienen su nombre accesible y envuelven su texto cuando lo requiere el ancho.
