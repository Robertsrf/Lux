import { useOperacionDeVenta } from '../../hooks/useOperacionDeVenta';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { TAREAS_PEDIDOS, plazoDePedido, plazoDeRevendedor, tareaDePedido, tareaDeVenta } from '../../lib/bandejaPedidos';
import type { TareaPedido } from '../../lib/bandejaPedidos';
import { Link } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Cargando, Vacio } from '../../componentes/Piezas';
import { CompartirCatalogo } from '../../componentes/CompartirCatalogo';
import { CargarAbono } from '../../componentes/CargarAbono';
import { DescargarNotaEntrega } from '../../componentes/DescargarNotaEntrega';
import { ListaAbonos, textoMetodo } from '../../componentes/ListaAbonos';
import { MiniaturaTocable } from '../../componentes/MiniaturaTocable';
import { VisorFoto, useVisorFoto } from '../../componentes/VisorFoto';
import type { FotoAmpliada } from '../../componentes/VisorFoto';
import {
  bcvDesdeBs, binanceDesdeBs, bsDeBcv, cuentaRegresiva, formatearBcv, formatearBinance, formatearBs,
  fechaVenezuelaMas, formatearFecha, formatearFechaHora, formatearMonto, leerCifra, maximoDevolucion, precioEnBs, restarCifras, tiempoRestante, totalDeLineas,
} from '../../lib/dinero';
import type { Tasas } from '../../lib/dinero';
import { nombreConVariante } from '../../lib/familias';
import { enlaceReserva, enlaceWhatsApp } from '../../lib/revendedor';
import { referenciaPedido } from '../../lib/enlaces';
import { efectoDeRomperCodigo } from '../../lib/ofertas';
import type { LineaConOferta } from '../../lib/ofertas';
import { codigoDeLineas, codigoRotoDe, textoDeCodigo, useCodigosDePedidos } from '../../hooks/useCodigosDePedidos';
import type { CodigoDeCobro, CodigoRoto } from '../../hooks/useCodigosDePedidos';
import '../../estilos/codigo.css';
import { AgregarPieza, ElegirPiezaNueva } from './EditarPieza';
import type { PiezaNueva } from './EditarPieza';
import { useTasa } from '../../hooks/useTasa';
import { useSesion } from '../../hooks/useSesion';
import { useFotosGrandes } from '../../hooks/useFotosGrandes';
import { METODOS_EN_DOLARES, METODOS_PAGO } from '../../lib/tipos';
import type { AbonoDetalle, ApartadoEnTienda, ArmadoPedido, LineaPedido, LineaPorVerificar, MetodoPago, PedidoCambio, VentaCambio } from '../../lib/tipos';

/** Lo que el visor necesita de una pieza de cualquier lista de esta pantalla. */
interface PiezaFoto {
  modelo_id: number;
  nombre: string;
  variante: string | null;
  sku: string;
  foto_thumb_path: string | null;
}

/** Ver en grande la pieza `i` de una lista, pasando a las demás sin cerrar. */
type VerFotos = (piezas: PiezaFoto[], i: number) => void;

const soloDigitos = (s: string) => s.replace(/[^0-9]/g, '');

/** Bandejas de trabajo con las acciones y los permisos de cada pedido. */
export function Pedidos() {
  const { tasa } = useTasa();
  const { esAdmin } = useSesion();
  const [lineas, setLineas] = useState<LineaPedido[]>([]);
  const [porVerificar, setPorVerificar] = useState<LineaPorVerificar[]>([]);
  const [abonos, setAbonos] = useState<AbonoDetalle[]>([]);
  const [apartados, setApartados] = useState<ApartadoEnTienda[]>([]);
  const [cambios, setCambios] = useState<PedidoCambio[]>([]);
  const [cambiosVenta, setCambiosVenta] = useState<VentaCambio[]>([]);
  const [armados, setArmados] = useState<ArmadoPedido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const [filtroTarea, setFiltroTarea] = useState<TareaPedido | 'todas'>('todas');
  const [abierto, setAbierto] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [pedidos, ventas, deRevendedores] = await Promise.all([
      supabase.from('v_pedido_vendedora').select('*').order('creado_en', { ascending: false }),
      supabase.from('v_ventas_por_verificar').select('*').order('fecha', { ascending: false }),
      supabase.from('v_apartados_revendedor').select('*').order('creado_en'),
    ]);
    const filasPedidos = (pedidos.data as unknown as LineaPedido[] | null) ?? [];
    const filasVentas = (ventas.data as unknown as LineaPorVerificar[] | null) ?? [];
    const filasRv = (deRevendedores.data as unknown as ApartadoEnTienda[] | null) ?? [];

    // Los abonos de todo lo que hay en la pantalla, en una consulta.
    const reservas = [...new Set(filasPedidos.map((f) => f.reserva_id))];
    const conAbonos = [...new Set(filasVentas.filter((f) => f.pago_parcial).map((f) => f.venta_id))];
    const deRv = filasRv.map((a) => a.id);
    const filtro = [
      reservas.length ? `reserva_id.in.(${reservas.join(',')})` : null,
      deRv.length ? `apartado_id.in.(${deRv.join(',')})` : null,
      conAbonos.length ? `venta_id.in.(${conAbonos.join(',')})` : null,
    ].filter(Boolean).join(',');
    const ventasIds = [...new Set(filasVentas.map((f) => f.venta_id))];
    const [deAbonos, deCambios, deCambiosVenta, deArmados] = await Promise.all([
      filtro ? supabase.from('v_abonos_detalle').select('*').or(filtro).order('fecha').order('id') : null,
      // Lo que se le quitó a cada pedido. Sin la vista (la base de antes de
      // esquema-devoluciones.sql) no hay historia que contar: no es un error.
      reservas.length
        ? supabase.from('v_pedido_cambios').select('*').in('reserva_id', reservas).order('cambiado_en')
        : null,
      // Lo que se le quitó a cada venta por verificar. Igual: sin la vista
      // (antes de esquema-quitar-por-verificar.sql) no hay nada que contar.
      ventasIds.length
        ? supabase.from('v_venta_cambios').select('*').in('venta_id', ventasIds).order('cambiado_en')
        : null,
      // Qué dije va en qué cadena. Sin la vista (antes de esquema-dijes.sql)
      // no hay parejas que decir: tampoco es un error.
      reservas.length
        ? supabase.from('v_pedido_armado').select('*').in('reserva_id', reservas)
        : null,
    ]);

    // Cuatro consultas, cuatro errores mirados.
    const fallo = pedidos.error ?? ventas.error ?? deRevendedores.error ?? deAbonos?.error ?? null;
    setError(fallo ? mensajeDeError(fallo) : null);
    setLineas(filasPedidos);
    setPorVerificar(filasVentas);
    setApartados(filasRv);
    setAbonos((deAbonos?.data as unknown as AbonoDetalle[] | null) ?? []);
    setCambios(deCambios?.error ? [] : ((deCambios?.data as PedidoCambio[] | null) ?? []));
    setCambiosVenta(deCambiosVenta?.error ? [] : ((deCambiosVenta?.data as VentaCambio[] | null) ?? []));
    setArmados(deArmados?.error ? [] : ((deArmados?.data as ArmadoPedido[] | null) ?? []));
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const pedidos = useMemo(() => {
    const mapa = new Map<number, { cabecera: LineaPedido; items: LineaPedido[] }>();
    for (const l of lineas) {
      const g = mapa.get(l.reserva_id);
      if (g) g.items.push(l);
      else mapa.set(l.reserva_id, { cabecera: l, items: [l] });
    }
    return [...mapa.values()];
  }, [lineas]);

  const ventas = useMemo(() => {
    const mapa = new Map<number, { cabecera: LineaPorVerificar; items: LineaPorVerificar[] }>();
    for (const l of porVerificar) {
      const g = mapa.get(l.venta_id);
      if (g) g.items.push(l);
      else mapa.set(l.venta_id, { cabecera: l, items: [l] });
    }
    return [...mapa.values()];
  }, [porVerificar]);

  // Ver en grande lo que se apartó o se vendió: la foto grande de cada
  // pieza en pantalla, pedida de una vez. Antes del primer return (React 310).
  const visor = useVisorFoto();
  const ids = useMemo(() => [
    ...lineas.map((l) => l.modelo_id),
    ...porVerificar.map((l) => l.modelo_id),
    ...apartados.flatMap((a) => a.items.map((i) => i.modelo_id)),
  ], [lineas, porVerificar, apartados]);
  const fotos = useFotosGrandes(ids);
  const verFotos = useCallback<VerFotos>((piezas, i) => {
    const fichas: FotoAmpliada[] = piezas.map((p, j) => ({
      clave: `${j}-${p.modelo_id}`,
      nombre: p.nombre,
      variantes: [{
        id: p.modelo_id, etiqueta: p.variante, sku: p.sku,
        path: fotos.get(p.modelo_id) ?? null, thumbPath: p.foto_thumb_path,
      }],
    }));
    const elegida = fichas[i];
    if (elegida) visor.abrir(elegida, fichas);
  }, [fotos, visor.abrir]);

  // El codigo de oferta de cada pedido y cada venta (v_ofertas, del administrador).
  const { dePedido, deVenta } = useCodigosDePedidos(
    pedidos.map((p) => p.cabecera.reserva_id),
    ventas.map((v) => v.cabecera.venta_id),
  );

  function alTerminar(mensaje: string) {
    setAviso(mensaje);
    void cargar();
  }

  if (cargando) return <Cargando texto="Buscando pedidos" />;

  const hoy = fechaVenezuelaMas(0);
  const filas: FilaBandeja[] = [
    ...pedidos.map(({ cabecera, items }) => ({
      id: 'pedido-' + cabecera.reserva_id,
      tarea: tareaDePedido(cabecera),
      quien: [cabecera.cliente_nombre, cabecera.cliente_apellido].filter(Boolean).join(' ') || 'Sin nombre',
      tipo: cabecera.origen === 'tienda' ? 'Apartado en tienda' : 'Pedido ' + referenciaPedido(cabecera.token),
      saldo: Number(cabecera.falta_bcv),
      plazo: plazoDePedido(cabecera),
      detalle: () => (<PedidoDeTienda
        cabecera={cabecera}
        items={items}
        codigo={codigoDeLineas(items, dePedido.get(cabecera.reserva_id))}
        abonos={abonos.filter((a) => a.reserva_id === cabecera.reserva_id)}
        cambios={cambios.filter((x) => x.reserva_id === cabecera.reserva_id)}
        armados={armados.filter((x) => x.reserva_id === cabecera.reserva_id)}
        tasa={tasa}
        esAdmin={esAdmin}
        ahora={ahora}
        alTerminar={alTerminar}
        verFotos={verFotos}
      />),
    })),
    ...ventas.map(({ cabecera, items }) => ({
      id: 'venta-' + cabecera.venta_id,
      tarea: tareaDeVenta(cabecera, abonos.filter((a) => a.venta_id === cabecera.venta_id), hoy),
      quien: cabecera.cliente_nombre || 'Sin nombre',
      tipo: cabecera.credito_vence ? 'Crédito' : 'Venta',
      saldo: Number(cabecera.falta_bcv),
      plazo: cabecera.credito_vence ?? null,
      detalle: () => (<VentaPorVerificar
        cabecera={cabecera}
        items={items}
        codigo={codigoDeLineas(items, deVenta.get(cabecera.venta_id))}
        abonos={abonos.filter((a) => a.venta_id === cabecera.venta_id)}
        cambios={cambiosVenta.filter((x) => x.venta_id === cabecera.venta_id)}
        tasa={tasa}
        esAdmin={esAdmin}
        alTerminar={alTerminar}
        verFotos={verFotos}
      />),
    })),
    ...apartados.map((a) => ({
      id: 'revendedor-' + a.id,
      tarea: 'revendedores' as const,
      quien: a.revendedor,
      tipo: a.fase === 'vencido' ? 'Vencido' : a.fase === 'vendido' ? 'Por retirar' : 'Pedido de revendedor',
      saldo: Number(a.lux_falta_bcv),
      plazo: plazoDeRevendedor(a),
      detalle: () => (<PedidoDeRevendedor
        apartado={a}
        abonos={abonos.filter((x) => x.apartado_id === a.id)}
        tasa={tasa}
        esAdmin={esAdmin}
        ahora={ahora}
        alTerminar={alTerminar}
        verFotos={verFotos}
      />),
    })),
  ];
  const grupos = TAREAS_PEDIDOS.map((t) => ({
    ...t,
    filas: filas.filter((f) => f.tarea === t.id).sort((a, b) => (a.plazo ?? '9999').localeCompare(b.plazo ?? '9999')),
  }));
  const nada = filas.length === 0;

  return (
    <div className="pagina mostrador">
      <div className="encabezado-pagina">
        <div>
          <h1>Pedidos</h1>
          <p>Comprueba pagos, cobra saldos y prepara entregas.</p>
        </div>
        <button type="button" className="boton boton--secundario" onClick={() => { setAviso(null); void cargar(); }}>Actualizar</button>
      </div>

      {error ? <Aviso tono="error" titulo="No se pudieron leer los pedidos">{error}</Aviso> : null}
      {aviso ? <Aviso tono="exito">{aviso}</Aviso> : null}
      {!error && nada ? <Vacio titulo="No hay pedidos pendientes" /> : null}

      {!nada && !error ? (
        <>
          <div className="metodos-pago bandeja-pedidos__filtros" role="group" aria-label="Acciones de pedidos">
            <button type="button" aria-pressed={filtroTarea === 'todas'} onClick={() => setFiltroTarea('todas')}>Todos · {filas.length}</button>
            {grupos.filter((g) => g.filas.length > 0).map((g) => (
              <button key={g.id} type="button" aria-pressed={filtroTarea === g.id} onClick={() => setFiltroTarea(g.id)}>{g.nombre} · {g.filas.length}</button>
            ))}
          </div>
          {grupos.filter((g) => g.filas.length > 0 && (filtroTarea === 'todas' || filtroTarea === g.id)).map((g) => (
            <section key={g.id} className="bandeja-pedidos" aria-label={g.nombre}>
              <h2 className="seccion-titulo">{g.nombre}</h2>
              <div className="pila">
                {g.filas.map((f) => (
                  <div key={f.id} className="bandeja-pedidos__fila">
                    <button type="button" className="bandeja-pedidos__resumen" aria-expanded={abierto === f.id}
                      aria-controls={f.id} onClick={() => setAbierto(abierto === f.id ? null : f.id)}>
                      <span><strong>{f.quien}</strong><small>{f.tipo}</small></span>
                      <span><strong>Saldo {formatearBcv(f.saldo)}</strong><small>{f.plazo ? 'Plazo ' + (f.plazo.length === 10 ? formatearFecha(f.plazo) : formatearFechaHora(f.plazo)) : ' '}</small></span>
                      <span className="bandeja-pedidos__accion">{abierto === f.id ? 'Cerrar detalle' : g.accion}</span>
                    </button>
                    <div id={f.id} hidden={abierto !== f.id}>
                      {abierto === f.id ? f.detalle() : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {filtroTarea !== 'todas' && !grupos.some((g) => g.id === filtroTarea && g.filas.length > 0)
            ? <Vacio titulo="Ya no quedan pedidos en esta bandeja" /> : null}
        </>
      ) : null}

      {/*
        El compartir va DESPUES de los pedidos, y plegado. Ella entra aqui a
        ver que le pidieron, no a copiar un enlace. Se abre solo cuando no hay
        nada pendiente, que es justo cuando mandar el catalogo si es lo
        siguiente que conviene hacer.
      */}
      <details className="ayuda" open={nada}>
        <summary className="ayuda__titulo">Enviar el catálogo a una clienta</summary>
        <div className="ayuda__cuerpo">
          <CompartirCatalogo />
        </div>
      </details>

      <VisorFoto {...visor.props} />
    </div>
  );
}

interface FilaBandeja {
  id: string;
  tarea: TareaPedido;
  quien: string;
  tipo: string;
  saldo: number;
  plazo: string | null;
  detalle: () => ReactNode;
}

/* ------------------------------------------------------------ piezas */

/** Lo que vale, en las tres formas en que se puede pagar. */
function TresPrecios({ bcv, tasa }: { bcv: number; tasa: Tasas | null }) {
  const bs = tasa ? precioEnBs(bcv, tasa) : null;
  return (
    <p className="pedido__total">
      {formatearBcv(bcv)}
      {bs !== null ? <> · {formatearBs(bs)}</> : null}
      {bs !== null && tasa ? <> · {formatearBinance(binanceDesdeBs(bs, tasa.tasa_venta))}</> : null}
    </p>
  );
}

/** "Faltan $6,00 BCV, hoy Bs 660,00 ($4,40 Binance)." */
function Falta({ bcv, tasa, listo }: { bcv: number; tasa: Tasas | null; listo: string }) {
  if (bcv <= 0) return <p className="abonos__falta abonos__falta--listo">{listo}</p>;
  const bs = tasa ? bsDeBcv(bcv, tasa.tasa_bcv) : null;
  return (
    <p className="abonos__falta">
      Faltan <strong>{formatearBcv(bcv)}</strong>
      {bs !== null ? <>, hoy <strong>{formatearBs(bs)}</strong></> : null}
      {bs !== null && tasa ? <> ({formatearBinance(binanceDesdeBs(bs, tasa.tasa_venta))})</> : null}.
    </p>
  );
}

/**
 * Cerrar algo que ya tiene dinero, sin entregarlo: la clienta se echó para
 * atrás, o se le pasó el plazo sin llegar al mínimo. Solo el
 * administrador, y diciendo qué pasa con el dinero: se devuelve (sale de la
 * caja como "Devolución", el día de hoy) o se queda.
 */
function CerrarConDinero({ rpc, argumentoId, id, pagadoBcv, tasa, alTerminar, texto }: {
  rpc: 'admin_cerrar_pedido' | 'admin_cerrar_apartado' | 'admin_anular_credito';
  argumentoId: 'p_reserva_id' | 'p_apartado_id' | 'p_venta_id';
  id: number;
  pagadoBcv: number;
  tasa: Tasas | null;
  alTerminar: (mensaje: string) => void;
  texto: string;
}) {
  const operar = useOperacionDeVenta();
  const [abierto, setAbierto] = useState(false);
  const [devolver, setDevolver] = useState<boolean | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>('pago_movil');
  const [monto, setMonto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enDolares = METODOS_EN_DOLARES.includes(metodo);
  const maximo = tasa ? maximoDevolucion(pagadoBcv, enDolares, tasa) : 0;
  const valor = leerCifra(monto) ?? NaN;

  if (!abierto) {
    return (
      <button type="button" className="boton boton--peligro" onClick={() => setAbierto(true)}>
        {texto}
      </button>
    );
  }

  async function cerrar() {
    if (devolver === null) return;
    setTrabajando(true);
    setError(null);
    const { error: err } = await operar(rpc, {
      [argumentoId]: id, p_devolver: devolver,
      p_metodo: devolver ? metodo : null, p_monto: devolver ? valor : null,
      p_motivo: motivo.trim() || null,
    });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(devolver
      ? 'Cerrado. La devolución quedó en la caja como salida de hoy.'
      : pagadoBcv > 0 ? 'Cerrado. Lo que pagó se queda en la caja.' : 'Cerrado.');
  }

  return (
    <div className="cerrar-con-dinero">
      <span className="panel__titulo">Pago comprobado neto · {formatearBcv(pagadoBcv)}</span>
      <div className="metodos-pago" role="group" aria-label="Qué pasa con lo que pagó" style={{ marginTop: 'var(--e-3)' }}>
        <button type="button" aria-pressed={devolver === true} disabled={maximo <= 0} onClick={() => setDevolver(true)}>Se le devuelve</button>
        <button type="button" aria-pressed={devolver === false} onClick={() => setDevolver(false)}>Se queda</button>
      </div>
      {devolver ? (
        <div className="fila" style={{ marginTop: 'var(--e-4)' }}>
          <div className="campo">
            <label htmlFor={`dev-metodo-${rpc}-${id}`}>Cómo se le devuelve</label>
            <select id={`dev-metodo-${rpc}-${id}`} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
              {METODOS_PAGO.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`dev-monto-${rpc}-${id}`}>{enDolares ? 'Cuánto · $ Binance' : 'Cuánto · Bs'}</label>
            <input id={`dev-monto-${rpc}-${id}`} inputMode="decimal" autoComplete="off" value={monto} onChange={(e) => setMonto(e.target.value)} />
            <small>Máximo {enDolares ? formatearBinance(maximo) : formatearBs(maximo)}</small>
          </div>
        </div>
      ) : null}
      <div className="campo">
        <label htmlFor={`dev-motivo-${rpc}-${id}`}>Por qué</label>
        <input id={`dev-motivo-${rpc}-${id}`} autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Se echó para atrás" />
      </div>
      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        <button
          type="button"
          className="boton boton--peligro"
          disabled={trabajando || devolver === null || (devolver && !(valor > 0 && valor <= maximo))}
          onClick={() => void cerrar()}
        >
          {trabajando ? 'Guardando' : 'Cerrar'}
        </button>
        <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={() => setAbierto(false)}>
          No cerrar
        </button>
      </div>
    </div>
  );
}

interface FilaPieza extends PiezaFoto {
  donde: string | null;
  cantidad: number;
  precio?: number | null;
}

/**
 * Las piezas de un pedido. La miniatura se toca para verla en grande (y pasar
 * a las demás del pedido): es como se asegura una de qué anillo es. `accion`
 * pone un botón al final de cada fila (Quitar, en un pedido abierto).
 */
function TablaPiezas({ items, conPrecio, verFotos, accion }: {
  items: FilaPieza[];
  conPrecio: boolean;
  verFotos: VerFotos;
  accion?: (item: FilaPieza) => ReactNode;
}) {
  return (
    <div className="tabla-envoltura">
      <table className="tabla">
        <thead>
          <tr>
            <th></th><th>Pieza</th><th>Dónde está</th><th className="num">Cantidad</th>
            {conPrecio ? <th className="num">C/u · $ BCV</th> : null}
          </tr>
        </thead>
        <tbody>
          {items.map((i, n) => (
            // Por posición: la misma pieza puede venir dos veces en un pedido.
            <tr key={`${n}-${i.modelo_id}`}>
              <td>
                <MiniaturaTocable thumb={i.foto_thumb_path} nombre={nombreConVariante(i.nombre, i.variante)} alVer={() => verFotos(items, n)} />
              </td>
              <td>
                <div className="celda-nombre">{nombreConVariante(i.nombre, i.variante)}</div>
                <div className="celda-nota">{i.sku}</div>
                {/* Debajo del nombre y no en una última columna: en el
                    teléfono la tabla se desliza y esa columna quedaba fuera. */}
                {accion ? <div className="celda-accion">{accion(i)}</div> : null}
              </td>
              <td className="util">{i.donde ?? '—'}</td>
              <td className="num">{i.cantidad}</td>
              {conPrecio ? <td className="num precio">{i.precio !== null && i.precio !== undefined ? formatearMonto(Number(i.precio)) : '—'}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Lo que pasa con el codigo de oferta cuando se quita una de sus piezas,
 * dicho ANTES de apretar. Con el precio sin oferta de cada linea se dice
 * cuanto sube el total; sin el (la vista no lo trae), se avisa lo que pasa
 * y la cifra sale al terminar, de la base.
 */
function AvisoDeCodigo({ codigo, efecto, moneda }: {
  codigo: CodigoDeCobro | null;
  efecto: { codigo: string; piezas: number; sube: number } | null;
  moneda: 'usd' | 'bs';
}) {
  if (efecto) {
    return (
      <p className="campo__pista" role="status">
        <strong>Es de un código ({efecto.codigo}).</strong>{' '}
        {efecto.piezas === 1 ? 'La otra pieza del código vuelve' : `Las otras ${efecto.piezas} piezas del código vuelven`} a
        su precio de siempre: el total sube {moneda === 'bs' ? formatearBs(efecto.sube) : formatearBcv(efecto.sube)}.
      </p>
    );
  }
  if (codigo && !codigo.roto) {
    return (
      <p className="campo__pista" role="status">
        Se cobró con el código {codigo.codigo}. Si esta pieza es de las del código, las otras piezas del código
        vuelven a su precio de siempre y el total sube; al quitarla se dice cuánto.
      </p>
    );
  }
  return null;
}

/** "El código LUX-X se rompió: las otras N piezas vuelven a su precio; el total pasa de A a B." */
function textoCodigoRoto(c: CodigoRoto): string {
  const f = c.moneda === 'bs' ? formatearBs : formatearBcv;
  return ` El código ${c.codigo} se rompió: ${c.piezas === 1 ? 'la otra pieza vuelve' : `las otras ${c.piezas} piezas vuelven`} a su precio de siempre, y el total pasa de ${f(c.total_antes)} a ${f(c.total_despues)}.`;
}

/**
 * Quitar una pieza de un pedido que no se ha entregado (`quitar_de_pedido`).
 *
 * La pieza nunca salió de la tienda: queda libre en el acto. El pedido baja
 * con su precio congelado; las demás conservan el suyo. Si lo pagado pasa
 * del total nuevo, el administrador decide: se le devuelve (sale de la caja
 * como "Devolución", hoy) o queda a su favor en el pedido. Sin dinero de
 * por medio, lo hacen las dos caras.
 */
function QuitarPieza({ pedido, lineas, codigo, item, tieneEnPedido, tasa, esAdmin, cambiar = false, alCerrar, alTerminar }: {
  pedido: LineaPedido;
  /** Cambiar por otra (#78): entra la nueva y sale esta, en una operación. */
  cambiar?: boolean;
  /** Todas las lineas del pedido, para saber que pasa con su codigo. */
  lineas: LineaPedido[];
  codigo: CodigoDeCobro | null;
  item: FilaPieza;
  /** Cuántas de esta pieza lleva el pedido, sumando sus líneas. */
  tieneEnPedido: number;
  tasa: Tasas | null;
  esAdmin: boolean;
  alCerrar: () => void;
  alTerminar: (mensaje: string) => void;
}) {
  const operar = useOperacionDeVenta();
  const [cantidad, setCantidad] = useState(1);
  const [motivo, setMotivo] = useState('');
  const [devolver, setDevolver] = useState<boolean | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>('pago_movil');
  const [monto, setMonto] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState<PiezaNueva | null>(null);

  const nombre = nombreConVariante(item.nombre, item.variante);
  const total = Number(pedido.total_usd ?? 0);
  const precio = Number(item.precio ?? 0);
  // Si la pieza es de un codigo, las otras vuelven a su precio y el total sube.
  const efecto = efectoDeRomperCodigo(
    lineas.map((l): LineaConOferta => ({
      modelo_id: l.modelo_id, cantidad: l.cantidad, precio: Number(l.precio_linea_usd ?? 0),
      precio_sin_oferta: l.precio_sin_oferta_usd ?? null, oferta_codigo: l.oferta_codigo ?? null,
    })),
    item.modelo_id,
  );
  const totalNuevo = Math.max(0, restarCifras(total, totalDeLineas([{ precio, cantidad }])) + (efecto?.sube ?? 0)
    + (cambiar && nueva ? totalDeLineas([{ precio: nueva.usd, cantidad }]) : 0));
  const verificado = Number(pedido.verificado_bcv ?? 0);
  const pagado = Number(pedido.pagado_bcv ?? 0);
  // Con pagos reportados sin revisar que pasarían del total nuevo, la base
  // dice que no: se avisa aquí, antes de apretar, y se dice qué hacer.
  const sinRevisarSobra = pagado > totalNuevo + 0.005 && pagado > verificado + 0.005;
  // Lo que sobraría de lo pagado y comprobado: la misma cuenta de la base.
  const sobra = restarCifras(verificado, totalNuevo);
  const haySobra = !sinRevisarSobra && sobra > 0.005;
  const enDolares = METODOS_EN_DOLARES.includes(metodo);
  const valor = leerCifra(monto) ?? NaN;
  const sobraEnSuMoneda = tasa ? maximoDevolucion(sobra, enDolares, tasa) : 0;
  // Al cambiar, la nueva entra antes de que salga esta: se puede cambiar hasta la única.
  const quitaTodas = !cambiar && Number(pedido.piezas_total ?? 0) - cantidad <= 0;
  const faltaNueva = cambiar && (nueva === null || nueva.libre < cantidad);
  const listo = motivo.trim() !== '' && !quitaTodas && !sinRevisarSobra && !faltaNueva
    && (!haySobra || (esAdmin && devolver !== null && (!devolver || (valor > 0 && valor <= sobraEnSuMoneda))));

  async function quitar() {
    setTrabajando(true);
    setError(null);
    const dinero = {
      p_cantidad_esperada: tieneEnPedido,
      p_motivo: motivo.trim(),
      p_devolver: haySobra ? devolver : null,
      p_metodo: haySobra && devolver ? metodo : null,
      p_monto: haySobra && devolver ? valor : null,
    };
    const { data, error: err } = cambiar && nueva
      ? await operar('cambiar_en_pedido', {
        p_reserva_id: pedido.reserva_id, p_quitar_modelo: item.modelo_id, p_quitar_cantidad: cantidad,
        p_agregar_modelo: nueva.modelo_id, p_agregar_cantidad: cantidad, ...dinero,
      })
      : await operar('quitar_de_pedido', {
        p_reserva_id: pedido.reserva_id, p_modelo_id: item.modelo_id, p_cantidad: cantidad, ...dinero,
      });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    const roto = codigoRotoDe(data);
    alTerminar((cambiar && nueva
      ? `Cambiada en el pedido: ${nombre} por ${nueva.nombre}. La que salió ya está libre para la venta.`
      : `${cantidad === 1 ? 'Quitada' : `Quitadas ${cantidad}`} del pedido: ${nombre}. Ya está libre para la venta.`)
      + (haySobra ? (devolver ? ' La devolución quedó en la caja como salida de hoy.' : ' Lo que sobraba queda a su favor en el pedido.') : '')
      + (roto ? textoCodigoRoto(roto) : ''));
  }

  return (
    <div className="panel quitar-pieza">
      <span className="panel__titulo">{cambiar ? 'Cambiar en el pedido' : 'Quitar del pedido'}: {nombre}</span>
      {cambiar ? (
        <ElegirPiezaNueva
          destino={{ tipo: 'pedido', id: pedido.reserva_id, tasaBcv: tasa?.tasa_bcv ?? null }}
          clienteId={pedido.cliente_id ?? null}
          excluir={item.modelo_id}
          elegida={nueva}
          alElegir={setNueva}
          idBase={`cp-${pedido.reserva_id}`}
        />
      ) : null}
      {cambiar && nueva && nueva.libre < cantidad ? (
        <p className="campo__error" role="alert">De la nueva quedan {nueva.libre} libres: cambia menos.</p>
      ) : null}
      <div className="fila">
        {tieneEnPedido > 1 ? (
          <div className="campo">
            <label htmlFor={`qp-cant-${pedido.reserva_id}`}>Cuántas</label>
            <select id={`qp-cant-${pedido.reserva_id}`} value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
              {Array.from({ length: tieneEnPedido }, (_, k) => k + 1).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
        ) : null}
        <div className="campo">
          <label htmlFor={`qp-motivo-${pedido.reserva_id}`}>Por qué</label>
          <input
            id={`qp-motivo-${pedido.reserva_id}`} autoComplete="off" value={motivo} maxLength={200}
            placeholder={cambiar ? 'Nos equivocamos de pieza…' : 'La devolvió, cambió de idea…'} onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
      </div>

      <p className="campo__pista">
        El pedido queda en <strong>{formatearBcv(totalNuevo)}</strong>
        {tasa ? <>, hoy {formatearBs(bsDeBcv(totalNuevo, tasa.tasa_bcv))}</> : null}.
        {Number(pedido.descuento_pct ?? 0) > 0
          ? ' Las demás piezas conservan el precio con que se apartaron, aunque el pedido quede con menos piezas.'
          : ''}
      </p>
      <AvisoDeCodigo codigo={codigo} efecto={efecto} moneda="usd" />
      {quitaTodas ? (
        <p className="campo__error" role="alert">Es la última pieza del pedido: para quitarlas todas, cancela el pedido.</p>
      ) : null}
      {sinRevisarSobra ? (
        <p className="campo__error" role="alert">
          Con esa pieza fuera, lo que reportó que pagó pasaría del total. Primero marca sus pagos por revisar
          como que llegaron o que no llegaron (aquí abajo, en Abonos), y después quita la pieza.
        </p>
      ) : null}

      {haySobra ? (
        esAdmin ? (
          <>
            <span className="panel__titulo">Sobran {formatearBcv(sobra)} de lo que pagó</span>
            <div className="metodos-pago" role="group" aria-label="Qué pasa con lo que sobra" style={{ marginTop: 'var(--e-3)' }}>
              <button type="button" aria-pressed={devolver === true} onClick={() => setDevolver(true)}>Se le devuelve</button>
              <button type="button" aria-pressed={devolver === false} onClick={() => setDevolver(false)}>Queda a su favor</button>
            </div>
            {devolver ? (
              <div className="fila" style={{ marginTop: 'var(--e-4)' }}>
                <div className="campo">
                  <label htmlFor={`qp-metodo-${pedido.reserva_id}`}>Cómo se le devuelve</label>
                  <select id={`qp-metodo-${pedido.reserva_id}`} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
                    {METODOS_PAGO.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor={`qp-monto-${pedido.reserva_id}`}>{enDolares ? 'Cuánto · $ Binance' : 'Cuánto · Bs'}</label>
                  <input id={`qp-monto-${pedido.reserva_id}`} inputMode="decimal" autoComplete="off" value={monto} onChange={(e) => setMonto(e.target.value)} />
                  {sobraEnSuMoneda > 0 ? (
                    <button type="button" className="boton boton--secundario boton--pequeno cargar-abono__todo" onClick={() => setMonto(sobraEnSuMoneda.toFixed(2))}>
                      Usar el máximo
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {devolver && valor > sobraEnSuMoneda ? (
              <p className="campo__error" role="alert">Es más de lo que sobra.</p>
            ) : null}
          </>
        ) : (
          <p className="campo__pista">
            Con esa pieza fuera, lo pagado pasa del total en {formatearBcv(sobra)}. Lo hace el administrador,
            que decide si se le devuelve.
          </p>
        )
      ) : null}

      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        <button type="button" className={cambiar ? 'boton' : 'boton boton--peligro'} disabled={trabajando || !listo} onClick={() => void quitar()}>
          {trabajando ? 'Guardando' : cambiar ? 'Cambiar en el pedido' : 'Quitar del pedido'}
        </button>
        <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={alCerrar}>
          {cambiar ? 'No cambiar' : 'No quitar'}
        </button>
      </div>
    </div>
  );
}

/**
 * Qué dije va en qué cadena o pulsera: lo eligió la clienta en el catálogo
 * con "Agrégale un dije". Para armarlo sin adivinar con dos cadenas y dos
 * dijes. No cambia ningún precio: eso ya lo decidió el pedido.
 */
function ArmadosDelPedido({ armados }: { armados: ArmadoPedido[] }) {
  if (armados.length === 0) return null;
  return (
    <div className="panel" style={{ marginTop: 'var(--e-4)' }}>
      <span className="panel__titulo">Para armar</span>
      <ul className="cambios-pedido">
        {armados.map((a, i) => (
          <li key={`${a.dije_id}-${a.base_id}-${i}`}>
            {a.cantidad > 1 ? `${a.cantidad} × ` : ''}{a.dije_nombre} va en {a.base_nombre}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Se quitó", "Se quitaron 2", "Se agregó", "Se agregaron 2" (#78: también se agregan). */
function textoDelCambio(antes: number, despues: number): string {
  const n = Math.abs(antes - despues);
  if (despues > antes) return n === 1 ? 'Se agregó' : `Se agregaron ${n}`;
  return n === 1 ? 'Se quitó' : `Se quitaron ${n}`;
}

/** Lo que se le ha quitado o agregado a un pedido: qué, quién, cuándo, por qué y qué pasó con el dinero. */
function CambiosDelPedido({ cambios }: { cambios: PedidoCambio[] }) {
  if (cambios.length === 0) return null;
  return (
    <div className="panel" style={{ marginTop: 'var(--e-4)' }}>
      <span className="panel__titulo">Cambios del pedido</span>
      <ul className="cambios-pedido">
        {cambios.map((x) => (
          <li key={x.id}>
            {textoDelCambio(x.antes, x.despues)} {nombreConVariante(x.nombre, x.variante)}
            {' '}· {formatearBcv(Number(x.total_antes))} → {formatearBcv(Number(x.total_despues))}
            {x.dinero === 'devuelto' ? ` · se le devolvieron ${formatearBs(Number(x.devuelto_bs))}` : ''}
            {x.dinero === 'a_favor' ? ' · lo que sobraba quedó a su favor' : ''}
            <span className="campo__pista">
              {formatearFechaHora(x.cambiado_en)} · {x.quien ?? '—'}{x.motivo ? ` · "${x.motivo}"` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Quitar una pieza de una venta POR VERIFICAR (`quitar_de_venta`).
 *
 * Todavía no se comprobó el pago: la venta es lo que se espera cobrar. La
 * pieza vuelve a su ubicación y el total baja con su precio congelado; las
 * demás conservan el suyo. Lo hacen las dos caras, como anular. Si es por
 * partes y lo ya pagado pasa del total nuevo, el administrador decide si se
 * le devuelve (sale de la caja como "Devolución", hoy) o se queda.
 */
function QuitarDeVenta({ venta, lineas, codigo, item, tieneEnVenta, piezasEnVenta, tasa, esAdmin, cambiar = false, alCerrar, alTerminar }: {
  venta: LineaPorVerificar;
  /** Cambiar por otra (#78): entra la nueva (a la tasa de la venta) y sale esta. */
  cambiar?: boolean;
  /** Todas las lineas de la venta, para saber que pasa con su codigo. */
  lineas: LineaPorVerificar[];
  codigo: CodigoDeCobro | null;
  item: LineaPorVerificar;
  /** Cuántas de esta pieza lleva la venta, sumando sus líneas. */
  tieneEnVenta: number;
  piezasEnVenta: number;
  tasa: Tasas | null;
  esAdmin: boolean;
  alCerrar: () => void;
  alTerminar: (mensaje: string) => void;
}) {
  const operar = useOperacionDeVenta();
  const [cantidad, setCantidad] = useState(1);
  const [motivo, setMotivo] = useState('');
  const [devolver, setDevolver] = useState<boolean | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>(venta.metodo);
  const [monto, setMonto] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState<PiezaNueva | null>(null);

  const nombre = nombreConVariante(item.nombre, item.variante);
  const totalBs = Number(venta.total_bs ?? 0);
  const efecto = efectoDeRomperCodigo(
    lineas.map((l): LineaConOferta => ({
      modelo_id: l.modelo_id, cantidad: l.cantidad, precio: Number(l.precio_unitario_bs),
      precio_sin_oferta: l.precio_sin_oferta_bs ?? null, oferta_codigo: l.oferta_codigo ?? null,
    })),
    item.modelo_id,
  );
  const totalNuevoBs = Math.max(0, restarCifras(totalBs, totalDeLineas([{ precio: Number(item.precio_unitario_bs), cantidad }])) + (efecto?.sube ?? 0)
    + (cambiar && nueva ? totalDeLineas([{ precio: nueva.bs, cantidad }]) : 0));
  // La tasa BCV de la venta, de sus propios totales: la deuda se mide con
  // la de ese día, como la mide la base.
  const tasaVenta = Number(venta.tasa_bcv_usada);
  const totalNuevoBcv = bcvDesdeBs(totalNuevoBs, tasaVenta) ?? 0;
  const pagado = Number(venta.pagado_neto_bcv);
  const verificado = Number(venta.verificado_neto_bcv);
  // La misma cuenta que la base: con pagos sin revisar que sobrarían, primero se revisan.
  const sinRevisarSobra = pagado > totalNuevoBcv + 0.005 && pagado > verificado + 0.005;
  const sobra = restarCifras(verificado, totalNuevoBcv);
  const haySobra = !sinRevisarSobra && sobra > 0.005;
  const enDolares = METODOS_EN_DOLARES.includes(metodo);
  const valor = leerCifra(monto) ?? NaN;
  const sobraEnSuMoneda = tasa ? maximoDevolucion(sobra, enDolares, tasa) : 0;
  const quitaTodas = !cambiar && piezasEnVenta - cantidad <= 0;
  const faltaNueva = cambiar && (nueva === null || nueva.libre < cantidad);
  const listo = motivo.trim() !== '' && !quitaTodas && !sinRevisarSobra && !faltaNueva
    && (!haySobra || (esAdmin && devolver !== null && (!devolver || (valor > 0 && valor <= sobraEnSuMoneda))));

  async function quitar() {
    setTrabajando(true);
    setError(null);
    const dinero = {
      p_cantidad_esperada: tieneEnVenta,
      p_motivo: motivo.trim(),
      p_devolver: haySobra ? devolver : null,
      p_metodo: haySobra && devolver ? metodo : null,
      p_monto: haySobra && devolver ? valor : null,
    };
    const { data, error: err } = cambiar && nueva
      ? await operar('cambiar_en_venta', {
        p_venta_id: venta.venta_id, p_quitar_modelo: item.modelo_id, p_quitar_cantidad: cantidad,
        p_agregar_modelo: nueva.modelo_id, p_ubicacion_id: nueva.ubicacion_id, p_agregar_cantidad: cantidad, ...dinero,
      })
      : await operar('quitar_de_venta', {
        p_venta_id: venta.venta_id, p_modelo_id: item.modelo_id, p_cantidad: cantidad, ...dinero,
      });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    const roto = codigoRotoDe(data);
    // La venta queda en lo que dice la base.
    const queda = roto ? roto.total_despues : Number((data as { total_bs?: number } | null)?.total_bs ?? totalNuevoBs);
    alTerminar((cambiar && nueva
      ? `Cambiada en la venta ${venta.venta_id}: ${nombre} por ${nueva.nombre}. La que salió volvió a su ubicación y la venta queda en ${formatearBs(queda)}.`
      : `${cantidad === 1 ? 'Quitada' : `Quitadas ${cantidad}`} de la venta ${venta.venta_id}: ${nombre}. Volvió a su ubicación y la venta queda en ${formatearBs(queda)}.`)
      + (haySobra ? (devolver ? ' La devolución quedó en la caja como salida de hoy.' : ' Lo que sobraba se queda.') : '')
      + (roto ? textoCodigoRoto(roto) : ''));
  }

  return (
    <div className="panel quitar-pieza">
      <span className="panel__titulo">{cambiar ? 'Cambiar en la venta' : 'Quitar de la venta'}: {nombre}</span>
      {cambiar ? (
        <ElegirPiezaNueva
          destino={{ tipo: 'venta', id: venta.venta_id, tasaBcv: tasaVenta }}
          clienteId={venta.cliente_id ?? null}
          excluir={item.modelo_id}
          elegida={nueva}
          alElegir={setNueva}
          idBase={`cv-${venta.venta_id}`}
        />
      ) : null}
      {cambiar && nueva && nueva.libre < cantidad ? (
        <p className="campo__error" role="alert">De la nueva quedan {nueva.libre} libres ahí: cambia menos.</p>
      ) : null}
      <div className="fila">
        {tieneEnVenta > 1 ? (
          <div className="campo">
            <label htmlFor={`qv-cant-${venta.venta_id}`}>Cuántas</label>
            <select id={`qv-cant-${venta.venta_id}`} value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
              {Array.from({ length: tieneEnVenta }, (_, k) => k + 1).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
        ) : null}
        <div className="campo">
          <label htmlFor={`qv-motivo-${venta.venta_id}`}>Por qué</label>
          <input
            id={`qv-motivo-${venta.venta_id}`} autoComplete="off" value={motivo} maxLength={200}
            placeholder={cambiar ? 'Nos equivocamos de pieza…' : 'La devolvió, no le quedó…'} onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
      </div>

      <p className="campo__pista">
        La venta queda en <strong>{formatearBs(totalNuevoBs)}</strong>
        {tasaVenta ? <> ({formatearBcv(totalNuevoBcv)})</> : null}
        {venta.pago_parcial ? '.' : ': es lo que tienes que ver en el banco para verificarla.'}
        {' '}La pieza vuelve a {item.ubicacion ?? 'su ubicación'}. Las demás conservan el precio con que se cobraron.
      </p>
      <AvisoDeCodigo codigo={codigo} efecto={efecto} moneda="bs" />
      {quitaTodas ? (
        <p className="campo__error" role="alert">Es la última pieza de la venta: para quitarlas todas, anula la venta.</p>
      ) : null}
      {sinRevisarSobra ? (
        <p className="campo__error" role="alert">
          Con esa pieza fuera, lo pagado pasaría del total. Primero marca los pagos por revisar como que
          llegaron o que no llegaron, y después quita la pieza.
        </p>
      ) : null}

      {haySobra ? (
        esAdmin ? (
          <>
            <span className="panel__titulo">Sobran {formatearBcv(sobra)} de lo que pagó</span>
            <div className="metodos-pago" role="group" aria-label="Qué pasa con lo que sobra" style={{ marginTop: 'var(--e-3)' }}>
              <button type="button" aria-pressed={devolver === true} onClick={() => setDevolver(true)}>Se le devuelve</button>
              <button type="button" aria-pressed={devolver === false} onClick={() => setDevolver(false)}>Se queda</button>
            </div>
            {devolver ? (
              <div className="fila" style={{ marginTop: 'var(--e-4)' }}>
                <div className="campo">
                  <label htmlFor={`qv-metodo-${venta.venta_id}`}>Cómo se le devuelve</label>
                  <select id={`qv-metodo-${venta.venta_id}`} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
                    {METODOS_PAGO.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor={`qv-monto-${venta.venta_id}`}>{enDolares ? 'Cuánto · $ Binance' : 'Cuánto · Bs'}</label>
                  <input id={`qv-monto-${venta.venta_id}`} inputMode="decimal" autoComplete="off" value={monto} onChange={(e) => setMonto(e.target.value)} />
                  {sobraEnSuMoneda > 0 ? (
                    <button type="button" className="boton boton--secundario boton--pequeno cargar-abono__todo" onClick={() => setMonto(String(sobraEnSuMoneda).replace('.', ','))}>
                      Usar el máximo
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {devolver && valor > sobraEnSuMoneda ? (
              <p className="campo__error" role="alert">Es más de lo que sobra.</p>
            ) : null}
          </>
        ) : (
          <p className="campo__pista">
            Con esa pieza fuera, lo pagado pasa del total en {formatearBcv(sobra)}. Lo hace el administrador,
            que decide si se le devuelve.
          </p>
        )
      ) : null}

      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        <button type="button" className={cambiar ? 'boton' : 'boton boton--peligro'} disabled={trabajando || !listo} onClick={() => void quitar()}>
          {trabajando ? 'Guardando' : cambiar ? 'Cambiar en la venta' : 'Quitar de la venta'}
        </button>
        <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={alCerrar}>
          {cambiar ? 'No cambiar' : 'No quitar'}
        </button>
      </div>
    </div>
  );
}

/** Lo que se le ha quitado a una venta por verificar: qué, quién, cuándo, por qué y qué pasó con el dinero. */
function CambiosDeLaVenta({ cambios }: { cambios: VentaCambio[] }) {
  if (cambios.length === 0) return null;
  return (
    <div className="panel" style={{ marginTop: 'var(--e-4)' }}>
      <span className="panel__titulo">Cambios de la venta</span>
      <ul className="cambios-pedido">
        {cambios.map((x) => (
          <li key={x.id}>
            {textoDelCambio(x.antes, x.despues)} {nombreConVariante(x.nombre, x.variante)}
            {' '}· {formatearBs(Number(x.total_antes_bs))} → {formatearBs(Number(x.total_despues_bs))}
            {x.dinero === 'devuelto' ? ` · se le devolvieron ${formatearBs(Number(x.devuelto_bs))}` : ''}
            {x.dinero === 'se_queda' ? ' · lo que sobraba se quedó' : ''}
            <span className="campo__pista">
              {formatearFechaHora(x.cambiado_en)} · {x.quien ?? '—'}{x.motivo ? ` · "${x.motivo}"` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------ pedido de la tienda */

/**
 * Un pedido del catálogo o un apartado del mostrador.
 *
 * Los de antes del apartado (sin precio congelado) se cierran como antes:
 * se cobran completos al entregar. Los demás se pagan por abonos, cada uno
 * con su referencia; se entregan cuando todo el dinero está verificado.
 */
function PedidoDeTienda({ cabecera: c, items, codigo, abonos, cambios, armados, tasa, esAdmin, ahora, alTerminar, verFotos }: {
  cabecera: LineaPedido;
  items: LineaPedido[];
  codigo: CodigoDeCobro | null;
  abonos: AbonoDetalle[];
  cambios: PedidoCambio[];
  armados: ArmadoPedido[];
  tasa: Tasas | null;
  esAdmin: boolean;
  ahora: number;
  alTerminar: (mensaje: string) => void;
  verFotos: VerFotos;
}) {
  const operar = useOperacionDeVenta();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La pieza que se está quitando (o cambiando) del pedido, si hay una.
  const [quitando, setQuitando] = useState<FilaPieza | null>(null);
  const [cambiando, setCambiando] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const nombre = [c.cliente_nombre, c.cliente_apellido].filter(Boolean).join(' ') || 'Sin nombre';
  const total = Number(c.total_usd ?? 0);
  const falta = Number(c.falta_bcv ?? 0);
  const pagado = Number(c.pagado_bcv ?? 0);
  const verificado = Number(c.verificado_bcv ?? 0);
  const faltaVerificar = Math.max(0, total - verificado);
  const conDinero = abonos.some((a) => !a.anulado_en);
  const abierto = ['esperando_pago', 'reportado', 'apartado', 'pagado'].includes(c.fase);

  async function entregar() {
    setTrabajando(true);
    setError(null);
    const { data, error: err } = await operar('entregar_pedido', { p_reserva_id: c.reserva_id });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(`Entregado: venta ${data as number}, a nombre de ${nombre}.`);
  }

  async function cancelar() {
    if (!window.confirm('¿Cancelar este pedido? Sus piezas vuelven a estar disponibles.')) return;
    setTrabajando(true);
    setError(null);
    const { error: err } = await supabase.rpc('cancelar_pedido', { p_reserva_id: c.reserva_id });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar('Pedido cancelado: sus piezas volvieron a la venta.');
  }

  async function archivar() {
    setTrabajando(true);
    setError(null);
    const { error: err } = await supabase.rpc('cerrar_pedido_vencido', { p_reserva_id: c.reserva_id });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar('Archivado. Lo abonado se queda, como dice la regla del apartado.');
  }

  const etiqueta = (() => {
    void ahora;
    switch (c.fase) {
      case 'pagado': return <span className="etiqueta etiqueta--exito">Pagado, por entregar</span>;
      case 'apartado': return <span className="etiqueta etiqueta--alerta">Apartado · {tiempoRestante(c.vence_apartado_en, ahora) ?? 'vence hoy'}</span>;
      case 'reportado': return <span className="etiqueta etiqueta--alerta">Pago reportado</span>;
      case 'vencido': return <span className="etiqueta etiqueta--error">Venció</span>;
      default: {
        const restante = cuentaRegresiva(c.expira_en);
        return restante
          ? <span className="etiqueta etiqueta--alerta">Esperando el pago · {restante}</span>
          : <span className="etiqueta etiqueta--error">Por vencer</span>;
      }
    }
  })();

  const mensaje = `Hola ${c.cliente_nombre ?? ''}. Este es tu pedido en Lux by Emory: ahí ves lo que has pagado y reportas lo que falta. ${enlaceReserva(c.token)}`;

  return (
    <div className="tarjeta">
      <div className="encabezado-pagina" style={{ marginBottom: 'var(--e-4)' }}>
        <div>
          <h2>{nombre}</h2>
          {/* Pidió con su cédula y ya estaba en el maestro: su histórico, su
              garantía y sus meses de servicio están a un toque. */}
          {c.cliente_id ? (
            <Link className="etiqueta etiqueta--exito" to={`/clientes/${c.cliente_id}`}>Ya es clienta · ver su ficha</Link>
          ) : null}
          <p>
            {/* La referencia es la que la clienta manda por WhatsApp al
                apartar ("LX-3F9A2C"): con ella se encuentra su pedido aquí. */}
            {c.origen === 'tienda' ? `Apartado en el mostrador${c.creado_por ? ` por ${c.creado_por}` : ''}` : `Del catálogo · ${referenciaPedido(c.token)}`} ·
            {' '}{c.cliente_telefono ?? 'sin teléfono'}
            {c.cliente_cedula ? ` · C.I. ${c.cliente_cedula}` : ''} ·
            {' '}{formatearFecha(c.creado_en)} ·
            {' '}{c.piezas_total} {c.piezas_total === 1 ? 'pieza' : 'piezas'}
          </p>
          {codigo ? <p className="codigo-nota"><strong>{textoDeCodigo(codigo)}</strong></p> : null}
          <TresPrecios bcv={total} tasa={tasa} />
        </div>
        {etiqueta}
      </div>

      {c.fase === 'vencido' ? (
        <Aviso tono="error" titulo="Se le pasó el plazo">
          {c.vence_apartado_en
            ? `El apartado venció el ${formatearFechaHora(c.vence_apartado_en)}. Sus piezas ya están libres: devuélvelas a su sitio. Lo abonado se queda, como dice la regla del apartado.`
            : 'Venció antes de llegar al mínimo para apartar, con pagos reportados. Sus piezas ya están libres. El administrador decide qué pasa con lo que pagó.'}
        </Aviso>
      ) : null}

      <div className="rejilla rejilla--2" style={{ marginBottom: 'var(--e-4)' }}>
        <div className="panel">
          <span className="panel__titulo">Entrega</span>
          {c.entrega === 'envio' ? (
            <>
              <div className="dato__valor" style={{ textTransform: 'uppercase' }}>{c.envio_empresa ?? 'Envio'}</div>
              <div className="campo__pista">{c.envio_agencia}{c.envio_direccion ? ` · ${c.envio_direccion}` : ''}</div>
              <div className="campo__pista">Cobro a destino: el envío lo paga ella al retirar.</div>
            </>
          ) : (
            <>
              <div className="dato__valor">Retira en tienda</div>
              <div className="campo__pista">Pídele la cédula al entregar.</div>
            </>
          )}
        </div>

        <div className="panel">
          <span className="panel__titulo">Pago</span>
          {c.con_precio ? (
            <>
              <div className="dato__valor">Pagó {formatearBcv(pagado)} de {formatearBcv(total)}</div>
              {c.fase === 'esperando_pago' && c.minimo_bcv !== null ? (
                <div className="campo__pista">Para apartar paga al menos {formatearBcv(Number(c.minimo_bcv))}.</div>
              ) : null}
              {c.fase === 'apartado' && c.vence_apartado_en ? (
                <div className="campo__pista">Tiene hasta el {formatearFechaHora(c.vence_apartado_en)} para pagar lo demás.</div>
              ) : null}
              {pagado > verificado ? (
                <div className="campo__pista">{formatearBcv(pagado - verificado)} todavía sin comprobar en el banco.</div>
              ) : null}
              {/* Un pedido de antes, con el pago reportado sin monto: lo
                  que reportó se enseña, y se carga como abono al
                  comprobarlo (el formulario de abajo ya lo trae). */}
              {c.pago_reportado_en && !conDinero && c.pago_referencia ? (
                <div className="campo__pista">
                  Reportó un pago sin monto: {textoMetodo(c.pago_metodo)}, ref. {c.pago_referencia}
                  {c.pago_fecha ? ` del ${formatearFecha(c.pago_fecha)}` : ''}. Cuando lo veas en el banco, cárgalo abajo.
                </div>
              ) : null}
            </>
          ) : !c.pago_reportado_en ? (
            <>
              <div className="dato__valor">Sin reportar</div>
              <div className="campo__pista">Todavía no ha cargado el pago. No despaches aún.</div>
            </>
          ) : c.pago_metodo === 'efectivo_bs' || c.pago_metodo === 'efectivo_usd' ? (
            <>
              <div className="dato__valor">Efectivo al retirar</div>
              <div className="campo__pista">Cobra al entregar.</div>
            </>
          ) : (
            <>
              <div className="dato__valor">Ref. {c.pago_referencia}</div>
              <div className="campo__pista">{textoMetodo(c.pago_metodo)}{c.pago_fecha ? ` del ${formatearFecha(c.pago_fecha)}` : ''}</div>
              <div className="campo__pista">Pago: C.I. {c.pago_cedula ?? '—'} · {c.pago_telefono ?? '—'}</div>
              {/* Si quien pagó no es quien pidió, se avisa: es lo primero que
                  confunde al comprobar en el banco. */}
              {c.pago_cedula && c.cliente_cedula && soloDigitos(c.pago_cedula) !== soloDigitos(c.cliente_cedula)
                ? <div className="campo__pista"><strong>Pagó un tercero.</strong></div>
                : null}
            </>
          )}
        </div>
      </div>

      <TablaPiezas
        conPrecio={c.con_precio}
        verFotos={verFotos}
        items={items.map((i) => ({
          modelo_id: i.modelo_id, foto_thumb_path: i.foto_thumb_path, nombre: i.nombre, variante: i.variante,
          sku: i.sku + (i.variantes_nota ? ` · ${i.variantes_nota}` : ''), donde: i.ubicacion, cantidad: i.cantidad,
          precio: i.precio_linea_usd,
        }))}
        // Cambiar y quitar: solo de un pedido abierto con precio por pieza.
        // Quitar, si el pedido tiene más de una (la última se cancela);
        // cambiar, siempre: la nueva entra antes de que salga esta (#78).
        accion={c.con_precio && abierto ? (fila) => (
          <>
            <button
              type="button"
              className="boton boton--secundario boton--pequeno"
              disabled={trabajando}
              onClick={() => { setAgregando(false); setCambiando(true); setQuitando(fila); }}
              aria-label={`Cambiar en el pedido ${nombreConVariante(fila.nombre, fila.variante)}`}
            >
              Cambiar
            </button>
            {Number(c.piezas_total ?? 0) > 1 ? (
              <button
                type="button"
                className="boton boton--secundario boton--pequeno"
                disabled={trabajando}
                onClick={() => { setAgregando(false); setCambiando(false); setQuitando(fila); }}
                aria-label={`Quitar del pedido ${nombreConVariante(fila.nombre, fila.variante)}`}
              >
                Quitar
              </button>
            ) : null}
          </>
        ) : undefined}
      />

      {c.con_precio && abierto && !quitando && !agregando ? (
        <div className="acciones acciones--sueltas">
          <button type="button" className="boton boton--secundario boton--pequeno" disabled={trabajando} onClick={() => setAgregando(true)}>
            Agregar una pieza
          </button>
        </div>
      ) : null}

      {agregando ? (
        <AgregarPieza
          destino={{ tipo: 'pedido', id: c.reserva_id, tasaBcv: tasa?.tasa_bcv ?? null }}
          clienteId={c.cliente_id ?? null}
          totalAntes={total}
          alCerrar={() => setAgregando(false)}
          alTerminar={(m) => { setAgregando(false); alTerminar(m); }}
        />
      ) : null}

      {quitando ? (
        <QuitarPieza
          key={`${quitando.modelo_id}-${cambiando ? 'c' : 'q'}`}
          cambiar={cambiando}
          pedido={c}
          lineas={items}
          codigo={codigo}
          item={quitando}
          tieneEnPedido={items.filter((i) => i.modelo_id === quitando.modelo_id).reduce((n, i) => n + i.cantidad, 0)}
          tasa={tasa}
          esAdmin={esAdmin}
          alCerrar={() => setQuitando(null)}
          alTerminar={(m) => { setQuitando(null); alTerminar(m); }}
        />
      ) : null}

      <ArmadosDelPedido armados={armados} />

      <CambiosDelPedido cambios={cambios} />

      {c.con_precio && abonos.length > 0 ? (
        <div className="panel" style={{ marginTop: 'var(--e-4)' }}>
          <span className="panel__titulo">Abonos</span>
          <ListaAbonos abonos={abonos} abierto={abierto} esAdmin={esAdmin} alCambiar={alTerminar} />
          {abierto ? <Falta bcv={falta} tasa={tasa} listo={faltaVerificar > 0 ? 'Pagado completo. Falta comprobar en el banco lo que dice "Por verificar".' : 'Pagado completo y comprobado.'} /> : null}
        </div>
      ) : null}

      {/* ---------------- lo que se puede hacer */}

      {!c.con_precio && abierto ? (
        <CerrarPedidoDeAntes cabecera={c} alTerminar={alTerminar} />
      ) : null}

      {c.con_precio && abierto && falta > 0 && tasa ? (
        <CargarAbono
          id={c.reserva_id}
          falta={falta}
          tasa={tasa}
          titulo={pagado > 0 ? 'Cargar otro abono' : 'Cargar el pago'}
          preguntarSiLlego
          inicial={!conDinero && c.pago_reportado_en ? { metodo: c.pago_metodo, referencia: c.pago_referencia } : undefined}
          registrar={async (metodo, monto, referencia, verificadoYa) => {
            const { data, error: err } = await operar('abonar_pedido', {
              p_reserva_id: c.reserva_id, p_metodo: metodo, p_monto: monto,
              p_referencia: referencia, p_verificado: verificadoYa,
            });
            if (err) throw new Error(mensajeDeError(err));
            return Number(data ?? 0);
          }}
          alGuardar={(resta) => alTerminar(resta > 0
            ? `Abono cargado a ${nombre}. Faltan ${formatearBcv(resta)}, hoy ${formatearBs(bsDeBcv(resta, tasa.tasa_bcv))}.`
            : `Abono cargado: el pedido de ${nombre} quedó pagado completo.`)}
        />
      ) : null}

      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        {c.con_precio && abierto ? (
          <button
            type="button"
            className="boton boton--confirmar"
            disabled={trabajando || falta > 0 || faltaVerificar > 0.005}
            onClick={() => void entregar()}
          >
            {trabajando ? 'Guardando' : 'Entregar'}
          </button>
        ) : null}
        <DescargarNotaEntrega tipo="pedido" id={c.reserva_id} />
        {c.cliente_telefono && abierto ? (
          <a className="boton boton--secundario" href={enlaceWhatsApp(c.cliente_telefono, mensaje)} target="_blank" rel="noreferrer">
            Mandarle su enlace
          </a>
        ) : null}
        {c.con_precio && abierto && !conDinero ? (
          <button type="button" className="boton boton--peligro" disabled={trabajando} onClick={() => void cancelar()}>
            Cancelar pedido
          </button>
        ) : null}
        {c.fase === 'vencido' && c.vence_apartado_en ? (
          <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={() => void archivar()}>
            Archivar
          </button>
        ) : null}
        {esAdmin && conDinero && (abierto || c.fase === 'vencido') ? (
          <CerrarConDinero
            rpc="admin_cerrar_pedido" argumentoId="p_reserva_id" id={c.reserva_id}
            pagadoBcv={Number(c.verificado_bcv ?? 0)} tasa={tasa} alTerminar={alTerminar}
            texto={c.fase === 'vencido' ? 'Cerrar y decidir el dinero' : 'Cancelar con dinero'}
          />
        ) : null}
      </div>
      {c.con_precio && abierto && falta <= 0 && faltaVerificar > 0.005 ? (
        <p className="campo__pista">Para entregar, marca "Llegó" en cada pago que ya viste en el banco.</p>
      ) : c.con_precio && abierto && falta > 0 ? (
        <p className="campo__pista">Se entrega cuando esté pagado completo. Si trae lo que falta, cárgalo arriba y entrega.</p>
      ) : null}
      {c.con_precio && abierto && conDinero && !esAdmin ? (
        <p className="campo__pista">Ya tiene pagos: si hay que cancelarlo, lo cierra el administrador.</p>
      ) : null}
    </div>
  );
}

/**
 * Un pedido del catálogo de antes del apartado (sus piezas no tienen el
 * precio congelado): se cobra completo al entregar, al precio de hoy, o se
 * cancela. Como siempre.
 */
function CerrarPedidoDeAntes({ cabecera, alTerminar }: {
  cabecera: LineaPedido;
  alTerminar: (mensaje: string) => void;
}) {
  const operar = useOperacionDeVenta();
  const [metodo, setMetodo] = useState<MetodoPago | ''>(cabecera.pago_metodo ?? '');
  const [referencia, setReferencia] = useState(cabecera.pago_referencia ?? '');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = cabecera.reserva_id;

  async function cobrar() {
    if (!metodo) return;
    setTrabajando(true);
    setError(null);
    const { data, error: err } = await operar('cobrar_pedido', {
      p_reserva_id: id, p_metodo: metodo, p_pago_referencia: referencia.trim() || null,
    });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(`Pedido cobrado: venta ${data as number}. Entrégalo y listo.`);
  }

  async function cancelar() {
    if (!window.confirm('¿Cancelar este pedido? Sus piezas vuelven a estar disponibles en el catálogo.')) return;
    setTrabajando(true);
    setError(null);
    const { error: err } = await supabase.rpc('cancelar_pedido', { p_reserva_id: id });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar('Pedido cancelado: sus piezas volvieron al catálogo.');
  }

  return (
    <div className="cerrar-pedido">
      <span className="panel__titulo">Cerrar el pedido</span>
      <div className="fila">
        <div className="campo">
          <label htmlFor={`cp-metodo-${id}`}>Cómo pagó</label>
          <select id={`cp-metodo-${id}`} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago | '')}>
            <option value="">Elige la forma de pago</option>
            {METODOS_PAGO.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor={`cp-ref-${id}`}>Referencia</label>
          <input id={`cp-ref-${id}`} value={referencia} onChange={(e) => setReferencia(e.target.value)} autoComplete="off" />
        </div>
      </div>
      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        <button type="button" className="boton boton--confirmar" disabled={!metodo || trabajando} onClick={() => void cobrar()}>
          {trabajando ? 'Guardando' : 'Cobrar y entregar'}
        </button>
        <button type="button" className="boton boton--peligro" disabled={trabajando} onClick={() => void cancelar()}>
          Cancelar pedido
        </button>
      </div>
      <p className="campo__pista">
        Es un pedido de antes del apartado: se cobra completo, al precio de hoy, y se registra la venta con
        estas piezas, a nombre de quien la cobra.
      </p>
    </div>
  );
}

/* ------------------------------------------------ venta por verificar */

/**
 * Una venta que se cobró sin comprobar el pago. Dice quién la vendió, cómo
 * pagó y con qué referencia: lo necesario para buscarla en el banco.
 *
 * Las que se cobraron por partes antes del apartado llevan sus abonos, y
 * siguen recibiendo los que falten. Mientras falte algo no se verifica.
 */
function VentaPorVerificar({ cabecera, items, codigo, abonos, cambios, tasa, esAdmin, alTerminar, verFotos }: {
  cabecera: LineaPorVerificar;
  items: LineaPorVerificar[];
  codigo: CodigoDeCobro | null;
  abonos: AbonoDetalle[];
  cambios: VentaCambio[];
  tasa: Tasas | null;
  esAdmin: boolean;
  alTerminar: (mensaje: string) => void;
  verFotos: VerFotos;
}) {
  const operar = useOperacionDeVenta();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La pieza que se está quitando de la venta, si hay una.
  const [quitando, setQuitando] = useState<LineaPorVerificar | null>(null);
  const [cambiando, setCambiando] = useState(false);
  const [agregando, setAgregando] = useState(false);
  // Una venta cobrada completa que en realidad se paga por partes: el
  // formulario se abre con un botón, porque casi todas sí se pagaron enteras.
  const [abonando, setAbonando] = useState(false);
  const piezas = items.reduce((n, i) => n + i.cantidad, 0);
  // Lo sumado fuera del catalogo: va en el total, y se ensena como un
  // renglon mas para que las piezas cuadren con el.
  const extraBs = Number(cabecera.extra_bs ?? 0);
  const falta = Number(cabecera.falta_bcv ?? 0);
  const total = Number(cabecera.total_bcv ?? 0);
  const recibidoNeto = Number(cabecera.pagado_neto_bcv);
  const comprobadoNeto = Number(cabecera.verificado_neto_bcv);
  // #75: con un pago que ya llegó, la venta no se anula a secas (su dinero
  // saldría de la caja de su día). La anula el administrador diciendo si
  // se devuelve o se queda; la vendedora se lo avisa.
  const conAbonos = abonos.some((a) => !a.anulado_en);
  const conPagoQueLlego = abonos.some((a) => !a.anulado_en && a.verificado_en);
  // Quitar es para cuando se lleva menos de lo que se cobró. La última
  // pieza no se quita: eso es anular la venta, que ya tiene su botón.
  // A crédito (#71): la clienta se llevó las piezas. Desde el #78 la
  // vendedora también la corrige ("por si nos equivocamos"); anularla
  // entera sigue siendo del administrador.
  const aCredito = Boolean(cabecera.credito_vence);
  const vencida = aCredito && Number(cabecera.falta_comprobada_bcv) > 0 && (cabecera.credito_vence ?? '') < fechaVenezuelaMas(0);
  const sePuedeQuitar = piezas > 1;
  const tasaDeLaVenta = Number(cabecera.tasa_bcv_usada);

  async function verificar() {
    setTrabajando(true);
    setError(null);
    const { error: err } = await operar('verificar_venta', { p_venta_id: cabecera.venta_id });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(`Venta ${cabecera.venta_id} verificada.`);
  }

  async function anular() {
    // Si ya abonó algo, se dice: las piezas vuelven, pero ese dinero está en
    // la cuenta de la tienda y hay que devolverlo o acordarlo con ella.
    const aviso = aCredito
      ? 'Es a crédito: las piezas vuelven a su ubicación. Hazlo solo si la clienta las trajo todas. ¿Anular?'
      : recibidoNeto > 0
      ? `Ya abonó ${formatearBcv(recibidoNeto)}. Si la anulas, las piezas vuelven a su ubicación y ese dinero hay que devolvérselo o acordarlo con ella. ¿Anular?`
      : '¿El pago no llegó? La venta se anula y las piezas vuelven a su ubicación.';
    if (!window.confirm(aviso)) return;
    setTrabajando(true);
    setError(null);
    const { error: err } = await operar('anular_venta_por_verificar', { p_venta_id: cabecera.venta_id, p_motivo: null });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(`Venta ${cabecera.venta_id} anulada: las piezas volvieron a su ubicación.`);
  }

  return (
    <div className="tarjeta">
      <div className="encabezado-pagina" style={{ marginBottom: 'var(--e-4)' }}>
        <div>
          <h2>{cabecera.cliente_nombre || 'Sin nombre'}</h2>
          {cabecera.cliente_id ? (
            <Link className="etiqueta etiqueta--exito" to={`/clientes/${cabecera.cliente_id}`}>Ver su ficha</Link>
          ) : null}
          <p>
            Vendió <strong>{cabecera.vendedora ?? 'alguien sin perfil'}</strong> · {formatearFechaHora(cabecera.fecha)} ·
            {' '}{piezas} {piezas === 1 ? 'pieza' : 'piezas'}
            {extraBs > 0 ? ' y algo fuera del catálogo' : ''}
          </p>
          {codigo ? <p className="codigo-nota"><strong>{textoDeCodigo(codigo)}</strong></p> : null}
          <p className="pedido__total">
            {formatearBs(cabecera.total_bs)} · {formatearBcv(cabecera.total_bcv)} · {formatearBinance(cabecera.total_binance)}
          </p>
        </div>
        <span className={vencida ? 'etiqueta etiqueta--error' : 'etiqueta etiqueta--alerta'}>
          {aCredito
            ? (vencida
              ? `Vencido desde el ${formatearFecha(cabecera.credito_vence)}`
              : `A crédito · vence el ${formatearFecha(cabecera.credito_vence)}`)
            : cabecera.pago_parcial ? 'Pago por partes' : 'Por verificar'}
        </span>
      </div>

      {cabecera.pago_parcial ? (
        <div className="panel" style={{ marginBottom: 'var(--e-4)' }}>
          <span className="panel__titulo">Abonos</span>
          <p>Pago comprobado neto {formatearBcv(comprobadoNeto)}.</p>
          <ListaAbonos abonos={abonos} abierto esAdmin={esAdmin} alCambiar={alTerminar} />
          <Falta bcv={falta} tasa={tasa} listo="Pagada completa. Falta comprobarla en el banco y verificarla." />
          <div className="campo__pista">
            {[cabecera.cliente_cedula ? `C.I. ${cabecera.cliente_cedula}` : null, cabecera.cliente_telefono].filter(Boolean).join(' · ')}
          </div>
        </div>
      ) : (
        <div className="panel" style={{ marginBottom: 'var(--e-4)' }}>
          <span className="panel__titulo">Cómo pagó</span>
          <div className="dato__valor">{textoMetodo(cabecera.metodo)}</div>
          <div className="campo__pista">
            {cabecera.pago_referencia ? `Ref. ${cabecera.pago_referencia}` : 'Sin referencia anotada'}
            {cabecera.cliente_cedula ? ` · C.I. ${cabecera.cliente_cedula}` : ''}
            {cabecera.cliente_telefono ? ` · ${cabecera.cliente_telefono}` : ''}
          </div>
        </div>
      )}

      <div className="tabla-envoltura">
        <table className="tabla">
          <thead>
            <tr>
              <th></th><th>Pieza</th><th>Salió de</th><th className="num">Cantidad</th><th className="num">C/u · Bs</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i, n) => {
              return (
                <tr key={`${n}-${i.modelo_id}-${i.ubicacion ?? ''}`}>
                  <td>
                    <MiniaturaTocable thumb={i.foto_thumb_path} nombre={nombreConVariante(i.nombre, i.variante)} alVer={() => verFotos(items, n)} />
                  </td>
                  <td>
                    <div className="celda-nombre">{nombreConVariante(i.nombre, i.variante)}</div>
                    <div className="celda-nota">{i.sku}</div>
                    <div className="celda-accion">
                      <button
                        type="button"
                        className="boton boton--secundario boton--pequeno"
                        disabled={trabajando}
                        aria-label={`Cambiar en la venta ${nombreConVariante(i.nombre, i.variante)}`}
                        onClick={() => { setAgregando(false); setCambiando(true); setQuitando(i); }}
                      >
                        Cambiar
                      </button>
                      {sePuedeQuitar ? (
                        <button
                          type="button"
                          className="boton boton--secundario boton--pequeno"
                          disabled={trabajando}
                          aria-label={`Quitar de la venta ${nombreConVariante(i.nombre, i.variante)}`}
                          onClick={() => { setAgregando(false); setCambiando(false); setQuitando(i); }}
                        >
                          Quitar
                        </button>
                      ) : null}
                    </div>
                  </td>
                  <td className="util">{i.ubicacion ?? '—'}</td>
                  <td className="num">{i.cantidad}</td>
                  <td className="num">{formatearBs(i.precio_unitario_bs)}</td>
                </tr>
              );
            })}
            {extraBs > 0 ? (
              <tr>
                <td><span className="miniatura" /></td>
                <td>
                  <div className="celda-nombre">{cabecera.extra_nota || 'Sin decir qué'}</div>
                  <div className="celda-nota">Fuera del catálogo</div>
                </td>
                <td className="util">—</td>
                <td className="num">—</td>
                <td className="num">{formatearBs(extraBs)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!quitando && !agregando ? (
        <div className="acciones acciones--sueltas">
          <button type="button" className="boton boton--secundario boton--pequeno" disabled={trabajando} onClick={() => setAgregando(true)}>
            Agregar una pieza
          </button>
        </div>
      ) : null}

      {agregando ? (
        <AgregarPieza
          destino={{ tipo: 'venta', id: cabecera.venta_id, tasaBcv: tasaDeLaVenta }}
          clienteId={cabecera.cliente_id ?? null}
          totalAntes={Number(cabecera.total_bs ?? 0)}
          alCerrar={() => setAgregando(false)}
          alTerminar={(m) => { setAgregando(false); alTerminar(m); }}
        />
      ) : null}

      {quitando ? (
        <QuitarDeVenta
          key={`${quitando.modelo_id}-${cambiando ? 'c' : 'q'}`}
          cambiar={cambiando}
          venta={cabecera}
          lineas={items}
          codigo={codigo}
          item={quitando}
          tieneEnVenta={items.filter((i) => i.modelo_id === quitando.modelo_id).reduce((n, i) => n + i.cantidad, 0)}
          piezasEnVenta={piezas}
          tasa={tasa}
          esAdmin={esAdmin}
          alCerrar={() => setQuitando(null)}
          alTerminar={(m) => { setQuitando(null); alTerminar(m); }}
        />
      ) : null}

      <CambiosDeLaVenta cambios={cambios} />

      {cabecera.pago_parcial && falta > 0 && tasa ? (
        <CargarAbono
          id={cabecera.venta_id}
          falta={falta}
          tasa={tasa}
          registrar={async (metodo, monto, referencia) => {
            const { data, error: err } = await operar('registrar_abono', {
              p_venta_id: cabecera.venta_id, p_metodo: metodo, p_monto: monto, p_referencia: referencia,
            });
            if (err) throw new Error(mensajeDeError(err));
            return Number(data ?? 0);
          }}
          alGuardar={(resta) => alTerminar(resta > 0
            ? `Abono cargado en la venta ${cabecera.venta_id}. Faltan ${formatearBcv(resta)}, hoy ${formatearBs(bsDeBcv(resta, tasa.tasa_bcv))}.`
            : `Abono cargado: la venta ${cabecera.venta_id} quedó pagada completa. Falta verificarla.`)}
        />
      ) : null}

      {/* Se cobró completa, pero pagó (o va pagando) por partes. El primer
          abono la vuelve una venta por partes (`abonar_venta`): la caja
          deja de contar el total y cuenta lo que de verdad llegó. */}
      {!cabecera.pago_parcial && abonando && tasa ? (
        <>
          <p className="campo__pista" style={{ marginTop: 'var(--e-4)' }}>
            Carga lo que pagó de verdad. Desde el primer abono la venta queda por partes: dice cuánto falta y se
            verifica cuando no falte nada.
          </p>
          <CargarAbono
            id={-cabecera.venta_id}
            falta={total}
            tasa={tasa}
            titulo="Cargar lo que pagó"
            preguntarSiLlego
            inicial={{ metodo: cabecera.metodo, referencia: cabecera.pago_referencia }}
            registrar={async (metodo, monto, referencia, verificadoYa) => {
              const { data, error: err } = await operar('abonar_venta', {
                p_venta_id: cabecera.venta_id, p_metodo: metodo, p_monto: monto,
                p_referencia: referencia, p_verificado: verificadoYa,
              });
              if (err) throw new Error(mensajeDeError(err));
              return Number(data ?? 0);
            }}
            alGuardar={(resta) => alTerminar(resta > 0
              ? `Abono cargado: la venta ${cabecera.venta_id} queda por partes. Faltan ${formatearBcv(resta)}, hoy ${formatearBs(bsDeBcv(resta, tasa.tasa_bcv))}.`
              : `Abono cargado: la venta ${cabecera.venta_id} quedó pagada completa. Falta verificarla.`)}
          />
        </>
      ) : null}

      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        <button type="button" className="boton boton--confirmar" disabled={trabajando || falta > 0} onClick={() => void verificar()}>
          {trabajando ? 'Guardando' : 'Pago verificado'}
        </button>
        <DescargarNotaEntrega tipo="venta" id={cabecera.venta_id} />
        {!cabecera.pago_parcial && tasa ? (
          <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={() => setAbonando((a) => !a)}>
            {abonando ? 'No cargar pago' : 'Cargar un pago'}
          </button>
        ) : null}
        {/* A crédito, la clienta ya tiene las piezas: anular las daría por
            vueltas a la vitrina. Solo el administrador, cuando las trae. */}
        {!aCredito && !conPagoQueLlego ? (
          <button type="button" className="boton boton--peligro" disabled={trabajando} onClick={() => void anular()}>
            No llegó el pago: anular
          </button>
        ) : !aCredito && !esAdmin ? null
        : !aCredito ? (
          <CerrarConDinero
            rpc="admin_anular_credito" argumentoId="p_venta_id" id={cabecera.venta_id}
            pagadoBcv={comprobadoNeto} tasa={tasa} alTerminar={alTerminar}
            texto="Anular con sus pagos"
          />
        ) : esAdmin && conAbonos ? (
          /* Con pagos: se dice qué pasa con el dinero, como al cancelar un
             pedido con dinero. Sus pagos siguen en la caja el día que
             llegaron; si se le devuelve, sale hoy como "Devolución". */
          <CerrarConDinero
            rpc="admin_anular_credito" argumentoId="p_venta_id" id={cabecera.venta_id}
            pagadoBcv={comprobadoNeto} tasa={tasa} alTerminar={alTerminar}
            texto="Las devolvió todas: anular"
          />
        ) : esAdmin ? (
          <button type="button" className="boton boton--peligro" disabled={trabajando} onClick={() => void anular()}>
            Las devolvió todas: anular
          </button>
        ) : null}
      </div>
      {aCredito && !esAdmin ? (
        <p className="campo__pista">
          Es a crédito: la clienta ya tiene las piezas. Si devuelve alguna, avísale al administrador.
        </p>
      ) : !aCredito && conPagoQueLlego && !esAdmin ? (
        <p className="campo__pista">
          Ya llegó un pago de esta venta: si hay que anularla, avísale al administrador.
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------ pedido de revendedor */

/**
 * El pedido de un revendedor, desde que él confirma el pago de su clienta.
 *
 *   por pagar a Lux  tiene su día para pagarle; lo que reporta llega como
 *                    "Por verificar" y aquí se comprueba en el banco
 *   en revisión      reportó todo: se aprueba si llegó
 *   vendido          aprobado: la venta está registrada a nombre de su
 *                    clienta y las piezas salieron del inventario; falta
 *                    que se las lleve
 *
 * Lo que su clienta le paga a él no aparece aquí: son dos deudas separadas.
 */
function PedidoDeRevendedor({ apartado: a, abonos, tasa, esAdmin, ahora, alTerminar, verFotos }: {
  apartado: ApartadoEnTienda;
  abonos: AbonoDetalle[];
  tasa: Tasas | null;
  esAdmin: boolean;
  ahora: number;
  alTerminar: (mensaje: string) => void;
  verFotos: VerFotos;
}) {
  const operar = useOperacionDeVenta();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que él paga en la tienda se carga con un botón, como en las ventas
  // por verificar: casi siempre paga desde su panel.
  const [abonando, setAbonando] = useState(false);
  const total = Number(a.total_usd);
  const falta = Number(a.lux_falta_bcv ?? 0);
  const pagado = Number(a.lux_pagado_bcv ?? 0);
  const conDinero = abonos.some((x) => !x.anulado_en);
  const porCobrar = a.fase === 'por_pagar_lux' || a.fase === 'en_revision';
  // Recibe pagos mientras se le cobra; vencido, solo el administrador (un
  // pago tardío que completa lo vuelve a poner en revisión para aprobarlo).
  const recibePagos = falta > 0 && (porCobrar || (a.fase === 'vencido' && esAdmin));

  async function hacer(rpc: 'aprobar_apartado' | 'marcar_entregado', mensaje: (dato: unknown) => string) {
    setTrabajando(true);
    setError(null);
    const { data, error: err } = await (rpc === 'aprobar_apartado'
      ? operar(rpc, { p_apartado_id: a.id })
      : supabase.rpc(rpc, { p_apartado_id: a.id }));
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(mensaje(data));
  }

  function aprobar() {
    const aviso = a.por_revisar > 0
      ? `Aprobar es decir que los ${a.por_revisar} pago(s) "Por verificar" llegaron a la cuenta. Se registra la venta a nombre de ${a.clienta} y las piezas salen del inventario. ¿Aprobar?`
      : `Se registra la venta a nombre de ${a.clienta} y las piezas salen del inventario. ¿Aprobar?`;
    if (!window.confirm(aviso)) return;
    void hacer('aprobar_apartado', (v) => `Aprobado: venta ${v as number}. Guarda sus piezas aparte hasta que ${a.revendedor} se las lleve.`);
  }

  function soltar() {
    if (!window.confirm(`¿Soltar el pedido de ${a.revendedor}? Sus piezas vuelven a estar libres en la tienda.`)) return;
    void (async () => {
      setTrabajando(true);
      setError(null);
      const { error: err } = await supabase.rpc('admin_cancelar_apartado', { p_apartado_id: a.id, p_motivo: null });
      setTrabajando(false);
      if (err) { setError(mensajeDeError(err)); return; }
      alTerminar('Pedido soltado: las piezas volvieron a la tienda.');
    })();
  }

  const etiqueta = (() => {
    switch (a.fase) {
      case 'por_pagar_lux': return <span className="etiqueta etiqueta--alerta">Por pagar · {tiempoRestante(a.plazo_lux_en, ahora) ?? 'vence ya'}</span>;
      case 'en_revision': return <span className="etiqueta etiqueta--alerta">Pagó todo · por aprobar</span>;
      case 'vendido': return <span className="etiqueta etiqueta--exito">Aprobado · por entregar</span>;
      case 'vencido': return <span className="etiqueta etiqueta--error">Se le pasó el día</span>;
      default: return null;
    }
  })();

  return (
    <div className="tarjeta">
      <div className="encabezado-pagina" style={{ marginBottom: 'var(--e-4)' }}>
        <div>
          <h2>{a.revendedor}</h2>
          <p>
            Para <strong>{a.clienta}</strong>
            {a.clienta_cedula ? ` · C.I. ${a.clienta_cedula}` : ''}
            {a.clienta_telefono ? ` · ${a.clienta_telefono}` : ''}
            {a.confirmado_en ? ` · confirmado el ${formatearFechaHora(a.confirmado_en)}` : ''} ·
            {' '}{a.piezas} {a.piezas === 1 ? 'pieza' : 'piezas'}
          </p>
          {a.ya_es_clienta ? <span className="etiqueta etiqueta--exito">Ya es clienta de la tienda</span> : null}
          <TresPrecios bcv={total} tasa={tasa} />
        </div>
        {etiqueta}
      </div>

      {a.fase === 'vencido' ? (
        <Aviso tono="error" titulo="Se le pasó el día para pagarle a Lux">
          Sus piezas ya están libres. Pagó {formatearBcv(pagado)} de {formatearBcv(total)}: el administrador
          decide si se le devuelve o se aprueba igual, si ya está completo.
        </Aviso>
      ) : null}

      <TablaPiezas
        conPrecio
        verFotos={verFotos}
        items={a.items.map((i) => ({
          modelo_id: i.modelo_id, foto_thumb_path: i.foto_thumb_path, nombre: i.nombre, variante: i.variante,
          sku: i.sku, donde: a.fase === 'vendido' ? 'Guardada para él' : i.donde, cantidad: i.cantidad, precio: i.precio_usd,
        }))}
      />

      {abonos.length > 0 ? (
        <div className="panel" style={{ marginTop: 'var(--e-4)' }}>
          <span className="panel__titulo">Lo que le ha pagado a Lux</span>
          <ListaAbonos abonos={abonos} abierto={porCobrar} esAdmin={esAdmin} alCambiar={alTerminar} />
          {porCobrar ? <Falta bcv={falta} tasa={tasa} listo="Pagó todo. Compruébalo en el banco y apruébalo." /> : null}
        </div>
      ) : porCobrar ? (
        <p className="campo__pista" style={{ marginTop: 'var(--e-4)' }}>
          Todavía no ha reportado su pago. Tiene hasta el {formatearFechaHora(a.plazo_lux_en)}.
        </p>
      ) : null}

      {recibePagos && abonando && tasa ? (
        <CargarAbono
          id={-a.id}
          falta={falta}
          tasa={tasa}
          titulo={`Cargar lo que pagó ${a.revendedor}`}
          preguntarSiLlego
          registrar={async (metodo, monto, referencia, verificadoYa) => {
            const { data, error: err } = await operar('abonar_apartado', {
              p_apartado_id: a.id, p_metodo: metodo, p_monto: monto, p_referencia: referencia, p_verificado: verificadoYa,
            });
            if (err) throw new Error(mensajeDeError(err));
            return Number(data ?? 0);
          }}
          alGuardar={(resta) => alTerminar(resta > 0
            ? `Pago cargado. A ${a.revendedor} le faltan ${formatearBcv(resta)}.`
            : `Pago cargado: ${a.revendedor} pagó todo. Falta aprobarlo.`)}
        />
      ) : null}

      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        {(porCobrar || (a.fase === 'vencido' && esAdmin)) ? (
          <button type="button" className="boton boton--confirmar" disabled={trabajando || falta > 0} onClick={aprobar}>
            {trabajando ? 'Guardando' : 'Aprobar'}
          </button>
        ) : null}
        <DescargarNotaEntrega tipo="revendedor" id={a.id} />
        {recibePagos && tasa ? (
          <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={() => setAbonando((x) => !x)}>
            {abonando ? 'No cargar pago' : 'Cargar un pago'}
          </button>
        ) : null}
        {a.fase === 'vendido' ? (
          <button
            type="button"
            className="boton boton--confirmar"
            disabled={trabajando}
            onClick={() => void hacer('marcar_entregado', () => `Entregado a ${a.revendedor}.`)}
          >
            {trabajando ? 'Guardando' : 'Se lo llevó'}
          </button>
        ) : null}
        {esAdmin && !conDinero && porCobrar ? (
          <button type="button" className="boton boton--peligro" disabled={trabajando} onClick={soltar}>
            Soltar pedido
          </button>
        ) : null}
        {esAdmin && conDinero && (porCobrar || a.fase === 'vencido') ? (
          <CerrarConDinero
            rpc="admin_cerrar_apartado" argumentoId="p_apartado_id" id={a.id}
            pagadoBcv={Number(a.lux_verificado_bcv ?? 0)} tasa={tasa} alTerminar={alTerminar}
            texto="Cerrar sin aprobar"
          />
        ) : null}
      </div>
      {porCobrar ? (
        <p className="campo__pista">
          Aprobar es decir que llegó todo: se registra la venta a su precio, a nombre de su clienta, y las
          piezas salen del inventario. Guárdalas aparte hasta que se las lleve.
        </p>
      ) : null}
    </div>
  );
}
