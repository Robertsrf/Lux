import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { formatearBcv, formatearEntero } from '../../../lib/dinero';
import { fotoDeLanding } from '../../../lib/fotos';
import { useAparecer } from '../../../hooks/useAparecer';
import type { ElementoLanding, SeccionLanding } from '../../../hooks/useLanding';
import type { CatalogoLux } from '../useCatalogoLux';
import type { PropsCatalogo } from './SeccionesCatalogo';
import { IcoAdelante, IcoFlechaDer, IcoPausa, IcoPlay, IcoVolver } from '../caras/iconos';

export const PRESUPUESTOS = [10, 20, 35, 60];

const INTENCIONES = [
  { id: 'personal', texto: 'Para mí' },
  { id: 'regalo', texto: 'Para regalar' },
  { id: 'perfumes', texto: 'Perfumes' },
] as const;

const CADA_DIAPOSITIVA_MS = 6500;

function sinMovimiento(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Hero editorial único de Lux by Emory: atmósfera inmersiva en verde profundo,
 * oro arena y crema. Fusiona la portada inmediata (LCP rápido) con las
 * diapositivas de `v_landing` para evitar la doble portada y ofrecer un ritmo
 * cinematográfico sereno que invita a explorar el catálogo.
 */
export function PortadaInicial({ secciones, c }: { secciones: SeccionLanding[] | null; c: CatalogoLux }) {
  const diapositivas = useMemo<ElementoLanding[]>(() => {
    const reales = (secciones?.find((s) => s.tipo === 'portada')?.datos.diapositivas ?? []).filter((d) => d.foto);
    if (reales.length > 0) return reales;
    return [{
      foto: 'landing/portada-1.webp',
      alt: 'Joyas hipoalergénicas de Lux by Emory',
      frase: 'Joyas pensadas para acompañarte todos los días',
      texto: 'Acero 316L, titanio, relojes, perfumes y detalles listos para regalar. Compra desde una pieza con envíos a toda Venezuela.',
    }];
  }, [secciones]);

  const [indice, setIndice] = useState(0);
  const [pausada, setPausada] = useState(false);
  const [oculta, setOculta] = useState(false);
  const [refHero, visible] = useAparecer<HTMLElement>(true);
  const quieto = useRef(sinMovimiento());

  const total = diapositivas.length;
  const activa = indice < total ? indice : 0;
  const actual = diapositivas[activa]!;

  useEffect(() => {
    const alCambiar = () => setOculta(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', alCambiar);
    return () => document.removeEventListener('visibilitychange', alCambiar);
  }, []);

  const rota = total > 1 && !pausada && visible && !oculta && !quieto.current;
  useEffect(() => {
    if (!rota) return;
    const id = window.setInterval(() => {
      setIndice((i) => (i + 1) % total);
    }, CADA_DIAPOSITIVA_MS);
    return () => window.clearInterval(id);
  }, [rota, total]);

  const ir = (siguiente: number) => {
    setPausada(true);
    setIndice((siguiente + total) % total);
  };

  const ciudad = c.textos.ciudad || 'Sabana de Mendoza';
  const tituloTexto = actual.frase?.trim() || 'Encuentra una pieza para ti o para regalar';
  const subtituloTexto = actual.texto?.trim() || 'Joyas hipoalergénicas, relojes y perfumes. Compra desde una pieza o aparta tu pedido en minutos.';
  const foto = fotoDeLanding(actual.foto ?? 'landing/portada-1.webp', '(min-width: 900px) 52vw, 100vw');

  return (
    <section
      ref={refHero}
      className="pub-hero"
      aria-roledescription={total > 1 ? 'carrusel' : undefined}
      aria-label="Portada Lux by Emory"
    >
      <div className="pub-contenedor pub-hero__grid">
        <div className="pub-hero__texto">
          <p className="pub-hero__etiqueta">
            <span className="pub-hero__filete" aria-hidden="true" />
            Desde {ciudad} · Envíos a toda Venezuela
          </p>
          <h1 className="pub-hero__titulo" key={`h-${activa}`}>
            {tituloTexto}
          </h1>
          <p className="pub-hero__prosa" key={`p-${activa}`}>
            {subtituloTexto}
          </p>
          <div className="pub-hero__acciones">
            <button type="button" className="pub-boton pub-boton--oro" onClick={c.irATodas}>
              <span>Ver catálogo completo</span>
              <IcoFlechaDer />
            </button>
            <a className="pub-boton pub-boton--borde-crema" href="#ayudame-a-elegir">
              Ayúdame a elegir
            </a>
          </div>
          <ul className="pub-hero__senas" aria-label="Ventajas de comprar en Lux">
            <li>Desde 1 pieza</li>
            <li>Apartado flexible</li>
            <li>Retiro en tienda o envío</li>
          </ul>
        </div>

        <div className="pub-hero__escena">
          <div className="pub-hero__marco">
            {foto ? (
              <img
                key={actual.foto ?? activa}
                className="pub-hero__foto"
                {...foto}
                alt={actual.alt ?? 'Joyas de Lux by Emory'}
                width={1600}
                height={1067}
                fetchPriority="high"
                decoding={activa === 0 ? 'sync' : 'async'}
              />
            ) : null}
          </div>

          {total > 1 ? (
            <div className="pub-hero__mandos">
              <div className="pub-hero__puntos" role="group" aria-label="Elegir portada">
                {diapositivas.map((d, n) => (
                  <button
                    key={`${n}-${d.foto ?? ''}`}
                    type="button"
                    className={n === activa ? 'pub-hero__punto pub-hero__punto--activo' : 'pub-hero__punto'}
                    aria-label={`Portada ${n + 1} de ${total}`}
                    aria-current={n === activa ? 'true' : undefined}
                    onClick={() => ir(n)}
                  >
                    <span className={rota && n === activa ? 'pub-hero__progreso pub-hero__progreso--vivo' : 'pub-hero__progreso'} />
                  </button>
                ))}
              </div>
              <div className="pub-hero__flechas">
                <button type="button" className="pub-hero__ctrl" aria-label="Portada anterior" onClick={() => ir(activa - 1)}>
                  <IcoVolver />
                </button>
                <button type="button" className="pub-hero__ctrl" aria-label="Siguiente portada" onClick={() => ir(activa + 1)}>
                  <IcoAdelante />
                </button>
                {!quieto.current ? (
                  <button
                    type="button"
                    className="pub-hero__ctrl"
                    aria-label={pausada ? 'Reanudar cambio automático' : 'Pausar cambio automático'}
                    aria-pressed={pausada}
                    onClick={() => setPausada((p) => !p)}
                  >
                    {pausada ? <IcoPlay /> : <IcoPausa />}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/**
 * Curador interactivo "¿Qué estás buscando?": superficie cálida elevada con
 * pestañas segmentadas y selector de presupuesto en una misma línea.
 */
export function AyudaParaElegir({ catalogo, c }: { catalogo: PropsCatalogo; c: CatalogoLux }) {
  const [intencion, setIntencion] = useState<(typeof INTENCIONES)[number]['id']>('personal');
  const [hasta, setHasta] = useState(0);
  const estantesOrdenados = useMemo(() => {
    if (intencion === 'perfumes') {
      return catalogo.estantes.filter((e) => e.categoria === 'perfume');
    }
    if (intencion === 'regalo') {
      // Para regalar: priorizamos sets, relojes, perfumes, collares y pulseras para dar propuestas variadas listas para obsequiar.
      const prioridadRegalo = (cat: string) => {
        const k = cat.toLowerCase();
        if (k.includes('set')) return 0;
        if (k === 'reloj') return 1;
        if (k === 'perfume') return 2;
        if (k.includes('collar') || k.includes('cadena')) return 3;
        if (k.includes('pulsera')) return 4;
        if (k.includes('arete')) return 5;
        return 6;
      };
      return [...catalogo.estantes].sort((a, b) => prioridadRegalo(a.categoria) - prioridadRegalo(b.categoria));
    }
    return catalogo.estantes.filter((e) => c.tiposProducto.every((t) => t.clave === 'joya' || t.clave !== e.categoria));
  }, [catalogo.estantes, intencion, c.tiposProducto]);

  const muestras = estantesOrdenados.flatMap((e) => {
    const disponibles = e.familias.filter((f) => f.variantes.some((v) =>
      v.disponible > 0 && (hasta === 0 || (v.precio_usd !== null && v.precio_usd <= hasta)),
    ));
    return disponibles.slice(0, intencion === 'perfumes' ? 4 : 1);
  }).slice(0, 4);

  return (
    <section id="ayudame-a-elegir" className="pub-contenedor pub-curador-wrap" aria-labelledby="primera-guia-titulo">
      <div className="pub-curador">
        <div className="pub-curador__cabeza">
          <div>
            <p className="pub-etiqueta">Selección asistida</p>
            <h2 className="pub-titulo pub-titulo--medio" id="primera-guia-titulo">¿Qué estás buscando hoy?</h2>
          </div>
          <div className="pub-curador__barra">
            <div className="pub-segmento" role="group" aria-label="Para quién compras">
              {INTENCIONES.map(({ id, texto }) => (
                <button
                  key={id}
                  type="button"
                  className="pub-segmento__btn"
                  aria-pressed={intencion === id}
                  onClick={() => setIntencion(id)}
                >
                  {texto}
                </button>
              ))}
            </div>
            <div className="pub-campo-inline">
              <label htmlFor="guia-presupuesto" className="pub-campo-inline__label">Presupuesto</label>
              <select
                id="guia-presupuesto"
                name="presupuesto"
                className="pub-select-pill"
                value={hasta}
                onChange={(e) => setHasta(Number(e.target.value))}
              >
                <option value={0}>Cualquier precio</option>
                {PRESUPUESTOS.map((monto) => <option key={monto} value={monto}>Hasta {formatearBcv(monto)}</option>)}
              </select>
            </div>
          </div>
        </div>

        {catalogo.cargando ? (
          <div className="pub-esqueleto-grid" role="status" aria-label="Buscando piezas disponibles">
            {[0, 1, 2, 3].map((k) => <div key={k} className="pub-esqueleto-card" aria-hidden="true" />)}
          </div>
        ) : null}

        {muestras.length > 0 ? (
          <div className="pub-rejilla pub-curador__muestra" key={`${intencion}-${hasta}`}>
            {muestras.map((f) => catalogo.tarjeta(f, 'rejilla'))}
          </div>
        ) : null}

        {!catalogo.cargando && muestras.length === 0 && !c.error ? (
          <p className="pub-curador__vacio">
            No encontramos piezas con ese presupuesto ahora. Prueba otro rango o explora el catálogo completo.
          </p>
        ) : null}

        <div className="pub-curador__pie">
          <button type="button" className="pub-boton pub-boton--claro" onClick={() => c.explorar(intencion, hasta)}>
            <span>Ver más opciones de esta selección</span>
            <IcoFlechaDer />
          </button>
        </div>
      </div>
    </section>
  );
}

type SeleccionPublica = { novedades: number[]; preferidas: number[] };

export function SeleccionesRecientes({ catalogo }: { catalogo: PropsCatalogo }) {
  const [seleccion, setSeleccion] = useState<SeleccionPublica | null>(null);
  useEffect(() => {
    let vigente = true;
    void supabase.rpc('seleccion_publica_catalogo').then(({ data, error }) => {
      if (vigente && !error && data) setSeleccion(data as SeleccionPublica);
    });
    return () => { vigente = false; };
  }, []);
  if (!seleccion || catalogo.estantes.length === 0) return null;
  const familias = new Map(catalogo.estantes.flatMap((e) => e.familias).map((f) => [f.clave, f]));
  const grupos = [
    { id: 'novedades', etiqueta: 'Recién llegadas', titulo: 'Novedades', ids: seleccion.novedades },
    { id: 'preferidas', etiqueta: 'Favoritas en la tienda', titulo: 'Las más elegidas este mes', ids: seleccion.preferidas },
  ];
  return (
    <>
      {grupos.map((g) => {
        const disponibles = g.ids.flatMap((id) => {
          const f = familias.get(id);
          return f ? [f] : [];
        }).slice(0, 4);
        if (disponibles.length === 0) return null;
        return (
          <section key={g.id} className="pub-contenedor pub-destacados" aria-labelledby={g.id}>
            <div className="pub-seccion-cabeza">
              <div>
                <p className="pub-etiqueta">{g.etiqueta}</p>
                <h2 className="pub-titulo pub-titulo--medio" id={g.id}>{g.titulo}</h2>
              </div>
              <button type="button" className="pub-boton-sutil" onClick={catalogo.irATodas}>
                <span>Ver todo ({formatearEntero(catalogo.cuantasJoyas)})</span>
                <IcoFlechaDer />
              </button>
            </div>
            <div className="pub-rejilla">{disponibles.map((f) => catalogo.tarjeta(f, 'rejilla'))}</div>
          </section>
        );
      })}
    </>
  );
}
