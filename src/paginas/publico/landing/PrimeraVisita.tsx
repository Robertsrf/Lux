import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { formatearBcv } from '../../../lib/dinero';
import { fotoDeLanding } from '../../../lib/fotos';
import type { SeccionLanding } from '../../../hooks/useLanding';
import type { CatalogoLux } from '../useCatalogoLux';
import type { PropsCatalogo } from './SeccionesCatalogo';

export const PRESUPUESTOS = [10, 20, 35, 60];

const INTENCIONES = [
  { id: 'personal', texto: 'Para mí' },
  { id: 'regalo', texto: 'Para regalar' },
  { id: 'perfumes', texto: 'Perfumes' },
] as const;

export function PortadaInicial({ secciones, c }: { secciones: SeccionLanding[] | null; c: CatalogoLux }) {
  const diapositiva = secciones?.find((s) => s.tipo === 'portada')?.datos.diapositivas?.find((d) => d.foto);
  const foto = fotoDeLanding(diapositiva?.foto ?? 'landing/portada-1.webp', '(min-width: 800px) 55vw, 100vw');
  return (
    <section className="pub-contenedor primera-portada">
      <div className="primera-portada__texto">
        <p className="pub-etiqueta">Desde {c.textos.ciudad || 'Sabana de Mendoza'}</p>
        <h1 className="pub-titulo pub-titulo--grande">Encuentra una pieza para ti <em>o para regalar</em></h1>
        <p className="pub-prosa">Joyas, perfumes y accesorios. Puedes comprar desde una pieza.</p>
        <div className="primera-portada__acciones">
          <a className="pub-boton" href="#ayudame-a-elegir">Ayúdame a elegir</a>
          <button type="button" className="pub-boton pub-boton--claro" onClick={c.irATodas}>Ver todo el catálogo</button>
        </div>
      </div>
      <div className="primera-portada__foto">
        {foto ? <img {...foto} alt={diapositiva?.alt ?? 'Joyas de Lux by Emory'} width={1600} height={1067} fetchPriority="high" /> : null}
      </div>
    </section>
  );
}

export function AyudaParaElegir({ catalogo, c }: { catalogo: PropsCatalogo; c: CatalogoLux }) {
  const [intencion, setIntencion] = useState<(typeof INTENCIONES)[number]['id']>('personal');
  const [hasta, setHasta] = useState(0);
  const estantes = catalogo.estantes.filter((e) =>
    intencion === 'perfumes' ? e.categoria === 'perfume' :
      intencion === 'personal' ? c.tiposProducto.every((t) => t.clave === 'joya' || t.clave !== e.categoria) : true,
  );
  const muestras = estantes.flatMap((e) => {
    const disponibles = e.familias.filter((f) => f.variantes.some((v) =>
      v.disponible > 0 && (hasta === 0 || (v.precio_usd !== null && v.precio_usd <= hasta)),
    ));
    return disponibles.slice(0, intencion === 'perfumes' ? 4 : 1);
  }).slice(0, 4);
  return (
    <section id="ayudame-a-elegir" className="pub-contenedor primera-guia" aria-labelledby="primera-guia-titulo">
      <h2 className="pub-titulo pub-titulo--medio" id="primera-guia-titulo">¿Qué estás buscando?</h2>
      <div className="primera-guia__opciones">
        <div className="pub-fichas primera-guia__intenciones" role="group" aria-label="Para quién compras">
          {INTENCIONES.map(({ id, texto }) => (
            <button key={id} type="button" className="pub-ficha" aria-pressed={intencion === id} onClick={() => setIntencion(id)}>{texto}</button>
          ))}
        </div>
        <label className="pub-selector"><span>Presupuesto</span>
          <select value={hasta} onChange={(e) => setHasta(Number(e.target.value))}>
            <option value={0}>Cualquier precio</option>
            {PRESUPUESTOS.map((monto) => <option key={monto} value={monto}>Hasta {formatearBcv(monto)}</option>)}
          </select>
        </label>
      </div>
      {catalogo.cargando ? <p role="status">Buscando piezas disponibles…</p> : null}
      {muestras.length > 0 ? <div className="pub-rejilla primera-guia__muestra">{muestras.map((f) => catalogo.tarjeta(f, 'rejilla'))}</div> : null}
      {!catalogo.cargando && muestras.length === 0 && !c.error ? <p>No encontramos sugerencias para esta selección. Puedes cambiar el presupuesto o ver todo el catálogo.</p> : null}
      <button type="button" className="pub-boton pub-boton--claro" onClick={() => c.explorar(intencion, hasta)}>Ver opciones disponibles</button>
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
    { id: 'novedades', titulo: 'Novedades', ids: seleccion.novedades },
    { id: 'preferidas', titulo: 'Entre las más compradas en 30 días', ids: seleccion.preferidas },
  ];
  return grupos.map((g) => {
    const disponibles = g.ids.flatMap((id) => {
      const f = familias.get(id);
      return f ? [f] : [];
    }).slice(0, 4);
    return disponibles.length > 0 ? (
      <section key={g.id} className="pub-contenedor primera-guia" aria-labelledby={g.id}>
        <h2 className="pub-titulo pub-titulo--medio" id={g.id}>{g.titulo}</h2>
        <div className="pub-rejilla primera-guia__muestra">{disponibles.map((f) => catalogo.tarjeta(f, 'rejilla'))}</div>
      </section>
    ) : null;
  });
}
