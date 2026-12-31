import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Campo, Cargando, ResumenErrores, Vacio } from '../../componentes/Piezas';
import {
  abonoEnBcv, binanceDesdeBs, bsDeBcv, faltaTrasAbono, formatearBcv, formatearBinance, formatearBs,
  fechaVenezuelaMas, formatearFecha, formatearFechaHora, formatearDescuento, formatearTasa, leerCifra, minimoParaApartar, porcentajeRebajado,
  leerPorcentaje, precioConRebajaPct, rebajaMaximaPct,
} from '../../lib/dinero';
import { fuenteFoto, urlPublicaFoto } from '../../lib/fotos';
import { agruparPorFamilia, conFoto, etiquetasCortas, nombreConVariante, rangoDe } from '../../lib/familias';
import type { Familia } from '../../lib/familias';
import { useUbicaciones } from '../../hooks/useCatalogos';
import { useTasa } from '../../hooks/useTasa';
import { useTextos } from '../../hooks/useTextos';
import { useTiposProducto } from '../../hooks/useTiposProducto';
import { esJoya, tipoDe } from '../../lib/tiposProducto';
import { useCarrito } from '../../hooks/useCarrito';
import type { LineaCobroConCodigo } from '../../hooks/useCarrito';
import { VisorFoto, useDobleToque, useVisorFoto } from '../../componentes/VisorFoto';
import type { FotoAmpliada } from '../../componentes/VisorFoto';
import { ElegirVariante } from '../../componentes/ElegirVariante';
import { TambienEstas } from '../../componentes/TambienEstas';
import type { Enlace } from '../../lib/vanCon';
import { MoverUbicacion } from '../../componentes/MoverUbicacion';
import { Icono } from '../../componentes/Iconos';
import { Recordatorio } from '../../componentes/Recordatorio';
import { BuscadorCliente } from '../../componentes/BuscadorCliente';
import { guardarCliente } from '../../hooks/useClientes';
import { METODOS_EN_DOLARES, METODOS_EN_PERSONA, METODOS_PAGO, PIDE_REFERENCIA } from '../../lib/tipos';
import type { ClienteDeVenta, CreditoDeClienta, MetaVendedora, MetodoPago, ModeloEnUbicacion } from '../../lib/tipos';
import type { VerOferta } from '../../lib/ofertasApi';
import '../../estilos/codigo.css';

/*
  Las columnas que pide el mostrador.

  foto_path va a proposito: sin ella el mostrador solo tenia el thumb de
  300 px y las piezas se veian borrosas.

  Y los dos pisos van a proposito: durante semanas NO iban. Sin
  precio_minimo, el carrito creia que el minimo de cada pieza era su
  etiqueta; el descuento por cantidad "nunca por debajo del minimo" se
  quedaba en cero, y cada pieza decia "no admite rebaja". El dueño lo vio
  como "no calcula el descuento de los tramos", y era eso.
*/
const COLUMNAS = [
  'ubicacion_id', 'modelo_id', 'sku', 'nombre', 'categoria', 'variantes_nota',
  'foto_path', 'foto_thumb_path', 'grupo', 'precio_usd', 'precio_bs', 'cantidad',
  'precio_minimo_usd', 'precio_minimo_bs', 'familia', 'variante', 'piso_tramo_usd', 'piso_tramo_bs',
  // `cantidad` es lo libre; esto es lo apartado por pedidos del catalogo,
  // que ella no puede vender pero tiene que saber que esta ahi.
  'apartadas',
  // Dije, base para armar o nada: el tramo lo necesita (esquema-dijes.sql).
  'armado',
].join(', ');

const claveDe = (m: { modelo_id: number; ubicacion_id: number }) => `${m.modelo_id}-${m.ubicacion_id}`;

/**
 * Los días de crédito que escribe quien cobra: un entero de 1 en adelante.
 * Sin máximo (decisión del dueño); el campo admite hasta cuatro cifras.
 */
function leerDias(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
}

/** Cuantas piezas de una ubicacion trae de una vez. Si hay mas, se dice. */
const LIMITE = 300;


/**
 * Cuadricula de venta. Disenada para TOCAR, no para leer: foto grande,
 * un toque agrega una pieza, y el total y el boton de cobrar viven abajo,
 * al alcance del pulgar.
 *
 * Un producto con variantes (una cadena de 45 y otra de 60 cm) es UNA
 * tarjeta: tocarla abre la hoja para elegir cual se lleva.
 *
 * Cada tarjeta dice sus precios en bolivares y en dolares BCV, del mismo
 * tamano, y debajo en dolares Binance: si la clienta ofrece pagar en
 * efectivo o por Binance, la cifra ya esta ahi. Y dice hasta donde puede
 * bajar para cerrar la venta.
 *
 * Aqui no se muestra ni se consulta una sola cifra de costo: el minimo es
 * un precio, no un costo.
 */
export function Mostrador() {
  const { ubicaciones } = useUbicaciones();
  const { tasa } = useTasa();
  const textos = useTextos();
  const tiposProducto = useTiposProducto();
  // El descuento fijo de la clienta elegida (null: sin descuento, o sin el #70).
  const [descuentoClienta, setDescuentoClienta] = useState<number | null>(null);
  // Con el #96 (descuento_efectivo_pct disponible), el cliente especial ignora
  // la regla de maximo 10 % y permite registrar hasta su descuento asignado.
  const [sinTopeClienta, setSinTopeClienta] = useState(false);
  // Mientras se lee, o si la lectura falló, no se cobra: el carrito diría un
  // total y la base cobraría otro.
  const [estadoDescuento, setEstadoDescuento] = useState<'listo' | 'cargando' | 'error'>('listo');
  const carrito = useCarrito(tasa, descuentoClienta, sinTopeClienta);
  const visor = useVisorFoto();
  const navegar = useNavigate();
  const donde = useLocation();
  const esDobleToque = useDobleToque();

  const [ubicacionId, setUbicacionId] = useState<number | null>(null);
  const [tipo, setTipo] = useState('');
  const [existencia, setExistencia] = useState<'disponible' | 'apartada'>('disponible');
  const consultaEnCurso = useRef(0);
  const [tipos, setTipos] = useState<string[]>([]);
  const [texto, setTexto] = useState('');
  const [modelos, setModelos] = useState<ModeloEnUbicacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paso, setPaso] = useState<'venta' | 'cobro'>('venta');
  const [metodo, setMetodo] = useState<MetodoPago | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [cliente, setCliente] = useState<ClienteDeVenta | null>(null);
  const [nombreCliente, setNombreCliente] = useState<string | null>(null);
  const [sinCliente, setSinCliente] = useState(false);

  /*
    Si la ficha elegida tiene un descuento fijo (lo pone el dueño en su
    ficha), el carrito lo enseña ya en cada pieza. Se lee aparte: sin el
    #70 la columna no existe, y entonces es como hoy, sin descuento. Una
    ficha nueva no tiene descuento: la base tampoco se lo da.
  */
  const clienteId = cliente?.id ?? null;
  useEffect(() => {
    setDescuentoClienta(null);
    setSinTopeClienta(false);
    if (clienteId === null) { setEstadoDescuento('listo'); return; }
    setEstadoDescuento('cargando');
    let vigente = true;
    void (async () => {
      // Con el #96 lee tambien `descuento_especial_sin_tope`: cuando existe y
      // el cliente tiene descuento asignado, ignora el tope del 10 %. Si la
      // base aun no tiene el #96 (42703), cae limpiamente al `descuento_pct` del #70.
      const r96 = await supabase
        .from('v_clientes')
        .select('descuento_pct, descuento_especial_sin_tope')
        .eq('id', clienteId)
        .maybeSingle();
      if (!vigente) return;
      if (!r96.error) {
        const fila = r96.data as { descuento_pct: number | null; descuento_especial_sin_tope: boolean | null } | null;
        const pct = Number(fila?.descuento_pct ?? 0);
        setDescuentoClienta(pct > 0 ? pct : null);
        setSinTopeClienta(pct > 0 && Boolean(fila?.descuento_especial_sin_tope));
        setEstadoDescuento('listo');
        return;
      }
      if (r96.error.code !== '42703') { setEstadoDescuento('error'); return; }
      const { data, error: err } = await supabase.from('v_clientes').select('descuento_pct').eq('id', clienteId).maybeSingle();
      if (!vigente) return;
      if (err) { setEstadoDescuento(err.code === '42703' ? 'listo' : 'error'); return; }
      const pct = Number((data as { descuento_pct: number | null } | null)?.descuento_pct ?? 0);
      setDescuentoClienta(pct > 0 ? pct : null);
      setSinTopeClienta(false);
      setEstadoDescuento('listo');
    })();
    return () => { vigente = false; };
  }, [clienteId]);

  /*
    El crédito se decide en el cobro (#77, 26/11/2026): "A crédito" sale con
    cualquier clienta, de la lista o nueva, y quien cobra escribe los días de
    ESTA venta (empiezan en los de su ficha, si tiene). La ficha no cambia.
    De su ficha (esquema-credito.sql, #71) se lee lo que debe, su tope y si
    tiene algo vencido: su tope manda. Una ficha nueva no debe nada.
  */
  const [creditoClienta, setCreditoClienta] = useState<CreditoDeClienta | null>(null);
  const [credito, setCredito] = useState(false);
  const [diasCredito, setDiasCredito] = useState('');
  const [errorCredito, setErrorCredito] = useState<string | null>(null);
  // La ficha de una clienta nueva que se guardó para venderle a crédito: si
  // la venta falla, el reintento usa esta y no crea otra.
  const fichaGuardada = useRef<{ de: ClienteDeVenta; id: number } | null>(null);
  const [guardandoFicha, setGuardandoFicha] = useState(false);
  useEffect(() => {
    setCreditoClienta(null);
    setCredito(false);
    setDiasCredito('');
    setErrorCredito(null);
    if (clienteId === null) return;
    let vigente = true;
    void (async () => {
      const { data, error: err } = await supabase.rpc('credito_de_clienta', { p_cliente_id: clienteId });
      const fila = ((data as CreditoDeClienta[] | null) ?? [])[0];
      if (!vigente || err || !fila) return;
      if (fila.dias !== null) setDiasCredito(String(fila.dias));
      setCreditoClienta({
        dias: fila.dias === null ? null : Number(fila.dias),
        tope_usd: fila.tope_usd === null ? null : Number(fila.tope_usd),
        debe_bcv: Number(fila.debe_bcv),
        queda_bcv: fila.queda_bcv === null ? null : Number(fila.queda_bcv),
        vencidas: Number(fila.vencidas),
        vencida_desde: fila.vencida_desde,
      });
    })();
    return () => { vigente = false; };
  }, [clienteId]);

  /*
    Si la ficha elegida es la de un revendedor (#70), lo que compra puede ir
    a su inventario y salir en su catálogo (#72): el cobro trae marcado
    "Para su inventario", y se desmarca si es para ella misma. Sin el #72
    la vista no existe y la casilla no sale.
  */
  const [revendedorDeFicha, setRevendedorDeFicha] = useState<string | null>(null);
  const [paraInventario, setParaInventario] = useState(true);
  useEffect(() => {
    setRevendedorDeFicha(null);
    setParaInventario(true);
    if (clienteId === null) return;
    let vigente = true;
    void (async () => {
      const { data, error: err } = await supabase.from('v_clientes').select('es_revendedor').eq('id', clienteId).maybeSingle();
      const nombre = (data as { es_revendedor: string | null } | null)?.es_revendedor ?? null;
      if (!vigente || err || !nombre) return;
      const hay = await supabase.from('v_inventario_revendedores').select('revendedor_id').limit(1);
      if (!vigente || hay.error) return;
      setRevendedorDeFicha(nombre);
    })();
    return () => { vigente = false; };
  }, [clienteId]);
  const alInventario = revendedorDeFicha !== null && paraInventario;

  const [meta, setMeta] = useState<MetaVendedora | null>(null);
  const [familiaAbierta, setFamiliaAbierta] = useState<number | null>(null);
  // Las piezas que van juntas (#78): los enlaces, una vez; la pieza que se
  // acaba de poner, para sugerir las de su juego; y la familia sugerida
  // que se abre en la hoja aunque no este en la lista filtrada.
  const [enlaces, setEnlaces] = useState<Enlace[]>([]);
  const [sugerirDe, setSugerirDe] = useState<{ familia: number; nombre: string } | null>(null);
  const [familiaSugerida, setFamiliaSugerida] = useState<Familia<ModeloEnUbicacion> | null>(null);
  // El producto que se esta moviendo de ubicacion, si hay uno.
  const [moviendo, setMoviendo] = useState<number | null>(null);
  // La referencia del pago movil, la transferencia o Binance: con ella se
  // comprueba en el banco, ahora o desde Pedidos.
  const [referencia, setReferencia] = useState('');
  // Lo aparta: paga una parte (al menos el minimo), la pieza se queda en la
  // tienda y tiene unos dias para pagar lo demas. Reemplazo a "Pago una
  // parte", en que se la llevaba debiendo. `abono` es lo que paga ahora, en
  // bolivares o en dolares segun la forma de pago.
  const [aparta, setAparta] = useState(false);
  const [abono, setAbono] = useState('');
  // Las dos cifras del apartado, de la configuracion (las ve la vendedora).
  // Sin ellas no se ofrece apartar: no se inventa un minimo.
  const [reglaApartado, setReglaApartado] = useState<{ pct: number; dias: number } | null>(null);
  // Si se abrio "Sumar algo fuera del catalogo". Lo que se escribe vive en
  // el carrito, que es el que lo suma y lo manda.
  const [extraAbierto, setExtraAbierto] = useState(false);
  const tituloCobro = useRef<HTMLHeadingElement>(null);
  // La rebaja de la pieza que se está editando, en % y en Bs.
  const [borrador, setBorrador] = useState<{ pct: string; bs: string; ultimo: 'pct' | 'bs' | null } | null>(null);
  // La rebaja a toda la venta, en %, y lo que pasó al aplicarla.
  const [rebajaTodo, setRebajaTodo] = useState('');
  const [avisoRebaja, setAvisoRebaja] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);

  /*
    La meta de hoy, dicha donde ella trabaja y no solo en "Tu dia". Es la
    misma que ve el dueno en Costos, en piezas y nada mas. Si no se puede
    leer, el mostrador sigue igual: vender no depende de esto.
  */
  const cargarMeta = useCallback(async () => {
    const { data } = await supabase.rpc('meta_vendedora');
    setMeta(((data as MetaVendedora[] | null) ?? [])[0] ?? null);
  }, []);

  useEffect(() => { void cargarMeta(); }, [cargarMeta]);

  /*
    "Pasar al cobro" en la pantalla Codigo llega aqui con el codigo ya
    revisado: se mete al carrito con sus piezas y se limpia el estado de la
    ruta, para que recargar la pagina no lo meta otra vez.
  */
  const agregarCodigo = carrito.agregarCodigo;
  useEffect(() => {
    const codigo = (donde.state as { codigo?: VerOferta } | null)?.codigo;
    if (!codigo) return;
    agregarCodigo(codigo);
    navegar(donde.pathname, { replace: true, state: null });
  }, [donde.state, donde.pathname, agregarCodigo, navegar]);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('configuracion').select('clave, valor').in('clave', ['apartado_inicial_pct', 'apartado_dias']);
      const mapa = new Map(((data as { clave: string; valor: number }[] | null) ?? []).map((c) => [c.clave, Number(c.valor)]));
      const pct = mapa.get('apartado_inicial_pct');
      const dias = mapa.get('apartado_dias');
      setReglaApartado(pct && dias ? { pct, dias } : null);
    })();
  }, []);

  // El mostrador arranca en la primera vitrina, no en la bodega.
  useEffect(() => {
    if (ubicacionId === null && ubicaciones.length > 0) {
      const preferida = ubicaciones.find((u) => u.tipo !== 'bodega') ?? ubicaciones[0]!;
      setUbicacionId(preferida.id);
    }
  }, [ubicaciones, ubicacionId]);

  /*
    Los tipos que hay en ESTA ubicacion, no todos los de la tienda: ofrecer
    "tobillera" en una vitrina que no tiene ninguna es ofrecer una lista
    vacia. Pide una sola columna, sin precios ni pisos.
  */
  useEffect(() => {
    if (ubicacionId === null) return;
    let vigente = true;
    void (async () => {
      const { data } = await supabase
        .from('v_venta_ubicacion')
        .select('categoria')
        .eq('ubicacion_id', ubicacionId)
          .limit(2000);
      if (!vigente) return;
      const lista = [...new Set(((data as { categoria: string | null }[] | null) ?? [])
        .map((f) => (f.categoria ?? '').trim())
        .filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'es'));
      setTipos(lista);
      setTipo((t) => (t && !lista.includes(t) ? '' : t));
    })();
    return () => { vigente = false; };
  }, [ubicacionId]);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      // Sin el #78 la vista no existe: sin enlaces, el Mostrador sigue igual.
      const { data, error: err } = await supabase.from('v_enlaces').select('familia, enlazada').limit(5000);
      if (vigente && !err) setEnlaces((data as Enlace[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, []);
  useEffect(() => { setSugerirDe(null); }, [ubicacionId]);

  const cargar = useCallback(async () => {
    if (ubicacionId === null) return;
    const turno = ++consultaEnCurso.current;
    setCargando(true);
    setError(null);

    let consulta = supabase
      .from('v_venta_ubicacion')
      .select(COLUMNAS)
      .eq('ubicacion_id', ubicacionId)
      .order('nombre', { ascending: true })
      .limit(LIMITE);

    consulta = consulta.gt(existencia === 'disponible' ? 'cantidad' : 'apartadas', 0);
    if (tipo) consulta = consulta.eq('categoria', tipo);

    if (texto.trim()) {
      const t = texto.trim().replace(/[%,()"\\:]/g, ' ');
      consulta = consulta.or(`nombre.ilike.%${t}%,sku.ilike.%${t}%,variante.ilike.%${t}%`);
    }

    const { data, error: err } = await consulta;
    if (turno !== consultaEnCurso.current) return;
    if (err) setError(mensajeDeError(err));
    setModelos((data as unknown as ModeloEnUbicacion[] | null) ?? []);
    setCargando(false);
  }, [ubicacionId, texto, tipo, existencia]);

  useEffect(() => {
    setCargando(true);
    const t = setTimeout(() => void cargar(), texto ? 300 : 0);
    return () => {
      clearTimeout(t);
      consultaEnCurso.current++;
    };
  }, [cargar, texto]);

  useEffect(() => {
    if (paso === 'cobro') tituloCobro.current?.focus();
  }, [paso]);

  const enCarrito = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of carrito.lineas) m.set(claveDe(l), l.cantidad);
    return m;
  }, [carrito.lineas]);
  const puestasDe = (m: ModeloEnUbicacion) => enCarrito.get(claveDe(m)) ?? 0;
  const modelosEnCarrito = useMemo(() => new Set(carrito.lineas.map((l) => l.modelo_id)), [carrito.lineas]);

  const familias = useMemo(() => agruparPorFamilia(modelos), [modelos]);
  const porModelo = useMemo(() => new Map(modelos.map((m) => [m.modelo_id, m])), [modelos]);

  // Lo que ensena el visor, pieza por pieza, para pasar de una a otra.
  const fichas = useMemo<FotoAmpliada[]>(() => familias.map((f) => {
    const portada = conFoto(f.variantes);
    const tipoFicha = tipoDe(f.cabeza.categoria, tiposProducto);
    return {
      clave: f.clave,
      nombre: f.cabeza.nombre,
      categoria: f.cabeza.categoria,
      // Los materiales de Textos son de las joyas; cada otro tipo dice los suyos (#83).
      materiales: esJoya(f.cabeza.categoria, tiposProducto) ? (textos.materiales_corto ?? null) : tipoFicha.materiales,
      variantes: f.variantes.map((v) => ({
        id: v.modelo_id,
        etiqueta: v.variante,
        sku: v.sku,
        // Una variante sin foto propia ensena la de la familia.
        path: v.foto_path ?? portada?.foto_path ?? null,
        thumbPath: v.foto_thumb_path ?? portada?.foto_thumb_path ?? null,
        bs: v.precio_bs,
        bcv: v.precio_usd,
        binance: binanceDesdeBs(v.precio_bs, tasa?.tasa_venta),
        quedan: v.cantidad,
        nota: v.variantes_nota,
      })),
    };
  }), [familias, textos.materiales_corto, tasa?.tasa_venta, tiposProducto]);

  const cerrarHoja = useCallback(() => setFamiliaAbierta(null), []);

  function verFoto(f: Familia<ModeloEnUbicacion>) {
    const ficha = fichas.find((x) => x.clave === f.clave);
    if (ficha) visor.abrir(ficha, fichas);
  }

  /**
   * Un toque agrega la pieza, sin esperar ni un milisegundo: el mostrador
   * tiene que ser instantaneo. Si llega un segundo toque enseguida, se
   * entiende que queria ver la foto, y se deshace lo que agrego el primero.
   *
   * Si el producto tiene variantes, el toque abre la hoja para elegir.
   */
  function alTocar(f: Familia<ModeloEnUbicacion>) {
    if (f.variantes.length > 1) {
      setFamiliaAbierta(f.clave);
      return;
    }
    const m = f.cabeza;
    if (esDobleToque(m.modelo_id)) {
      const puestas = puestasDe(m);
      if (puestas > 0) carrito.cambiarCantidad(m.modelo_id, m.ubicacion_id, puestas - 1);
      verFoto(f);
      return;
    }
    carrito.agregar(m);
    sugerirPara(f);
  }

  function sugerirPara(f: Familia<ModeloEnUbicacion>) {
    if (enlaces.some((e) => e.familia === f.clave)) setSugerirDe({ familia: f.clave, nombre: f.cabeza.nombre });
  }

  function agregarPorId(id: number) {
    const m = porModelo.get(id) ?? familiaSugerida?.variantes.find((v) => v.modelo_id === id);
    if (m) carrito.agregar(m);
  }

  /**
   * Cobrar. Con `porVerificar`, la venta se registra igual (la pieza sale
   * del inventario, nadie mas la puede vender) pero queda en Pedidos con su
   * nombre, hasta que alguien compruebe el pago en el banco.
   */
  async function confirmar(porVerificar: boolean) {
    if (!metodo) return;
    // Se lee antes de cobrar: al registrarse, el carrito se vacia.
    const extraBs = carrito.totales.extraBs;
    const r = await carrito.cobrar(metodo, 'detal', cliente, {
      porVerificar,
      referencia: PIDE_REFERENCIA.includes(metodo) ? referencia : null,
    }, alInventario);
    if (r.ok) {
      const quien = cliente && nombreCliente ? ` a nombre de ${nombreCliente}` : '';
      const fuera = extraBs > 0 ? ` Lleva ${formatearBs(extraBs)} fuera del catálogo.` : '';
      const inventario = alInventario ? ' Las piezas entran a su inventario y salen en su catálogo.' : '';
      setExito((porVerificar
        ? `Venta ${r.ventaId}${quien} registrada y enviada a Pedidos por verificar el pago.`
        : `Venta registrada${quien}. Numero ${r.ventaId}.`) + fuera + inventario);
      await despuesDeCobrar();
    }
  }

  /**
   * Apartar: paga una parte, la pieza se queda. Con `verificado`, quien
   * cobra ya vio el pago en el banco (en efectivo o punto siempre lo está).
   */
  async function apartarAhora(verificado: boolean) {
    if (!metodo || !cliente) return;
    const previa = cuentaDelApartado();
    const r = await carrito.apartar(cliente, {
      metodo,
      monto: leerCifra(abono) ?? NaN,
      referencia: PIDE_REFERENCIA.includes(metodo) ? referencia : null,
      verificado,
    });
    if (r.ok) {
      const falta = Number(r.falta_bcv);
      setExito(`Apartado a nombre de ${nombreCliente ?? 'la clienta'}, con ${previa ? formatearBs(previa.abonoBs) : 'su pago'}. `
        + `Faltan ${formatearBcv(falta)}${tasa ? `, hoy ${formatearBs(bsDeBcv(falta, tasa.tasa_bcv))}` : ''}. `
        + `Tiene hasta el ${formatearFechaHora(r.vence_apartado_en)} para pagar lo demás; si no, pierde lo abonado y las `
        + 'piezas vuelven a la venta. Guárdalas aparte con su nombre: el apartado queda en Pedidos.');
      await despuesDeCobrar();
    }
  }

  /**
   * A crédito: se lleva las piezas hoy y paga hasta el día que le toca. Si
   * paga algo ahora, ese pago va con la venta. `verificado`, como al apartar:
   * quien cobra ya vio el pago (en efectivo o punto, siempre).
   */
  async function aCreditoAhora(verificado: boolean) {
    const dias = leerDias(diasCredito);
    if (!metodo || !cliente || dias === null || guardandoFicha) return;
    setErrorCredito(null);
    /*
      Una clienta nueva todavía no tiene ficha, y el crédito es de una
      ficha: se guarda primero (la misma `guardar_cliente` de Clientes) y
      se vende con ella. Si la cédula ya es de otra, la base lo dice y no
      se vende.
    */
    let id = cliente.id ?? (fichaGuardada.current?.de === cliente ? fichaGuardada.current.id : null);
    if (id === null || id === undefined) {
      setGuardandoFicha(true);
      const g = await guardarCliente({
        cedula: cliente.cedula ?? null,
        nombre: cliente.nombre ?? '',
        apellido: cliente.apellido ?? null,
        telefono: cliente.telefono ?? null,
      });
      setGuardandoFicha(false);
      if (!g.ok) { setErrorCredito(`No se guardó su ficha, y sin ficha no hay crédito: ${g.error}`); return; }
      id = g.id;
      fichaGuardada.current = { de: cliente, id };
    }
    const monto = leerCifra(abono);
    const r = await carrito.venderACredito(id, {
      metodo,
      monto: monto !== null && monto > 0 ? monto : null,
      referencia: PIDE_REFERENCIA.includes(metodo) ? referencia : null,
      verificado,
    }, alInventario, dias);
    if (r.ok) {
      fichaGuardada.current = null;
      setExito(`Venta ${r.venta_id} a crédito a nombre de ${nombreCliente ?? 'la clienta'}. `
        + `Debe ${formatearBcv(r.falta_bcv)}${tasa ? `, hoy ${formatearBs(bsDeBcv(r.falta_bcv, tasa.tasa_bcv))}` : ''}; `
        + `paga hasta el ${formatearFecha(r.credito_vence)}. Queda en Pedidos, y ahí se carga cada pago.`
        + (alInventario ? ' Las piezas entran a su inventario y salen en su catálogo.' : ''));
      await despuesDeCobrar();
    }
  }

  /**
   * Si es a crédito: lo que paga hoy (opcional), lo que quedará debiendo y
   * si eso cabe en su tope. La base lo vuelve a mirar; esto es para que ella
   * lo diga antes de tocar el botón.
   */
  function cuentaDelCredito() {
    const totalBcv = carrito.totales.totalBcv;
    if (!tasa || !metodo || totalBcv === null || !cliente) return null;
    const dias = leerDias(diasCredito);
    const texto = abono.trim();
    const monto = texto === '' ? 0 : leerCifra(texto);
    const ilegible = monto === null || monto < 0;
    const pagado = !ilegible && monto > 0 ? abonoEnBcv(monto, METODOS_EN_DOLARES.includes(metodo), tasa) : null;
    const { falta, pasa } = faltaTrasAbono(totalBcv, pagado?.bcv ?? 0);
    const queda = creditoClienta?.queda_bcv ?? null;
    const sobreTope = queda !== null && falta > queda + 0.005;
    return {
      ilegible,
      dias,
      falta,
      faltaBs: bsDeBcv(falta, tasa.tasa_bcv),
      pasa,
      sobreTope,
      vence: dias === null ? null : fechaVenezuelaMas(dias),
      valido: dias !== null && !ilegible && !pasa && falta > 0 && !sobreTope,
    };
  }

  async function despuesDeCobrar() {
    setReferencia('');
    setAparta(false);
    setCredito(false);
    setAbono('');
    setExtraAbierto(false);
    setMetodo(null);
    setCliente(null);
    setNombreCliente(null);
    setSinCliente(false);
    setPaso('venta');
    setSugerirDe(null);
    await Promise.all([cargar(), cargarMeta()]);
  }

  /**
   * Si lo aparta: el mínimo, cuánto paga ahora y cuánto falta, con la misma
   * cuenta que la base (`apartar_en_tienda`). Lo que falta va en dólares
   * BCV, la unidad ancla, y en bolívares a la tasa de hoy: si paga lo demás
   * otro día, son los mismos dólares a la tasa de ese día. Null mientras no
   * haya con qué calcularlo.
   */
  function cuentaDelApartado() {
    // Solo las piezas: lo de fuera del catalogo no se aparta.
    const totalBcv = carrito.totales.piezasBcv;
    if (!tasa || !metodo || totalBcv === null || !reglaApartado) return null;
    const minimo = minimoParaApartar(totalBcv, reglaApartado.pct);
    const monto = leerCifra(abono) ?? NaN;
    const hay = Number.isFinite(monto) && monto > 0;
    const pagado = hay ? abonoEnBcv(monto, METODOS_EN_DOLARES.includes(metodo), tasa) : null;
    const { falta, pasa } = faltaTrasAbono(totalBcv, pagado?.bcv ?? 0);
    const faltaBs = bsDeBcv(falta, tasa.tasa_bcv);
    return {
      hay,
      minimo,
      minimoBs: bsDeBcv(minimo, tasa.tasa_bcv),
      abonoBs: pagado?.bs ?? 0,
      llega: pagado !== null && pagado.bcv >= minimo - 0.005,
      falta,
      faltaBs,
      faltaBinance: binanceDesdeBs(faltaBs, tasa.tasa_venta),
      pasa,
    };
  }

  /*
    Lo que ella escribe se lee con `leerCifra`, como se escribe aquí: "1.500"
    son mil quinientos. Antes el campo era numérico y se leía con Number():
    "1.500" eran 1,5 bolívares, quedaba por debajo del mínimo y el carrito
    ponía la pieza EN su mínimo, la rebaja máxima sin que ella lo quisiera.
    Lo que no se entiende no cambia nada: la pieza sigue en su precio.
  */
  /*
    La rebaja de una pieza se escribe en % o en bolívares (26/11/2026): dos
    campos que se siguen. Lo que se aplica es el último que se tocó, al
    tocar "Listo" o Enter; Escape la deja como estaba.
  */
  function abrirRebaja(l: LineaCobroConCodigo) {
    const pct = porcentajeRebajado(l.precio_lista_bs, l.precio_final_bs);
    setBorrador({ pct: pct > 0 ? String(pct) : '', bs: String(l.precio_final_bs).replace('.', ','), ultimo: null });
    setEditando(claveDe(l));
  }

  function escribirPct(l: LineaCobroConCodigo, texto: string) {
    const pct = leerPorcentaje(texto);
    const r = pct === null ? null : precioConRebajaPct(l.precio_lista_usd, l.piso_efectivo_usd, pct);
    const bs = texto.trim() === '' ? l.precio_lista_bs : r && tasa ? bsDeBcv(r.usd, tasa.tasa_bcv) : null;
    setBorrador((b) => ({ pct: texto, bs: bs === null ? (b?.bs ?? '') : String(bs).replace('.', ','), ultimo: 'pct' }));
  }

  function escribirBs(l: LineaCobroConCodigo, texto: string) {
    const bs = leerCifra(texto);
    setBorrador((b) => ({
      bs: texto,
      pct: bs === null ? (b?.pct ?? '') : (porcentajeRebajado(l.precio_lista_bs, bs) || '').toString(),
      ultimo: 'bs',
    }));
  }

  function aplicarRebaja(l: LineaCobroConCodigo) {
    if (borrador?.ultimo === 'pct') {
      const pct = borrador.pct.trim() === '' ? 0 : leerPorcentaje(borrador.pct);
      if (pct !== null) carrito.rebajarPct(l.modelo_id, l.ubicacion_id, pct);
    } else if (borrador?.ultimo === 'bs') {
      // Lo que no se entiende no cambia nada: la pieza sigue en su precio.
      const bs = leerCifra(borrador.bs);
      if (bs !== null) carrito.cambiarPrecio(l.modelo_id, l.ubicacion_id, bs);
    }
    setBorrador(null);
    setEditando(null);
  }

  function cancelarRebaja() {
    setBorrador(null);
    setEditando(null);
  }

  /* La rebaja a toda la venta: cada pieza baja ese % o hasta su mínimo efectivo. */
  function rebajarTodo() {
    const pct = leerPorcentaje(rebajaTodo);
    if (pct === null) { setAvisoRebaja({ tono: 'error', texto: 'Escribe solo el porcentaje, por ejemplo 10 o 7,5.' }); return; }
    const tocan = carrito.totales.lineas.filter((l) => (!l.en_tramo || l.editable_cliente) && l.cubiertas === 0 && l.piso_efectivo_usd < l.precio_lista_usd).length;
    const enMinimo = carrito.rebajarTodoPct(pct);
    setAvisoRebaja({
      tono: 'exito',
      texto: `Rebajaste ${formatearDescuento(pct)} a ${tocan === 1 ? 'una pieza' : `${tocan} piezas`}.`
        + (enMinimo > 0
          ? ` ${enMinimo === 1 ? 'Una quedó' : `${enMinimo} quedaron`} en su mínimo: no ${enMinimo === 1 ? 'baja' : 'bajan'} más.`
          : ''),
    });
  }

  /* ----------------------------------------------------------- cobro */

  if (paso === 'cobro') {
    const t = carrito.totales;
    const conTramo = t.descuento !== null;
    const enDolares = metodo !== null && METODOS_EN_DOLARES.includes(metodo);
    // Precios que ella escribio y que el tramo deja sin efecto. Se dice, no
    // se calla: si no, la clienta oye un precio y paga otro.
    const rebajasIgnoradas = conTramo && t.lineas.some((l) => l.en_tramo && l.motivo !== 'cliente' && l.precio_manual_usd !== null);
    // Lo de fuera del catalogo, si se escribio, tiene que ser una cifra y
    // decir que es: si no, no se cobra todavia.
    const extraEnOrden = !t.extraIlegible && !t.extraSinNota;
    const conExtra = t.extraBs > 0 || t.extraIlegible;
    const listoParaCobrar = Boolean(metodo) && (Boolean(cliente) || sinCliente) && estadoDescuento === 'listo'
      && !carrito.cobrando && !guardandoFicha && carrito.lineas.length > 0 && extraEnOrden;
    const previa = aparta ? cuentaDelApartado() : null;
    const cuentaCredito = credito ? cuentaDelCredito() : null;
    // Un apartado de verdad: con la clienta, al menos el minimo, y menos
    // que el total (pagado entero es una venta, no un apartado). Y sin nada
    // fuera del catalogo: el apartado congela el precio pieza por pieza.
    const apartadoValido = previa !== null && previa.llega && !previa.pasa && previa.falta > 0
      && Boolean(cliente) && !conExtra;
    const enPersona = metodo !== null && METODOS_EN_PERSONA.includes(metodo);

    return (
      <div className="pagina pagina--angosta mostrador">
        <div className="encabezado-pagina">
          <div>
            <h1 tabIndex={-1} ref={tituloCobro}>Cobrar</h1>
            <p>
              {t.piezas} pieza{t.piezas === 1 ? '' : 's'}
              {t.extraBs > 0 ? ' y algo fuera del catálogo' : ''}
              {/* Dicho aqui para que ella pueda decirselo a la clienta con
                  la cifra delante, no de memoria. */}
              {conTramo
                ? ` · ${formatearDescuento(t.descuento)} de descuento por cantidad, ahorra ${formatearBs(t.ahorroBs)}`
                : t.lineasConClienta > 0 && t.descuentoClienta !== null
                  ? ` · ${formatearDescuento(t.descuentoClienta)} de descuento de clienta, ahorra ${formatearBs(t.ahorroBs)}`
                : t.regateoBs > 0
                  ? ` · rebajaste ${formatearBs(t.regateoBs)} para cerrar la venta`
                  : t.siguiente
                    ? ` · con ${t.siguiente.faltan} más baja ${formatearDescuento(t.siguiente.pct)}`
                    : ''}
            </p>
          </div>
        </div>

        {carrito.error ? (
          <ResumenErrores titulo="No se registro la venta">{carrito.error}</ResumenErrores>
        ) : null}

        <h2>Piezas y descuentos</h2>
        {carrito.avisoCodigo ? <Aviso tono="alerta" titulo="Un código se cayó">{carrito.avisoCodigo}</Aviso> : null}
        {carrito.codigos.map((c) => (
          <div className="aviso aviso--exito codigo-puesto" key={c.codigo}>
            <span><strong>Código {c.codigo}</strong>{c.pct !== null ? ` · ${c.pct} % menos en sus piezas` : ''}</span>
          </div>
        ))}

        {rebajasIgnoradas ? (
          <Aviso tono="alerta" titulo="Manda el descuento por cantidad">
            Con {t.piezasTramo} joyas se cobra el {formatearDescuento(t.descuento)} en {t.sinTramo > 0 ? 'ellas' : 'todas'}. Lo que rebajaste
            a mano no se suma encima; vuelve si la venta baja de {t.primerTramo} joyas.
          </Aviso>
        ) : null}

        {/* El dije que no lleva su base no cuenta para el tramo ni lo
            recibe: es una venta chica dentro de la grande. */}
        {t.dijesSinBase > 0 ? (
          <Aviso titulo="Dijes sin su cadena o pulsera">
            {t.dijesSinBase === 1 ? 'Un dije va' : `${t.dijesSinBase} dijes van`} sin base de armar: el descuento
            por cantidad no les llega. Su precio se puede rebajar hasta su mínimo.
          </Aviso>
        ) : null}

        {t.sinTramo > 0 ? (
          <Aviso titulo="Descuento por cantidad solo en joyas">
            {t.sinTramo === 1 ? 'Un producto de otro rubro va' : `${t.sinTramo} productos de otros rubros van`} a su
            etiqueta: el tramo aplica solo a las joyas. Si admite rebaja, puedes ajustarlo a mano.
          </Aviso>
        ) : null}

        {/* La rebaja a toda la venta, en %. Con cliente especial (#96) permite
            ajustar hasta su descuento asignado, ignorando el tope del 10 %. */}
        {tasa && t.lineas.some((l) => (!l.en_tramo || l.editable_cliente) && l.cubiertas === 0 && l.piso_efectivo_usd < l.precio_lista_usd) ? (
          <div className="rebaja-todo">
            <Campo etiqueta="Rebaja a toda la venta · %" htmlFor="rebaja-todo">
              <div className="rebaja-todo__fila">
                <input
                  id="rebaja-todo"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Por ejemplo 10"
                  value={rebajaTodo}
                  onChange={(e) => { setRebajaTodo(e.target.value); setAvisoRebaja(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') rebajarTodo(); }}
                />
                <button type="button" className="boton boton--secundario" onClick={rebajarTodo}>Aplicar</button>
              </div>
            </Campo>
            {t.lineas.some((l) => l.precio_manual_usd !== null) ? (
              <button
                type="button"
                className="boton boton--secundario rebaja-todo__quitar"
                onClick={() => { carrito.quitarRebajas(); setRebajaTodo(''); setAvisoRebaja(null); }}
              >
                Quitar las rebajas
              </button>
            ) : null}
            {avisoRebaja ? (
              <p className={avisoRebaja.tono === 'error' ? 'campo__error' : 'campo__pista'} role="status">{avisoRebaja.texto}</p>
            ) : null}
          </div>
        ) : null}

        <div className="lineas-cobro">
          {/* Las lineas salen de `totales`, no de `lineas` crudas: ahi ya
              viene aplicado el tramo o la rebaja. Si no, cada renglon diria
              el precio de lista y el total de abajo seria otro. */}
          {t.lineas.map((l) => {
            const foto = urlPublicaFoto(l.foto_thumb_path);
            const clave = claveDe(l);
            const nombre = nombreConVariante(l.nombre, l.variante);
            const admite = l.piso_efectivo_bs < l.precio_lista_bs;
            const rebajada = l.precio_final_bs < l.precio_lista_bs;
            const bloqueadaPorTramo = l.en_tramo && !l.editable_cliente;
            return (
              <div className="linea-cobro" key={clave}>
                {foto
                  ? <img className="linea-cobro__foto" src={foto} alt="" />
                  : <span className="linea-cobro__foto" />}
                <div>
                  <div className="linea-cobro__nombre">{nombre}</div>
                  {editando === clave && borrador && !bloqueadaPorTramo ? (() => {
                    const maximo = rebajaMaximaPct(l.precio_lista_bs, l.piso_efectivo_bs);
                    const pctEscrito = leerPorcentaje(borrador.pct);
                    const pasa = borrador.ultimo === 'pct' && pctEscrito !== null && pctEscrito > maximo;
                    const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
                      if (e.key === 'Enter') aplicarRebaja(l);
                      if (e.key === 'Escape') cancelarRebaja();
                    };
                    return (
                      <div className="rebaja">
                        <div className="rebaja__campos">
                          <div>
                            <label className="rebaja__etiqueta" htmlFor={`rebaja-pct-${clave}`}>Rebaja %</label>
                            <input
                              id={`rebaja-pct-${clave}`}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              autoFocus
                              placeholder="0"
                              value={borrador.pct}
                              aria-describedby={`piso-${clave}`}
                              onChange={(e) => escribirPct(l, e.target.value)}
                              onKeyDown={teclas}
                            />
                          </div>
                          <div>
                            <label className="rebaja__etiqueta" htmlFor={`rebaja-${clave}`}>Cobras · Bs</label>
                            <input
                              id={`rebaja-${clave}`}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={borrador.bs}
                              aria-describedby={`piso-${clave}`}
                              onChange={(e) => escribirBs(l, e.target.value)}
                              onKeyDown={teclas}
                            />
                          </div>
                        </div>
                        <span className="rebaja__piso" id={`piso-${clave}`} aria-live="polite">
                          {pasa
                            ? `Para esta venta admite hasta ${maximo} %: queda en su mínimo, ${formatearBs(l.piso_efectivo_bs)}.`
                            : `Hasta ${maximo} % menos, mínimo ${formatearBs(l.piso_efectivo_bs)}. Rebaja vacía: vuelve al precio asignado.`}
                        </span>
                        <div className="rebaja__botones">
                          <button type="button" className="boton boton--secundario" onClick={cancelarRebaja}>Cancelar</button>
                          <button type="button" className="boton" onClick={() => aplicarRebaja(l)}>Listo</button>
                        </div>
                      </div>
                    );
                  })() : l.cubiertas > 0 ? (
                    <div className="linea-cobro__precio linea-cobro__precio--fijo">
                      <span>{formatearBs(l.precio_oferta_bs)} c/u</span>
                      <s>{formatearBs(l.precio_lista_bs)}</s>
                      <span className="rebaja__pista">
                        {l.cubiertas < l.cantidad
                          ? `con el código van ${l.cubiertas}; ${l.cantidad - l.cubiertas === 1 ? 'la otra' : 'las otras'} a ${formatearBs(l.precio_final_bs)}`
                          : `con el código ${l.codigo ?? ''}`}
                      </span>
                    </div>
                  ) : bloqueadaPorTramo ? (
                    <div className="linea-cobro__precio linea-cobro__precio--fijo">
                      <span>{formatearBs(l.precio_final_bs)} c/u</span>
                      {rebajada ? <s>{formatearBs(l.precio_lista_bs)}</s> : null}
                      <span className="rebaja__pista">
                        {rebajada ? (l.motivo === 'cliente' ? 'descuento de clienta' : 'descuento por cantidad') : 'ya está en su mínimo'}
                      </span>
                    </div>
                  ) : admite ? (
                    <button
                      type="button"
                      className="linea-cobro__precio linea-cobro__precio--editable"
                      onClick={() => abrirRebaja(l)}
                      disabled={!tasa}
                      aria-label={`Cambiar lo que cobras por ${nombre}. Ahora ${formatearBs(l.precio_final_bs)}`}
                    >
                      <span>{formatearBs(l.precio_final_bs)} c/u</span>
                      {rebajada ? <s>{formatearBs(l.precio_lista_bs)}</s> : null}
                      <span className="rebaja__pista">
                        {rebajada
                          ? (l.editable_cliente && l.precio_manual_usd === null
                              ? `descuento especial ${porcentajeRebajado(l.precio_lista_bs, l.precio_final_bs)} % · cambiar`
                              : `rebajaste ${porcentajeRebajado(l.precio_lista_bs, l.precio_final_bs)} %`
                                + (l.precio_final_bs <= l.piso_efectivo_bs ? ', su mínimo' : '') + ' · cambiar')
                          : `puedes rebajar hasta ${rebajaMaximaPct(l.precio_lista_bs, l.piso_efectivo_bs)} %`}
                      </span>
                    </button>
                  ) : (
                    <div className="linea-cobro__precio linea-cobro__precio--fijo">
                      <span>{formatearBs(l.precio_final_bs)} c/u</span>
                      <span className="rebaja__pista">precio fijo: no admite rebaja</span>
                    </div>
                  )}
                </div>
                <div className="contador">
                  <button
                    type="button"
                    aria-label={`Quitar una unidad de ${nombre}`}
                    onClick={() => carrito.cambiarCantidad(l.modelo_id, l.ubicacion_id, l.cantidad - 1)}
                  >
                    &minus;
                  </button>
                  <span className="contador__valor">{l.cantidad}</span>
                  <button
                    type="button"
                    aria-label={`Agregar una unidad de ${nombre}`}
                    disabled={l.cantidad >= l.disponible}
                    onClick={() => carrito.cambiarCantidad(l.modelo_id, l.ubicacion_id, l.cantidad + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Lo que no esta en el catalogo: el dije que se le pone a una
            cadena. Suma a la cuenta y entra a la venta, en bolivares, que
            es como ella lo dice, y debajo cuanto es en dolares BCV. Va entre
            las piezas y el total porque es eso: algo mas en la cuenta. No es
            una pieza: no cuenta para el descuento por cantidad. */}
        {extraAbierto ? (
          <div className="panel cobro-extra">
            <span className="panel__titulo">Fuera del catálogo</span>
            <div className="fila">
              <Campo
                etiqueta="Cuánto suma · Bs"
                htmlFor="extra-bs"
                error={t.extraIlegible ? 'Escribe solo la cifra, por ejemplo 150 o 150,50.' : null}
              >
                <input
                  id="extra-bs"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  value={carrito.extra.texto}
                  onChange={(e) => carrito.cambiarExtra({ texto: e.target.value })}
                />
              </Campo>
              <Campo
                etiqueta="Qué es"
                htmlFor="extra-nota"
                pista="Por ejemplo: dije para la cadena. Queda escrito en la venta."
              >
                <input
                  id="extra-nota"
                  autoComplete="off"
                  maxLength={120}
                  value={carrito.extra.nota}
                  onChange={(e) => carrito.cambiarExtra({ nota: e.target.value })}
                />
              </Campo>
            </div>
            {t.extraBs > 0 && tasa ? (
              <p className="cobro-dolares" aria-live="polite">
                Suma <strong>{formatearBs(t.extraBs)}</strong>, que son <strong>{formatearBcv(t.extraBcv)}</strong>
                {enDolares ? <> ({formatearBinance(binanceDesdeBs(t.extraBs, tasa.tasa_venta))})</> : null}
                {' '}a la tasa de hoy. Ya está en el total.
              </p>
            ) : null}
            <button
              type="button"
              className="boton boton--secundario cobro-extra__quitar"
              onClick={() => { carrito.quitarExtra(); setExtraAbierto(false); }}
            >
              Quitar
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="boton boton--secundario cobro-extra__abrir"
            onClick={() => setExtraAbierto(true)}
          >
            <Icono nombre="agregar" />
            Sumar algo fuera del catálogo
          </button>
        )}

        <div className="total-cobro">
          <span className="util secundario">Total a cobrar</span>
          <div>
            <div className="total-cobro__cifra">{formatearBs(t.totalBs)}</div>
            {/* Del mismo tamaño que los bolívares: si la clienta pregunta
                "¿y en dólares?", la respuesta ya está a la vista. */}
            {tasa ? <div className="total-cobro__cifra">{formatearBcv(t.totalBcv)}</div> : null}
          </div>
          {/* Lo que cobra si le pagan en dolares, en efectivo o por Binance.
              Es la misma cifra que la base guarda como total en dolares de
              la venta: bolivares entre la tasa Binance. */}
          {tasa ? (
            <div className={enDolares ? 'total-cobro__dolares total-cobro__dolares--activo' : 'total-cobro__dolares'}>
              <span className="util">En dólares o Binance</span>
              <span className="total-cobro__binance">{formatearBinance(t.totalBinance)}</span>
            </div>
          ) : null}
        </div>

        <Recordatorio momento="cerrar" titulo="Cierra con una pregunta" />

        {/* Quien se lo lleva. Va antes del metodo de pago porque es lo que
            se pregunta mientras se envuelve, no mientras se cobra. De aqui
            salen la garantia y los meses de lavado y abrillantado: una
            venta sin nombre no se los puede dar a nadie. */}
        <h2>Clienta</h2>
        <div className="panel">
          <BuscadorCliente
            valor={cliente}
            etiqueta={nombreCliente}
            alElegir={(c, nombre) => { setCliente(c); setNombreCliente(nombre); setSinCliente(false); }}
            sinCliente={sinCliente}
            alSaltar={setSinCliente}
          />
          {/* Lo dice con la cifra: es lo que ella le explica a la clienta. El
              mínimo de cada pieza no se nombra. */}
          {estadoDescuento === 'error' ? (
            <Aviso tono="error" titulo="No se pudo saber si tiene descuento">
              Sin eso el total puede no ser el que se cobra. Toca «Cambiar» y elígela otra vez.
            </Aviso>
          ) : estadoDescuento === 'cargando' ? (
            <p className="campo__pista">Mirando si tiene descuento…</p>
          ) : null}
          {t.descuentoClienta !== null ? (
            <Aviso tono="exito" titulo={`Clienta con ${formatearDescuento(t.descuentoClienta)} de descuento${sinTopeClienta ? ' especial' : ''}`}>
              {sinTopeClienta
                ? 'Se aplica su descuento asignado sobre el total real, ignorando el tope del 10 %. También puedes ajustar cada pieza hasta ese descuento.'
                : 'Ya está en el precio de cada pieza. Con el descuento por cantidad o un código manda el mayor: no se suman. Lo rebajado a mano no cuenta.'}
            </Aviso>
          ) : null}
        </div>

        <h2>Modalidad</h2>
        {/* Se lo lleva o lo aparta. Apartar: paga al menos el minimo, la
            pieza se queda aqui y tiene unos dias para pagar lo demas; si no,
            pierde lo abonado. Lo demas se carga en Pedidos, abono por abono. */}
        {/* A crédito: con cualquier clienta, de la lista o nueva (#77). Se
            lleva las piezas hoy y paga en los días que se escriben aquí. */}
        {(reglaApartado || cliente) ? (
          <div className="metodos-pago cobro-parte" role="group" aria-label="Se lo lleva, lo aparta o a crédito">
            <button type="button" aria-pressed={!aparta && !credito} onClick={() => { setAparta(false); setCredito(false); }}>
              Contado
            </button>
            {reglaApartado ? (
              <button type="button" aria-pressed={aparta} onClick={() => { setAparta(true); setCredito(false); }}>
                Apartado
              </button>
            ) : null}
            {cliente ? (
              <button type="button" aria-pressed={credito} onClick={() => { setCredito(true); setAparta(false); }}>
                A crédito
              </button>
            ) : null}
          </div>
        ) : null}

        <h2>Método de pago</h2>
        <div className="metodos-pago" style={{ marginTop: 'var(--e-3)' }}>
          {METODOS_PAGO.map((m) => (
            <button
              key={m.valor}
              type="button"
              aria-pressed={metodo === m.valor}
              onClick={() => setMetodo(m.valor)}
            >
              {m.texto}
            </button>
          ))}
        </div>

        {enDolares && tasa ? (
          <p className="cobro-dolares">
            Cobra <strong>{formatearBinance(t.totalBinance)}</strong>: el total en bolívares a la
            tasa Binance de hoy, {formatearTasa(tasa.tasa_venta)} Bs por dólar.
          </p>
        ) : null}

        {/* Para el inventario de un revendedor (#72): no se aparta para su
            inventario, se le vende. */}
        {metodo && revendedorDeFicha && !aparta ? (
          <label className="casilla" htmlFor="cobro-inventario">
            <input
              id="cobro-inventario"
              type="checkbox"
              checked={paraInventario}
              onChange={(e) => setParaInventario(e.target.checked)}
            />
            Para su inventario: sale en el catálogo de {revendedorDeFicha}
          </label>
        ) : null}

        {metodo && credito && cliente ? (
          <div style={{ marginTop: 'var(--e-4)' }}>
            {/* Los días de ESTA venta. Empiezan en los de su ficha, si tiene;
                cambiarlos aquí no cambia su ficha. */}
            <Campo
              etiqueta="Días para pagar"
              htmlFor="cobro-credito-dias"
              pista={creditoClienta?.dias != null
                ? `Su ficha dice ${creditoClienta.dias} ${creditoClienta.dias === 1 ? 'día' : 'días'}. Cambiarlo aquí vale solo para esta venta.`
                : 'Solo para esta venta: su ficha no cambia.'}
              error={diasCredito.trim() !== '' && cuentaCredito?.dias === null ? 'Escribe los días con números, de 1 en adelante.' : null}
            >
              <input
                id="cobro-credito-dias"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                placeholder="Por ejemplo 15"
                value={diasCredito}
                onChange={(e) => setDiasCredito(e.target.value)}
              />
            </Campo>
            <p className="cobro-dolares">
              {cuentaCredito?.vence && cuentaCredito.dias !== null ? (
                <>
                  Se lleva las piezas hoy y paga hasta el <strong>{formatearFecha(cuentaCredito.vence)}</strong>
                  {' '}({cuentaCredito.dias} {cuentaCredito.dias === 1 ? 'día' : 'días'}).
                </>
              ) : 'Se lleva las piezas hoy y paga en los días que escribas.'}
              {creditoClienta && creditoClienta.debe_bcv > 0 ? <> Ya debe {formatearBcv(creditoClienta.debe_bcv)}.</> : null}
              {creditoClienta?.queda_bcv != null ? <> Le quedan {formatearBcv(creditoClienta.queda_bcv)} de su tope.</> : null}
              {!cliente.id ? <> Su ficha se guarda al registrar la venta.</> : null}
            </p>
            {errorCredito ? <p className="campo__error" role="alert">{errorCredito}</p> : null}
            {creditoClienta && creditoClienta.vencidas > 0 && creditoClienta.vencida_desde ? (
              <Aviso tono="alerta" titulo="Tiene un crédito vencido">
                {creditoClienta.vencidas === 1 ? 'Una venta suya venció' : `${creditoClienta.vencidas} ventas suyas vencieron`} el
                {' '}{formatearFecha(creditoClienta.vencida_desde)} sin pagarse completa. Puedes venderle igual; recuérdale lo que debe.
              </Aviso>
            ) : null}
            <Campo
              etiqueta={enDolares ? 'Si paga algo hoy · $ Binance' : 'Si paga algo hoy · Bs'}
              htmlFor="cobro-credito-abono"
              pista={enDolares
                ? 'Opcional. En dólares; se pasa a bolívares a la tasa Binance de hoy.'
                : `Opcional. De ${formatearBs(t.totalBs)} que es el total.`}
              error={cuentaCredito?.ilegible ? 'Escribe solo la cifra, por ejemplo 150 o 150,50.' : null}
            >
              <input
                id="cobro-credito-abono"
                inputMode="decimal"
                autoComplete="off"
                value={abono}
                onChange={(e) => setAbono(e.target.value)}
              />
            </Campo>
            {cuentaCredito && !cuentaCredito.ilegible ? (
              cuentaCredito.pasa || cuentaCredito.falta === 0 ? (
                <p className="campo__error" role="alert">
                  {cuentaCredito.pasa
                    ? `Eso es más que el total, ${formatearBs(t.totalBs)}.`
                    : 'Eso ya es el total: toca "Contado" y regístrala como venta.'}
                </p>
              ) : cuentaCredito.sobreTope ? (
                <p className="campo__error" role="alert">
                  Quedaría debiendo {formatearBcv(cuentaCredito.falta)} más y solo le quedan
                  {' '}{formatearBcv(creditoClienta?.queda_bcv ?? 0)} de su tope. Que pague una parte hoy, o lleva menos.
                </p>
              ) : (
                <p className="cobro-dolares" aria-live="polite">
                  Quedará debiendo <strong>{formatearBcv(cuentaCredito.falta)}</strong>, hoy <strong>{formatearBs(cuentaCredito.faltaBs)}</strong>.
                  {' '}Queda en Pedidos, y ahí se carga cada pago.
                </p>
              )
            ) : null}
          </div>
        ) : null}

        {metodo && aparta && reglaApartado ? (
          <div style={{ marginTop: 'var(--e-4)' }}>
            <p className="cobro-dolares">
              Para apartar paga al menos el {reglaApartado.pct} %: <strong>{previa ? formatearBs(previa.minimoBs) : '—'}</strong>
              {previa ? <> ({formatearBcv(previa.minimo)})</> : null}. Tiene {reglaApartado.dias} días para pagar lo demás;
              {' '}si no, pierde lo abonado y las piezas vuelven a la venta.
            </p>
            <Campo
              etiqueta={enDolares ? 'Cuánto paga ahora · $ Binance' : 'Cuánto paga ahora · Bs'}
              htmlFor="cobro-abono"
              pista={enDolares
                ? 'En dólares. Se pasa a bolívares a la tasa Binance de hoy.'
                : `De ${formatearBs(t.totalBs)} que es el total.`}
            >
              <input
                id="cobro-abono"
                inputMode="decimal"
                autoComplete="off"
                value={abono}
                onChange={(e) => setAbono(e.target.value)}
              />
            </Campo>
          </div>
        ) : null}

        {metodo && PIDE_REFERENCIA.includes(metodo) ? (
          <div style={{ marginTop: 'var(--e-4)' }}>
            <Campo
              etiqueta={aparta || credito ? 'Referencia de este pago' : 'Referencia del pago'}
              htmlFor="cobro-referencia"
              pista="Opcional. Con ella se comprueba en el banco, ahora o desde Pedidos."
            >
              <input
                id="cobro-referencia"
                inputMode="numeric"
                autoComplete="off"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
            </Campo>
          </div>
        ) : null}

        {/* Lo que falta, dicho antes de cobrar: es lo que ella le dice a
            la clienta. En dolares BCV y en bolivares de hoy. */}
        {previa && previa.hay && aparta && !conExtra ? (
          previa.pasa || previa.falta === 0 ? (
            <p className="campo__error" role="alert">
              {previa.pasa
                ? `Eso es más que el total, ${formatearBs(t.totalBs)}.`
                : 'Eso ya es el total: toca "Contado" y regístrala como venta.'}
            </p>
          ) : !previa.llega ? (
            <p className="campo__error" role="alert">
              No llega al mínimo para apartar: {formatearBs(previa.minimoBs)}.
            </p>
          ) : (
            <p className="cobro-dolares" aria-live="polite">
              Faltarán <strong>{formatearBcv(previa.falta)}</strong>, hoy <strong>{formatearBs(previa.faltaBs)}</strong>
              {enDolares ? <> ({formatearBinance(previa.faltaBinance)})</> : null}.
              {' '}Queda en Pedidos, y ahí se carga cada abono con su referencia.
            </p>
          )
        ) : null}

        <div className="panel cobro-revision">
          <h2>Revisa antes de registrar</h2>
          <dl>
            <div><dt>Modalidad</dt><dd>{credito ? 'Crédito' : aparta ? 'Apartado' : 'Contado'}</dd></div>
            <div><dt>Clienta</dt><dd>{nombreCliente || (sinCliente ? 'Sin ficha' : 'Por elegir')}</dd></div>
            <div><dt>Total de la operación</dt><dd>{formatearBs(t.totalBs)} · {formatearBcv(t.totalBcv)}</dd></div>
            {metodo ? <div><dt>Método</dt><dd>{METODOS_PAGO.find((m) => m.valor === metodo)?.texto}</dd></div> : null}
            {referencia.trim() && metodo && PIDE_REFERENCIA.includes(metodo) ? <div><dt>Referencia</dt><dd>{referencia.trim()}</dd></div> : null}
          </dl>
          {!enPersona && metodo ? <p className="campo__pista">Si el pago está en el banco, puedes registrarlo como comprobado. Si aún esperas confirmación, elige la opción por verificar.</p> : null}
        </div>

        {credito ? (
          <div className="acciones">
            <button
              type="button"
              className="boton boton--confirmar"
              disabled={!listoParaCobrar || !cliente || !cuentaCredito?.valido}
              onClick={() => void aCreditoAhora(true)}
            >
              {carrito.cobrando || guardandoFicha ? 'Registrando' : 'Se lo lleva a crédito'}
            </button>
            {/* Lo que paga hoy por pago movil y todavia no se ve en el
                banco: queda por verificar en Pedidos, como al apartar. */}
            {!enPersona && (leerCifra(abono) ?? 0) > 0 ? (
              <button
                type="button"
                className="boton boton--secundario"
                disabled={!listoParaCobrar || !cliente || !cuentaCredito?.valido}
                onClick={() => void aCreditoAhora(false)}
              >
                A crédito, pago de hoy por verificar
              </button>
            ) : null}
            <button type="button" className="boton boton--secundario" onClick={() => setPaso('venta')}>
              Seguir agregando
            </button>
          </div>
        ) : aparta ? (
          <div className="acciones">
            <button
              type="button"
              className="boton boton--confirmar"
              disabled={!listoParaCobrar || !apartadoValido}
              onClick={() => void apartarAhora(true)}
            >
              {carrito.cobrando ? 'Apartando' : 'Apartar'}
            </button>
            {/* Un pago movil que todavia no se ve en el banco no detiene el
                apartado: queda por verificar en Pedidos. */}
            {!enPersona ? (
              <button
                type="button"
                className="boton boton--secundario"
                disabled={!listoParaCobrar || !apartadoValido}
                onClick={() => void apartarAhora(false)}
              >
                Apartar, pago por verificar
              </button>
            ) : null}
            <button type="button" className="boton boton--secundario" onClick={() => setPaso('venta')}>
              Seguir agregando
            </button>
          </div>
        ) : (
          <div className="acciones">
            <button
              type="button"
              className="boton boton--confirmar"
              // Espera a que ella diga quien se lo lleva o que decida a
              // proposito que va sin nombre. No es un requisito del sistema:
              // es que saltarlo sin querer deja sin garantia a una clienta.
              disabled={!listoParaCobrar}
              onClick={() => void confirmar(false)}
            >
              {carrito.cobrando ? 'Registrando' : 'Registrar venta'}
            </button>
            {/* Si el pago todavia no se puede comprobar (un pago movil que no
                ha llegado, una transferencia de otro banco), la venta no se
                pierde: queda registrada y alguien la verifica en Pedidos. */}
            <button
              type="button"
              className="boton boton--secundario"
              disabled={!listoParaCobrar}
              onClick={() => void confirmar(true)}
            >
              Dejar por verificar
            </button>
            <button type="button" className="boton boton--secundario" onClick={() => setPaso('venta')}>
              Seguir agregando
            </button>
          </div>
        )}
        {listoParaCobrar && !aparta && !credito ? (
          <p className="campo__pista">
            "Dejar por verificar" registra la venta y la manda a Pedidos con tu nombre, para que
            tú u otra persona compruebe el pago después.
            {/* Por verificar es tambien el credito de la clienta: sin su
                nombre, no queda en su ficha. */}
            {sinCliente
              ? ' Sin el nombre de la clienta no queda en su ficha: si se la lleva y paga después, búscala arriba.'
              : ' Queda también en su ficha, con la fecha.'}
          </p>
        ) : null}

        {/* Un boton apagado sin explicacion es una trampa: dice que no se
            puede y no dice que falta. */}
        {!metodo || (!cliente && !sinCliente) ? (
          <p className="campo__pista">
            {!cliente && !sinCliente
              ? 'Falta decir quién se lo lleva. Si no quiere dar sus datos, toca "Cobrar sin registrarla".'
              : 'Falta elegir cómo paga.'}
          </p>
        ) : aparta && conExtra ? (
          <p className="campo__error" role="alert">
            Lo de fuera del catálogo no se aparta. Quítalo para apartar las piezas, o cobra todo
            junto con "Contado".
          </p>
        ) : t.extraSinNota ? (
          <p className="campo__pista">Falta decir qué es lo que sumas fuera del catálogo.</p>
        ) : t.extraIlegible ? (
          <p className="campo__pista">Lo que sumas fuera del catálogo no es una cifra: arréglalo arriba.</p>
        ) : aparta && sinCliente ? (
          <p className="campo__pista">
            Un apartado va a nombre de alguien: búscala arriba o regístrala con su cédula.
          </p>
        ) : aparta && !previa?.hay ? (
          <p className="campo__pista">Falta escribir cuánto paga ahora.</p>
        ) : null}
      </div>
    );
  }

  /* -------------------------------------------------------- cuadricula */

  const ubicacion = ubicaciones.find((u) => u.id === ubicacionId);
  const abierta = familiaAbierta === null
    ? null
    : familias.find((f) => f.clave === familiaAbierta)
      ?? (familiaSugerida?.clave === familiaAbierta ? familiaSugerida : null);
  const filtrando = Boolean(texto.trim() || tipo || existencia === 'apartada');

  return (
    <div className={carrito.totales.piezas > 0 ? 'pagina mostrador mostrador--venta pagina--con-barra' : 'pagina mostrador mostrador--venta'}>
      <div className="encabezado-pagina">
        <div>
          <h1>Mostrador</h1>
          {meta?.meta_hoy ? (
            <p className={meta.vendidas_hoy >= meta.meta_hoy ? 'meta-mostrador meta-mostrador--cumplida' : 'meta-mostrador'}>
              {meta.vendidas_hoy >= meta.meta_hoy
                ? `Meta de hoy cumplida: van ${meta.vendidas_hoy} de ${meta.meta_hoy} piezas.`
                : `Hoy van ${meta.vendidas_hoy} de ${meta.meta_hoy} piezas. Faltan ${meta.meta_hoy - meta.vendidas_hoy}.`}
            </p>
          ) : (
            <p>Toca una pieza para agregarla a la venta.</p>
          )}
        </div>
        <Link className="boton boton--secundario" to="/venta/codigo">Tengo un código</Link>
      </div>

      {/* Los codigos de oferta que ya van en esta venta, y por que se cayo uno. */}
      {carrito.avisoCodigo ? <Aviso tono="alerta" titulo="Un código se cayó">{carrito.avisoCodigo}</Aviso> : null}
      {carrito.codigos.map((c) => (
        <div className="aviso aviso--exito codigo-puesto" key={c.codigo}>
          <span>
            <strong>Código {c.codigo}</strong>
            {c.pct !== null ? ` · ${c.pct} % menos en sus piezas` : ''}
          </span>
          <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => carrito.quitarCodigo(c.codigo)}>
            Quitar el código
          </button>
        </div>
      ))}

      {exito ? <Aviso tono="exito">{exito}</Aviso> : null}
      {error ? <Aviso tono="error" titulo="No se pudo cargar el catálogo">{error}<button type="button" className="boton boton--secundario" onClick={() => void cargar()}>Reintentar</button></Aviso> : null}
      {!tasa ? (
        <Aviso tono="alerta" titulo="Sin tasa vigente">
          No se puede cobrar sin la tasa del día. <Link to="/tasas">Fíjala en Tasas</Link> y vuelve.
        </Aviso>
      ) : null}

      <div className="selector-ubicacion" role="group" aria-label="Ubicación">
        {ubicaciones.map((u) => (
          <button
            key={u.id}
            type="button"
            aria-pressed={u.id === ubicacionId}
            onClick={() => setUbicacionId(u.id)}
          >
            {u.nombre}
          </button>
        ))}
      </div>

      {/* En el telefono, ubicacion y tipo lado a lado en dos listas: dos
          controles en el alto de uno. En escritorio la ubicacion va en
          fichas (arriba) y aqui quedan el tipo y el buscador. */}
      <div className="filtros-mostrador">
        <div className="selector-ubicacion__movil">
          <Campo etiqueta="Ubicación" htmlFor="u-movil">
            <select
              id="u-movil"
              value={ubicacionId ?? ''}
              onChange={(e) => setUbicacionId(Number(e.target.value))}
            >
              {ubicaciones.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </Campo>
        </div>

        <Campo etiqueta="Tipo" htmlFor="tipo-venta">
          <select id="tipo-venta" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos</option>
            {tipos.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Campo>

        <Campo etiqueta="Disponibilidad" htmlFor="existencia-venta">
          <select id="existencia-venta" value={existencia} onChange={(e) => setExistencia(e.target.value === 'apartada' ? 'apartada' : 'disponible')}>
            <option value="disponible">Disponibles</option>
            <option value="apartada">Con unidades apartadas</option>
          </select>
        </Campo>
        <div className="filtros-mostrador__buscar">
          <Campo etiqueta="Buscar" htmlFor="buscar-venta">
            <input
              id="buscar-venta"
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Nombre, SKU o medida"
              autoComplete="off"
            />
          </Campo>
        </div>
      </div>

      {/* Los materiales de Textos son de las joyas: si se filtra otro rubro no salen arriba. */}
      {textos.materiales_corto && (!tipo || esJoya(tipo, tiposProducto)) ? (
        <p className="sello-materiales">{textos.materiales_corto}</p>
      ) : null}

      {cargando ? (
        <Cargando texto="Buscando piezas" />
      ) : error ? null : familias.length === 0 ? (
        <Vacio titulo={filtrando ? 'Ninguna pieza coincide' : `Aún no hay piezas en ${ubicacion?.nombre ?? 'esta ubicación'}`}>
          <p>{filtrando ? 'Prueba con otro nombre, otro tipo o borra la búsqueda.' : 'Un administrador tiene que cargarlas primero.'}</p>
        </Vacio>
      ) : (
        <div className="rejilla-venta">
          {familias.map((f) => {
            const m = f.cabeza;
            const unica = f.variantes.length === 1;
            const portada = conFoto(f.variantes) ?? m;
            const foto = fuenteFoto(portada.foto_path, portada.foto_thumb_path, '(max-width: 640px) 45vw, 200px');
            const puestas = f.variantes.reduce((n, v) => n + puestasDe(v), 0);
            const quedan = f.variantes.reduce((n, v) => n + v.cantidad, 0);
            const apartadas = f.variantes.reduce((n, v) => n + (v.apartadas ?? 0), 0);
            const agotado = f.variantes.every((v) => puestasDe(v) >= v.cantidad);
            const bs = rangoDe(f.variantes, (v) => v.precio_bs);
            const bcv = rangoDe(f.variantes, (v) => v.precio_usd);
            const desde = bs.min !== bs.max;
            const etiquetas = etiquetasCortas(f);
            const admiteRebaja = m.precio_minimo_bs !== null && m.precio_bs !== null && m.precio_minimo_bs < m.precio_bs;
            return (
              <article key={f.clave} className={agotado || !tasa ? 'tarjeta-modelo tarjeta-modelo--agotada' : 'tarjeta-modelo'}>
              {/* Un toque agrega: el mostrador tiene que ser instantaneo.
                  La lupa y mover son botones HERMANOS, no hijos: un boton
                  dentro de otro no es HTML valido y el lector de pantalla
                  no sabe que hacer con el. */}
              <button
                type="button"
                className="tarjeta-modelo__principal"
                disabled={agotado || !tasa}
                onClick={() => alTocar(f)}
                aria-haspopup={unica ? undefined : 'dialog'}
                aria-label={unica
                  ? `Agregar ${nombreConVariante(m.nombre, m.variante)}, ${formatearBs(m.precio_bs)}`
                  : `Elegir cuál de ${m.nombre}: ${etiquetas}`}
              >
                {foto
                  ? <img className="tarjeta-modelo__foto" {...foto} alt="" loading="lazy" />
                  : <span className="tarjeta-modelo__foto" />}
                <span className="tarjeta-modelo__cuerpo">
                  {m.categoria ? (
                    <span className="tarjeta-modelo__categoria">
                      {m.categoria}{m.armado === 'base' ? ' · para armar' : m.armado === 'dije' && !/dije/i.test(m.categoria) ? ' · dije' : ''}
                    </span>
                  ) : null}
                  <span className="tarjeta-modelo__nombre">{m.nombre}</span>
                  {etiquetas ? <span className="tarjeta-modelo__variantes">{etiquetas}</span> : null}
                  {desde ? <span className="tarjeta-modelo__desde">desde</span> : null}
                  <span className="tarjeta-modelo__precio">{formatearBs(bs.min)}</span>
                  <span className="tarjeta-modelo__precio">{formatearBcv(bcv.min)}</span>
                  {tasa ? (
                    <span className="tarjeta-modelo__binance">{formatearBinance(binanceDesdeBs(bs.min, tasa.tasa_venta))}</span>
                  ) : null}
                  {/* Hasta donde puede bajar para cerrar. Con variantes lo
                      dice cada opcion en la hoja, que es donde se elige. */}
                  {unica ? (
                    <span className="tarjeta-modelo__minimo">
                      {admiteRebaja ? `Mínimo ${formatearBs(m.precio_minimo_bs)}` : 'Precio fijo'}
                    </span>
                  ) : null}
                  <span className="tarjeta-modelo__pie">
                    <span className="tarjeta-modelo__datos">
                      <span className={quedan <= 2 ? 'tarjeta-modelo__existencia tarjeta-modelo__existencia--baja' : 'tarjeta-modelo__existencia'}>
                        Quedan {quedan}
                      </span>
                      {/* Las que estan aqui pero son de un pedido del
                          catalogo: no se venden, y se dice para que nadie
                          las busque en la vitrina como si fueran libres. */}
                      {apartadas > 0 ? (
                        <span className="tarjeta-modelo__clave">{apartadas} apartada{apartadas === 1 ? '' : 's'}</span>
                      ) : null}
                    </span>
                    {puestas > 0 ? <span className="tarjeta-modelo__contador">{puestas}</span> : null}
                  </span>
                </span>
              </button>
              {/* Mover de ubicacion: ella es la que acomoda la vitrina. */}
              <button
                type="button"
                className="mover-pieza"
                aria-label={`Mover de ubicación ${m.nombre}`}
                title="Mover de ubicación"
                onClick={() => { setExito(null); setMoviendo(f.clave); }}
              >
                <Icono nombre="mover" />
              </button>
              <button
                type="button"
                className="lupa"
                aria-label={`Ver en detalle ${m.nombre}`}
                onClick={() => verFoto(f)}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5M11 8v6M8 11h6" />
                </svg>
              </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Lo que no cabe, dicho: antes la pieza 301 de una ubicacion no
          salia, sin aviso. Con el buscador o el tipo se llega a ella. */}
      {!cargando && modelos.length >= LIMITE ? (
        <p className="campo__pista" style={{ textAlign: 'center', marginTop: 'var(--e-4)' }}>
          Aquí salen las primeras {LIMITE} piezas de {ubicacion?.nombre ?? 'esta ubicación'}. Usa el buscador o el tipo para llegar a las demás.
        </p>
      ) : null}

      <VisorFoto
        {...visor.props}
        descargable
        accion={{
          texto: 'Agregar a la venta',
          alTocar: agregarPorId,
          deshabilitada: (id) => {
            const m = porModelo.get(id);
            return !tasa || !m || puestasDe(m) >= m.cantidad;
          },
          llevas: (id) => {
            const m = porModelo.get(id);
            return m ? puestasDe(m) : 0;
          },
        }}
      />

      {(() => {
        const f = moviendo === null ? null : familias.find((x) => x.clave === moviendo);
        if (!f) return null;
        return (
          <MoverUbicacion
            piezas={f.variantes.map((v) => ({ modelo_id: v.modelo_id, nombre: v.nombre, variante: v.variante }))}
            desdePreferida={ubicacionId}
            alCerrar={() => setMoviendo(null)}
            alMover={(mensaje) => { setMoviendo(null); setExito(mensaje); void cargar(); }}
          />
        );
      })()}

      {abierta ? (
        <ElegirVariante
          titulo={abierta.cabeza.nombre}
          subtitulo="Toca la que se lleva."
          opciones={abierta.variantes.map((v) => {
            const puestas = puestasDe(v);
            const admite = v.precio_minimo_bs !== null && v.precio_bs !== null && v.precio_minimo_bs < v.precio_bs;
            return {
              id: v.modelo_id,
              etiqueta: v.variante ?? v.sku,
              detalle: `Quedan ${v.cantidad} · ${admite ? `mínimo ${formatearBs(v.precio_minimo_bs)}` : 'precio fijo'}`,
              precios: (
                <>
                  <span className="opcion-variante__precio">{formatearBs(v.precio_bs)}</span>
                  <span className="opcion-variante__precio">{formatearBcv(v.precio_usd)}</span>
                  {tasa ? (
                    <span className="opcion-variante__binance">{formatearBinance(binanceDesdeBs(v.precio_bs, tasa.tasa_venta))}</span>
                  ) : null}
                </>
              ),
              deshabilitada: !tasa || puestas >= v.cantidad,
              llevas: puestas,
              quedan: v.cantidad,
              // Con el minimo en la clave: dos letras del mismo precio y
              // distinto minimo no se juntan bajo uno solo.
              precio: {
                clave: `${v.precio_bs}|${v.precio_usd}|${v.precio_minimo_bs}`,
                detalle: admite ? `Mínimo ${formatearBs(v.precio_minimo_bs)}` : 'Precio fijo',
              },
            };
          })}
          alElegir={(id) => {
            agregarPorId(id);
            // Una medida de lo sugerido no cambia la sugerencia; una de la lista si.
            if (abierta !== familiaSugerida) sugerirPara(abierta);
            setFamiliaAbierta(null);
          }}
          alCerrar={cerrarHoja}
        />
      ) : null}

      {carrito.totales.piezas > 0 && sugerirDe && ubicacionId !== null ? (
        <TambienEstas
          familia={sugerirDe.familia}
          nombre={sugerirDe.nombre}
          enlaces={enlaces}
          ubicacionId={ubicacionId}
          columnas={COLUMNAS}
          enCarrito={modelosEnCarrito}
          alAgregar={(m) => carrito.agregar(m)}
          alElegir={(f) => { setFamiliaSugerida(f); setFamiliaAbierta(f.clave); }}
          alCerrar={() => setSugerirDe(null)}
        />
      ) : null}

      {carrito.totales.piezas > 0 ? (
        <div className="barra-carrito">
          <div className="barra-carrito__resumen">
            <div className="barra-carrito__piezas">
              {carrito.totales.piezas} pieza{carrito.totales.piezas === 1 ? '' : 's'}
              {/* Lo que ya se gano, y lo que falta para lo siguiente. Se
                  dice aqui y no en una pantalla aparte porque es justo
                  cuando sirve: con la clienta delante y el carrito armado. */}
              {carrito.totales.descuento ? (
                <span className="barra-carrito__tramo">
                  · {formatearDescuento(carrito.totales.descuento)} menos
                </span>
              ) : carrito.totales.siguiente ? (
                <span className="barra-carrito__falta">
                  · {carrito.totales.siguiente.faltan} más y baja {formatearDescuento(carrito.totales.siguiente.pct)}
                </span>
              ) : null}
            </div>
            <div className="barra-carrito__total">
              {formatearBs(carrito.totales.totalBs)} <small>{formatearBcv(carrito.totales.totalBcv)}</small>
              {carrito.totales.ahorroBs > 0 ? (
                <span className="barra-carrito__ahorro">ahorra {formatearBs(carrito.totales.ahorroBs)}</span>
              ) : null}
            </div>
          </div>
          <button type="button" className="boton boton--secundario" onClick={() => { carrito.vaciar(); setExtraAbierto(false); }}>
            Vaciar
          </button>
          <button type="button" className="boton" onClick={() => { setExito(null); setPaso('cobro'); }}>
            Cobrar
          </button>
        </div>
      ) : null}
    </div>
  );
}
