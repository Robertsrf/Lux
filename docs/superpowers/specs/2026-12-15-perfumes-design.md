# Perfumes con su ficha olfativa, y fotos para descargar

15/12/2026. Pedido del dueño: "vamos a añadir los perfumes al sistema, me
gustaría como Fragrantica". SQL nuevo: `esquema-perfumes.sql` (#79).

## Para qué

Lux empieza a vender perfumes. Un perfume no se vende por su foto como una
joya: se vende por cómo huele, y eso se cuenta con sus acordes (frutal,
amaderado, picante...), su pirámide de notas (salida, corazón, fondo) con
una fotito de cada ingrediente, y una descripción. El dueño quiere eso
visible en el catálogo y quiere sacar de cada perfume una imagen lista para
promocionar y vender. De paso, quiere poder descargar en HD la foto de
cualquier pieza, joya o perfume.

Todo en español.

## Objetivos

1. **El perfume es un producto como cualquiera**: categoría `perfume` en el
   formulario de siempre, con precio, costo, grupo, existencia, lote,
   variantes (50 ml / 100 ml), `para` (dama, caballero, unisex), mostrador,
   catálogo, pedidos. Ninguna regla de dinero cambia.
2. **Su ficha olfativa**, por PRODUCTO (`coalesce(familia_id, id)`, como
   `producto_enlaces`): la comparten todas sus medidas.
   - Descripción (la escribe el dueño).
   - Acordes, en orden de fuerza. Cada acorde tiene su nombre y su color.
   - Notas por nivel: salida, corazón y fondo. O una sola lista ("Notas")
     cuando el perfume no tiene pirámide, como pasa en Fragrantica.
   - Perfil, todo opcional: duración (suave, moderada, duradera, muy
     duradera), estela (suave, moderada, fuerte, enorme), estaciones
     (primavera, verano, otoño, invierno) y momento (día, noche).
3. **La biblioteca de notas y de acordes**. Cada nota (bergamota, vainilla...)
   se carga una vez, con su foto, y se reutiliza en todos los perfumes. Los
   acordes también, con su color. La biblioteca crece sola con el uso.
4. **"Pegar desde Fragrantica"**. En el formulario, el dueño pega el texto que
   copió de la página del perfume en fragrantica.es (los acordes principales y
   la pirámide). El sistema lo separa por nivel, reconoce las notas y los
   acordes que ya tiene (sin importar mayúsculas ni acentos) y propone crear
   los que faltan. Las notas nuevas quedan sin foto hasta que el dueño se la
   pone. Antes de guardar, el dueño ve el resultado y lo corrige a mano
   (quitar, agregar desde la biblioteca, mover de nivel, reordenar).
5. **En el catálogo**, la página de un perfume (`?pieza=`) enseña la ficha a
   la vista: las barras de acordes con su color, la pirámide con la foto de
   cada nota, el perfil con iconos y la descripción.
6. **Descargar en HD**:
   - La foto de cualquier pieza, joya o perfume, al tamaño guardado (1800 px
     de lado mayor), como JPG.
   - Del perfume, también **la imagen para vender**: el frasco, su nombre, los
     acordes en barras, la pirámide con las fotitos de las notas y el perfil,
     en una sola imagen. Dos formatos: estado de WhatsApp (1440 × 2560) y
     publicación (1080 × 1350). Sin precio: el precio cambia con la tasa, y
     una imagen ya compartida no se actualiza.
   - Dónde: en la **administración** (Inventario y formulario), en el
     **Mostrador** (el visor de cada pieza) y en el **panel del revendedor**
     (donde ve sus piezas). No en el catálogo público (decisión del dueño).
   - La imagen que baja un **revendedor** lleva su marca (su nombre o su
     logo) y "Lux by Emory" en pequeño, como su catálogo; ningún contacto de
     Lux (decisión del dueño).

## Lo que no se hace

- **No se lee Fragrantica desde el sistema.** El sitio es estático, y una
  función de servidor que leyera fragrantica.es choca con su bloqueo de
  Cloudflare: funcionaría unos días y dejaría de funcionar sin avisar. Copiar
  sus fotos y sus descripciones, además, va contra sus condiciones. Por eso
  solo se toman los NOMBRES de notas y acordes, pegados a mano. La foto de
  cada nota es de Lux y la descripción la escribe el dueño.
- Nada de votos, reseñas ni puntuaciones.
- Ni la vitrina ni el catálogo de los revendedores enseñan la ficha por ahora.
  El dueño lo puede pedir después; el componente de la ficha queda listo para
  reutilizarse.
- El PDF del catálogo no cambia.

## Lo que haría que esto fallara aunque funcione

- Una nota sin foto que sale como un hueco feo en el catálogo o en la imagen
  para vender. Sin foto, la nota sale como un círculo con su inicial, en el
  tono del primer acorde del perfume.
- Una imagen para vender que se ve casera ("parece Publisher", como dijo el
  dueño de las franelas). Manda el sistema de Lux: Fraunces, EB Garamond y
  Jost, el fondo papel, el verde y el oro, mucho aire, y el frasco como
  protagonista.
- Texto que no se lee: 4,5:1 medido, también la letra sobre el color de cada
  barra de acorde (si el color del acorde no aguanta letra, el nombre va
  fuera de la barra).
- Un perfume a medio llenar que tumba la página: sin ficha, la página sale
  como la de cualquier pieza.

## Cómo (decidido)

**Enfoques considerados** (el dueño eligió el B):
- A. Solo la biblioteca, elegida a mano: simple, pero lento de llenar.
- **B. La biblioteca y pegar el texto de fragrantica.es**: casi tan rápido
  como poner el enlace, y no depende de nadie.
- C. Leer el enlace desde el servidor: frágil y contra las condiciones de
  Fragrantica.

**Base de datos** (`esquema-perfumes.sql`, #79). Todo revocado a `anon` y
`authenticated` para escribir; se escribe solo por funciones `admin_*` con su
guardián `es_admin()`. Ninguna columna de costo.
- `perfume_notas` (id, nombre, clave única normalizada sin acentos ni
  mayúsculas, foto_path, foto_thumb_path).
- `perfume_acordes` (id, nombre, clave única, color `#rrggbb`). Se siembran los
  acordes más comunes con un color cada uno; los que lleguen pegados y no
  estén se crean con un color neutro que el dueño cambia.
- `perfume_fichas` (familia pk, descripcion, duracion, estela, estaciones
  text[], momento text[], quién y cuándo). `check` de cada lista de valores.
- `perfume_ficha_acordes` (familia, acorde, orden) y `perfume_ficha_notas`
  (familia, nota, nivel `salida|corazon|fondo|general`, orden).
- Lectura pública (el catálogo es sin sesión): `v_perfume_ficha`, una fila
  por familia con la descripción, el perfil, los acordes (nombre, color) y las
  notas (nombre, nivel, foto) en json. `v_perfume_notas` y `v_perfume_acordes`
  (la biblioteca) para el personal.
- Escritura: `admin_guardar_ficha_perfume(familia, descripcion, perfil,
  acordes, notas)` reemplaza la ficha entera en una transacción (como
  `admin_enlaces_de`). `admin_guardar_nota(id, nombre, foto, thumb)` y
  `admin_guardar_acorde(id, nombre, color)` crean o cambian; las dos
  devuelven la existente si la clave ya está (pegar dos veces no duplica).
- `admin_respaldo` gana las cinco tablas.

**Fotos de las notas**: el mismo `procesarFoto`, en `fotos/notas/<clave>/`.
Se ven pequeñas: basta la miniatura de 600 px.

**Navegador**:
- `lib/perfumes.ts`, puro y probado: `leerFragrantica(texto)` (de texto
  pegado a `{ acordes[], notas: {nivel, nombre}[] }`; reconoce los títulos de
  fragrantica.es, "Acordes principales", "Notas de Salida", "Notas de
  Corazón", "Notas de Fondo", y sin títulos de nivel lo toma como "Notas"),
  `claveNota` (sin acentos ni mayúsculas) y el orden de las barras.
- `componentes/FichaPerfume.tsx`: la ficha a la vista, compartida por la
  página de la pieza y (más adelante) otros catálogos.
- `componentes/EditorPerfume.tsx`: la sección del formulario que sale solo
  con la categoría `perfume`. Pegar, revisar, elegir de la biblioteca, subir
  la foto de una nota nueva. La parte de armar (dije o base) no sale en un
  perfume.
- `lib/imagenPerfume.ts`: dibuja la imagen para vender en un `<canvas>` del
  navegador, sin librerías nuevas. Las fotos vienen del almacenamiento de
  Supabase, que ya está permitido en la política de seguridad
  (`img-src`), con `crossOrigin="anonymous"`. Espera a que carguen las letras
  (`document.fonts`) antes de dibujar.
- `componentes/Descargar.tsx`: el botón "Descargar foto" (y "Imagen para
  vender" en un perfume), que baja el archivo y lo guarda como JPG.

## Lo que decide quien construye

- El color de cada acorde sembrado (que se distingan entre sí y midan su
  contraste) y la lista de acordes iniciales (los de fragrantica.es).
- La composición exacta de la imagen para vender, dentro de lo dicho arriba.
  Se prueba con un perfume real antes de entregar.
- Dónde va exactamente el botón en el panel del revendedor.

## Llamadas mías (para que el dueño las revise)

- Las barras de acordes se dibujan por ORDEN (la primera, la más larga), no
  con un porcentaje que se escribe: Fragrantica no da cifras al copiar, y así
  el formulario no pide un número por acorde.
- La imagen para vender va sin precio.
- Las descargas son JPG, porque cualquier teléfono y WhatsApp las abren.
- La ficha es por producto, no por medida: 50 ml y 100 ml huelen igual.
