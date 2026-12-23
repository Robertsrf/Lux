import type { ReactNode } from 'react';
import { ComoPedir } from '../caras/ComoPedir';
import type { PasoPedido } from '../caras/ComoPedir';
import { Estante, POR_ESTANTE, TiposConFoto } from '../caras/Estante';
import type { TipoVitrina } from '../caras/Estante';
import { Tarjeta } from '../caras/Tarjeta';
import { irA } from '../caras/ComoPedir';
import { conFoto, nombreDeTipo } from '../../../lib/familias';
import type { Familia } from '../../../lib/familias';
import { fuenteFoto } from '../../../lib/fotos';
import { formatearEntero } from '../../../lib/dinero';
import type { AcordeResumen, Mundo } from '../../../lib/tiposProducto';
import type { ModeloProximo, ModeloPublico } from '../../../lib/tipos';

export interface PropsCatalogo {
  cargando: boolean;
  tipos: TipoVitrina[];
  mundos: Mundo<ModeloPublico>[];
  estantes: { categoria: string; familias: Familia<ModeloPublico>[] }[];
  cuantasJoyas: number;
  traidas: number;
  totalEnBase: number;
  tarjeta: (f: Familia<ModeloPublico>, ancho?: 'estante' | 'rejilla') => ReactNode;
  datosTarjeta: (f: Familia<ModeloPublico | ModeloProximo>) => {
    marca: string | null;
    resumen: string | null;
    acordes: AcordeResumen[] | null;
  };
  irATodas: () => void;
  irATipo: (categoria: string) => void;
  irAMundo: (clave: string) => void;
  pasos: PasoPedido[];
  pieComoPedir: string | null;
  proximas: Familia<ModeloProximo>[];
  proximasVisibles: Familia<ModeloProximo>[];
  totalProximos: number;
  cargadosProximos: number;
  todosProximos: boolean;
  alternarProximos: () => void;
  alVerProxima: (f: Familia<ModeloProximo>) => void;
}

/**
 * "Catálogo primero": cuadros grandes con foto por Mundo (Joyas, Relojes,
 * Carteras, Perfumes — los vacíos no salen), seguidos de las categorías de
 * joyería en fichas rápidas para quien busca directo un anillo o collar.
 */
export function SeccionTipos({ c, id }: { c: PropsCatalogo; id?: string }) {
  if (c.cargando || c.estantes.length === 0) return null;
  const variosMundos = c.mundos.length > 1;
  if (!variosMundos) {
    return <TiposConFoto id={id ?? 'tipos'} tipos={c.tipos} alElegir={c.irATipo} todas={{ cuantas: c.cuantasJoyas, alVer: c.irATodas }} />;
  }
  const mundoJoyas = c.mundos.find((m) => m.tipo.clave === 'joya');
  return (
    <section className="pub-contenedor pub-mundos" id={id ?? 'tipos'} aria-labelledby="titulo-mundos">
      <div className="pub-mundos__cabeza">
        <h2 className="pub-titulo pub-titulo--medio" id="titulo-mundos">Explora el catálogo</h2>
        <button type="button" className="pub-enlace" onClick={c.irATodas}>
          Ver todo ({formatearEntero(c.cuantasJoyas)})
        </button>
      </div>
      <ul className="pub-mundos__rejilla">
        {c.mundos.map((m) => {
          const muestra = m.familias.map((f) => conFoto(f.variantes)).find((v) => v && (v.foto_path || v.foto_thumb_path));
          const foto = muestra ? fuenteFoto(muestra.foto_path, muestra.foto_thumb_path, '(max-width: 640px) 48vw, 320px') : null;
          const unidad = m.familias.length === 1 ? m.tipo.singular.toLowerCase() : m.tipo.plural.toLowerCase();
          return (
            <li key={m.tipo.clave}>
              <button type="button" className="pub-mundo" onClick={() => c.irAMundo(m.tipo.clave)}>
                <span className="pub-mundo__caja">
                  {foto ? <img className="pub-mundo__foto" {...foto} alt="" loading="lazy" /> : <span className="pub-mundo__foto" />}
                </span>
                <span className="pub-mundo__cuerpo">
                  <span className="pub-mundo__nombre">{m.tipo.plural}</span>
                  <span className="pub-mundo__cuenta">{formatearEntero(m.familias.length)} {unidad}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {mundoJoyas && mundoJoyas.categorias.length > 1 ? (
        <div className="pub-mundos__subtipos" aria-label="Tipos de joyas">
          <span className="pub-mundos__etiqueta">En joyas:</span>
          {mundoJoyas.categorias.map((cat) => (
            <button key={cat.categoria} type="button" className="pub-ficha pub-ficha--chica" onClick={() => c.irATipo(cat.categoria)}>
              {nombreDeTipo(cat.categoria)} · {formatearEntero(cat.familias.length)}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Los estantes con productos y precios a la vista: primero una vitrina
 * destacada por cada mundo nuevo con stock (Relojes, Carteras, Perfumes)
 * y los estantes de joyería, más el botón para ver todo el catálogo junto.
 */
export function SeccionEstantes({ c }: { c: PropsCatalogo }) {
  if (c.cargando || c.estantes.length === 0) return null;
  // Ponemos primero los mundos no-joya (Relojes, Carteras, Perfumes) o bien
  // intercalamos un estante clave de joyas + los mundos nuevos para que todo
  // el surtido nuevo se vea de inmediato junto a las joyas principales.
  const otrosMundos = c.mundos.filter((m) => m.tipo.clave !== 'joya');
  const joyasCats = c.mundos.find((m) => m.tipo.clave === 'joya')?.categorias ?? c.estantes;
  const ordenados: { clave: string; titulo: string; familias: Familia<ModeloPublico>[]; ir: () => void }[] = [];

  // Las 2 primeras categorías fuertes de joyas + cada mundo nuevo + el resto de joyas.
  for (const e of joyasCats.slice(0, 2)) {
    ordenados.push({ clave: e.categoria, titulo: nombreDeTipo(e.categoria), familias: e.familias, ir: () => c.irATipo(e.categoria) });
  }
  for (const m of otrosMundos) {
    ordenados.push({ clave: `mundo-${m.tipo.clave}`, titulo: m.tipo.plural, familias: m.familias, ir: () => c.irAMundo(m.tipo.clave) });
  }
  for (const e of joyasCats.slice(2)) {
    ordenados.push({ clave: e.categoria, titulo: nombreDeTipo(e.categoria), familias: e.familias, ir: () => c.irATipo(e.categoria) });
  }

  return (
    <>
      {ordenados.map((e) => (
        <Estante
          key={e.clave}
          titulo={e.titulo}
          cuantas={e.familias.length}
          alVerTodas={e.familias.length > POR_ESTANTE ? e.ir : undefined}
        >
          {e.familias.slice(0, POR_ESTANTE).map((f) => c.tarjeta(f, 'estante'))}
          {e.familias.length > POR_ESTANTE ? (
            <button type="button" className="pub-estante__final" onClick={e.ir}>
              <span className="pub-titulo pub-titulo--medio">Ver {formatearEntero(e.familias.length)}</span>
              <span className="pub-secundario">{e.titulo}</span>
            </button>
          ) : null}
        </Estante>
      ))}
      {c.totalEnBase > c.traidas ? (
        <p className="pub-contenedor pub-secundario">
          Aquí salen los primeros {formatearEntero(c.traidas)} de {formatearEntero(c.totalEnBase)} productos. Elige una categoría arriba para verlos todos.
        </p>
      ) : null}
      <div className="pub-contenedor pub-ver-todas">
        <p className="pub-prosa">¿Prefieres ver todo el catálogo junto?</p>
        <button type="button" className="pub-boton" onClick={c.irATodas}>
          Ver todo el catálogo · {formatearEntero(c.cuantasJoyas)}
        </button>
      </div>
    </>
  );
}

/** "Cómo pedir", con las cifras de la base. */
export function SeccionComoPedir({ c, id }: { c: PropsCatalogo; id?: string }) {
  if (c.cargando) return null;
  return <ComoPedir id={id ?? 'como-pedir'} pasos={c.pasos} pie={c.pieComoPedir ?? undefined} />;
}

export function SeccionProximamente({ c, id }: { c: PropsCatalogo; id?: string }) {
  if (c.cargando || c.proximas.length === 0) return null;
  const nota = 'Vienen en camino. Todavía no se pueden pedir: cuando lleguen, salen arriba con su botón para agregar.';
  const tarjeta = (f: Familia<ModeloProximo>, ancho: 'estante' | 'rejilla') => (
    <Tarjeta key={f.clave} familia={f} alVer={() => c.alVerProxima(f)} proxima ancho={ancho} {...c.datosTarjeta(f)} />
  );
  if (c.todosProximos) {
    return (
      <section className="pub-contenedor pub-proximas" id={id ?? 'proximas'} aria-labelledby="titulo-proximas">
        <h2 className="pub-titulo pub-titulo--medio" id="titulo-proximas">Próximamente · {formatearEntero(c.proximas.length)}</h2>
        <p className="pub-estante__nota pub-secundario">{nota}</p>
        <div className="pub-rejilla">{c.proximasVisibles.map((f) => tarjeta(f, 'rejilla'))}</div>
        {c.totalProximos > c.cargadosProximos
          ? <p className="pub-secundario">Y {formatearEntero(c.totalProximos - c.cargadosProximos)} más que vienen en camino.</p>
          : null}
        <div className="pub-estante__pie">
          <button type="button" className="pub-boton pub-boton--claro" aria-expanded="true"
            onClick={() => { c.alternarProximos(); requestAnimationFrame(() => irA(id ?? 'proximas')); }}>
            Ver menos
          </button>
        </div>
      </section>
    );
  }
  return (
    <Estante
      id={id ?? 'proximas'}
      titulo="Próximamente"
      nota={nota}
      pie={c.proximas.length > POR_ESTANTE ? (
        <button type="button" className="pub-boton" aria-expanded="false" onClick={c.alternarProximos}>
          Ver todos los que vienen · {formatearEntero(c.proximas.length)}
        </button>
      ) : null}
    >
      {c.proximasVisibles.map((f) => tarjeta(f, 'estante'))}
    </Estante>
  );
}
