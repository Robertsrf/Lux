/**
 * Tipos de dominio del sistema.
 *
 * PROVISIONAL: la convencion del proyecto es generar los tipos de las tablas
 * con `supabase gen types typescript` (script `npm run tipos`). Eso requiere el
 * project-id del Supabase real, que todavia no existe. Mientras tanto, aqui
 * viven solo las formas que consume la interfaz: las VISTAS y los argumentos de
 * las funciones RPC. Cuando se genere `basedatos.tipos.ts`, este archivo debe
 * pasar a derivar de el en vez de declarar campos a mano.
 */

type Rol = 'admin' | 'vendedora';

export interface Perfil {
  id: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export interface Tasa {
  id: number;
  fecha: string;
  tasa_venta: number;
  tasa_bcv: number;
  vigente: boolean;
  creado_en: string;
}

/** Vista v_tasas: el historico con el nombre de quien fijo cada una. */
export interface TasaHistorica extends Tasa {
  registrado_por_nombre: string | null;
}

export interface GrupoPrecio {
  id: number;
  nombre: string;
  precio_usd: number;
  orden: number;
  activo: boolean;
  /** La escalera de las piezas (G9 a G30) o la de los dijes, que carga el dueño. */
  escalera: Escalera;
}

/** Las dos escaleras de precio: la de siempre y la de los dijes. */
export type Escalera = 'pieza' | 'dije';

/**
 * Qué es la pieza para armar: un dije (se cuelga de una cadena o pulsera, y
 * su precio no lleva lo de tienda), una base (la cadena o pulsera para
 * colgarle uno) o nada, una pieza como cualquiera.
 */
export type Armado = 'dije' | 'base' | null;

/** Para quién es un producto (#67). Null: sin marcar. Lo llevan todas sus medidas. */
export type ParaQuien = 'dama' | 'caballero' | 'unisex';

export interface Ubicacion {
  id: number;
  nombre: string;
  tipo: 'vitrina' | 'aereo' | 'mostrador' | 'bodega';
  orden: number;
  cuenta_en_cuadre: boolean;
  activo: boolean;
}

/** Vista v_lotes_admin: la tabla `lotes` esta revocada para el cliente. */
export interface LoteAdmin {
  tasa_bcv_compra?: number | null;
  fecha_pago_compra?: string | null;
  comprobante_compra?: string | null;
  id: number;
  codigo: string;
  fecha_llegada: string;
  tasa_binance_compra: number;
  costo_mercancia_usd: number;
  costo_exhibidores_usd: number;
  costo_flete_usd: number;
  /** Cuantas joyas vinieron en el envio, no cuantas se han cargado. */
  piezas_mercancia: number;
  /** Los exhibidores tambien son bultos y pagan su flete. */
  unidades_exhibidores: number;
  notas: string | null;
  flete_mercancia_usd: number;
  flete_exhibidores_usd: number;
  capex_total_usd: number;
  /** Lo que paga de flete cada bulto: flete / (joyas + exhibidores). */
  flete_por_unidad_usd: number | null;
  modelos_cargados: number;
  /** Todavía no llega: lo que trae no se vende hasta liberarlo. */
  en_camino: boolean;
  /** Cuándo se revisó y se puso a la venta. Null si nunca estuvo en camino. */
  liberado_en: string | null;
  /** El nombre de quien lo liberó. */
  liberado_por: string | null;
  /** Lo que se espera que traiga (piezas nuevas y reposición). */
  piezas_esperadas: number;
  /** Lo que llegó de verdad, al liberarlo. Null antes. */
  piezas_recibidas: number | null;
}

/**
 * Una línea de lo que viene en un lote (v_por_llegar, del dueño): una
 * pieza, a qué ubicación va y cuántas. `es_nueva` dice si la pieza es del
 * lote o si es más de una que ya se vende (reposición, y `hay` es lo que
 * ya tiene ahí).
 */
export interface LineaPorLlegar {
  costo_compra_usd: number | null;
  comprobante_compra: string | null;
  id: number;
  lote_id: number;
  lote_codigo: string;
  en_camino: boolean;
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  categoria: string;
  familia: number;
  foto_path: string | null;
  foto_thumb_path: string | null;
  activo: boolean;
  es_nueva: boolean;
  ubicacion_id: number;
  ubicacion: string;
  /** Lo que se espera. */
  cantidad: number;
  /** Lo que llegó, al liberar el lote. */
  recibida: number | null;
  hay: number;
}

/** Lo que devuelve admin_liberar_lote. */
export interface LoteLiberado {
  lote: string;
  lineas: number;
  esperadas: number;
  llegaron: number;
  faltaron: number;
  sobraron: number;
}

/** Vista v_catalogo_venta: lo unico que puede leer la vendedora. Sin costos. */
export interface ModeloVenta {
  id: number;
  sku: string;
  nombre: string;
  categoria: string;
  descripcion: string | null;
  variantes_nota: string | null;
  foto_path: string | null;
  foto_thumb_path: string | null;
  grupo: string | null;
  /** Precio de etiqueta, en DOLARES BCV. */
  precio_usd: number | null;
  /** null mientras no exista una tasa vigente. */
  precio_bs: number | null;
  /** Lo que el negocio conserva de verdad: precio_bs / tasa_venta. */
  precio_usd_real: number | null;
  existencia_total: number;
  activo: boolean;
  /** Donde hay existencia, en el orden de la tienda: "Vitrina 1 · Bodega". Null si en ninguna. */
  ubicaciones: string | null;
  /** Lo mismo en clave de tienda, "V1 · BG": para lo que se mira de cara al publico. */
  ubicaciones_codigo: string | null;
  /** Hasta donde puede bajar la vendedora. Nunca revela el costo. */
  precio_minimo_usd?: number | null;
  precio_minimo_bs?: number | null;
  /**
   * La familia de variantes: el id de la cabeza, o el suyo si va suelta.
   * Nunca null, asi que se agrupa por aqui sin preguntar nada mas.
   */
  familia: number;
  /** Lo que la distingue de sus hermanas: "45 cm". Null si va suelta. */
  variante: string | null;
  /** Dije, base para armar o nada. Opcional: no todas las consultas lo piden. */
  armado?: Armado;
  /** Dama, caballero o unisex (#67). Opcional: no todas las consultas lo piden. */
  para?: ParaQuien | null;
}

/** Vista v_catalogo_admin: agrega costos y margen. Filtra con es_admin(). */
export interface ModeloAdmin extends ModeloVenta {
  costo_unitario_usd: number;
  flete_unitario_usd: number;
  costo_puesto_usd: number;
  /** Lo que la pieza carga de alquiler, sueldo y empaque, en BCV. */
  costo_operativo_usd: number;
  /** 1 si no se dano nada; 1,025 si se perdieron 3 de 120. */
  factor_merma: number;
  /** La mercancia llevada a BCV con la brecha, ya con la merma. */
  costo_mercancia_bcv: number;
  /** mercancia en BCV + gastos. Todo en dolares BCV. */
  costo_total_usd: number;
  lote_id: number | null;
  /** Ganancia en dolares BCV, la moneda de la etiqueta. */
  margen_usd: number | null;
  margen_pct: number | null;
  /** La misma ganancia en dolares reales: los que se pueden reinvertir. */
  ganancia_real_usd: number | null;
  grupo_precio_id: number | null;
  precio_override_usd: number | null;
  lote_codigo: string | null;
  /** Su lote todavía no llega: no se vende, sale como "Próximamente". */
  proximamente: boolean;
  /** Lo que viene de ella en lotes en camino (nueva o reposición). */
  por_llegar: number;
  /** En qué lotes viene: "L2611-03". */
  por_llegar_lotes: string | null;
}

export interface Existencia {
  modelo_id: number;
  ubicacion_id: number;
  cantidad: number;
}

/* ------------------------------------------------------------ Conteo */

/**
 * Una pieza en la lista del conteo. `vista` es la existencia FÍSICA de esa
 * pieza en esa ubicación cuando empezó el conteo: la foto contra la que se
 * cuenta. Nunca lo libre: contar lo libre borraba lo apartado.
 */
export interface PiezaConteo {
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  categoria: string | null;
  foto_thumb_path: string | null;
  vista: number;
  /** Lo apartado por pedidos que sale de esta ubicación. */
  apartadas: number;
  /** El producto: las variantes de una cadena se cuentan juntas, debajo de su nombre. */
  familia: number;
  /** La foto grande, para asegurarse de qué pieza es. */
  foto_path?: string | null;
}

/** Lo que devuelve `registrar_conteo`. */
export interface ResultadoConteo {
  conteo_id: number | null;
  aplicadas: number;
  con_diferencia: number;
  esperadas: number;
  contadas: number;
  /** Las que se vendieron o se movieron mientras se contaba: van de nuevo. */
  cambiaron: { modelo_id: number; nombre: string; vista: number; ahora: number; contada: number }[];
  /**
   * Desde esquema-conteo-autorizado.sql: las que no cuadraron y esperan al
   * administrador. El inventario no cambió. Sin el #64 no viene: el conteo
   * de antes ajustaba solo.
   */
  por_revisar?: number;
}

/** Qué pasó con la diferencia de una línea de conteo (esquema-conteo-autorizado.sql). */
export type AjusteConteo = 'pendiente' | 'aplicado' | 'descartado' | 'revertido';

/** Lo que devuelven `admin_resolver_conteo` y `admin_deshacer_conteo`. */
export interface ResultadoAjuste {
  aplicadas?: number;
  dejadas?: number;
  deshechas?: number;
  piezas?: number;
  rechazadas: { id: number; nombre: string; motivo: string }[];
}

/**
 * Lo que devuelve `cotizar_pedido`: el pedido del catálogo con la misma
 * regla que `crear_reserva` (el tramo, y cada pieza nunca bajo su piso).
 */
export interface Cotizacion {
  piezas: number;
  descuento_pct: number;
  subtotal_usd: number;
  total_usd: number;
  lineas: {
    modelo_id: number; cantidad: number; precio_usd: number; precio_lista_usd: number; motivo: string | null;
    /** Desde el #65: el código que cubre esta línea y lo que costaría sin él. */
    oferta_codigo?: string | null;
    precio_sin_oferta_usd?: number | null;
  }[];
  /** Desde el #65: lo que la base dice de cada código que se le mandó. */
  codigos?: { codigo: string; aplica: boolean; motivo: string | null; pct?: number }[];
  /** Piezas que ya no se pueden cotizar (retiradas o sin precio): no suman. */
  sin_precio: number[];
}

export interface CotizacionReserva extends Cotizacion {
  tasa_bcv: number;
  total_bs: number;
  reglas: { apartado_inicial_pct: number; apartado_dias: number; reserva_minutos: number };
  variantes: Record<string, string | null>;
}

export interface CotizacionRv {
  total_usd: number;
  total_bs: number;
  tasa_bcv: number;
  lineas: { modelo_id: number; cantidad: number; precio: number; variante: string | null }[];
  horas_pago: number;
  dias_credito: number | null;
  inicial_pct: number;
}

/** Un conteo anterior, de `v_conteos`. */
export interface ConteoAnterior {
  id: number;
  creado_en: string;
  ubicacion: string | null;
  quien: string | null;
  lineas: number;
  lineas_distintas: number;
  piezas_faltaron: number;
  piezas_sobraron: number;
  notas: string | null;
  /** Desde el #64: las que esperan al administrador y las que ajustaron el inventario. */
  lineas_por_revisar?: number;
  lineas_ajustadas?: number;
}

/** Una línea de un conteo anterior, de `v_conteo_detalle`. */
export interface LineaConteo {
  conteo_id: number;
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  cantidad_esperada: number;
  cantidad_contada: number;
  diferencia: number;
  /** Desde el #64. */
  detalle_id?: number;
  ajuste?: AjusteConteo | null;
  ajuste_quien?: string | null;
  ajuste_en?: string | null;
  ajuste_nota?: string | null;
  /** Cuántas apartan hoy los pedidos: hay que buscarlas antes de ajustar. */
  apartadas?: number;
}

/* ------------------------------------------------------------ Fase 2 */

export type TipoVenta = 'detal' | 'mayor';
export type MetodoPago = 'punto' | 'pago_movil' | 'transferencia' | 'efectivo_bs' | 'efectivo_usd' | 'binance';

export const METODOS_PAGO: { valor: MetodoPago; texto: string }[] = [
  { valor: 'punto', texto: 'Punto de venta' },
  { valor: 'pago_movil', texto: 'Pago móvil' },
  { valor: 'transferencia', texto: 'Transferencia' },
  { valor: 'efectivo_bs', texto: 'Efectivo Bs' },
  { valor: 'efectivo_usd', texto: 'Efectivo $' },
  { valor: 'binance', texto: 'Binance' },
];

/**
 * Las formas de pago en dolares. Las dos se cobran a la tasa Binance: el
 * total en bolivares dividido entre ella, que es justo el `total_usd` que
 * la base guarda de cada venta.
 */
export const METODOS_EN_DOLARES: readonly MetodoPago[] = ['efectivo_usd', 'binance'];
// La base tiene la misma lista en `metodo_en_dolares()` (esquema-abonos.sql):
// si cambia una, cambia la otra.

/** Las formas de pago que dejan un numero de referencia para buscar en el banco. */
export const PIDE_REFERENCIA: readonly MetodoPago[] = ['pago_movil', 'transferencia', 'binance'];

/**
 * Las que se pagan en persona: el dinero esta en la mano, asi que un abono
 * asi queda verificado al cargarlo, y nadie sin sesion puede reportarlo.
 * La base tiene la misma lista en `abonar_pedido`, `reportar_abono` y
 * compania (esquema-abonos-y-apartados.sql).
 */
export const METODOS_EN_PERSONA: readonly MetodoPago[] = ['efectivo_bs', 'efectivo_usd', 'punto'];

/** Vista v_venta_ubicacion: existencia por ubicacion, sin una sola cifra de costo. */
export interface ModeloEnUbicacion {
  ubicacion_id: number;
  modelo_id: number;
  sku: string;
  nombre: string;
  categoria: string;
  variantes_nota: string | null;
  foto_thumb_path: string | null;
  foto_path: string | null;
  grupo: string | null;
  precio_usd: number | null;
  precio_bs: number | null;
  cantidad: number;
  /** Hasta donde puede bajar la vendedora regateando. Nunca revela el costo. */
  precio_minimo_usd: number | null;
  precio_minimo_bs: number | null;
  familia: number;
  variante: string | null;
  /**
   * Hasta donde baja el descuento por CANTIDAD: el piso de margen, sin la
   * rebaja maxima del regateo. Solo lo usa el carrito para ensenar lo mismo
   * que va a cobrar `registrar_venta`.
   */
  piso_tramo_usd: number | null;
  piso_tramo_bs: number | null;
  /** Lo que hay de verdad en esa ubicacion. `cantidad` es lo LIBRE: esto menos lo apartado. */
  existencia: number;
  /** Lo apartado por pedidos del catalogo que salen de esta ubicacion. */
  apartadas: number;
  /** Dije, base para armar o nada: el tramo lo necesita. */
  armado?: Armado;
}

/** Una linea del carrito, antes de cobrar. Todo en dolares BCV salvo los _bs. */
export interface LineaCarrito {
  modelo_id: number;
  ubicacion_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  foto_thumb_path: string | null;
  /** Lo que marca la etiqueta. */
  precio_lista_usd: number;
  precio_lista_bs: number;
  /** El piso del regateo que fijo el dueno. */
  precio_minimo_usd: number;
  precio_minimo_bs: number;
  /** El piso del descuento por cantidad. */
  piso_tramo_usd: number;
  /** Lo que ella negocio a mano, o null. Solo cuenta sin tramo. */
  precio_manual_usd: number | null;
  cantidad: number;
  disponible: number;
  /** Dije, base para armar o nada: un dije sin su base no cuenta para el tramo. */
  armado: Armado;
  /** Categoría del producto (#83/#84): dice si entra en el descuento por cantidad. */
  categoria?: string | null;
  /** Si entra en el descuento por cantidad (#84). Si falta, se deduce de `categoria`. */
  conDescuento?: boolean;
}

/** Una linea ya calculada: lo que se va a cobrar de verdad y por que. */
export interface LineaCobro extends LineaCarrito {
  precio_final_usd: number;
  precio_final_bs: number;
  /** 'cliente': el descuento fijo de la clienta, mayor que el tramo de la linea. */
  motivo: 'regateo' | 'tramo' | 'cliente' | null;
  /**
   * Un descuento fijo le llega a esta linea, el tramo o el de la clienta
   * (un dije sin su base no recibe el tramo): ahi no se regatea.
   */
  en_tramo: boolean;
}

export interface TableroDia {
  usuario_id: string;
  ventas: number;
  total_bs: number;
  piezas: number;
  piezas_premium: number;
  ticket_promedio_bs: number;
  /** Lo vendido hoy, en dolares BCV con la tasa de cada venta. */
  total_bcv: number;
  ticket_promedio_bcv: number;
}

/**
 * meta_vendedora(): como va la tienda, en PIEZAS y nada mas. Sale de la
 * misma cuenta que ve el dueno en Costos, sin una sola cifra de dinero.
 */
export interface MetaVendedora {
  /** Null mientras el dueno no diga cuantos dias abre la tienda. */
  meta_hoy: number | null;
  meta_mes: number | null;
  /** 'meta': cubre el mes y deja la ganancia que busca el dueno. 'equilibrio': solo cubre el mes. */
  para: 'meta' | 'equilibrio' | null;
  /** De toda la tienda, no solo de ella: la meta es de la tienda. */
  vendidas_hoy: number;
  vendidas_mes: number;
  dia_del_mes: number;
  dias_del_mes: number;
  ritmo_mes: number | null;
  dias_abiertos: number;
}

export interface CuadreUbicacion {
  ubicacion_id: number;
  ubicacion: string;
  orden: number;
  esperado: number;
  conteo_id: number | null;
  cantidad_contada: number | null;
  diferencia: number | null;
  contado_en: string | null;
}

/**
 * Vista v_ventas_por_dia. Todo en dolares BCV, con la tasa de cada venta.
 *
 * `ganancia_usd` resta a cada pieza su parte del alquiler calculada con las
 * piezas que se ESPERABA vender: si se vende menos, enseña una ganancia que
 * no existe. Las pantallas usan `contribucion_usd`, que es un hecho.
 */
export interface VentaPorDia {
  unidades_sin_costo?: number;
  unidades_sin_empaque?: number;
  dia: string;
  ventas: number;
  piezas: number;
  total_bs: number;
  /** Lo vendido, en dolares BCV. */
  total_usd: number;
  costo_usd: number;
  ganancia_usd: number;
  /** Lo que costo la mercancia vendida, llevada a BCV con la brecha de ese dia. */
  mercancia_usd: number;
  /**
   * Lo que dejaron las ventas despues de pagar la mercancia y el empaque.
   * Sin lo de fuera del catalogo: no se sabe lo que costo.
   */
  contribucion_usd: number;
  /** Cuanto de lo vendido fue fuera del catalogo, en dolares BCV. */
  extra_bcv?: number;
}

export interface MezclaGrupo {
  grupo: string;
  orden: number;
  piezas: number;
  /** Lo vendido, en dolares BCV. */
  ingreso_usd: number;
  ganancia_usd: number;
  /** Lo que dejo despues de la mercancia y el empaque, en dolares BCV. */
  contribucion_usd: number;
}

export interface RotacionModelo {
  id: number;
  sku: string;
  nombre: string;
  categoria: string;
  grupo: string;
  piezas_vendidas: number;
  ultima_venta: string | null;
  dias_sin_vender: number | null;
  dias_en_inventario: number;
  existencia: number;
  costo_puesto_usd: number;
  ganancia_usd: number;
}

/* ------------------------------------------------------------ Fase 3 */

type EstadoReserva = 'abierta' | 'confirmada' | 'vencida' | 'cancelada';

/** Vista v_disponible_publico: lo unico que ve quien abre el enlace. */
export interface ModeloPublico {
  id: number;
  sku: string;
  nombre: string;
  categoria: string;
  variantes_nota: string | null;
  foto_path: string | null;
  foto_thumb_path: string | null;
  precio_usd: number | null;
  precio_bs: number | null;
  /** Existencia menos lo reservado y vigente. */
  disponible: number;
  /** En clave de tienda, "V1 · BG". Nunca el nombre completo: esto lo abre cualquiera. */
  ubicaciones_codigo: string | null;
  familia: number;
  variante: string | null;
  /** Dije, base para armar o nada. Opcional: no todas las consultas lo piden. */
  armado?: Armado;
}

/**
 * Una pieza de un lote que todavía no llega, para el catálogo en línea
 * (v_proximamente). Se mira y no se pide: sin cantidad ni ubicación.
 */
export interface ModeloProximo {
  id: number;
  sku: string;
  nombre: string;
  categoria: string;
  variantes_nota: string | null;
  foto_path: string | null;
  foto_thumb_path: string | null;
  precio_usd: number | null;
  precio_bs: number | null;
  familia: number;
  variante: string | null;
}

export interface Tramo {
  id: number;
  min_piezas: number;
  /** Descuento sobre el subtotal, en por ciento. */
  descuento_pct: number;
  activo: boolean;
}

interface ItemReserva {
  modelo_id: number;
  cantidad: number;
  sku: string;
  nombre: string;
  variantes_nota: string | null;
  foto_thumb_path: string | null;
  precio_usd: number | null;
  /** Null en las reservas hechas antes de las variantes, o si va suelta. */
  variante?: string | null;
}

/** Lo que devuelve ver_reserva(token). Sin una sola cifra de costo. */
type FormaEntrega = 'tienda' | 'envio';
type EmpresaEnvio = 'domesa' | 'mrw';

/**
 * En que va un pedido de la tienda: la regla es `fase_pedido` de la base.
 *   esperando_pago  recien hecho, dentro de sus minutos
 *   reportado       pedido de antes del apartado, con el pago reportado sin monto
 *   apartado        pago al menos el minimo; le corre su plazo
 *   pagado          pagado entero con dinero verificado; espera entregarse
 *   vencido         se le paso el plazo sin pagar
 */
export type FasePedido =
  | 'esperando_pago' | 'reportado' | 'apartado' | 'pagado' | 'vencido'
  | 'entregado' | 'cancelado' | 'cerrado';

/** Como va un pago reportado: lo revisa la tienda (o el revendedor, si es a el). */
export type EstadoPago = 'por_revisar' | 'recibido' | 'no_llego';

/** Un pago en el enlace de la clienta: de la referencia, solo los cuatro ultimos. */
export interface PagoPublico {
  fecha: string;
  metodo: MetodoPago;
  monto_bs: number;
  monto_usd: number | null;
  monto_bcv: number;
  referencia_final: string | null;
  estado: EstadoPago;
  /** Lo que faltaba despues de este pago, en dolares BCV. Null si no llego. */
  falta_despues_bcv: number | null;
}

export interface ReservaVista {
  cliente_apellido?: string | null;
  cliente_telefono?: string | null;
  entrega?: FormaEntrega;
  envio_empresa?: EmpresaEnvio | null;
  envio_agencia?: string | null;
  envio_direccion?: string | null;
  pago_metodo?: MetodoPago | null;
  pago_referencia?: string | null;
  pago_fecha?: string | null;
  pago_reportado_en?: string | null;
  estado: EstadoReserva;
  creado_en: string;
  expira_en: string;
  cliente_nombre: string | null;
  piezas: number | null;
  subtotal_usd: number | null;
  descuento_pct: number | null;
  total_usd: number | null;
  items: ItemReserva[];
  /* Desde esquema-abonos-y-apartados.sql. Opcionales: el navegador nuevo
     puede llegar un momento antes que el SQL. */
  fase?: FasePedido;
  /** Si sus piezas tienen el precio congelado: solo esos reciben abonos. */
  con_precio?: boolean;
  vence_apartado_en?: string | null;
  falta_bcv?: number;
  inicial_pct?: number | null;
  /** Lo minimo para apartar, en dolares BCV. */
  minimo_bcv?: number | null;
  apartado_dias?: number | null;
  abonos?: PagoPublico[];
}

/** Vista v_pedido_vendedora: una fila por pieza, con su ubicacion. */
export interface LineaPedido {
  reserva_id: number;
  token: string;
  estado: EstadoReserva;
  creado_en: string;
  expira_en: string;
  cliente_nombre: string | null;
  cliente_apellido: string | null;
  cliente_cedula: string | null;
  cliente_telefono: string | null;
  entrega: FormaEntrega;
  envio_empresa: EmpresaEnvio | null;
  envio_agencia: string | null;
  envio_direccion: string | null;
  pago_metodo: MetodoPago | null;
  pago_referencia: string | null;
  pago_fecha: string | null;
  pago_cedula: string | null;
  pago_telefono: string | null;
  pago_reportado_en: string | null;
  piezas_total: number | null;
  total_usd: number | null;
  modelo_id: number;
  sku: string;
  nombre: string;
  variantes_nota: string | null;
  foto_thumb_path: string | null;
  cantidad: number;
  ubicacion: string;
  variante: string | null;
  /** La clienta del maestro con esa cedula, si ya existia al apartar. */
  cliente_id: number | null;
  /* Desde esquema-abonos-y-apartados.sql. */
  /** Lo armo la clienta en el catalogo, o lo aparto la tienda en el mostrador. */
  origen: 'catalogo' | 'tienda';
  fase: FasePedido;
  vence_apartado_en: string | null;
  pagado_en: string | null;
  /** Lo pagado que no se anulo, verificado o no, en dolares BCV. */
  pagado_bcv: number;
  /** Lo pagado y ya comprobado en el banco. */
  verificado_bcv: number;
  falta_bcv: number;
  /** Cuantos pagos esperan que alguien los compruebe. */
  por_revisar: number;
  /** Sus piezas tienen precio congelado: se paga por abonos y se entrega. */
  con_precio: boolean;
  /** El precio congelado de esta linea, en dolares BCV. */
  precio_linea_usd: number | null;
  subtotal_usd: number | null;
  descuento_pct: number | null;
  /** Lo minimo para apartar, en dolares BCV. */
  minimo_bcv: number | null;
  /** Quien lo aparto en el mostrador. */
  creado_por: string | null;
  /** El codigo de oferta de esta linea y lo que costaria sin el, si la vista lo trae. */
  oferta_codigo?: string | null;
  oferta_pct?: number | null;
  precio_sin_oferta_usd?: number | null;
}

/** v_pedido_armado: qué dije va en qué cadena o pulsera, en un pedido del catálogo. */
export interface ArmadoPedido {
  reserva_id: number;
  dije_id: number;
  dije_nombre: string;
  base_id: number;
  base_nombre: string;
  cantidad: number;
}

/** Lo que devuelve admin_sugerir_precio: el resultado y todo el camino. */
export interface PrecioSugerido {
  flete_unitario_usd: number;
  costo_puesto_usd: number;
  /** tasa_venta / tasa_bcv: cuantos dolares BCV valen un dolar real. */
  factor_brecha: number;
  /** La mercancia ya en BCV, con la brecha y la merma aplicadas. */
  costo_mercancia_bcv: number;
  /** Lo que carga de tienda, ya en BCV: no se multiplica por la brecha. */
  costo_operativo_usd: number;
  factor_merma: number;
  costo_total_usd: number;
  costo_en_bcv: number;
  /** Lo minimo que puede cobrar el mostrador sin pedir permiso. */
  precio_minimo_bcv: number | null;
  margen_en_el_piso_pct: number | null;
  /** El margen mas bajo que se acepta al meter la pieza en un grupo. */
  margen_piso_pct: number;
  margen_objetivo_pct: number;
  precio_sugerido_bcv: number;
  grupo_id: number | null;
  grupo_nombre: string | null;
  grupo_precio_bcv: number | null;
  /** false cuando ningun grupo llega al precio sugerido. */
  grupo_alcanza: boolean;
  precio_grupo_real: number | null;
  margen_resultante_pct: number | null;
  /** En qué escalera buscó el grupo. Falta si la base es de antes del #60. */
  escalera?: Escalera;
}

/** Una frase o recordatorio de la guia del colaborador. */
export interface Consejo {
  id: number;
  momento: string;
  etiqueta: string | null;
  texto: string;
  nota: string | null;
  orden: number;
}

/* ------------------------------------------ Inversiones y recuperación */

export interface Inversion {
  id: number;
  nombre: string;
  categoria: string;
  monto_usd: number;
  fecha: string;
  /** null = no entra al precio; solo se recupera de la ganancia. */
  amortizar_meses: number | null;
  /** 'bcv' si se pago aqui en bolivares, 'real' si se compro afuera. */
  moneda: 'bcv' | 'real';
  notas: string | null;
  activo: boolean;
}

/** Vista v_recuperacion: cuánto de lo invertido ya volvió. */
export interface Recuperacion {
  mercancia_en_camino_binance?: number;
  mercancia_por_conciliar_binance?: number;
  piezas_fisicas_sin_costo?: number;
  piezas_en_camino_sin_costo?: number;
  equivalencias_pendientes?: number;
  piezas_vendidas_sin_costo?: number;
  piezas_vendidas_sin_empaque?: number;
  /** Todas las cifras van en dolares BCV, para que las partes sumen el total. */
  invertido_mercancia_usd: number;
  /** Lo que hace falta juntar en Binance para reponer toda la mercancia. */
  invertido_mercancia_real_usd: number;
  invertido_exhibidores_usd: number;
  invertido_mobiliario_usd: number;
  invertido_activos_usd: number;
  invertido_total_usd: number;
  mercancia_recuperada_usd: number;
  mercancia_en_vitrina_usd: number;
  ganancia_acumulada_usd: number;
  ingreso_acumulado_usd: number;
  piezas_vendidas: number;
  activos_recuperado_pct: number | null;
  mercancia_recuperada_pct: number | null;
  /** Lo mismo en la moneda en que se compro: dolares Binance. */
  mercancia_vendida_real_usd: number;
  mercancia_en_vitrina_real_usd: number;
  /** Lo que dejaron todas las ventas despues de la mercancia y el empaque, en BCV. */
  contribucion_acumulada_usd: number;
  /** Alquiler, sueldos, servicios y otros de los meses que lleva abierta, en BCV. */
  gastos_operativos_acumulados_usd: number;
  meses_abierta: number;
  gastos_operativos_mes_usd: number;
}

/**
 * Vista v_plan_ventas: cuantas piezas hay que vender. Todo en dolares BCV
 * salvo donde el nombre dice Binance. Una sola fila, solo para el
 * administrador.
 */
export interface PlanVentas {
  gastos_fijos_bcv: number;
  empaque_bcv: number;
  /** De donde sale el promedio: lo vendido en 90 dias, o lo que hay en vitrina. */
  promedio_de: 'ventas' | 'vitrina' | 'nada';
  piezas_promedio: number;
  precio_promedio_bcv: number | null;
  costo_promedio_binance: number | null;
  /** La mercancia llevada a BCV con la brecha de hoy y la merma. */
  costo_promedio_bcv: number | null;
  brecha: number;
  merma_pct: number;
  /** Lo que deja cada pieza: precio − mercancia − empaque. */
  contribucion_pieza_bcv: number | null;
  contribucion_pct: number | null;
  piezas_equilibrio_mes: number | null;
  meta_ganancia_bcv: number;
  piezas_meta_mes: number | null;
  dias_abiertos_mes: number;
  piezas_equilibrio_dia: number | null;
  piezas_meta_dia: number | null;
  vendidas_mes: number;
  contribucion_mes_bcv: number;
  dia_del_mes: number;
  dias_del_mes: number;
  /** A este paso, cuantas piezas cierra el mes. */
  ritmo_piezas_mes: number | null;
  /** Lo que dejo el mes hasta hoy menos los gastos del mes entero. */
  resultado_mes_bcv: number;
  resultado_proyectado_bcv: number | null;
  resultado_proyectado_binance: number | null;
}

/** Vista v_equilibrio: cuántas piezas al mes tapan los gastos. */
export interface Equilibrio {
  gastos_mes_usd: number;
  piezas_vendidas: number;
  contribucion_por_pieza_usd: number | null;
  piezas_para_equilibrio: number | null;
}

/** Vista v_diagnostico: la salud del negocio en una sola fila. */
export interface Diagnostico {
  gastos_mes_usd: number;
  piezas_cargadas: number;
  piezas_objetivo: number;
  meses_rotacion: number;
  volumen_mes: number;
  /** 'ventas' cuando ya hay un mes cumplido; 'estimado' antes de eso. */
  /** 'meta' desde esquema-precio-esencial.sql: manda la meta de piezas de Costos. */
  volumen_origen: 'ventas' | 'estimado' | 'meta';
  costo_operativo_pieza_usd: number;
  piezas_danadas_mes: number;
  merma_pct: number;
  modelos: number;
  /** El costo de mercancia como se pago: dolares Binance. */
  costo_mercancia_real_usd: number;
  /** El mismo costo llevado a BCV, ya con la merma. */
  costo_mercancia_promedio_usd: number;
  costo_total_promedio_usd: number;
  precio_bcv_promedio: number;
  ganancia_objetivo_mes_usd: number;
  /** El margen que hace falta para llegar al objetivo mensual. */
  margen_sugerido_pct: number | null;
  precio_sugerido_promedio_bcv: number | null;
  /** Lo que dejan los precios que ya estan puestos. */
  margen_actual_pct: number | null;
  ganancia_proyectada_mes_usd: number;
  piezas_equilibrio: number | null;
}

/** Superficies donde una frase del banco puede aparecer. */
export type Superficie = "TV" | "VEND" | "CAPTION";

/** Tabla frases: el banco de la casa. El id es el del documento (SLG-01). */
export interface FraseCategoria {
  codigo: string;
  nombre: string;
  tono: string | null;
  /** La nota interna del banco. La de CUI avisa que el IP negro no
   *  aguanta la misma demostracion que el oro. */
  nota: string | null;
}

export interface Frase {
  id: string;
  categoria: string;
  superficie: Superficie[];
  texto: string;
  orden: number;
}

/** Vista v_gastos_desglose: los gastos del mes, partida por partida, en BCV. */
export interface GastoPartida {
  partida: string;
  orden: number;
  monto_usd: number;
  porcentaje: number | null;
}

/** Vista v_cobertura_mes: cuanto de los gastos del mes ya taparon las ventas. */
export interface CoberturaMes {
  gastos_mes_usd: number;
  piezas_vendidas: number;
  contribucion_usd: number;
  cubierto_usd: number;
  por_cubrir_usd: number;
  /** Lo que sobra una vez cubierto el mes. Cero mientras falte. */
  ganancia_usd: number;
  cubierto_pct: number;
  contribucion_por_pieza_usd: number | null;
  /** null si todavia no hay ventas con que estimar el ritmo. */
  piezas_faltantes: number | null;
  desde: string;
}

/** Vista v_valor_inventario: cuanto vale lo que hay guardado. */
export interface ValorInventario {
  piezas_sin_costo?: number;
  modelos_con_existencia: number;
  modelos_activos: number;
  piezas: number;
  /** Lo que costo traerlas, ya en BCV y con la merma dentro. */
  costo_bcv: number;
  /** Lo mismo en dolares Binance: lo que hay que juntar para reponer todo. */
  costo_real_usd: number;
  precio_bcv: number;
  /** Precio menos costo. BRUTO: de aqui salen los gastos del mes. */
  margen_bruto_bcv: number;
  margen_bruto_pct: number | null;
  piezas_sin_precio: number;
}

/** Vista v_valor_por_categoria: el mismo valor, abierto. */
export interface ValorCategoriaFila {
  categoria: string;
  piezas: number;
  costo_bcv: number;
  margen_bruto_bcv: number;
  precio_bcv: number;
}

/* ---------------------------------------------------- Maestro de clientas */

/**
 * Vista v_clientes: la ficha con su resumen de compras.
 *
 * `total_usd` va en dolares a proposito. Sumar bolivares de marzo con
 * bolivares de septiembre no dice nada; cada venta guarda su total en
 * dolares congelado con la tasa de ese dia, asi que esa suma si significa
 * algo. Los bolivares se muestran compra por compra.
 */
export interface ClienteResumen {
  id: number;
  cedula: string | null;
  /** Solo los digitos: con esto se busca. */
  cedula_digitos: string | null;
  nombre: string;
  apellido: string | null;
  nombre_completo: string;
  telefono: string | null;
  notas: string | null;
  creado_en: string;
  compras: number;
  piezas: number;
  total_usd: number;
  primera_compra: string | null;
  ultima_compra: string | null;
  /** Hasta cuando le toca lavado y abrillantado, contado desde su ultima compra. */
  servicio_hasta: string | null;
  servicio_vigente: boolean;
  /**
   * Lo que ha comprado, en dolares BCV: la moneda de las etiquetas que ella
   * vio. `total_usd` es la misma suma en dolares Binance, que no se parece a
   * nada que ella haya pagado.
   */
  total_bcv: number;
  /** Llego como clienta de este revendedor. Null: clienta de la tienda. */
  revendedor?: string | null;
}

/** Vista v_cliente_compras: una fila por pieza que se llevo. */
export interface CompraCliente {
  cliente_id: number;
  venta_id: number;
  fecha: string;
  tipo: TipoVenta;
  metodo: MetodoPago;
  total_bs: number;
  total_usd: number;
  modelo_id: number;
  sku: string;
  nombre: string;
  categoria: string;
  variantes_nota: string | null;
  foto_thumb_path: string | null;
  cantidad: number;
  precio_unitario_bs: number;
  servicio_hasta: string;
  servicio_vigente: boolean;
  variante: string | null;
  /** Se la llevó y el pago está por comprobar: es lo que debe. */
  por_verificar: boolean;
  /** Si quedó por verificar, cuándo se comprobó el pago (o se anuló). */
  verificada_en: string | null;
  /** Se anuló porque el pago no llegó. No da servicio ni suma. */
  anulada_sin_pago: boolean;
  pago_referencia: string | null;
  /** Se cobro por partes: tiene abonos en `v_abonos`. */
  pago_parcial: boolean;
  /** Lo que falta en dolares BCV. Cero si se cobro completa o ya se pago. */
  falta_bcv: number;
  pagado_neto_bcv: number;
  verificado_neto_bcv: number;
  falta_comprobada_bcv: number;
  tasa_bcv_usada: number;
  /** La compro por medio de este revendedor. */
  revendedor?: string | null;
  /** Bolivares sumados fuera del catalogo (un dije). Ya van en `total_bs`. */
  extra_bs?: number;
  /** Que fue lo de fuera del catalogo. */
  extra_nota?: string | null;
  /* Desde esquema-devoluciones.sql. */
  /** Cuantas de esta linea volvieron a la tienda (nota de credito). */
  devueltas?: number;
  /** De donde salio: a donde vuelve, si se devuelve y no se dice otra. */
  ubicacion_id?: number;
  /** Lo que se cobro por cada una, en dolares BCV: el tope de lo que se le devuelve. */
  precio_unitario_usd?: number;
  /** La foto grande, para verla y asegurarse de lo que se llevo. */
  foto_path?: string | null;
  /** El codigo de oferta de esta linea y lo que costaria sin el, si la vista lo trae. */
  oferta_codigo?: string | null;
  oferta_pct?: number | null;
  precio_sin_oferta_bs?: number | null;
}

/** Lo que se le quito a un pedido (`v_pedido_cambios`). */
export interface PedidoCambio {
  id: number;
  reserva_id: number;
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  antes: number;
  despues: number;
  total_antes: number;
  total_despues: number;
  dinero: 'devuelto' | 'a_favor' | null;
  devuelto_bs: number | null;
  devuelto_metodo: MetodoPago | null;
  motivo: string | null;
  quien: string | null;
  cambiado_en: string;
}

/**
 * Vista v_venta_cambios (esquema-quitar-por-verificar.sql): lo que se le
 * quitó a una venta por verificar. Los totales en bolívares: una venta los
 * guarda así, congelados.
 */
export interface VentaCambio {
  id: number;
  venta_id: number;
  modelo_id: number;
  nombre: string;
  variante: string | null;
  antes: number;
  despues: number;
  total_antes_bs: number;
  total_despues_bs: number;
  dinero: 'devuelto' | 'se_queda' | null;
  devuelto_bs: number | null;
  devuelto_metodo: MetodoPago | null;
  motivo: string | null;
  quien: string | null;
  cambiado_en: string;
}

/**
 * Vista v_ventas_por_verificar: una fila por pieza de cada venta que se
 * registro sin comprobar el pago. Sin costos.
 */
export interface LineaPorVerificar {
  venta_id: number;
  fecha: string;
  usuario_id: string;
  vendedora: string | null;
  metodo: MetodoPago;
  pago_referencia: string | null;
  cliente_id: number | null;
  cliente_nombre: string | null;
  cliente_telefono: string | null;
  cliente_cedula: string | null;
  total_bs: number;
  total_bcv: number | null;
  /** ventas.total_usd: los bolivares entre la tasa Binance del dia. */
  total_binance: number;
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  foto_thumb_path: string | null;
  cantidad: number;
  precio_unitario_bs: number;
  ubicacion: string | null;
  /** Se cobro por partes: tiene abonos en `v_abonos`. */
  pago_parcial: boolean;
  /** Lo que falta en dolares BCV (`falta_bcv_de`). Cero si ya esta pagada. */
  falta_bcv: number;
  pagado_neto_bcv: number;
  verificado_neto_bcv: number;
  falta_comprobada_bcv: number;
  tasa_bcv_usada: number;
  /** Bolivares sumados fuera del catalogo (un dije). Ya van en `total_bs`. */
  extra_bs?: number;
  /** Que fue lo de fuera del catalogo. */
  extra_nota?: string | null;
  /** El codigo de oferta de esta linea y lo que costaria sin el, si la vista lo trae. */
  oferta_codigo?: string | null;
  oferta_pct?: number | null;
  precio_sin_oferta_bs?: number | null;
  /** A crédito (#71): el último día para pagarla ('AAAA-MM-DD'). Null o ausente: no es a crédito. */
  credito_vence?: string | null;
  /** La etiqueta de la línea en bolívares, a la tasa de la venta (#71). */
  precio_lista_bs?: number | null;
}

/**
 * Vista v_abonos: cada pago de una venta cobrada por partes. En bolivares
 * lo que se recibio, en dolares si fue en dolares, y en dolares BCV lo que
 * resto de la deuda, a la tasa del dia del abono.
 */
export interface Abono {
  id: number;
  venta_id: number;
  fecha: string;
  metodo: MetodoPago;
  monto_bs: number;
  monto_usd: number | null;
  monto_bcv: number;
  referencia: string | null;
  registrado_por: string | null;
  cliente_id: number | null;
}

/**
 * Vista v_abonos_detalle: cada abono con su historia. Cuelga de un pedido
 * de la tienda, del pedido de un revendedor (lo que el le paga a Lux) o de
 * una venta; los de un pedido que ya se entrego tienen las dos.
 */
export interface AbonoDetalle {
  id: number;
  venta_id: number | null;
  reserva_id: number | null;
  apartado_id: number | null;
  fecha: string;
  /** Quien lo anoto: la tienda, o lo reporto alguien sin sesion. */
  origen: 'tienda' | 'clienta' | 'revendedor';
  metodo: MetodoPago;
  monto_bs: number;
  monto_usd: number | null;
  monto_bcv: number;
  /** Las del dia del abono: con ellas se recalcula si se corrige. */
  tasa_bcv: number;
  tasa_venta: number;
  referencia: string | null;
  pago_fecha: string | null;
  pago_cedula: string | null;
  pago_telefono: string | null;
  registrado_por: string | null;
  verificado_en: string | null;
  verificado_por: string | null;
  anulado_en: string | null;
  anulado_por: string | null;
  anulado_motivo: string | null;
  editado_en: string | null;
  editado_por: string | null;
  cambios: number;
  total_bcv: number;
  /** Lo que faltaba despues de este abono. Null si se anulo. */
  falta_despues_bcv: number | null;
  saldo_sin_abono_bcv: number;
  cliente_id: number | null;
}

/** Vista v_abono_cambios: lo que decia un abono antes de cada cambio. */
export interface AbonoCambio {
  id: number;
  abono_id: number;
  cambiado_en: string;
  cambiado_por: string | null;
  que: 'editado' | 'anulado';
  antes: { metodo: MetodoPago; monto_bs: number; monto_usd: number | null; monto_bcv: number; referencia: string | null };
  despues: { metodo: MetodoPago; monto_bs: number; monto_usd: number | null; monto_bcv: number; referencia: string | null } | null;
  motivo: string | null;
}

/**
 * Vista v_rebajas: una fila por linea vendida por debajo de su etiqueta.
 * Solo administrador. En dolares BCV, la moneda de la etiqueta.
 */
export interface Rebaja {
  venta_id: number;
  fecha: string;
  usuario_id: string;
  vendedora: string | null;
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  cantidad: number;
  precio_lista_usd: number;
  precio_unitario_usd: number;
  precio_lista_bs: number;
  precio_unitario_bs: number;
  /** Lo que se dejo de cobrar en la linea entera: (lista − cobrado) × cantidad. */
  rebaja_usd: number;
  rebaja_pct: number;
  /** Null en las ventas anteriores a que se guardara el motivo. */
  motivo_rebaja: 'regateo' | 'tramo' | 'revendedor' | 'oferta' | 'cliente' | null;
  /** A nombre de quién salió (desde el #70; sin él, no viene). */
  cliente_id?: number | null;
  cliente?: string | null;
}

/** Lo que el mostrador manda al cobrar: una ficha del maestro o una nueva. */
export interface ClienteDeVenta {
  id?: number | null;
  cedula?: string | null;
  nombre?: string | null;
  apellido?: string | null;
  telefono?: string | null;
}

/* ------------------------------------------------------------ crédito
   Todo sale de esquema-credito.sql (#71). */

/** credito_de_clienta(cliente): lo que el mostrador y la ficha enseñan. */
export interface CreditoDeClienta {
  /** Null: sin crédito. */
  dias: number | null;
  /** En $ BCV. Null: sin tope. */
  tope_usd: number | null;
  /** Lo que debe hoy, de todas sus ventas por partes abiertas, en $ BCV. */
  debe_bcv: number;
  /** Lo que le queda del tope. Null sin tope. */
  queda_bcv: number | null;
  vencidas: number;
  /** El vencimiento más viejo de las vencidas ('AAAA-MM-DD'). */
  vencida_desde: string | null;
}

/** v_credito: una venta por partes abierta con clienta (solo admin). */
export interface VentaACredito {
  venta_id: number;
  fecha: string;
  cliente_id: number;
  cliente: string;
  cedula: string | null;
  telefono: string | null;
  descuento_pct: number | null;
  credito_dias: number | null;
  credito_tope_usd: number | null;
  total_bs: number;
  total_bcv: number;
  pagado_bcv: number;
  falta_bcv: number;
  por_cobrar_bcv: number;
  /** Null: una venta por partes de antes, sin plazo. */
  credito_vence: string | null;
  vencida: boolean;
  metodo: MetodoPago;
}

/** vender_a_credito: lo que responde. */
export interface RespuestaCredito {
  venta_id: number;
  falta_bcv: number;
  credito_vence: string;
}

/* ------------------------------------------------------------ revendedores
   Todo sale de esquema-revendedores.sql. El revendedor no tiene sesion de
   Supabase: lo suyo llega por las funciones `rv_*` con su testigo. */

/** La misma lista que el `check` de `revendedores.paleta`. */
export type PaletaRevendedor = 'lux' | 'noche' | 'vino' | 'grafito' | 'ciruela' | 'oliva';

/** rv_perfil_publico: lo que su catalogo dice de el. */
export interface PerfilRevendedor {
  usuario: string;
  nombre: string;
  catalogo_nombre: string;
  telefono: string | null;
  paleta: PaletaRevendedor;
  logo_path: string | null;
  /** Ya no se usa (esquema-revendedores-plazos.sql): llega en cero. */
  dias_apartado: number;
  /* Desde esquema-revendedores-plazos.sql. */
  pago_movil_cedula?: string | null;
  pago_movil_telefono?: string | null;
  pago_movil_banco?: string | null;
  /** Dias que el le da a su clienta para pagarle un apartado. Null: no da. */
  dias_credito?: number | null;
  /** Horas que espera un pedido de su catalogo a que su clienta pague. */
  horas_pago?: number | null;
  /** Lo minimo para apartar, en por ciento. */
  inicial_pct?: number | null;
  /** Su tema (#73): plantilla, colores, letra, portada. Null: sale de `paleta`. */
  tema?: unknown;
}

/**
 * En que va un pedido de revendedor: la regla es `rv_fase_de` de la base.
 *   esperando_pago  su clienta tiene 2 horas para pagarle
 *   por_confirmar   ella reporto; espera que el confirme (sin plazo)
 *   por_pagar_lux   confirmado; tiene su dia para pagarle a Lux
 *   en_revision     reporto a Lux todo; espera que la tienda apruebe
 *   vendido         la tienda aprobo: venta registrada, por entregar
 *   entregado       se lo llevo
 */
export type FaseRv =
  | 'esperando_pago' | 'por_confirmar' | 'por_pagar_lux' | 'en_revision'
  | 'vendido' | 'entregado' | 'vencido' | 'cancelado';

/** rv_catalogo_publico: sus piezas a SU precio. Sin ubicacion: a su clienta no le dice nada. */
export type ModeloRevendedor = Omit<ModeloPublico, 'ubicaciones_codigo'>;

/** rv_tope: cuanto puede tener apartado a la vez, a lo que el le paga a Lux. */
export interface TopeRevendedor {
  /** Null si el dueno le fijo el tope a mano. */
  nivel: number | null;
  niveles: number;
  tope_usd: number;
  usado_usd: number;
  libre_usd: number;
  retirado_usd: number;
  siguiente_tope_usd: number | null;
  falta_para_subir_usd: number | null;
  vencidos_recientes: number;
  bajado: boolean;
  manual: boolean;
}

export interface MesRevendedor {
  /** "2026-09". */
  mes: string;
  piezas: number;
  vendido_usd: number;
  ganancia_usd: number;
}

/** rv_resumen: lo que ve al entrar a su panel. */
export interface ResumenRevendedor extends PerfilRevendedor {
  /** El que escribio el; null si usa su nombre. */
  catalogo_propio: string | null;
  descuento_pct: number;
  sobre_etiqueta_usd: number;
  dias_apartado: number;
  /** Cuantos apartados vencidos en la ventana lo bajan un nivel. */
  vencidos_para_bajar: number;
  dias_ventana: number;
  tope: TopeRevendedor;
  mes: { piezas: number; vendido_usd: number; pagado_usd: number; ganancia_usd: number };
  meses: MesRevendedor[];
  /** Lo que sus clientas le deben, en dolares BCV. */
  credito_usd: number;
  abiertos: number;
  por_vencer: number;
  vencidos: number;
  /* Desde esquema-revendedores-plazos.sql. */
  /** Cuantos pedidos tiene en cada fase (solo las que llevan algo). */
  fases?: Partial<Record<FaseRv, number>>;
  horas_pago?: number | null;
  horas_para_pagar?: number | null;
  /* Desde esquema-panel-revendedor.sql (#74). */
  /** El tema de su catálogo (fase 6): su panel se viste con él. */
  tema?: unknown;
  /** El plazo más próximo de lo que le debe a Lux; null si no debe nada. */
  vence_lux_en?: string | null;
}

/** rv_piezas: en cuanto le sale cada pieza y en cuanto la vende. */
export interface PiezaRevendedor {
  id: number;
  sku: string;
  nombre: string;
  categoria: string;
  variantes_nota: string | null;
  foto_path: string | null;
  foto_thumb_path: string | null;
  familia: number;
  variante: string | null;
  disponible: number;
  /** La etiqueta de la tienda. */
  etiqueta_usd: number;
  /** Lo que le paga a Lux. Null (#72): la pieza solo sale de su inventario. */
  precio_lux_usd: number | null;
  /** Lo minimo que puede cobrar: la etiqueta mas diez centavos. */
  minimo_usd: number;
  /** Lo que cobra: el suyo, o el minimo. */
  precio_usd: number;
  /** El que puso el, si puso uno. */
  precio_propio: number | null;
  ganancia_usd: number | null;
  /** Las suyas libres, de su inventario (#72; sin él, no viene). `disponible` ya las suma. */
  mias?: number;
}

/** rv_mi_inventario: cada pieza que tiene o tuvo en su inventario (#72). */
export interface PiezaInventarioRv {
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  categoria: string;
  foto_thumb_path: string | null;
  tiene: number;
  /** En pedidos suyos abiertos. */
  apartadas: number;
  libre: number;
  compradas: number;
  vendidas: number;
  /** Lo que cobra a su clienta. */
  precio_usd: number | null;
  /** Los últimos diez: en positivo lo que entró, en negativo lo que salió. */
  movimientos: { fecha: string; cantidad: number; motivo: string }[];
}

export type EstadoApartado = 'abierto' | 'vencido' | 'retirado' | 'cancelado';

/** Lo que su clienta le pago a EL. */
export interface AbonoApartado {
  fecha: string;
  metodo: MetodoPago;
  monto_bs: number;
  monto_usd: number | null;
  monto_bcv: number;
  referencia: string | null;
  /* Desde esquema-revendedores-plazos.sql. */
  id?: number;
  /** Lo reporto ella desde su enlace, o lo cargo el. */
  origen?: 'clienta' | 'revendedor';
  pago_cedula?: string | null;
  pago_telefono?: string | null;
  estado?: EstadoPago;
  falta_despues_bcv?: number | null;
}

/** Lo que el le pago a Lux por un pedido: lo comprueba la tienda. */
export interface PagoLux {
  id: number;
  fecha: string;
  metodo: MetodoPago;
  monto_bs: number;
  monto_usd: number | null;
  monto_bcv: number;
  referencia: string | null;
  estado: EstadoPago;
  falta_despues_bcv: number | null;
}

/** rv_apartados: un apartado suyo, con sus dos cuentas. */
export interface ApartadoRevendedor {
  id: number;
  token: string;
  estado: EstadoApartado;
  creado_en: string;
  expira_en: string;
  retirado_en: string | null;
  cancelado_en: string | null;
  motivo: string | null;
  cliente: { id: number; nombre: string; apellido: string | null; telefono: string | null; cedula: string | null };
  items: {
    item_id?: number; devueltas?: number;
    modelo_id: number; sku: string; nombre: string; variante: string | null;
    foto_thumb_path: string | null; cantidad: number;
    /** Lo que le cobra a su clienta. */
    precio_usd: number;
    /** Lo que le paga a Lux. */
    precio_lux_usd: number;
    /** Sale de su inventario: no le debe nada a Lux (#72; sin él, no viene). */
    de_su_inventario?: boolean;
  }[];
  /** Lo que su clienta le paga por todo. */
  total_usd: number;
  /** Lo que el le paga a Lux al retirar. */
  lux_usd: number;
  saldo_a_favor_usd?: number;
  reembolsado_usd?: number;
  abonado_usd: number;
  /** Lo que su clienta todavia le debe, en dolares BCV. */
  falta_usd: number;
  abonos: AbonoApartado[];
  /* Desde esquema-revendedores-plazos.sql. */
  fase?: FaseRv;
  origen?: 'catalogo' | 'panel';
  reportado_en?: string | null;
  confirmado_en?: string | null;
  /** Hasta cuando tiene para pagarle a Lux. */
  plazo_lux_en?: string | null;
  /** Hasta cuando su clienta tiene para pagarle a el, si le dio credito. */
  vence_clienta_en?: string | null;
  entregado_en?: string | null;
  /** Lo minimo que ella paga para que el confirme, en dolares BCV. */
  minimo_usd?: number;
  lux_pagado_usd?: number;
  lux_verificado_usd?: number;
  lux_falta_usd?: number;
  pagos_lux?: PagoLux[];
}

/** rv_clientes: sus clientas, con lo que compraron y lo que le deben. */
export interface ClienteRevendedor {
  id: number;
  nombre: string;
  apellido: string | null;
  cedula: string | null;
  telefono: string | null;
  notas: string | null;
  creado_en: string;
  abiertos: number;
  compras: number;
  comprado_usd: number;
  falta_usd: number;
  ultima: string | null;
}

/** rv_ver_apartado: la pagina de su clienta. Su precio y nada de Lux. */
export interface ApartadoPublico {
  usuario: string;
  catalogo_nombre: string;
  /** Su primer nombre. */
  revendedor: string;
  telefono: string | null;
  paleta: PaletaRevendedor;
  logo_path: string | null;
  estado: EstadoApartado;
  creado_en: string;
  expira_en: string;
  clienta: string;
  items: { nombre: string; variante: string | null; foto_thumb_path: string | null; cantidad: number; precio_usd: number }[];
  total_usd: number;
  falta_usd: number;
  pagado_neto_usd?: number;
  /* Desde esquema-revendedores-plazos.sql. */
  fase?: FaseRv;
  confirmado_en?: string | null;
  vence_clienta_en?: string | null;
  pago_movil_cedula?: string | null;
  pago_movil_telefono?: string | null;
  pago_movil_banco?: string | null;
  dias_credito?: number | null;
  inicial_pct?: number | null;
  minimo_usd?: number | null;
  abonos?: PagoPublico[];
}

/** v_revendedores: como va cada uno. Solo el administrador. */
export interface RevendedorAdmin {
  id: number;
  nombre: string;
  usuario: string;
  telefono: string | null;
  cedula: string | null;
  catalogo_nombre: string | null;
  paleta: PaletaRevendedor;
  logo_path: string | null;
  /** El suyo, si tiene uno; null si va con el general. */
  descuento_pct: number | null;
  descuento_efectivo_pct: number;
  tope_manual_usd: number | null;
  activo: boolean;
  notas: string | null;
  creado_en: string;
  nivel: number | null;
  niveles: number;
  tope_usd: number;
  usado_usd: number;
  libre_usd: number;
  retirado_usd: number;
  siguiente_tope_usd: number | null;
  falta_para_subir_usd: number | null;
  vencidos_recientes: number;
  bajado: boolean;
  abiertos: number;
  piezas_mes: number;
  pagado_mes_usd: number;
  clientas: number;
  ultima_actividad: string | null;
  /** Su ficha en el maestro de clientas (desde el #70; sin él, no viene). */
  cliente_id?: number | null;
  cliente_nombre?: string | null;
}

/** v_apartados_revendedor: lo que se retira en la tienda, con lo que el paga. */
export interface ApartadoEnTienda {
  id: number;
  creado_en: string;
  expira_en: string;
  revendedor_id: number;
  revendedor: string;
  revendedor_telefono: string | null;
  clienta: string;
  piezas: number;
  /** Lo que paga a Lux, en dolares BCV. */
  total_usd: number;
  /** Lo que valen a la etiqueta de la tienda. */
  lista_usd: number;
  items: {
    modelo_id: number; sku: string; nombre: string; variante: string | null;
    foto_thumb_path: string | null; cantidad: number; precio_usd: number;
    donde: string | null;
  }[];
  /* Desde esquema-revendedores-plazos.sql. */
  fase: FaseRv;
  confirmado_en: string | null;
  /** Hasta cuando tiene para pagarle a Lux. */
  plazo_lux_en: string | null;
  clienta_cedula: string | null;
  clienta_telefono: string | null;
  /** Lo que reporto, verificado o no, en dolares BCV. */
  lux_pagado_bcv: number;
  lux_verificado_bcv: number;
  lux_falta_bcv: number;
  por_revisar: number;
  venta_id: number | null;
  entregado_en: string | null;
  /** Su cedula ya esta en el maestro de la tienda. */
  ya_es_clienta: boolean;
}

/* ------------------------------------------------ vendedoras del local
   esquema-vendedoras.sql. Las cuentas las crea la funcion de servidor
   `vendedoras`; aqui solo como va cada una. */

/** v_vendedoras: sus ventas del local, sin lo que retiran los revendedores. Solo el dueno. */
export interface VendedoraAdmin {
  id: string;
  nombre: string;
  activo: boolean;
  /** Los dos primeros digitos de su codigo. Null en la cuenta de antes, que entra con cuatro. */
  numero_vendedora: number | null;
  creado_en: string;
  piezas_hoy: number;
  piezas_mes: number;
  ventas_mes: number;
  total_mes_bcv: number;
  ultima_venta: string | null;
}

/* ------------------------------------------------------------ la caja
   esquema-caja.sql. Lo que entra solo (ventas y abonos) y lo que se anota
   a mano (lo que sale, y lo que entra sin ser venta). Solo el dueno. */

export type TipoCaja = 'salida' | 'entrada';

/**
 * Las categorias de la caja. La base tiene la misma lista en
 * `caja_categoria_valida()` (esquema-caja.sql): si cambia una, cambia la otra.
 */
export const CATEGORIAS_CAJA: { valor: string; texto: string; tipo: TipoCaja }[] = [
  { valor: 'alquiler', texto: 'Alquiler', tipo: 'salida' },
  { valor: 'sueldos', texto: 'Sueldos y pagos al personal', tipo: 'salida' },
  { valor: 'servicios', texto: 'Servicios: luz, agua, internet', tipo: 'salida' },
  { valor: 'empaque', texto: 'Empaque: bolsas, cajas, etiquetas', tipo: 'salida' },
  { valor: 'mercancia', texto: 'Mercancía y proveedores', tipo: 'salida' },
  { valor: 'transporte', texto: 'Transporte y envíos', tipo: 'salida' },
  { valor: 'publicidad', texto: 'Publicidad', tipo: 'salida' },
  { valor: 'mantenimiento', texto: 'Limpieza y mantenimiento', tipo: 'salida' },
  { valor: 'comisiones', texto: 'Comisiones, impuestos y trámites', tipo: 'salida' },
  { valor: 'retiro', texto: 'Retiro del dueño', tipo: 'salida' },
  { valor: 'otro_gasto', texto: 'Otro gasto', tipo: 'salida' },
  { valor: 'devolucion', texto: 'Devolución de un pedido', tipo: 'salida' },
  { valor: 'aporte', texto: 'Aporte del dueño', tipo: 'entrada' },
  { valor: 'otro_ingreso', texto: 'Otro ingreso', tipo: 'entrada' },
];

/** v_caja: cada movimiento anotado. Los anulados se quedan, pero no cuentan. */
export interface MovimientoCaja {
  id: number;
  tipo: TipoCaja;
  /** El dia al que pertenece (YYYY-MM-DD), no cuando se anoto. */
  fecha: string;
  categoria: string;
  concepto: string;
  metodo: MetodoPago;
  monto_bs: number;
  /** Lo pagado en dolares, si fue en dolares. */
  monto_usd: number | null;
  monto_bcv: number;
  referencia: string | null;
  registrado_por: string | null;
  registrado_en: string;
  anulado_en: string | null;
  anulado_por: string | null;
  anulado_motivo: string | null;
}

/**
 * admin_caja_por_metodo: cuanto entro y salio en cada forma de pago, en su
 * moneda. En las de bolivares, las columnas en dolares vienen null.
 */
export interface CajaPorMetodo {
  metodo: MetodoPago;
  en_dolares: boolean;
  /** Ventas y abonos que entraron por aqui. */
  cobros: number;
  entro_bs: number;
  entro_usd: number | null;
  entro_bcv: number;
  salio_bs: number;
  salio_usd: number | null;
  salio_bcv: number;
  /** Lo que entro de ventas que siguen por verificar. */
  por_verificar_bs: number;
  por_verificar_usd: number | null;
  por_verificar_bcv: number;
}

/** admin_caja_por_dia: solo los dias en que algo se movio. */
export interface CajaPorDia {
  fecha: string;
  cobros: number;
  anotados: number;
  entro_bs: number;
  entro_bcv: number;
  salio_bs: number;
  salio_bcv: number;
}

/** admin_caja_por_categoria: lo anotado, agrupado. Las ventas no tienen categoria. */
export interface CajaPorCategoria {
  tipo: TipoCaja;
  categoria: string;
  movimientos: number;
  bs: number;
  bcv: number;
}

/** Un día de visitas al catálogo en línea (`visitas_catalogo`). Solo cuentas. */
export interface VisitaDia {
  dia: string;
  /** Teléfonos distintos que lo abrieron ese día. */
  visitantes: number;
  /** Cuántas veces lo abrieron entre todos. */
  veces: number;
  /** Pedidos que entraron por el catálogo ese día. */
  pedidos: number;
}

/**
 * rv_programa(): las cifras del programa de revendedores, sin sesión, para
 * la guía pública. Ninguna es de costo: son la oferta.
 */
export interface ProgramaRv {
  descuento_pct: number | null;
  sobre_etiqueta_usd: number | null;
  /** Lo que tiene su clienta para pagarle a él. */
  horas_pago: number | null;
  /** Lo que tiene él para pagarle a Lux desde que confirma. */
  horas_para_pagar: number | null;
  /** Lo mínimo que su clienta paga para quedarse a crédito. */
  inicial_pct: number | null;
  vueltas_para_subir: number | null;
  vencidos_para_bajar: number | null;
  dias_ventana: number | null;
  escalera: { nivel: number; tope_usd: number; desde_usd: number }[];
}

/* ---------------------------------------------------------------------
 * Los perfumes (#79): la ficha olfativa de cada producto de la categoría
 * 'perfume'. Pública, sin un solo costo.
 * ------------------------------------------------------------------- */

export type NivelNota = 'salida' | 'corazon' | 'fondo' | 'general';
export type Duracion = 'suave' | 'moderada' | 'duradera' | 'muy_duradera';
export type Estela = 'suave' | 'moderada' | 'fuerte' | 'enorme';
export type Estacion = 'primavera' | 'verano' | 'otono' | 'invierno';
export type Momento = 'dia' | 'noche';

export interface AcordePerfume {
  nombre: string;
  /** #rrggbb */
  color: string;
}

export interface NotaPerfume {
  nombre: string;
  nivel: NivelNota;
  foto_path: string | null;
  foto_thumb_path: string | null;
}

/** v_perfume_ficha: una fila por producto (familia). */
export interface FichaPerfume {
  familia: number;
  descripcion: string | null;
  duracion: Duracion | null;
  estela: Estela | null;
  estaciones: Estacion[];
  momento: Momento[];
  /** En orden de fuerza: la primera, la más larga. */
  acordes: AcordePerfume[];
  /** En orden, cada una con su nivel. */
  notas: NotaPerfume[];
}

/** v_perfume_notas: la biblioteca de notas, para el formulario. */
export interface NotaBiblioteca {
  id: number;
  nombre: string;
  clave: string;
  foto_path: string | null;
  foto_thumb_path: string | null;
}

/** v_perfume_acordes: la biblioteca de acordes, para el formulario. */
export interface AcordeBiblioteca {
  id: number;
  nombre: string;
  clave: string;
  color: string;
}
