# Estado del proyecto

Cierre de la auditoría del 7 de septiembre de 2026. Este archivo responde a una
sola pregunta: si mañana otra persona toma este sistema, ¿qué necesita saber para
no romperlo?

Para instalarlo desde cero, **INSTALACION.md**. Para entender por qué es como es,
**PLAN.md**. Para convenciones de código y de dinero, las skills en
`.claude/skills/`. Esto es lo demás.

---

## 1. Qué es, en tres líneas

Sistema de inventario, punto de venta y catálogo de Lux by Emory, una joyería
hipoalergénica en Sabana de Mendoza, Venezuela. Vite, React 19, TypeScript
estricto, CSS plano sin Tailwind, Supabase detrás y Cloudflare delante. Tres
usuarios: dos administradores y una vendedora.

## 2. La regla que manda sobre todas

**La vendedora no puede ver un solo número de costo.** No es una preferencia de
interfaz: es la regla de negocio. Y no basta con esconderlo de la pantalla,
porque el sitio es estático y cualquiera puede abrir la consola del navegador y
consultar la base con su propia sesión.

Por eso los costos no se protegen en el código sino en Postgres, con tres capas:

1. Las tablas con costo (`modelos`, `lotes`, `venta_items`) están revocadas
   incluso para el administrador. Se leen por sus vistas.
2. Las vistas de costo filtran con `es_admin()` y son de definidor.
3. Las funciones que revelan costo están revocadas de `authenticated`.

Nada de esto lo comprueba el compilador. Se rompe callado. Por eso existe
`npm run verificar`, que es lo primero que hay que correr después de tocar una
vista, un permiso, una función o una política.

## 3. Las dos monedas, que es lo que más confunde

La mercancía se compra en dólares Binance. Los gastos de la tienda (alquiler,
sueldos, servicios) se pagan en dólares BCV. La brecha entre las dos tasas
multiplica **solo la mercancía**, nunca los gastos.

```
costo BCV = costo_puesto × brecha × merma + gastos_de_tienda
precio    = costo BCV / (1 − margen)
```

El objetivo de ganancia que fija el dueño es en dólares BCV. Confundir esto
infla todos los precios de la tienda a la vez, y ya pasó una vez.

## 4. Dónde está cada cosa

```
src/paginas/venta/       lo que usa la vendedora. Va en el bundle principal.
src/paginas/admin/       lo que usa el dueño. Viaja en archivos aparte.
src/paginas/publico/     el catálogo que se comparte por WhatsApp. Sin sesión.
src/paginas/revendedor/  el catálogo de cada revendedor (sin sesión) y su
                         panel, con su código. El panel viaja aparte.
src/lib/dinero.ts        toda la aritmética de dinero y tasas.
src/lib/tipos.ts         el contrato con cada vista de la base.
esquema*.sql             66 migraciones, en el orden de INSTALACION.md.
scripts/verificar.mjs    356 comprobaciones de seguridad (361 con LUX_REVENDEDOR).
scripts/pruebas/        `npm run pruebas`: las pruebas de lo que no es base (hoy
                        `lib/ofertas.ts`), con el ejecutor de Node, sin dependencias.
scripts/preparar-landing.mjs  prepara las fotos de public/landing/ (WebP, dos anchos).
public/landing/         las fotos de la landing, 17 en dos anchos (1600 y 800 px).
scripts/respaldar.mjs    el respaldo, por HTTPS.
```

Cuatro archivos `.sql` están **sellados**: lanzan excepción en su primera línea.
Se quedan como historia. INSTALACION.md dice cuáles y por qué.

## 5. Estado al cerrar la auditoría

Todo lo diagnosticado está corregido o anotado como pendiente del dueño.

```
carga de la clienta       ≈183 KB → ≈159 KB gzip
login de la vendedora     3 viajes → 1 viaje
filtro del catálogo       88 filas → 11 filas
funciones de costo abiertas   3 → 0
índices de clave foránea que faltaban   10 → 0
modelos activos sin lote      1 → 0
tsc, npm audit, npm run verificar    limpios
```

Pendiente, y le toca al dueño:

1. Cambiar el PIN de la vendedora. El actual está en el historial público de
   git. Entró en `c93d5c1` y se borró en `b66203b`, dentro de un script de
   verificación desechable; los mensajes de esos dos commits hablan de otra
   cosa, así que se encuentran con `git log --all -S "<la contraseña>"` y no
   leyendo el historial. Borrarlo del árbol no lo borra del historial: mientras
   el PIN no cambie, sigue ahí para quien lo busque. Se cambia con
   `node scripts/derivar-pin.mjs <PIN>` y pegando el resultado en Supabase.
   El código del administrador nunca entró al historial: comprobado.
2. Distinguir dos piezas activas que se llaman igual, `CIN-G25-001` y
   `CIN-G14-002`. El `update` está escrito y comentado al final de
   `esquema-correcciones-datos.sql`. No se hizo porque nada en los datos dice
   qué las diferencia, y no se inventan datos del catálogo.
3. Registrar una venta de prueba y anularla, para confirmar de primera mano que
   cerrar las funciones de costo no afectó el cobro. La evidencia indirecta dice
   que no, pero es indirecta.
4. Retirar `cobrar_con_abono` (la venta a crédito de "Pagó una parte") con la
   tienda cerrada, cuando ningún teléfono tenga el navegador de antes del
   apartado (30/09/2026). Se quedó viva solo para ese navegador: la pantalla ya
   no la ofrece, pero desde la consola todavía se podría vender a crédito.

## 6. Trampas que ya mordieron

Se documentan porque ninguna da error al escribirla.

**`create or replace view` solo sabe añadir columnas al final.** Si metes una en
medio, Postgres lo lee como un renombrado y se niega con `42P16`. Toda columna
nueva va al final, aunque quede fea.

**Una vista no te presta su permiso para ejecutar funciones.** Postgres comprueba
el `EXECUTE` contra quien consulta. Dentro de una función `security definer`, en
cambio, lo comprueba contra el dueño. De ahí sale el patrón de
`costo_operativo_admin()`: la envoltura existe porque revocar la función cruda a
secas habría dejado al administrador sin sus propias pantallas.

**`es_admin()` mira `auth.uid()`, no el rol de Postgres.** Sigue dando falso
dentro de una función de definidor. Poner el guardián dentro de una función que
usa la venta rompe la venta.

**Un agregado sin `GROUP BY` devuelve una fila aunque no entre ninguna.** Un
`where es_admin()` no alcanza ahí: hace falta `having es_admin()`. Así se le
escapaba una fila a la vendedora en `v_valor_inventario`.

**Los heredoc de Bash se comen las barras invertidas.** Así entró
`/^d{4}$/` donde iba `/^\d{4}$/`, un patrón que busca la palabra "dddd" y nunca
coincide con un PIN. Para editar código con barras invertidas, usa la herramienta
de edición, no un heredoc.

**Todos los `useMemo` van antes del primer `return` temprano.** Si no, React
lanza el error 310 en producción y no en desarrollo.

---

## 7. Cómo mantenerlo sano

### Respaldos

```bash
npm run respaldo            # datos y esquema, unos 8 segundos
npm run respaldo --fotos    # además las fotos, unos 2 minutos
```

Escribe en `../Respaldos Lux/<fecha>/`, **fuera del repositorio**, porque el
repositorio es público y el respaldo lleva cédulas y teléfonos de clientas
—ahora también los del maestro `clientes`, no solo los de un pedido suelto, y
desde el apartado los abonos, la caja y lo de los revendedores—,
costos y márgenes. El `.gitignore` tiene esa carpeta como cinturón por si alguien
cambia el destino.

Cadencia razonable: uno con fotos al cargar cada lote nuevo, y uno sin fotos
cada semana en que haya ventas. Sale con código 1 si algo falló, así que si
termina en silencio es que está completo.

El plan gratuito de Supabase no ofrece descarga de respaldos y el puerto 5432
está filtrado en la red de la tienda, por eso el respaldo va por HTTPS. Si algún
día se abre ese puerto, `pg_dump` sigue siendo mejor y este script sobra.

### Ventas, abonos y devoluciones (#86)

La fase 2 se preparó sobre el último despliegue de GitHub (`f3524c0`) y la
migración #85 de la rama de implementación. Se contrastaron en solo lectura
62 definiciones de funciones y vistas contra Supabase. Las 62 coincidieron
con la instalación #84. El recuento vigente dio cero salidas activas de
devolución, notas de crédito y retiros o cierres con devolución en los
registros examinados. Las salidas antiguas sin padre quedan para revisión en
`v_devoluciones_por_conciliar` cuando existan.

`npm run pruebas` incluye regresiones de #86 sobre la instalación completa
en PGlite. PostgreSQL 17.6 con dos conexiones comprobó el bloqueo efectivo
en doble anulación, anulación contra devolución, doble devolución, edición
desde una pestaña desactualizada, doble abono y doble confirmación. En el
ejemplo de tres piezas de $10 BCV con $25 BCV recibidos, las salidas son $5
y $10 BCV. Quedan una pieza, $10 BCV de pago neto y deuda de cero.

Publicación pendiente. Aplicar #85 y #86 en ese orden antes de publicar la
interfaz de la rama y correr la verificación con un Supabase de ensayo.

### Dependencias

```bash
npm outdated
npm audit --omit=dev
```

Al 14/10/2026, cero vulnerabilidades, también en las de desarrollo (`sharp`
y `source-map-js` se subieron de parche ese día). La que hay que vigilar de
verdad es `@supabase/supabase-js`, porque es la que habla con la base y la que
sostiene la sesión. Las mayores de `vite` y `typescript` no corren prisa: este
proyecto verifica la interfaz con `npm run pruebas` y el acceso SQL con una base aislada.

**`uqr` va fijado en `0.1.2`, sin `^`.** Dibuja el QR de la vitrina. La 0.1.3
salió en abril de 2026 después de dos años y medio sin versiones, y un paquete
que despierta así es justo el patrón de una cuenta comprometida. Antes de
subirlo: leer su código (es uno solo, `dist/index.mjs`) y buscar `fetch`,
`eval` o `localStorage`, que hoy no tiene.

**`write-excel-file` va fijado en `4.1.23`, sin `^`.** Se carga al tocar
"Descargar Excel" (`import()` en `lib/excelCuentas.ts`) por su entrada
`/browser`, que arma el `.xlsx` con `fflate`. La fase 1 también actualizó
React Router a `7.18.5`, `es-toolkit` a `1.54.0` y Vite a `7.3.8`.
La auditoría de npm quedó con cero alertas.

**La política de seguridad de contenido** (`vite.config.ts`, solo al
construir) dice que la página carga cosas de sí misma y del proyecto de
Supabase, nada más. Si una dependencia nueva necesita otro origen (un CDN, un
servicio de analítica), no va a funcionar en producción aunque funcione con
`npm run dev`: hay que añadir el origen allí, sabiendo por qué. Así se descubrió
que la compresión de fotos bajaba código de cdn.jsdelivr.net en cada subida.

Después de subir cualquier dependencia: `npm run build`, entrar con las dos
sesiones y abrir el catálogo público sin sesión.
Las pruebas SQL de `npm run pruebas` usan PGlite como dependencia de desarrollo y aplican los SQL de INSTALACION.md. Las pruebas de pantalla pueden usar `playwright-core` desde un entorno separado.


### Vigilancia

No hay monitoreo automático y para una tienda de este tamaño tampoco hace falta.
Lo que sí hace falta es correr esto en los momentos correctos:

```bash
npm run verificar     # después de tocar vistas, permisos, funciones o políticas
npm run build         # antes de publicar
```

`verificar` sale con código 1 si algo se abrió, así que sirve dentro de un hook
de git o del workflow de despliegue si algún día se quiere automático.

Dentro del sistema, la pantalla **Verificación** hace comprobaciones parecidas
desde el navegador, con la sesión que tengas abierta. Es de administrador.

### Lo que caduca solo

**El dominio `luxbyemory.com` se renueva cada año en Namecheap** (comprado en
noviembre de 2026; la fecha exacta, en Namecheap → Domain List). Si vence se
cae todo: la tienda, `entrar.` y los catálogos de los revendedores. La
renovación automática va encendida; si la tarjeta cambia, se actualiza allí.

**Cloudflare** sirve el sitio. A partir de la fase 10, el Worker procesa las rutas HTML, `robots.txt` y `sitemap.xml`. Las carpetas `/assets/`, `/landing/` y `/marca/` se sirven directamente. El token de GitHub (`CLOUDFLARE_API_TOKEN`) no caduca salvo que se
le ponga fecha; si se borra o se cambia, el despliegue falla con un aviso y el
sitio sigue con la última versión. `wrangler` (4.157.0) y la acción
`cloudflare/wrangler-action` (commit de la v3.15.0) van fijados en
`desplegar.yml`: se suben a mano. **GitHub Pages** queda solo como reenvío de
`robertsrf.github.io/Lux/#/...`, que sale en imágenes publicadas del 17/11/2026.

**Las fotos de la landing** (`public/landing/`) vienen de los catálogos de los proveedores, con su permiso, y se usan **sin marca ni logo** (nada de SGS ni de proveedor: el cerebro de marca lo prohíbe). Las prepara `scripts/preparar-landing.mjs` (WebP calidad 78, 1600 y 800 px, sin metadatos, con tope de 300 y 120 KB). Para cambiar una, el dueño sube la suya desde el panel Landing al bucket; las del sitio solo se reemplazan en el repo.

**Las tasas.** El precio en bolívares sale de la tasa vigente. Si nadie la
actualiza, los precios quedan viejos sin avisar. Las ventas ya registradas no se
tocan: guardan su tasa congelada, y eso es a propósito.

**Supabase pausa el proyecto gratuito tras unos 7 días sin actividad.** Si la
tienda vende a diario no ocurre. Si ocurre, se reactiva con un clic y no se
pierde nada.

**El PIN.** Cada vendedora del local tiene el suyo, de seis dígitos, dentro de su
código de ocho. Cuando una se va, se **pausa** en Vendedoras (sus ventas se
quedan); si alguien vio el código de otra, se le da **PIN nuevo**. El sitio es
estático y cualquiera puede leer la receta en el bundle: aguanta porque una
vendedora no puede ver costos ni borrar nada, no porque el PIN sea fuerte. La
cuenta de antes, de cuatro dígitos, conviene pasarla a código propio desde
Vendedoras. Los administradores usan contraseña larga real, y eso no se cambia
por comodidad.

**La función de servidor `vendedoras`.** Si se cambia
`supabase/functions/vendedoras/index.ts`, hay que publicarla otra vez
(INSTALACION.md, 3.1): el despliegue a Cloudflare no la sube.

**La sesión de un revendedor.** Dura 30 días desde la última vez que entró; después
vuelve a escribir su código. Si un revendedor deja de trabajar con la tienda, se
**pausa** en Revendedores (su catálogo deja de verse y su sesión se cierra en el
acto) o se le da **código nuevo** si cree que alguien vio el suyo. No se borra:
sus apartados y ventas son histórico.

**El conteo a medias.** Lo que la vendedora cuenta vive en su teléfono hasta que
lo guarda, por ubicación. Si lo deja a medias más de 72 horas se descarta solo:
la foto de lo que había ya no es la de hoy. Si cambia de teléfono, empieza otra
vez.

**Una versión nueva con el sistema abierto.** Al publicar, quien tenía una
pantalla abierta conserva la versión vieja; al entrar a una pantalla que se
carga aparte (Reportes, la vitrina), la página se recarga sola una vez
(`LimiteDeError`). Si a los cinco minutos vuelve a fallar, deja el aviso con el
botón Recargar en vez de entrar en un bucle.

**Los códigos de oferta.** Vencen solos a los `oferta_dias_validez` días (3); no hace falta limpiarlos y no se borran: son historia de lo que se rebajó. Un pedido vencido con dinero retiene su código hasta que se archive o se cancele (CLAUDE.md, Trampas). Si las ofertas se apagan (`ofertas_encendidas` en 0), los códigos ya dados se siguen respetando hasta que vencen.

**Los apartados de revendedores.** El catálogo aplica el plazo para reportar el pago, luego el plazo para pagarle a Lux cuando corresponda. Al vencer una reserva abierta, las unidades vuelven a estar disponibles en su inventario de origen. «Apartado por revendedores» muestra las unidades de Lux comprometidas mientras dure la reserva.
