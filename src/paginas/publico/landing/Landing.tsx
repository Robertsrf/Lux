import { useMemo, type ReactNode } from 'react';
import { LaTienda } from '../../../componentes/LaTienda';
import { useAparecer } from '../../../hooks/useAparecer';
import type { SeccionLanding, TipoSeccion } from '../../../hooks/useLanding';
import type { UsoOfertas } from '../../../hooks/useOfertas';
import type { useTextos } from '../../../hooks/useTextos';
import '../../../estilos/landing.css';
import { Cintas } from './Cintas';
import { Combos } from './Combos';
import { Escote } from './Escote';
import { Estuche } from './Estuche';
import { OfertasCasa } from './OfertasCasa';
import type { AccionesOferta } from './PiezasOferta';
import { Seleccion } from './Seleccion';
import { ProveedorLanding, idSeccion, type ContextoLanding } from './contexto';
import { Galeria } from './Galeria';
import { Buscamos, Nosotros } from './Historia';
import { Materiales } from './Materiales';
import { SeleccionesRecientes } from './PrimeraVisita';
import { Redes } from './Redes';
import {
  SeccionComoPedir, SeccionEstantes, SeccionProximamente, SeccionTipos,
  type PropsCatalogo,
} from './SeccionesCatalogo';
import { VideoLanding } from './VideoLanding';
import type { OfertasPublicas } from '../../../lib/ofertas';
import type { ModeloPublico } from '../../../lib/tipos';

export interface PropsLanding {
  /** Las secciones de `v_landing`. Null: no llegaron, y se dibuja el inicio de siempre. */
  secciones: SeccionLanding[] | null;
  catalogo: PropsCatalogo;
  ofertas?: UsoOfertas;
  /** Lo que hacen las ofertas con el pedido; sin esto, no se dibuja ninguna sección de ofertas. */
  acciones?: AccionesOferta;
  textos: ReturnType<typeof useTextos>;
  /** El chat de WhatsApp de la tienda, o null sin número válido. */
  whatsapp: string | null;
  /** El hero editorial único, montado desde el primer render. */
  portadaDeHoy: ReactNode;
  /** El curador interactivo "¿Qué estás buscando?". */
  buscador: ReactNode;
  /** Errores o estados vacíos del catálogo. */
  aviso: ReactNode;
}

const DE_OFERTAS: ReadonlySet<TipoSeccion> = new Set<TipoSeccion>(['estuche', 'combos', 'seleccion', 'escote', 'regalo', 'casa']);

function seDibuja(tipo: TipoSeccion, o: OfertasPublicas | null | undefined, hayPiezas: boolean, hayAcciones: boolean): boolean {
  if (!hayAcciones || !o || !o.encendidas) return false;
  switch (tipo) {
    case 'estuche': return true;
    case 'combos': return o.combos.length > 0;
    case 'regalo': return o.regalo.length > 0;
    case 'seleccion': return (o.seleccion?.piezas.length ?? 0) > 0;
    case 'casa': return o.casa.length > 0;
    case 'escote': return o.pareja_pct !== null && hayPiezas;
    default: return false;
  }
}

const A_SANGRE: ReadonlySet<TipoSeccion> = new Set<TipoSeccion>(['cintas', 'tipos', 'estantes', 'proximamente', 'galeria', 'buscamos', 'tienda', 'como_pedir']);
const SIN_APARECER: ReadonlySet<TipoSeccion> = new Set<TipoSeccion>(['cintas', 'tipos', 'estantes', 'como_pedir', 'proximamente', 'tienda']);

function Seccion({ id, tipo, children }: { id: string; tipo: TipoSeccion; children: ReactNode }) {
  const [ref, visible] = useAparecer<HTMLDivElement>();
  const anima = !SIN_APARECER.has(tipo);
  const base = A_SANGRE.has(tipo) ? 'lp-seccion' : 'lp-seccion pub-bloque';
  const clase = !anima ? base : visible ? `${base} lp-aparece lp-aparece--visible` : `${base} lp-aparece`;
  return <div id={id} ref={ref} className={clase} data-tipo={tipo}>{children}</div>;
}

/**
 * Orden editorial curado para que la clienta viva una experiencia fluida:
 * Hero -> Cinta -> Mundos -> Curador -> Novedades/Más elegidas -> Vitrina
 * curada por categorías -> Ofertas & Estuche -> Historia & Materiales ->
 * Así pides -> Próximamente -> La tienda.
 *
 * Nunca duplica la portada al final, nunca monta secciones vacías y evita
 * repetir "Síguenos" pegado a "La tienda" si no aporta redes extra.
 */
const ORDEN_CURADO: Partial<Record<TipoSeccion, number>> = {
  cintas: 1,
  tipos: 2,
  estantes: 3,
  estuche: 4,
  seleccion: 5,
  combos: 6,
  casa: 7,
  regalo: 8,
  escote: 9,
  materiales: 10,
  nosotros: 11,
  buscamos: 12,
  galeria: 13,
  video: 14,
  proximamente: 15,
  redes: 16,
  tienda: 17,
};

export function Landing({ secciones, catalogo, ofertas, acciones, textos, whatsapp, portadaDeHoy, buscador, aviso }: PropsLanding) {
  const encendidas = ofertas?.ofertas?.encendidas === true;
  const datosOfertas = ofertas?.ofertas ?? null;
  const piezasDeLaTienda = useMemo<ModeloPublico[]>(
    () => catalogo.estantes.flatMap((e) => e.familias.flatMap((f) => f.variantes)),
    [catalogo.estantes],
  );
  const hayPiezas = piezasDeLaTienda.length > 0;
  const hayAcciones = acciones !== undefined;

  const contexto = useMemo<ContextoLanding>(() => {
    const lista = secciones ?? [];
    const visibles = new Set<string>(
      lista
        .filter((s) => !DE_OFERTAS.has(s.tipo) || seDibuja(s.tipo, datosOfertas, hayPiezas, hayAcciones))
        .map((s) => s.tipo),
    );
    const primeraOferta = lista.find((s) => DE_OFERTAS.has(s.tipo) && seDibuja(s.tipo, datosOfertas, hayPiezas, hayAcciones));
    return {
      irATodas: catalogo.irATodas,
      irATipo: catalogo.irATipo,
      irAMundo: catalogo.irAMundo,
      mundos: catalogo.mundos.map((m) => ({ clave: m.tipo.clave, plural: m.tipo.plural, cuantas: m.familias.length })),
      whatsapp,
      seccionesVisibles: visibles,
      idOfertas: primeraOferta ? idSeccion(primeraOferta.tipo) : null,
      hayProximas: visibles.has('proximamente') && catalogo.proximas.length > 0,
    };
  }, [secciones, datosOfertas, hayPiezas, hayAcciones, catalogo.irATodas, catalogo.irATipo, catalogo.irAMundo, catalogo.mundos, catalogo.proximas.length, whatsapp]);

  const ordenadas = useMemo(() => {
    return [...(secciones ?? [])].sort((a, b) => (ORDEN_CURADO[a.tipo] ?? 50) - (ORDEN_CURADO[b.tipo] ?? 50));
  }, [secciones]);

  const hayTienda = ordenadas.some((s) => s.tipo === 'tienda');
  const tieneRedesExtra = Boolean(textos.tiktok_tienda?.trim() || textos.facebook_tienda?.trim());

  function dibujar(s: SeccionLanding): ReactNode | undefined {
    switch (s.tipo) {
      // La portada ya está integrada arriba en PortadaInicial (nunca duplicada al final).
      case 'portada':
      case 'como_pedir':
        return undefined;
      case 'cintas':
        return encendidas && ofertas?.ofertas ? <Cintas ofertas={ofertas.ofertas} /> : undefined;
      case 'tipos':
        return !catalogo.cargando && catalogo.estantes.length > 0 ? <SeccionTipos c={catalogo} /> : undefined;
      case 'estantes':
        return !catalogo.cargando && catalogo.estantes.length > 0 ? <SeccionEstantes c={catalogo} /> : undefined;
      case 'proximamente':
        return !catalogo.cargando && catalogo.proximas.length > 0 ? <SeccionProximamente c={catalogo} /> : undefined;
      case 'nosotros':
        return <Nosotros seccion={s} />;
      case 'buscamos':
        return s.texto ? <Buscamos seccion={s} /> : undefined;
      case 'materiales':
        return (s.datos.tarjetas?.length || s.texto) ? <Materiales seccion={s} /> : undefined;
      case 'galeria':
        return (s.datos.diapositivas?.some((d) => d.foto)) ? <Galeria seccion={s} /> : undefined;
      case 'video':
        return s.datos.video ? <VideoLanding seccion={s} /> : undefined;
      case 'redes':
        // Si ya está LaTienda y solo hay Instagram/WhatsApp (que ya aparecen ahí),
        // evitamos duplicar el bloque justo encima de La tienda.
        if (hayTienda && !tieneRedesExtra) return undefined;
        return <Redes seccion={s} textos={textos} />;
      case 'tienda':
        return catalogo.cargando ? undefined : <LaTienda id="la-tienda" textos={textos} />;
      case 'estuche':
        return acciones && seDibuja('estuche', datosOfertas, hayPiezas, true)
          ? <Estuche id={`t-${s.id}`} titulo={s.titulo || 'Abre tu estuche'} texto={s.texto} codigos={ofertas?.codigos ?? []} acciones={acciones} /> : undefined;
      case 'combos':
        return acciones && datosOfertas && seDibuja('combos', datosOfertas, hayPiezas, true)
          ? <Combos id={`t-${s.id}`} titulo={s.titulo || 'Combos de la semana'} texto={s.texto} combos={datosOfertas.combos} origen="combo" acciones={acciones} /> : undefined;
      case 'regalo':
        return acciones && datosOfertas && seDibuja('regalo', datosOfertas, hayPiezas, true)
          ? <Combos id={`t-${s.id}`} titulo={s.titulo || 'Para regalar'} texto={s.texto} combos={datosOfertas.regalo} origen="regalo" acciones={acciones} /> : undefined;
      case 'seleccion':
        return acciones && datosOfertas?.seleccion && seDibuja('seleccion', datosOfertas, hayPiezas, true)
          ? <Seleccion id={`t-${s.id}`} titulo={s.titulo || 'Selección de la casa'} texto={s.texto} pct={datosOfertas.seleccion.pct} piezas={datosOfertas.seleccion.piezas} acciones={acciones} /> : undefined;
      case 'casa':
        return acciones && datosOfertas && seDibuja('casa', datosOfertas, hayPiezas, true)
          ? <OfertasCasa id={`t-${s.id}`} titulo={s.titulo || 'Ofertas de la casa'} texto={s.texto} casas={datosOfertas.casa} acciones={acciones} /> : undefined;
      case 'escote':
        return acciones && datosOfertas?.pareja_pct != null && seDibuja('escote', datosOfertas, hayPiezas, true)
          ? <Escote id={`t-${s.id}`} titulo={s.titulo || '¿Qué escote usas?'} texto={s.texto} piezas={piezasDeLaTienda} pct={datosOfertas.pareja_pct} acciones={acciones} /> : undefined;
      default:
        return undefined;
    }
  }

  const cintaNodo = ordenadas.find((s) => s.tipo === 'cintas');
  const tiposNodo = ordenadas.find((s) => s.tipo === 'tipos');
  const cintaDibujada = cintaNodo ? dibujar(cintaNodo) : undefined;
  const tiposDibujado = tiposNodo ? dibujar(tiposNodo) : undefined;

  const restoPartes: ReactNode[] = [];
  const tiposVistos = new Set<string>(['cintas', 'tipos']);
  let comoPedirInsertado = false;
  for (const s of ordenadas) {
    if (s.tipo === 'cintas' || s.tipo === 'tipos') continue;
    // Insertamos "Así pides" justo antes de Próximamente o La tienda para un flujo natural.
    if (!comoPedirInsertado && (s.tipo === 'proximamente' || s.tipo === 'tienda' || s.tipo === 'redes')) {
      comoPedirInsertado = true;
      restoPartes.push(
        <div key="como-pedir" id={idSeccion('como_pedir')} className="lp-seccion">
          <SeccionComoPedir c={catalogo} />
        </div>,
      );
    }
    const nodo = dibujar(s);
    if (nodo === undefined) continue;
    const idDom = tiposVistos.has(s.tipo) ? `${idSeccion(s.tipo)}-${s.id}` : idSeccion(s.tipo);
    tiposVistos.add(s.tipo);
    restoPartes.push(<Seccion key={s.id} id={idDom} tipo={s.tipo}>{nodo}</Seccion>);
  }
  if (!comoPedirInsertado) {
    restoPartes.push(
      <div key="como-pedir" id={idSeccion('como_pedir')} className="lp-seccion">
        <SeccionComoPedir c={catalogo} />
      </div>,
    );
  }

  return (
    <ProveedorLanding valor={contexto}>
      {portadaDeHoy}
      {cintaDibujada ? <div id={idSeccion('cintas')} className="lp-seccion">{cintaDibujada}</div> : null}
      {aviso}
      {secciones === null ? <SeccionTipos c={catalogo} /> : tiposDibujado ? <div id={idSeccion('tipos')} className="lp-seccion">{tiposDibujado}</div> : null}
      {buscador}
      <SeleccionesRecientes catalogo={catalogo} />
      {secciones === null ? (
        <>
          <SeccionEstantes c={catalogo} />
          <div id={idSeccion('como_pedir')} className="lp-seccion"><SeccionComoPedir c={catalogo} /></div>
          <SeccionProximamente c={catalogo} />
          {!catalogo.cargando ? <LaTienda id="la-tienda" textos={textos} /> : null}
        </>
      ) : restoPartes}
    </ProveedorLanding>
  );
}
