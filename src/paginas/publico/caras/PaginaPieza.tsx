import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { fuenteFoto } from '../../../lib/fotos';
import { cuadroDe, nombreConVariante, nombreDeTipo } from '../../../lib/familias';
import type { Familia } from '../../../lib/familias';
import { formatearBcv, formatearBs } from '../../../lib/dinero';
import { direcciones, rutaDelCatalogo } from '../../../lib/direccion';
import { urlTienda } from '../../../lib/dominio';
import { enlaceCompartirPieza, rutaDePieza, textoParaCompartir } from '../../../lib/pieza';
import { caracteristicas, destacadoDe, esJoya, tipoDe } from '../../../lib/tiposProducto';
import type { FotoFicha } from '../../../lib/tiposProducto';
import { useFichaProducto, useTiposProducto } from '../../../hooks/useTiposProducto';
import type { FotoAmpliada } from '../../../componentes/VisorFoto';
import type { ModeloProximo, ModeloPublico } from '../../../lib/tipos';
import type { CatalogoLux } from '../useCatalogoLux';
import { IcoCompartir, IcoMas, IcoMenos, IcoVolver } from './iconos';
import { FichaOlfativa } from '../../../componentes/FichaOlfativa';
import { useFichaPerfume } from '../../../hooks/useFichaPerfume';

type Pieza = ModeloPublico | ModeloProximo;

/** La ficha del visor a pantalla completa (el zoom), hecha de la familia y sus fotos extra (#83). */
function fichaDe(f: Familia<Pieza>, fotosExtra: FotoFicha[], materiales: string | null, proxima: boolean): FotoAmpliada {
  const portada = f.variantes.find((v) => v.foto_path || v.foto_thumb_path) ?? f.cabeza;
  const base = f.variantes.map((v) => ({
    id: v.id,
    etiqueta: v.variante,
    path: v.foto_path ?? portada.foto_path ?? null,
    thumbPath: v.foto_thumb_path ?? portada.foto_thumb_path ?? null,
    bs: v.precio_bs,
    bcv: v.precio_usd,
    ...(!proxima ? { quedan: (v as ModeloPublico).disponible } : {}),
    nota: proxima ? 'Próximamente: todavía no se puede pedir' : v.variantes_nota,
  }));
  const vistas = new Set(base.map((b) => b.path ?? b.thumbPath).filter(Boolean));
  const extra = fotosExtra
    .filter((x) => {
      const k = x.foto_path || x.foto_thumb_path;
      if (!k || vistas.has(k)) return false;
      vistas.add(k);
      return true;
    })
    .map((x, idx) => ({
      id: f.cabeza.id,
      etiqueta: `Foto ${base.length + idx + 1}`,
      path: x.foto_path,
      thumbPath: x.foto_thumb_path,
      bs: f.cabeza.precio_bs,
      bcv: f.cabeza.precio_usd,
      ...(!proxima ? { quedan: (f.cabeza as ModeloPublico).disponible } : {}),
      nota: proxima ? 'Próximamente: todavía no se puede pedir' : f.cabeza.variantes_nota,
    }));
  return {
    clave: f.clave,
    nombre: f.cabeza.nombre,
    categoria: f.cabeza.categoria,
    materiales,
    variantes: [...base, ...extra],
  };
}

/**
 * La página de un producto (fase 10 + #83, `?pieza=<id>`): galería deslizable
 * con miniaturas (variantes + hasta 8 fotos adicionales), marca, características
 * dinámicas según el tipo (reloj, cartera, perfume, joya...), precio en Bs y
 * $ BCV, opciones, "Agregar" y ficha olfativa en perfumes.
 */
export function PaginaPieza({ c, alAmpliar }: { c: CatalogoLux; alAmpliar: (ficha: FotoAmpliada, proxima: boolean) => void }) {
  const estado = c.piezaCargada;
  const titulo = useRef<HTMLHeadingElement>(null);
  const familia = estado && (estado.estado === 'venta' || estado.estado === 'proxima') ? (estado.familia as Familia<Pieza>) : null;
  const proxima = estado?.estado === 'proxima';
  const [elegida, setElegida] = useState<number | null>(null);
  const [fotoActiva, setFotoActiva] = useState(0);
  const sel = familia ? (familia.variantes.find((v) => v.id === (elegida ?? (estado as { abierta: number }).abierta)) ?? familia.cabeza) : null;
  const { abrir: mirar, cerrar: dejarDeMirar } = c.miradas;
  const fila = useRef<HTMLDivElement>(null);

  // Todos los hooks antes de cualquier return temprano (regla de React 19 / lux-codigo).
  const tipos = useTiposProducto();
  const fichaProd = useFichaProducto(familia ? familia.clave : null);
  const esPerfume = familia?.cabeza.categoria === 'perfume';
  const fichaOlfativa = useFichaPerfume(esPerfume ? familia!.clave : null);

  // Las fotos, sin repetir: la de cada medida más las fotos extra de la ficha (#83).
  const fotos = useMemo(() => {
    if (!familia) return [];
    const vistas = new Set<string>();
    const salida: { clave: string; modeloId: number | null; foto: ReturnType<typeof fuenteFoto>; mini: ReturnType<typeof fuenteFoto> }[] = [];
    for (const v of familia.variantes) {
      const k = v.foto_path ?? v.foto_thumb_path;
      if (!k || vistas.has(k)) continue;
      vistas.add(k);
      salida.push({
        clave: `m-${v.id}`,
        modeloId: v.id,
        foto: fuenteFoto(v.foto_path, v.foto_thumb_path, '(max-width: 900px) 100vw, 560px'),
        mini: fuenteFoto(v.foto_thumb_path, v.foto_path, '72px'),
      });
    }
    for (const [idx, fx] of (fichaProd?.fotos ?? []).entries()) {
      const k = fx.foto_path || fx.foto_thumb_path;
      if (!k || vistas.has(k)) continue;
      vistas.add(k);
      salida.push({
        clave: `x-${idx}-${k}`,
        modeloId: null,
        foto: fuenteFoto(fx.foto_path, fx.foto_thumb_path, '(max-width: 900px) 100vw, 560px'),
        mini: fuenteFoto(fx.foto_thumb_path, fx.foto_path, '72px'),
      });
    }
    return salida;
  }, [familia, fichaProd?.fotos]);

  const grupos = useMemo(() => (familia ? cuadroDe(familia.variantes.map((v) => v.variante ?? 'Opción ' + (familia.variantes.indexOf(v) + 1))) : null), [familia]);

  useEffect(() => { titulo.current?.focus({ preventScroll: true }); }, [familia?.clave]);
  useEffect(() => { setElegida(null); setFotoActiva(0); }, [c.pieza]);
  useEffect(() => {
    if (!sel || proxima) return;
    mirar(sel.id);
    return () => dejarDeMirar();
  }, [sel?.id, proxima, mirar, dejarDeMirar]);

  function irAFoto(indice: number) {
    setFotoActiva(indice);
    const caja = fila.current;
    if (caja) {
      caja.scrollTo({
        left: caja.clientWidth * indice,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    }
  }

  function elegir(id: number) {
    setElegida(id);
    const i = fotos.findIndex((f) => f.modeloId === id);
    if (i >= 0) irAFoto(i);
  }

  const volver = (
    <button type="button" className="pub-boton-volver" onClick={c.cerrarPieza}>
      <IcoVolver />
      <span>Volver al catálogo</span>
    </button>
  );

  if (!estado || estado.estado === 'cargando') {
    return <div className="pub-contenedor pub-pieza" role="status" aria-busy="true">{volver}<p className="pub-secundario">Trayendo el producto…</p></div>;
  }
  if (!familia || !sel) {
    return (
      <div className="pub-contenedor pub-pieza pub-pieza--vacia">
        {volver}
        <h1 className="pub-titulo pub-titulo--medio" ref={titulo} tabIndex={-1}>
          {estado.estado === 'error' ? 'No pudimos abrir este producto' : 'Este producto ya no está disponible'}
        </h1>
        <p className="pub-prosa">{estado.estado === 'error' ? 'Revisa tu conexión y vuelve a intentarlo.' : 'Puedes volver al catálogo para ver los productos disponibles.'}</p>
        <div className="pub-pieza__acciones">
          {estado.estado === 'error' ? <button type="button" className="pub-boton" onClick={c.reintentarPieza}>Volver a intentar</button> : null}
          <button type="button" className={estado.estado === 'error' ? 'pub-boton pub-boton--claro' : 'pub-boton'} onClick={c.cerrarPieza}>Ver el catálogo</button>
        </div>
      </div>
    );
  }

  const tipo = tipoDe(sel.categoria, tipos);
  const joya = esJoya(sel.categoria, tipos);
  const marca = destacadoDe(tipo, fichaProd?.valores);
  const listaCaract = caracteristicas(tipo, fichaProd?.valores);
  const unica = familia.variantes.length === 1;
  const nombre = unica ? nombreConVariante(sel.nombre, sel.variante) : sel.nombre;
  const venta = proxima ? null : (sel as ModeloPublico);
  const disponible = venta?.disponible ?? 0;
  const llevas = c.seleccion.get(sel.id) ?? 0;
  const agotada = !proxima && llevas >= disponible;
  const url = urlTienda(direcciones(), rutaDePieza(rutaDelCatalogo(), sel.id, null));
  const compartir = (e: MouseEvent<HTMLAnchorElement>) => {
    if (typeof navigator.share !== 'function') return;
    e.preventDefault();
    void navigator.share({ title: nombre, text: textoParaCompartir(nombre, url, tipo.singular) }).catch(() => undefined);
  };
  const esBase = joya && venta?.armado === 'base';
  const materiales = joya ? (c.textos.materiales_corto?.trim() || null) : (tipo.materiales ?? null);
  const descripcionExtra = fichaProd?.descripcion?.trim() || null;
  const ampliar = () => alAmpliar(fichaDe(familia, fichaProd?.fotos ?? [], materiales, proxima), proxima);
  const etiquetaRubro = joya ? nombreDeTipo(sel.categoria) : tipo.singular;
  const tramoMenor = joya
    ? c.tramos.filter((t) => t.activo).sort((a, b) => a.min_piezas - b.min_piezas)[0] ?? null
    : null;

  return (
    <article className="pub-pieza">
      <div className="pub-contenedor">{volver}</div>
      <div className="pub-pieza__rejilla">
        <div className="pub-pieza__fotos">
          <div
            className="pub-pieza__fila"
            ref={fila}
            onScroll={() => {
              const el = fila.current;
              if (el && el.clientWidth > 0) setFotoActiva(Math.round(el.scrollLeft / el.clientWidth));
            }}
          >
            {fotos.length > 0 ? fotos.map((f, i) => (
              <button key={f.clave} type="button" className="pub-pieza__foto" onClick={ampliar} aria-label={`Ver de cerca ${nombre}${fotos.length > 1 ? `, foto ${i + 1} de ${fotos.length}` : ''}`}>
                {f.foto ? <img {...f.foto} alt="" className={i === 0 ? 'pub-pieza__primera' : undefined} /> : null}
              </button>
            )) : <span className="pub-pieza__foto" />}
          </div>
          {fotos.length > 1 ? (
            <div className="pub-pieza__tira" role="group" aria-label="Fotos del producto">
              {fotos.map((f, i) => (
                <button
                  key={f.clave}
                  type="button"
                  className={i === fotoActiva ? 'pub-pieza__mini pub-pieza__mini--activa' : 'pub-pieza__mini'}
                  aria-label={`Ver foto ${i + 1} de ${fotos.length}`}
                  aria-current={i === fotoActiva ? 'true' : undefined}
                  onClick={() => irAFoto(i)}
                >
                  {f.mini ? <img {...f.mini} alt="" loading="lazy" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="pub-contenedor pub-pieza__info">
          <p className="pub-etiqueta">{marca ? `${marca} · ${etiquetaRubro}` : etiquetaRubro}{proxima ? ' · Próximamente' : ''}</p>
          <h1 className="pub-titulo pub-titulo--grande pub-pieza__nombre" ref={titulo} tabIndex={-1}>{sel.nombre}</h1>
          <div className="pub-pieza__caja-precio">
            <p className="pub-pieza__precio">
              <span className="pub-precio">{formatearBs(sel.precio_bs)}</span>
              <span className="pub-precio pub-pieza__bcv">{formatearBcv(sel.precio_usd)}</span>
            </p>
            {!proxima && disponible > 0 ? (
              <p className="pub-secundario pub-pieza__quedan">{disponible === 1 ? 'Última disponible' : `Quedan ${disponible} disponibles`}</p>
            ) : null}
            {tramoMenor ? (
              <p className="pub-pieza__tramo-nota">
                Descuento al mayor en joyería desde {tramoMenor.min_piezas} piezas ({tramoMenor.descuento_pct}% menos).
              </p>
            ) : !tipo.con_descuento ? (
              <p className="pub-secundario pub-pieza__nota-precio">Precio fijo de etiqueta.</p>
            ) : null}
          </div>

          {descripcionExtra && !esPerfume ? (
            <p className="pub-prosa pub-pieza__descripcion">{descripcionExtra}</p>
          ) : null}

          {!unica ? (
            <div className="pub-pieza__medidas">
              {(grupos ?? [{ nombre: 'Opción', opciones: familia.variantes.map((v, indice) => ({ indice, corta: v.variante ?? 'Opción ' + (indice + 1) })) }]).map((g) => (
                <fieldset key={g.nombre} className="pub-pieza__grupo">
                  <legend className="pub-pieza__leyenda">{grupos ? g.nombre : 'Elige la opción'}</legend>
                  <div className="pub-pieza__opciones">
                    {g.opciones.map((o) => {
                      const v = familia.variantes[o.indice]!;
                      const sinPiezas = !proxima && (v as ModeloPublico).disponible <= 0;
                      return (
                        <button key={v.id} type="button" className="pub-ficha" aria-pressed={v.id === sel.id} onClick={() => elegir(v.id)} disabled={sinPiezas}>
                          {o.corta}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          ) : null}

          {proxima ? (
            <p className="pub-pieza__aviso">Viene en camino. Todavía no se puede pedir: cuando llegue, sale en el catálogo con su botón para agregar.</p>
          ) : llevas > 0 ? (
            <div className="pub-pieza__acciones">
              <div className="pub-contador pub-contador--grande">
                <button type="button" className="pub-icono" aria-label={`Quitar una de ${nombre}`} onClick={() => c.cambiar(sel.id, llevas - 1)}><IcoMenos /></button>
                <span className="pub-contador__n" aria-live="polite"><span className="pub-rebota" key={llevas}>{llevas}</span> en tu pedido</span>
                <button type="button" className="pub-icono" aria-label={`Agregar otra de ${nombre}`} disabled={agotada} onClick={() => c.cambiar(sel.id, llevas + 1)}><IcoMas /></button>
              </div>
              <button type="button" className="pub-boton" onClick={() => c.setPaso('pedido')}>Ver mi pedido</button>
            </div>
          ) : (
            <div className="pub-pieza__acciones pub-pieza__acciones--par">
              <button type="button" className="pub-boton pub-boton--ancho" disabled={agotada} onClick={() => c.agregarPorId(sel.id)}>
                {agotada ? 'Agotado por ahora' : 'Agregar a mi pedido'}
              </button>
              <a className="pub-boton pub-boton--claro pub-boton--ancho pub-pieza__compartir" href={enlaceCompartirPieza(nombre, url, tipo.singular)} target="_blank" rel="noopener noreferrer" onClick={compartir}>
                <IcoCompartir />
                <span>Compartir</span>
              </a>
            </div>
          )}
          {c.error ? <p className="pub-pieza__error" role="alert">{c.error}</p> : null}
          {esBase ? (
            <button type="button" className="pub-boton pub-boton--claro pub-boton--ancho" onClick={() => void c.abrirArmar(sel.id)}>Agrégale un dije</button>
          ) : null}
          {(proxima || llevas > 0) ? (
            <a className="pub-boton pub-boton--claro pub-boton--ancho pub-pieza__compartir" href={enlaceCompartirPieza(nombre, url, tipo.singular)} target="_blank" rel="noopener noreferrer" onClick={compartir}>
              <IcoCompartir />
              <span>Compartir por WhatsApp</span>
            </a>
          ) : null}

          {listaCaract.length > 0 || sel.variantes_nota ? (
            <div className="pub-pieza__ficha-tecnica">
              {listaCaract.length > 0 ? <h2 className="pub-pieza__subtitulo">Características</h2> : null}
              <dl className="pub-pieza__datos">
                {listaCaract.map((car) => (
                  <div key={car.clave} className="pub-pieza__fila-dato">
                    <dt>{car.nombre}</dt>
                    <dd>{car.valor}</dd>
                  </div>
                ))}
                {sel.variantes_nota ? (
                  <div className="pub-pieza__fila-dato">
                    <dt>Nota</dt>
                    <dd>{sel.variantes_nota}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : null}

          {materiales ? (
            <div className="pub-pieza__confianza">
              <p className="pub-pieza__subtitulo">Materiales</p>
              <p className="pub-prosa pub-pieza__materiales">{materiales}</p>
            </div>
          ) : null}

          <ul className="pub-pieza__beneficios" aria-label="Información de compra">
            <li>Retiro en tienda en {c.textos.ciudad || 'Sabana de Mendoza'} o envío nacional por Domesa y MRW.</li>
            <li>Puedes apartar tu pedido y pagar por pago móvil con tranquilidad.</li>
            <li>Garantía verificada directamente con tu cédula.</li>
          </ul>
        </div>
      </div>
      {fichaOlfativa ? <div className="pub-contenedor pub-pieza__ficha"><FichaOlfativa ficha={fichaOlfativa} /></div> : null}
    </article>
  );
}
