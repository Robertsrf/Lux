import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { descuentosDeCarrito, formatearDescuento } from '../../lib/dinero';
import { armadosParaLaBase, armar, paresVigentes } from '../../lib/armados';
import type { ParArmado } from '../../lib/armados';
import { fuenteFoto } from '../../lib/fotos';
import { agruparPorFamilia, conFoto, porCategoria } from '../../lib/familias';
import { armarConjunto } from '../../lib/combinar';
import { faltanParaTramo, vigente } from '../../lib/ofertas';
import type { CodigoOferta, EstadoCodigo, OrigenOferta, PiezaOferta } from '../../lib/ofertas';
import type { Familia } from '../../lib/familias';
import { enlaceWhatsAppA } from '../../lib/enlaces';
import { useTasa } from '../../hooks/useTasa';
import { decirMinutos, useReglasPedido } from '../../hooks/useReglasPedido';
import type { PasoPedido } from './caras/ComoPedir';
import type { TipoVitrina } from './caras/Estante';
import { useLanding } from '../../hooks/useLanding';
import { useOfertas } from '../../hooks/useOfertas';
import { useMiradas } from '../../hooks/useMiradas';
import { useAcordesDePerfumes, useTiposProducto, useValoresDeFichas } from '../../hooks/useTiposProducto';
import {
  categoriaConDescuento, contarProductos, destacadoDe, esJoya, fichaCoincide, mundosDe,
  resumenCortoDe, tipoDe, variado,
} from '../../lib/tiposProducto';
import type { Mundo } from '../../lib/tiposProducto';
import { TUS_DATOS_VACIOS, datosParaReservar } from '../../componentes/TusDatos';
import type { EstadoTusDatos } from '../../componentes/TusDatos';
import { useTextos } from '../../hooks/useTextos';
import { registrarVisita } from '../../lib/visitas';
import type { CotizacionReserva, ModeloProximo, ModeloPublico, Tramo } from '../../lib/tipos';
import { paraDeRuta, paraQueVe, type Para } from '../../componentes/ElegirPara';
import { piezaDeRuta } from '../../lib/pieza';
import { useConfirmarCotizacion, useCotizacionPedido } from '../../hooks/useCotizacionPedido';

/** Lo que enseña la página de una pieza (`?pieza=`, fase 10). */
export type EstadoPieza =
  | { estado: 'cargando' }
  | { estado: 'venta'; familia: Familia<ModeloPublico>; abierta: number }
  | { estado: 'proxima'; familia: Familia<ModeloProximo>; abierta: number }
  | { estado: 'no_esta' }
  | { estado: 'error' };

export const COLUMNAS = 'id, sku, nombre, categoria, variantes_nota, foto_path, foto_thumb_path, precio_usd, precio_bs, disponible, ubicaciones_codigo, familia, variante, armado';

/** Lo de "Próximamente": sin cantidad ni ubicación, que no se puede pedir. */
export const COLUMNAS_PROXIMO = 'id, sku, nombre, categoria, variantes_nota, foto_path, foto_thumb_path, precio_usd, precio_bs, familia, variante';
/** Un lote trae decenas de piezas, no miles: se traen de una vez, y si fueran más, se dice. */
export const TOPE_PROXIMO = 240;

/**
 * Cuántas filas trae cada vez la lista de un tipo o de una búsqueda. Antes
 * eran 400 de una y nada más: la pieza 401 no salía nunca, sin aviso. Ahora
 * se traen de a poco y la página dice cuántas faltan por ver.
 */
export const POR_TANDA = 120;

/**
 * El inicio trae todo lo que se vende de una vez: los estantes necesitan
 * cada categoría, y de a 120 ordenadas por tipo las últimas (pulseras,
 * sets, tobilleras) no salían hasta tocar "Ver más". Son filas livianas
 * (las fotos se piden al verlas); con más de este tope, cada estante sigue
 * llevando a su lista completa.
 */
export const TOPE_INICIO = 1000;

export type Orden = 'nombre' | 'menor' | 'mayor';

/** Lo que dura el aviso de la primera pieza agregada: lo bastante para leerlo con calma. */
export const AVISO_AGREGADA_MS = 7000;

/**
 * El cerebro del catálogo público de Lux (fase 10): toda la lógica que
 * vivía en Catalogo.tsx, movida tal cual. No dibuja; las caras leen lo que
 * devuelve. Ver Catalogo.tsx para la historia de cada regla.
 */
export function useCatalogoLux() {
  const navegar = useNavigate();
  const [parametros, setParametros] = useSearchParams();
  // Si se abre directo un enlace de pieza (`?pieza=115`), no descargamos la
  // landing completa ni las 1.000 filas del catálogo hasta que vuelva atrás.
  const pieza = piezaDeRuta(parametros.get('pieza'));
  const verCatalogo = pieza === null;
  const { tasa } = useTasa();
  const textos = useTextos();
  const reglas = useReglasPedido();
  // La landing y las ofertas: si el SQL #65 no está o fallan, el inicio es el de siempre.
  const landing = useLanding(verCatalogo);
  const ofertas = useOfertas(verCatalogo);
  const tiposProducto = useTiposProducto();
  const valoresFichas = useValoresDeFichas(verCatalogo);
  const acordesPerfumes = useAcordesDePerfumes(verCatalogo);
  // Las dos que más miró: el umbral viene de la base; sin él (o con las ofertas
  // apagadas) no se ofrece nada, aunque lo mirado se siga contando.
  const datosOfertas = ofertas.ofertas;
  const ofertasVivas = datosOfertas?.encendidas === true;
  const parejaPct = ofertasVivas ? datosOfertas?.pareja_pct ?? null : null;
  const miradas = useMiradas(parejaPct !== null ? datosOfertas?.mirada_segundos ?? null : null);
  // El código que se acaba de ganar, a la vista; y la pieza que combina con la última que agregó.
  const [ventana, setVentana] = useState<CodigoOferta | null>(null);
  const [completalo, setCompletalo] = useState<{ a: number; b: number } | null>(null);
  const agregadasEnLaVisita = useRef(0);
  // Los códigos vigentes viajan con el pedido; sin ninguno (o sin el #65) la
  // llamada es la de siempre.
  const codigosVigentes = useMemo(() => ofertas.codigos.filter((c) => vigente(c)).slice(0, 20), [ofertas.codigos]);
  const claveCodigos = codigosVigentes.map((c) => c.codigo).join(',');
  const seleccionIds = useMemo(
    () => new Set<number>(ofertasVivas ? (datosOfertas?.seleccion?.piezas ?? []).map((p) => p.modelo_id) : []),
    [ofertasVivas, datosOfertas],
  );
  const enOferta = useMemo(() => new Set<number>(ofertasVivas ? datosOfertas?.en_oferta ?? [] : []), [ofertasVivas, datosOfertas]);
  const cintaDe = (f: Familia<ModeloPublico>) => {
    if (datosOfertas?.seleccion?.pct && f.variantes.some((v) => seleccionIds.has(v.id))) {
      return `${formatearDescuento(datosOfertas.seleccion.pct)} menos`;
    }
    return f.variantes.some((v) => enOferta.has(v.id)) ? 'En oferta' : undefined;
  };

  const [modelos, setModelos] = useState<ModeloPublico[]>([]);
  const [total, setTotal] = useState(0);
  // Todas las piezas que se han visto, no solo las de la busqueda actual.
  // Sin esto, buscar otra cosa despues de agregar dejaba las piezas
  // elegidas fuera del total y escondidas en "Tu pedido", aunque se
  // mandaban igual al apartar.
  const [conocidos, setConocidos] = useState<Map<number, ModeloPublico>>(new Map());
  const [tramos, setTramos] = useState<Tramo[]>([]);
  const [seleccion, setSeleccion] = useState<Map<number, number>>(new Map());
  const [texto, setTexto] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [orden, setOrden] = useState<Orden>('nombre');
  const [cargando, setCargando] = useState(verCatalogo);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorTramos, setErrorTramos] = useState<string | null>(null);
  const paso: 'catalogo' | 'pedido' = parametros.get('paso') === 'pedido' ? 'pedido' : 'catalogo';
  // Para quién: va en la ruta y se conserva al cambiar de tipo (ElegirPara).
  const para = paraDeRuta(parametros.get('para'));
  const intencion = parametros.get('elegir');
  const presupuesto = Number(parametros.get('hasta'));
  const limite = Number.isFinite(presupuesto) && presupuesto > 0 ? presupuesto : 0;
  const conVariante = parametros.get('variante') === 'si';
  function cambiarFiltro(clave: string, valor: string | null) {
    setParametros((prev) => {
      const p = new URLSearchParams(prev);
      if (valor) p.set(clave, valor);
      else p.delete(clave);
      if (!p.has('tipo') && !p.has('mundo') && !p.has('ver')) p.set('ver', 'todas');
      return p;
    }, { replace: true });
  }
  function explorar(elegir: 'personal' | 'regalo' | 'perfumes', hasta: number) {
    setTexto('');
    setOrden('nombre');
    setParametros({
      elegir,
      ...(elegir === 'perfumes' ? { tipo: 'perfume' } : elegir === 'personal' ? { mundo: 'joya' } : { ver: 'todas' }),
      ...(hasta > 0 ? { hasta: String(hasta) } : {}),
    });
  }
  const conPara = (p: Record<string, string>): Record<string, string> => (para ? { ...p, para } : p);
  const setPaso = (p: 'catalogo' | 'pedido') => {
    // Sin replace: cada cambio deja su huella en el historial.
    setParametros((prev) => {
      const q = new URLSearchParams(prev);
      if (p === 'pedido') q.set('paso', p);
      else q.delete('paso');
      return q;
    });
  };
  // El tipo va en la ruta: el botón de atrás del teléfono vuelve del tipo al
  // inicio, que es lo que la clienta espera.
  const categoria = parametros.get('tipo');
  const mundo = !categoria ? parametros.get('mundo') : null;
  const setCategoria = (c: string | null) => {
    if (!c) { setParametros(conPara({})); return; }
    const p = new URLSearchParams(parametros);
    p.delete('mundo');
    p.delete('ver');
    p.set('tipo', c);
    setParametros(p);
  };
  const irAMundo = (clave: string) => {
    // Un mundo con su propia categoría (reloj, cartera, perfume) abre directo esa categoría;
    // "joya" agrupa todas las categorías de joyería intercaladas.
    if (clave === 'joya') setParametros(conPara({ mundo: 'joya' }));
    else setParametros(conPara({ tipo: clave }));
  };
  // "Todo el catálogo", junto y en orden variado.
  const verProximas = parametros.get('ver') === 'proximas';
  const verTodas = !categoria && !mundo && parametros.get('ver') === 'todas';
  const irAProximas = () => {
    setTexto('');
    setOrden('nombre');
    setParametros({ ver: 'proximas' });
  };
  const irATodas = () => {
    const p = new URLSearchParams(parametros);
    p.delete('tipo');
    p.delete('mundo');
    p.delete('elegir');
    p.set('ver', 'todas');
    setParametros(p);
  };
  // Cambiar de "Dama" a "Caballero" no es un paso atrás: reemplaza.
  const elegirPara = (x: Para | null) => {
    const p = new URLSearchParams(parametros);
    if (x) p.set('para', x);
    else p.delete('para');
    setParametros(p, { replace: true });
  };
  const enLista = Boolean(categoria || mundo || verTodas || texto.trim() || orden !== 'nombre' || limite > 0 || conVariante);
  // La primera pieza que agrega: se le dice dónde quedó y cómo sigue.
  const [recienAgregada, setRecienAgregada] = useState(false);
  const yaSeDijo = useRef(false);
  // De qué consulta son las filas que hay.
  const consultaActual = `${categoria ?? (mundo ? `m:${mundo}` : verTodas ? '*' : '')}|${texto.trim()}|${orden}|${para ?? ''}|${limite}|${conVariante}`;
  const [cargadoPara, setCargadoPara] = useState<string | null>(null);
  const turno = useRef(0);
  // Los datos de la clienta viven aqui y no en el formulario: si vuelve a
  // "Seguir viendo" y regresa, lo que ya confirmo sigue confirmado.
  const [datos, setDatos] = useState<EstadoTusDatos>(TUS_DATOS_VACIOS);
  const [entrega, setEntrega] = useState<'tienda' | 'envio'>('tienda');
  const [empresa, setEmpresa] = useState<'domesa' | 'mrw'>('domesa');
  const [agencia, setAgencia] = useState('');
  const [direccion, setDireccion] = useState('');
  const { confirmar, enviando: reservando } = useConfirmarCotizacion();
  const [familiaAbierta, setFamiliaAbierta] = useState<number | null>(null);
  // Las piezas armadas: qué dije va en qué cadena o pulsera. Los dijes se
  // traen aparte, la primera vez que se pide uno: la clienta puede estar
  // mirando solo cadenas, y la hoja tiene que enseñarlos todos.
  const [pares, setPares] = useState<ParArmado[]>([]);
  const [dijes, setDijes] = useState<ModeloPublico[] | null>(null);
  const [armandoBase, setArmandoBase] = useState<number | null>(null);
  // Lo que viene en un lote que todavía no llega (pedido del dueño del
  // 20/10/2026): se enseña para antojar, nunca para pedir. Su propio visor,
  // sin el botón de agregar.
  const [proximosCargando, setProximosCargando] = useState(true);
  const [errorProximos, setErrorProximos] = useState<string | null>(null);
  const [intentoProximos, setIntentoProximos] = useState(0);
  const recargarProximos = () => setIntentoProximos((intento) => intento + 1);
  const [proximos, setProximos] = useState<ModeloProximo[]>([]);
  const [totalProximos, setTotalProximos] = useState(0);
  const [todosProximos, setTodosProximos] = useState(false);

  // Las familias cuyas características (marca, funciones...) o acordes coinciden con lo buscado.
  const familiasPorFicha = useMemo(() => {
    const q = texto.trim();
    if (!q) return [];
    const ids = new Set<number>();
    for (const [fam, val] of valoresFichas) {
      if (fichaCoincide(q, val)) ids.add(fam);
    }
    for (const [fam, ac] of acordesPerfumes) {
      if (fichaCoincide(q, undefined, ac)) ids.add(fam);
    }
    return [...ids].slice(0, 80);
  }, [texto, valoresFichas, acordesPerfumes]);

  // Clave primitiva estable: cuando `useTiposProducto` resuelve los mismos tipos
  // que `TIPOS_DE_ARRANQUE`, no cambia la referencia ni dispara un segundo fetch.
  const clavesNoJoyaKey = useMemo(
    () => tiposProducto.filter((t) => t.clave !== 'joya').map((t) => t.clave).join(','),
    [tiposProducto],
  );
  const filtroNoJoya = mundo === 'joya' ? clavesNoJoyaKey : '';
  const familiasPorFichaKey = familiasPorFicha.join(',');

  const consulta = useCallback((desde: number) => {
    let q = supabase.from('v_disponible_publico').select(COLUMNAS, { count: 'exact' });
    if (categoria) q = q.eq('categoria', categoria);
    else if (filtroNoJoya) {
      for (const cl of filtroNoJoya.split(',')) if (cl) q = q.neq('categoria', cl);
    }
    if (para) q = q.in('para', paraQueVe(para));
    if (limite > 0) q = q.lte('precio_usd', limite);
    if (conVariante) q = q.not('variante', 'is', null);
    if (texto.trim()) {
      const t = texto.trim().replace(/[%,()"\\:]/g, ' ');
      const extraFam = familiasPorFichaKey ? `,familia.in.(${familiasPorFichaKey})` : '';
      q = q.or(`nombre.ilike.%${t}%,categoria.ilike.%${t}%,variante.ilike.%${t}%${extraFam}`);
    }
    // Con orden por defecto ('nombre') en "ver todas" o "mundo=joya", traemos
    // el catálogo entero (hasta TOPE_INICIO) para intercalarlo con `variado`
    // y que la primera pantalla no abra con ocho alianzas iguales.
    const intercalar = orden === 'nombre' && !categoria && !texto.trim();
    q = orden === 'nombre'
      ? q.order('categoria', { ascending: true }).order('nombre', { ascending: true })
      : q.order('precio_usd', { ascending: orden === 'menor' }).order('nombre', { ascending: true });
    const hasta = (enLista && !intercalar) ? desde + POR_TANDA - 1 : TOPE_INICIO - 1;
    return q.order('familia', { ascending: true }).order('id', { ascending: true }).range(desde, hasta);
  }, [texto, categoria, filtroNoJoya, familiasPorFichaKey, orden, enLista, para, limite, conVariante]);

  const recordar = useCallback((filas: ModeloPublico[]) => {
    setConocidos((prev) => {
      const copia = new Map(prev);
      for (const f of filas) copia.set(f.id, f);
      return copia;
    });
  }, []);

  // Los tramos de mayoreo se piden UNA sola vez por visita (no en cada cambio de filtro).
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const tr = await supabase
        .from('tramos_mayoreo')
        .select('id, min_piezas, descuento_pct, activo')
        .order('min_piezas');
      if (!vivo) return;
      if (tr.error) setErrorTramos(mensajeDeError(tr.error));
      else {
        setErrorTramos(null);
        setTramos((tr.data as Tramo[] | null) ?? []);
      }
    })();
    return () => { vivo = false; };
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    // Si mientras tanto salió otra consulta, esta respuesta ya es vieja: se
    // tira. Sin esto, una búsqueda lenta que llegara después de la nueva
    // pisaba lo que se ve.
    const mio = ++turno.current;
    const cat = await consulta(0);
    if (mio !== turno.current) return;

    setError(cat.error ? mensajeDeError(cat.error) : null);
    const filas = (cat.data as unknown as ModeloPublico[] | null) ?? [];
    setModelos(filas);
    setTotal(cat.count ?? filas.length);
    recordar(filas);
    setCargadoPara(consultaActual);
    setCargando(false);
  }, [consulta, recordar, consultaActual]);

  async function cargarMas() {
    const mio = turno.current;
    setCargandoMas(true);
    const { data, error: err, count } = await consulta(modelos.length);
    setCargandoMas(false);
    if (mio !== turno.current) return;
    if (err) { setError(mensajeDeError(err)); return; }
    const filas = (data as unknown as ModeloPublico[] | null) ?? [];
    setModelos((prev) => {
      const ya = new Set(prev.map((m) => m.id));
      return [...prev, ...filas.filter((m) => !ya.has(m.id))];
    });
    if (count !== null) setTotal(count);
    recordar(filas);
  }

  useEffect(() => {
    if (!verCatalogo) return;
    if (cargadoPara === consultaActual && modelos.length > 0) return;
    const t = setTimeout(() => void cargar(), texto ? 300 : 0);
    return () => clearTimeout(t);
  }, [cargar, texto, verCatalogo, cargadoPara, consultaActual, modelos.length]);

  // Una visita por teléfono y por día: la tienda ve la cuenta en Catálogo.
  // Va aparte de cargar(), que se repite con cada búsqueda.
  useEffect(() => { registrarVisita(); }, []);

  // Al cambiar de tipo o de paso, arriba. Antes "Tu pedido" abría con el
  // desplazamiento del catálogo: lo primero que se veía era el botón de
  // apartar apagado y la cédula fuera de la pantalla.
  useEffect(() => { window.scrollTo(0, 0); }, [categoria, mundo, verTodas, verProximas, paso]);
  // "Ver todas" desaparece al tocarlo: el foco pasa al título del tipo, y no
  // se pierde al principio de la página.
  const tituloLista = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (categoria || mundo || verTodas) tituloLista.current?.focus({ preventScroll: true }); }, [categoria, mundo, verTodas]);

  // El aviso de la primera pieza se va solo; no tapa nada mientras está.
  useEffect(() => {
    if (!recienAgregada) return;
    const id = window.setTimeout(() => setRecienAgregada(false), AVISO_AGREGADA_MS);
    return () => window.clearTimeout(id);
  }, [recienAgregada]);

  useEffect(() => {
    if (!verCatalogo) return;
    let vivo = true;
    setProximosCargando(true);
    setErrorProximos(null);
    void (async () => {
      let q = supabase
        .from('v_proximamente')
        .select(COLUMNAS_PROXIMO, { count: 'exact' });
      if (para) q = q.in('para', paraQueVe(para));
      const { data, count, error: err } = await q
        .order('categoria', { ascending: true }).order('nombre', { ascending: true })
        .order('familia', { ascending: true }).order('id', { ascending: true })
        .range(0, TOPE_PROXIMO - 1);
      if (!vivo) return;
      setProximosCargando(false);
      setErrorProximos(err ? mensajeDeError(err) : null);
      const filas = (data as unknown as ModeloProximo[] | null) ?? [];
      setProximos(filas);
      setTotalProximos(count ?? filas.length);
    })();
    return () => { vivo = false; };
  }, [para, intentoProximos, verCatalogo]);

  // Las categorias se piden una sola vez y sin filtrar: si salieran de lo
  // que ya esta en pantalla, elegir una haria desaparecer a las demas. Las
  // cuenta la base: la clienta baja once filas, no ochenta y ocho.
  useEffect(() => {
    if (!verCatalogo) return;
    let vivo = true;
    void (async () => {
      const { data } = await supabase.rpc('categorias_publicas');
      if (vivo) setCategorias(((data as { categoria: string }[] | null) ?? []).map((x) => x.categoria));
    })();
    return () => { vivo = false; };
  }, [verCatalogo]);

  const items = [...seleccion.entries()].map(([modelo_id, cantidad]) => ({ modelo_id, cantidad }));
  const codigos = claveCodigos ? claveCodigos.split(',') : [];
  const cotizacion = useCotizacionPedido<CotizacionReserva>('cotizacion_reserva',
    items.length > 0 ? { p_items: items, p_codigos: codigos } : null, paso === 'pedido');

  const resumen = useMemo(() => {
    let piezas = 0;
    const items: { modelo_id: number; cantidad: number }[] = [];
    for (const [id, n] of seleccion) {
      piezas += n;
      items.push({ modelo_id: id, cantidad: n });
    }
    // El tramo, línea por línea, como `tramo_de_carrito` (#84): relojes,
    // carteras y perfumes ni suman al tramo ni reciben el descuento.
    const lineasConCat = items.map((i) => {
      const mod = conocidos.get(i.modelo_id);
      return {
        ...i,
        armado: mod?.armado ?? null,
        categoria: mod?.categoria ?? null,
        conDescuento: categoriaConDescuento(mod?.categoria, tiposProducto),
      };
    });
    const tramo = descuentosDeCarrito(tramos, lineasConCat);
    // El tramo que viene solo se sugiere si en el carrito va al menos una joya.
    const hayJoyaEnPedido = lineasConCat.some((l) => l.conDescuento);
    const siguiente = hayJoyaEnPedido ? faltanParaTramo(
      tramo.piezas,
      tramos.filter((t) => t.activo).map((t) => ({ piezas_min: t.min_piezas, descuento_pct: t.descuento_pct })),
    ) : null;
    const textoCantidad = contarProductos(lineasConCat.map((l) => ({ categoria: l.categoria, cantidad: l.cantidad })), tiposProducto);
    const deLaBase = cotizacion.datos;
    // Cuántas unidades de cada pieza cubre un código, según la base.
    const ofertaDe = new Map<number, number>();
    for (const l of deLaBase?.lineas ?? []) {
      if (l.oferta_codigo) ofertaDe.set(l.modelo_id, (ofertaDe.get(l.modelo_id) ?? 0) + l.cantidad);
    }
    return {
      piezas,
      textoCantidad,
      hayJoyaEnPedido,
      descuento: Number(deLaBase?.descuento_pct) || null,
      /** Cuántas unidades de cada pieza llevan un código. */
      ofertaDe,
      conOferta: ofertaDe.size > 0,
      /** Lo que la base dijo de cada código que se le mandó. */
      codigos: (deLaBase?.codigos as EstadoCodigo[] | undefined) ?? null,
      siguiente,
    };
  }, [seleccion, tramos, conocidos, cotizacion.datos, tiposProducto]);

  // Las parejas que caben en lo que lleva el pedido: si quita una cadena,
  // la pareja de esa cadena se cae sola (como en `guardar_armados`).
  const armados = useMemo(() => paresVigentes(pares, seleccion), [pares, seleccion]);

  // La pareja que más miró deja de ofrecerse si una ya no se puede pedir o si ya va entera en el pedido.
  const { pareja: parejaMirada, descartar: descartarPareja } = miradas;
  useEffect(() => {
    if (!parejaMirada) return;
    const [a, b] = parejaMirada;
    const ma = conocidos.get(a);
    const mb = conocidos.get(b);
    const sirve = ma && mb && ma.disponible > 0 && mb.disponible > 0 && ma.precio_usd !== null && mb.precio_usd !== null
      && categoriaConDescuento(ma.categoria, tiposProducto) && categoriaConDescuento(mb.categoria, tiposProducto)
      && !(seleccion.has(a) && seleccion.has(b));
    if (!sirve) descartarPareja();
  }, [parejaMirada, descartarPareja, conocidos, seleccion, tiposProducto]);

  // Un producto con variantes es UNA tarjeta, no dos.
  const familiasCrudas = useMemo(() => agruparPorFamilia(modelos), [modelos]);
  const estantesCrudos = useMemo(() => porCategoria(familiasCrudas), [familiasCrudas]);
  // En "Todo el catálogo" o "Joyas" sin filtro de búsqueda ni orden de precio,
  // intercalamos uno de cada categoría para mostrar variedad real desde la primera fila.
  const familias = useMemo(
    () => (orden === 'nombre' && !categoria && !texto.trim() ? variado(estantesCrudos) : familiasCrudas),
    [orden, categoria, texto, estantesCrudos, familiasCrudas],
  );
  // Estantes ordenados por mundo (Joyas, Relojes, Carteras, Perfumes) para que los
  // mundos nuevos tengan protagonismo limpio en la vitrina.
  const mundos = useMemo<Mundo<ModeloPublico>[]>(
    () => mundosDe(estantesCrudos, tiposProducto),
    [estantesCrudos, tiposProducto],
  );
  const estantes = useMemo(
    () => mundos.flatMap((m) => m.categorias),
    [mundos],
  );
  const tipos = useMemo<TipoVitrina[]>(() => estantes.map((e) => {
    const conImagen = e.familias.map((f) => conFoto(f.variantes)).find((p) => p && (p.foto_path || p.foto_thumb_path));
    return {
      nombre: e.categoria,
      cuantas: e.familias.length,
      foto: conImagen ? fuenteFoto(conImagen.foto_path, conImagen.foto_thumb_path, '(max-width: 640px) 31vw, 180px') : null,
    };
  }), [estantes]);

  // Lo próximo con la misma búsqueda y la misma categoría que el resto.
  const familiasProximas = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return agruparPorFamilia(proximos.filter((m) => (!categoria || m.categoria === categoria)
      && (!t || [m.nombre, m.categoria, m.variante ?? ''].some((s) => s.toLowerCase().includes(t)))));
  }, [proximos, texto, categoria]);


  // Cómo pedir, con las cifras de la base: las del apartado de
  // `reglas_pedido()` y los tramos de `tramos_mayoreo`. Sin ellas, los
  // mismos pasos sin cifras, como decía antes "Tu pedido".
  const whatsappTienda = enlaceWhatsAppA(textos.whatsapp_tienda, 'Hola, vengo del catálogo de Lux by Emory.');
  const pasos = useMemo<PasoPedido[]>(() => {
    const porCantidadTexto = tramos
      .filter((t) => t.activo)
      .sort((a, b) => a.min_piezas - b.min_piezas)
      .map((t) => `${t.min_piezas} piezas, ${formatearDescuento(t.descuento_pct)} menos`)
      .join(' · ');
    return [
      {
        titulo: 'Elige tus productos',
        texto: <>Toca <strong>Agregar</strong> en los que te gusten (o <strong>Elegir</strong>, si tiene opciones): puedes pedir desde uno.{porCantidadTexto ? ` En joyería, mientras más llevas, más baja: ${porCantidadTexto}.` : ''}</>,
      },
      {
        titulo: 'Apártalas con tu cédula',
        texto: reglas
          ? `Sin pagar todavía: te las guardamos ${decirMinutos(reglas.reserva_minutos)} mientras pagas.`
          : 'Consulta el tiempo de reserva al cotizar tu pedido.',
      },
      {
        titulo: 'Paga por pago móvil',
        texto: reglas
          ? `El total, o al menos el ${formatearDescuento(reglas.apartado_inicial_pct)} para apartarlas ${reglas.apartado_dias} días y pagar lo demás por partes. Cada pago lo reportas con su referencia en la página de tu pedido.`
          : 'Reporta cada pago con su referencia en la página de tu pedido. Al cotizar verás las condiciones para apartar.',
      },
      {
        titulo: 'Retíralo o te lo enviamos',
        texto: 'En la tienda, con tu cédula, o por Domesa o MRW a tu ciudad: el envío se paga al retirarlo en la agencia.',
      },
    ];
  }, [tramos, reglas]);

  // LA PÁGINA DE UNA PIEZA (fase 10): `?pieza=<id>` en la ruta (leída arriba).
  // Si la pieza no está entre las que ya se trajeron (alguien abrió el enlace),
  // se pide con su familia a lo que se vende y, si no, a lo que viene.
  const ubicacion = useLocation();
  const [intentoPieza, setIntentoPieza] = useState(0);
  const reintentarPieza = () => setIntentoPieza((n) => n + 1);
  const [piezaFuera, setPiezaFuera] = useState<
    { id: number; estado: 'cargando' | 'no_esta' | 'error' } | { id: number; estado: 'proxima'; filas: ModeloProximo[] } | null
  >(null);
  const abrirPieza = (id: number) => {
    const p = new URLSearchParams(parametros);
    p.delete('paso');
    p.set('pieza', String(id));
    setParametros(p, { state: { desdeCatalogo: true } });
  };
  const cerrarPieza = () => {
    if ((ubicacion.state as { desdeCatalogo?: boolean } | null)?.desdeCatalogo) { navegar(-1); return; }
    const p = new URLSearchParams(parametros);
    p.delete('pieza');
    setParametros(p, { replace: true });
  };
  const piezaProximaConocida = pieza !== null && proximos.some((m) => m.id === pieza);
  useEffect(() => {
    if (pieza === null || piezaProximaConocida) return;
    let vivo = true;
    setPiezaFuera({ id: pieza, estado: 'cargando' });
    void (async () => {
      const venta = await supabase.from('v_disponible_publico').select(COLUMNAS).eq('id', pieza).maybeSingle();
      if (!vivo) return;
      if (venta.error) { setPiezaFuera({ id: pieza, estado: 'error' }); return; }
      const fila = venta.data as unknown as ModeloPublico | null;
      if (fila) {
        const hermanas = await supabase.from('v_disponible_publico').select(COLUMNAS).eq('familia', fila.familia);
        if (!vivo) return;
        recordar(((hermanas.data as unknown as ModeloPublico[] | null) ?? []).concat(fila));
        setPiezaFuera(null);
        return;
      }
      const proxima = await supabase.from('v_proximamente').select(COLUMNAS_PROXIMO).eq('id', pieza).maybeSingle();
      if (!vivo) return;
      const p = proxima.data as unknown as ModeloProximo | null;
      if (proxima.error || !p) { setPiezaFuera({ id: pieza, estado: proxima.error ? 'error' : 'no_esta' }); return; }
      const suyas = await supabase.from('v_proximamente').select(COLUMNAS_PROXIMO).eq('familia', p.familia);
      if (!vivo) return;
      const filas = (suyas.data as unknown as ModeloProximo[] | null) ?? [];
      setPiezaFuera({ id: pieza, estado: 'proxima', filas: filas.some((x) => x.id === p.id) ? filas : [p, ...filas] });
    })();
    return () => { vivo = false; };
  }, [pieza, piezaProximaConocida, recordar, intentoPieza]);
  const piezaCargada = useMemo<EstadoPieza | null>(() => {
    if (pieza === null) return null;
    const m = conocidos.get(pieza);
    if (m) {
      const familia = agruparPorFamilia([...conocidos.values()].filter((x) => x.familia === m.familia))[0];
      return familia ? { estado: 'venta', familia, abierta: pieza } : { estado: 'no_esta' };
    }
    const pm = proximos.find((x) => x.id === pieza);
    const deFuera = piezaFuera?.id === pieza ? piezaFuera : null;
    const filasProximas = pm ? proximos.filter((x) => x.familia === pm.familia) : deFuera?.estado === 'proxima' ? deFuera.filas : null;
    if (filasProximas) {
      const familia = agruparPorFamilia(filasProximas)[0];
      return familia ? { estado: 'proxima', familia, abierta: pieza } : { estado: 'no_esta' };
    }
    if (deFuera?.estado === 'no_esta' || deFuera?.estado === 'error') return { estado: deFuera.estado };
    return { estado: 'cargando' };
  }, [pieza, conocidos, proximos, piezaFuera]);

  const cerrarHoja = useCallback(() => setFamiliaAbierta(null), []);

  function cambiar(modeloId: number, cantidad: number) {
    const copia = new Map(seleccion);
    const max = conocidos.get(modeloId)?.disponible ?? 0;
    const n = Math.max(0, Math.min(cantidad, max));
    if (n === 0) copia.delete(modeloId); else copia.set(modeloId, n);
    setSeleccion(copia);
    // Las parejas que ya no caben se caen aquí, no solo al mirarlas: si no,
    // el dije que se quitó y vuelve suelto reviviría su pareja.
    setPares((p) => paresVigentes(p, copia));
  }

  function agregarPorId(id: number) {
    const eraNueva = !seleccion.has(id);
    cambiar(id, (seleccion.get(id) ?? 0) + 1);
    // Complétalo: solo con las dos primeras piezas distintas de la visita, no cada vez.
    if (eraNueva && agregadasEnLaVisita.current < 2) {
      agregadasEnLaVisita.current += 1;
      if (parejaPct !== null && !ventana) {
        const otra = complementoDe(id, new Map(seleccion).set(id, 1));
        if (otra) setCompletalo({ a: id, b: otra.id });
      }
    }
    // La primera vez se dice dónde quedó y cómo se sigue: quien pide por
    // primera vez no sabe que la barra de abajo es su pedido.
    if (!yaSeDijo.current) { yaSeDijo.current = true; setRecienAgregada(true); }
  }

  function vaciar() {
    setSeleccion(new Map());
    setPares([]);
  }

  /**
   * Las piezas de un código entran al pedido: la cantidad que pide el código
   * o la que ya llevaba, la mayor, y nunca más de las que hay libres. Las que
   * el catálogo no ha traído (la oferta puede ser de una pieza que la
   * clienta no ha visto) se piden a la vista pública.
   */
  async function meterPiezas(piezas: PiezaOferta[]) {
    const faltan = piezas.map((p) => p.modelo_id).filter((id) => !conocidos.has(id));
    const nuevas = new Map<number, ModeloPublico>();
    if (faltan.length > 0) {
      const { data } = await supabase.from('v_disponible_publico').select(COLUMNAS).in('id', faltan);
      const filas = (data as unknown as ModeloPublico[] | null) ?? [];
      recordar(filas);
      for (const f of filas) nuevas.set(f.id, f);
    }
    setSeleccion((previa) => {
      const copia = new Map(previa);
      for (const p of piezas) {
        const max = (conocidos.get(p.modelo_id) ?? nuevas.get(p.modelo_id))?.disponible ?? 0;
        const n = Math.min(max, Math.max(copia.get(p.modelo_id) ?? 0, p.cantidad));
        if (n > 0) copia.set(p.modelo_id, n);
      }
      return copia;
    });
  }

  /** Gana el código, lo enseña y mete sus piezas al pedido. Lanza con el mensaje de la base si no se puede. */
  async function quererOferta(origen: OrigenOferta, modelos: number[], ref?: number) {
    const codigo = await ofertas.ganar(origen, modelos, ref);
    // El código ya existe: si meter las piezas falla (red), la ventana se abre igual y dice qué falta.
    try { await meterPiezas(codigo.piezas); } catch { /* la ventana lo avisa */ }
    setCompletalo(null);
    miradas.descartar();
    setVentana(codigo);
  }

  /**
   * "Complétalo": con la pieza que acaba de agregar como ancla, la que
   * `armarConjunto` encuentra de otra parte del cuerpo (mismo tono si el
   * nombre lo dice), libre y que todavía no va en el pedido.
   */
  function complementoDe(id: number, pedido: Map<number, number>): ModeloPublico | null {
    const ancla = conocidos.get(id);
    if (!ancla || ancla.armado === 'dije' || !categoriaConDescuento(ancla.categoria, tiposProducto)) return null;
    const enPedido = new Set([...pedido.keys()].map((k) => conocidos.get(k)?.familia));
    const candidatas = [...conocidos.values()].filter((m) => m.familia !== ancla.familia
      && categoriaConDescuento(m.categoria, tiposProducto)
      && !enPedido.has(m.familia) && m.disponible > 0 && m.precio_usd !== null && m.armado !== 'dije');
    const conjunto = armarConjunto(agruparPorFamilia([ancla, ...candidatas]), 0, 2);
    if (!conjunto.some((p) => p.familia === ancla.familia)) return null;
    return conjunto.find((p) => p.familia !== ancla.familia) ?? null;
  }

  /** "Agrégale un dije", desde una cadena o pulsera para armar. */
  async function abrirArmar(baseId: number, alAntes?: () => void) {
    alAntes?.();
    if (dijes === null) {
      const { data, error: err } = await supabase
        .from('v_disponible_publico')
        .select(COLUMNAS)
        .eq('armado', 'dije')
        .order('nombre', { ascending: true })
        .order('familia', { ascending: true })
        .order('id', { ascending: true })
        .limit(400);
      if (err) { setError('No se pudieron traer los dijes: ' + mensajeDeError(err)); return; }
      const filas = (data as unknown as ModeloPublico[] | null) ?? [];
      recordar(filas);
      setDijes(filas);
    }
    setArmandoBase(baseId);
  }

  function armarCon(dijeId: number) {
    if (armandoBase === null) return;
    const hecho = armar(seleccion, pares, armandoBase, dijeId, (id) => conocidos.get(id)?.disponible ?? 0);
    if (!hecho) {
      setError('Ya no quedan piezas para armar esa: elige otra cadena o pulsera, u otro dije.');
    } else {
      setSeleccion(hecho.seleccion);
      setPares(hecho.pares);
    }
    setArmandoBase(null);
  }

  const esBase = (id: number) => {
    const m = conocidos.get(id);
    return Boolean(m && esJoya(m.categoria, tiposProducto) && m.armado === 'base');
  };

  /** Datos extra para enriquecer la tarjeta de una familia (marca, resumen, acordes). */
  const datosTarjeta = useCallback((f: Familia<ModeloPublico | ModeloProximo>) => {
    const tp = tipoDe(f.cabeza.categoria, tiposProducto);
    const val = valoresFichas.get(f.clave);
    return {
      marca: destacadoDe(tp, val),
      resumen: resumenCortoDe(tp, val),
      acordes: tp.clave === 'perfume' ? (acordesPerfumes.get(f.clave) ?? null) : null,
    };
  }, [tiposProducto, valoresFichas, acordesPerfumes]);


  /** Del tipo o la búsqueda, de vuelta a la vitrina entera. */
  function alInicio() {
    setTexto('');
    setOrden('nombre');
    setCategoria(null);
  }

  async function reservar() {
    const quien = datosParaReservar(datos);
    if (!quien || !cotizacion.datos || (entrega === 'envio' && (!agencia.trim() || !direccion.trim()))) return;
    setError(null);
    const resultado = await confirmar('confirmar_pedido_cotizado', {
      ...quien, items, codigos, entrega,
      empresa: entrega === 'envio' ? empresa : null,
      agencia: entrega === 'envio' ? agencia : null,
      direccion: entrega === 'envio' ? direccion : null,
      ...(armados.length > 0 ? { armados: armadosParaLaBase(armados) } : {}),
      cotizacion: cotizacion.datos,
    });
    if (!resultado) return;
    if (resultado.error) {
      setError(mensajeDeError(resultado.error));
      if (resultado.error.code === 'LUX01' || resultado.error.code === 'P0001') cotizacion.actualizar();
      return;
    }
    if (typeof resultado.data !== 'string') {
      setError('No recibimos la referencia del pedido. Intenta de nuevo para recuperarla.');
      return;
    }
    for (const e of resumen.codigos ?? []) if (e.aplica) ofertas.quitar(e.codigo);
    navegar('/reserva/' + resultado.data);
  }

  return {
    pieza,
    abrirPieza,
    cerrarPieza,
    piezaCargada,
    reintentarPieza,
    navegar,
    tasa,
    textos,
    reglas,
    landing,
    ofertas,
    datosOfertas,
    ofertasVivas,
    parejaPct,
    miradas,
    ventana,
    setVentana,
    completalo,
    setCompletalo,
    agregadasEnLaVisita,
    codigosVigentes,
    claveCodigos,
    enOferta,
    cintaDe,
    modelos,
    setModelos,
    total,
    setTotal,
    conocidos,
    setConocidos,
    tramos,
    setTramos,
    seleccion,
    setSeleccion,
    cotizacion,
    texto,
    setTexto,
    categorias,
    setCategorias,
    orden,
    setOrden,
    cargando,
    setCargando,
    cargandoMas,
    setCargandoMas,
    error: error ?? errorTramos,
    setError,
    parametros,
    setParametros,
    paso,
    para,
    conPara,
    setPaso,
    categoria,
    mundo,
    setCategoria,
    irAMundo,
    verTodas,
    verProximas,
    irAProximas,
    irATodas,
    elegirPara,
    enLista,
    intencion,
    limite,
    conVariante,
    cambiarFiltro,
    explorar,
    recienAgregada,
    setRecienAgregada,
    yaSeDijo,
    consultaActual,
    cargadoPara,
    setCargadoPara,
    turno,
    datos,
    setDatos,
    entrega,
    setEntrega,
    empresa,
    setEmpresa,
    agencia,
    setAgencia,
    direccion,
    setDireccion,
    reservando,
    familiaAbierta,
    setFamiliaAbierta,
    pares,
    setPares,
    dijes,
    setDijes,
    armandoBase,
    setArmandoBase,
    proximos,
    proximosCargando,
    errorProximos,
    recargarProximos,
    setProximos,
    totalProximos,
    setTotalProximos,
    todosProximos,
    setTodosProximos,
    consulta,
    recordar,
    cargar,
    cargarMas,
    tituloLista,
    resumen,
    armados,
    parejaMirada,
    descartarPareja,
    familias,
    estantes,
    mundos,
    tiposProducto,
    datosTarjeta,
    tipos,
    familiasProximas,
    whatsappTienda,
    pasos,
    cerrarHoja,
    cambiar,
    agregarPorId,
    vaciar,
    meterPiezas,
    quererOferta,
    complementoDe,
    abrirArmar,
    armarCon,
    esBase,
    alInicio,
    reservar,
  };
}

export type CatalogoLux = ReturnType<typeof useCatalogoLux>;
