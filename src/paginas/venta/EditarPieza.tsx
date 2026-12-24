import { useOperacionDeVenta } from '../../hooks/useOperacionDeVenta';
import { useEffect, useMemo, useState } from 'react';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { formatearBcv, formatearBs, precioParaAgregar } from '../../lib/dinero';
import { nombreConVariante } from '../../lib/familias';
import { useUbicaciones } from '../../hooks/useCatalogos';

/**
 * Editar un pedido o una venta por verificar (a crédito o no), "por si nos
 * equivocamos" (#78). Las piezas que ya estaban conservan su precio
 * congelado; la que entra va a su etiqueta de HOY en $ BCV, con el
 * descuento fijo de la clienta, nunca bajo su piso, y en una venta en
 * bolívares a la tasa DE ESA VENTA. La pantalla lo enseña con la misma
 * cuenta (`precioParaAgregar`); la base lo calcula igual y manda.
 *
 * Aquí viven el buscador de la pieza que entra (lo usa también "Cambiar",
 * dentro del panel de Quitar) y el panel de "Agregar una pieza".
 */

export interface PiezaNueva {
  modelo_id: number;
  /** En una venta, de dónde sale. En un pedido, null: el pedido no dice de dónde. */
  ubicacion_id: number | null;
  nombre: string;
  libre: number;
  usd: number;
  bs: number;
}

interface FilaLibre {
  ubicacion_id: number;
  modelo_id: number;
  sku: string;
  nombre: string;
  variante: string | null;
  precio_usd: number | null;
  piso_tramo_usd: number | null;
  cantidad: number;
}

export type Destino =
  | { tipo: 'pedido'; id: number; tasaBcv: number | null }
  | { tipo: 'venta'; id: number; tasaBcv: number | null };

/** El descuento fijo de la clienta del pedido o la venta, o 0. */
function useDescuentoDe(clienteId: number | null): number {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    setPct(0);
    if (clienteId === null) return;
    let vigente = true;
    void (async () => {
      const { data } = await supabase.from('v_clientes').select('descuento_pct').eq('id', clienteId).maybeSingle();
      if (vigente) setPct(Number((data as { descuento_pct: number | null } | null)?.descuento_pct ?? 0));
    })();
    return () => { vigente = false; };
  }, [clienteId]);
  return pct;
}

/**
 * Busca lo LIBRE para meter: en un pedido, una fila por pieza sumando
 * ubicaciones (la entrega la toma de donde haya); en una venta, una por
 * ubicación, porque la pieza sale de un sitio.
 */
export function ElegirPiezaNueva({ destino, clienteId, excluir, elegida, alElegir, idBase }: {
  destino: Destino;
  clienteId: number | null;
  /** La pieza que se está quitando: no se ofrece. */
  excluir?: number;
  elegida: PiezaNueva | null;
  alElegir: (p: PiezaNueva | null) => void;
  idBase: string;
}) {
  const [texto, setTexto] = useState('');
  const [filas, setFilas] = useState<FilaLibre[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ubicaciones } = useUbicaciones();
  const descuento = useDescuentoDe(clienteId);

  useEffect(() => {
    const t = texto.trim().replace(/[%,()"\\:]/g, ' ');
    if (t.length < 2) { setFilas([]); return; }
    let vigente = true;
    const espera = setTimeout(() => void (async () => {
      setBuscando(true);
      const { data, error: err } = await supabase
        .from('v_venta_ubicacion')
        .select('ubicacion_id, modelo_id, sku, nombre, variante, precio_usd, piso_tramo_usd, cantidad')
        .gt('cantidad', 0)
        .or(`nombre.ilike.%${t}%,sku.ilike.%${t}%,variante.ilike.%${t}%`)
        .order('nombre')
        .limit(80);
      if (!vigente) return;
      setBuscando(false);
      if (err) { setError(mensajeDeError(err)); return; }
      setError(null);
      setFilas((data as FilaLibre[] | null) ?? []);
    })(), 300);
    return () => { vigente = false; clearTimeout(espera); };
  }, [texto]);

  const opciones = useMemo<PiezaNueva[]>(() => {
    const tasa = destino.tasaBcv ?? 0;
    const conPrecio = filas.filter((f) => f.precio_usd !== null && f.modelo_id !== excluir);
    const pieza = (f: FilaLibre, libre: number, ubicacion: number | null): PiezaNueva => {
      const p = precioParaAgregar(Number(f.precio_usd), f.piso_tramo_usd, descuento, tasa);
      const donde = ubicacion === null ? '' : ` · ${ubicaciones.find((u) => u.id === ubicacion)?.nombre ?? 'otra ubicación'}`;
      return { modelo_id: f.modelo_id, ubicacion_id: ubicacion, nombre: nombreConVariante(f.nombre, f.variante) + donde, libre, usd: p.usd, bs: p.bs };
    };
    if (destino.tipo === 'venta') return conPrecio.slice(0, 12).map((f) => pieza(f, f.cantidad, f.ubicacion_id));
    const porModelo = new Map<number, { fila: FilaLibre; libre: number }>();
    for (const f of conPrecio) {
      const ya = porModelo.get(f.modelo_id);
      if (ya) ya.libre += f.cantidad;
      else porModelo.set(f.modelo_id, { fila: f, libre: f.cantidad });
    }
    return [...porModelo.values()].slice(0, 12).map((x) => pieza(x.fila, x.libre, null));
  }, [filas, destino.tipo, destino.tasaBcv, excluir, descuento, ubicaciones]);

  if (elegida) {
    return (
      <div className="pieza-nueva pieza-nueva--elegida">
        <div>
          <div className="celda-nombre">{elegida.nombre}</div>
          <div className="campo__pista">
            Entra a {formatearBcv(elegida.usd)}
            {destino.tasaBcv ? <> · {formatearBs(elegida.bs)}{destino.tipo === 'venta' ? ' a la tasa de la venta' : ' hoy'}</> : null}
            {descuento > 0 ? ` · con su ${descuento} % de descuento` : ''}
          </div>
        </div>
        <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => alElegir(null)}>
          Elegir otra
        </button>
      </div>
    );
  }

  return (
    <div className="pieza-nueva">
      <div className="campo">
        <label htmlFor={`${idBase}-buscar`}>La pieza que entra</label>
        <input
          id={`${idBase}-buscar`} autoComplete="off" value={texto} maxLength={60}
          placeholder="Busca por nombre o código" onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      {buscando ? <p className="campo__pista">Buscando</p> : null}
      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      {opciones.length > 0 ? (
        <ul className="pieza-nueva__lista">
          {opciones.map((o) => (
            <li key={`${o.modelo_id}-${o.ubicacion_id ?? ''}`}>
              <button type="button" className="pieza-nueva__opcion" onClick={() => alElegir(o)}>
                <span className="celda-nombre">{o.nombre}</span>
                <span className="campo__pista">{o.libre === 1 ? 'Queda 1 libre' : `Quedan ${o.libre} libres`}</span>
                <span className="pieza-nueva__precio">{formatearBcv(o.usd)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : texto.trim().length >= 2 && !buscando && !error ? (
        <p className="campo__pista">No hay nada libre con ese nombre.</p>
      ) : null}
    </div>
  );
}

/** "Agregar una pieza" a un pedido o a una venta por verificar. */
export function AgregarPieza({ destino, clienteId, totalAntes, alCerrar, alTerminar }: {
  destino: Destino;
  clienteId: number | null;
  /** El total de ahora: en $ BCV en un pedido, en Bs en una venta. */
  totalAntes: number;
  alCerrar: () => void;
  alTerminar: (mensaje: string) => void;
}) {
  const operar = useOperacionDeVenta();
  const [nueva, setNueva] = useState<PiezaNueva | null>(null);
  const [cantidad, setCantidad] = useState(1);
  const [motivo, setMotivo] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idBase = `ag-${destino.tipo}-${destino.id}`;
  const enPedido = destino.tipo === 'pedido';
  const cuantas = nueva ? Math.min(nueva.libre, 10) : 1;
  const totalNuevo = nueva ? totalAntes + (enPedido ? nueva.usd : nueva.bs) * cantidad : totalAntes;
  const listo = nueva !== null && motivo.trim() !== '' && cantidad >= 1 && cantidad <= nueva.libre;

  async function agregar() {
    if (!nueva) return;
    setTrabajando(true);
    setError(null);
    const { error: err } = enPedido
      ? await operar('agregar_a_pedido', {
        p_reserva_id: destino.id, p_modelo_id: nueva.modelo_id, p_cantidad: cantidad, p_motivo: motivo.trim(),
      })
      : await operar('agregar_a_venta', {
        p_venta_id: destino.id, p_modelo_id: nueva.modelo_id, p_ubicacion_id: nueva.ubicacion_id,
        p_cantidad: cantidad, p_motivo: motivo.trim(),
      });
    setTrabajando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    alTerminar(`${cantidad === 1 ? 'Agregada' : `Agregadas ${cantidad}`} ${enPedido ? 'al pedido' : `a la venta ${destino.id}`}: ${nueva.nombre}.`);
  }

  return (
    <div className="panel quitar-pieza">
      <span className="panel__titulo">{enPedido ? 'Agregar una pieza al pedido' : 'Agregar una pieza a la venta'}</span>
      <ElegirPiezaNueva destino={destino} clienteId={clienteId} elegida={nueva} alElegir={(p) => { setNueva(p); setCantidad(1); }} idBase={idBase} />
      {nueva ? (
        <div className="fila">
          {cuantas > 1 ? (
            <div className="campo">
              <label htmlFor={`${idBase}-cant`}>Cuántas</label>
              <select id={`${idBase}-cant`} value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
                {Array.from({ length: cuantas }, (_, k) => k + 1).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
          ) : null}
          <div className="campo">
            <label htmlFor={`${idBase}-motivo`}>Por qué</label>
            <input
              id={`${idBase}-motivo`} autoComplete="off" value={motivo} maxLength={200}
              placeholder="Se nos olvidó cargarla, la quiso también…" onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
        </div>
      ) : null}
      {nueva ? (
        <p className="campo__pista">
          {enPedido ? 'El pedido' : 'La venta'} pasa de {enPedido ? formatearBcv(totalAntes) : formatearBs(totalAntes)} a{' '}
          <strong>{enPedido ? formatearBcv(totalNuevo) : formatearBs(totalNuevo)}</strong>. Las demás piezas conservan su precio.
        </p>
      ) : null}
      {error ? <p className="campo__error" role="alert">{error}</p> : null}
      <div className="acciones">
        <button type="button" className="boton" disabled={trabajando || !listo} onClick={() => void agregar()}>
          {trabajando ? 'Guardando' : enPedido ? 'Agregar al pedido' : 'Agregar a la venta'}
        </button>
        <button type="button" className="boton boton--secundario" disabled={trabajando} onClick={alCerrar}>
          No agregar
        </button>
      </div>
    </div>
  );
}
