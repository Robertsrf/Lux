import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Aviso, Campo, Cargando, Vacio } from '../../../componentes/Piezas';
import { formatearBcv, formatearBinance, formatearBs, formatearFecha, leerCifra } from '../../../lib/dinero';
import { mensajeDeError, supabase } from '../../../lib/supabase';

type MonedaCuenta = 'bs' | 'binance';
interface Cuenta {
  id: number; nombre: string; moneda: MonedaCuenta;
  fecha_corte: string | null; saldo_corte: number | null; referencia: string | null;
  neto: number; saldo_segun_registro: number | null; diferencia_corte: number | null;
}
interface Movimiento {
  origen: 'venta' | 'abono' | 'anotado'; id: number; fecha: string; signo: number;
  moneda: MonedaCuenta; importe: number | null; detalle: string;
  cuenta_id: number | null; capital_concepto: string | null; capital_elegible: boolean;
}
interface Partida {
  lote_id: number | null; inversion_id: number | null;
  concepto: 'mercancia' | 'exhibidores' | 'mobiliario';
  nombre: string; moneda: 'bcv' | 'binance'; total: number; pagado: number; por_aplicar: number;
}
interface Datos { cuentas: Cuenta[]; movimientos: Movimiento[]; partidas: Partida[] }

const MONEDA = { bs: 'Bs', binance: '$ Binance' };
const CONCEPTO = { mercancia: 'Mercancía', exhibidores: 'Exhibidores', mobiliario: 'Mobiliario' };
const formato = { bs: formatearBs, binance: formatearBinance, bcv: formatearBcv };
const claveMovimiento = (m: Movimiento) => m.origen + '-' + m.id;
const clavePartida = (p: Partida) => [p.concepto, p.lote_id ?? p.inversion_id].join('-');

export function Conciliacion({ desde, hasta, alCambiar }: {
  desde: string | null; hasta: string; alCambiar: () => void;
}) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const [cuenta, setCuenta] = useState('');
  const [movimiento, setMovimiento] = useState('');
  const [pago, setPago] = useState('');
  const [tipoCorreccion, setTipoCorreccion] = useState("cuenta");
  const [corregir, setCorregir] = useState("");
  const [partida, setPartida] = useState('');

  useEffect(() => {
    let vigente = true;
    setDatos(null);
    setError(null);
    void (async () => {
      const r = await supabase.rpc('admin_conciliacion_tesoreria', { p_desde: desde, p_hasta: hasta });
      if (!vigente) return;
      if (r.error) setError(mensajeDeError(r.error));
      else setDatos(r.data as Datos);
    })();
    return () => { vigente = false; };
  }, [desde, hasta, vuelta]);

  async function ejecutar(funcion: string, args: Record<string, unknown>, mensaje: string) {
    if (guardando) return;
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const { error: fallo } = await supabase.rpc(funcion, args);
      if (fallo) throw fallo;
      setAviso(mensaje);
      setVuelta((n) => n + 1);
      alCambiar();
    } catch (fallo) {
      setError(mensajeDeError(fallo));
    } finally {
      setGuardando(false);
    }
  }

  function abrir(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void ejecutar('admin_abrir_cuenta_tesoreria', { p_nombre: f.get('nombre'), p_moneda: f.get('moneda') }, 'Cuenta registrada.');
  }

  function cortar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const texto = String(f.get('saldo') ?? '').trim();
    const negativo = texto.startsWith('-');
    const saldo = leerCifra(negativo ? texto.slice(1) : texto, { cero: true });
    if (saldo === null) { setError('Escribe el saldo del extracto o de la gaveta.'); return; }
    void ejecutar('admin_anotar_corte_tesoreria', {
      p_cuenta_id: Number(f.get('cuenta')), p_fecha: f.get('fecha'), p_saldo: negativo ? -saldo : saldo,
      p_referencia: f.get('referencia'),
    }, 'Corte verificado registrado.');
  }

  function asignar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const m = datos?.movimientos.find((fila) => claveMovimiento(fila) === movimiento);
    if (!m || !cuenta) return;
    void ejecutar('admin_asignar_movimiento_tesoreria', { p_cuenta_id: Number(cuenta), p_origen: m.origen, p_id: m.id }, 'Movimiento asignado.');
  }

  function aplicarPago(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const p = datos?.partidas.find((fila) => clavePartida(fila) === partida);
    const f = new FormData(e.currentTarget);
    const importe = leerCifra(String(f.get('importe') ?? ''));
    if (!p || !pago) return;
    if (importe === null || importe > Number(p.por_aplicar)) {
      setError('Revisa el importe que el comprobante aplica a la partida.'); return;
    }
    void ejecutar('admin_aplicar_pago_capital', {
      p_caja_id: Number(pago), p_lote_id: p.lote_id, p_inversion_id: p.inversion_id,
      p_concepto: p.concepto, p_importe: importe, p_referencia: f.get('referencia'),
    }, 'Pago de capital aplicado.');
  }

  function corregirVinculo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const m = datos?.movimientos.find((fila) => claveMovimiento(fila) === corregir);
    if (!m) return;
    const f = new FormData(e.currentTarget);
    void ejecutar('admin_desvincular_tesoreria', {
      p_tipo: tipoCorreccion, p_origen: m.origen, p_id: m.id, p_motivo: f.get('motivo'),
    }, 'Vínculo corregido.');
  }

  const elegida = datos?.cuentas.find((c) => String(c.id) === cuenta);
  const destino = datos?.partidas.find((p) => clavePartida(p) === partida);
  const pendientes = (datos?.movimientos ?? []).filter((m) => m.cuenta_id === null);
  const salidas = (datos?.movimientos ?? []).filter((m) => m.capital_elegible && m.capital_concepto === null);
  const vinculados = (datos?.movimientos ?? []).filter((m) =>
    tipoCorreccion === 'cuenta' ? m.cuenta_id !== null : m.capital_concepto !== null);
  const opcionesCuentas = datos?.cuentas.map((c) => (
    <option key={c.id} value={c.id}>{c.nombre} · {MONEDA[c.moneda]}</option>
  ));
  const etiquetaMovimiento = (m: Movimiento) =>
    [formatearFecha(m.fecha), m.detalle, formato[m.moneda](m.signo * Number(m.importe))].join(' · ');

  return (
    <section className="cuentas__parte pila" aria-label="Conciliación">
      {error ? <Aviso tono="error">{error}</Aviso> : null}
      {aviso ? <Aviso tono="exito">{aviso}</Aviso> : null}
      {!datos && !error ? <Cargando texto="Buscando cuentas y comprobantes" /> : null}
      {datos ? (
        <>
          <div className="tarjeta">
            <h2>Cuentas y cortes verificados</h2>
            {datos.cuentas.length === 0 ? <Vacio titulo="Aún no hay cuentas registradas" /> : (
              <div className="cuentas__tabla">
                <table className="tabla">
                  <thead><tr><th>Cuenta</th><th>Último corte</th><th className="num">Neto registrado</th><th className="num">Saldo según registro</th><th className="num">Diferencia del corte</th></tr></thead>
                  <tbody>
                    {datos.cuentas.map((c) => (
                      <tr key={c.id}>
                        <th scope="row">{c.nombre} · {MONEDA[c.moneda]}</th>
                        <td>{c.fecha_corte ? [formatearFecha(c.fecha_corte), formato[c.moneda](c.saldo_corte), c.referencia].filter(Boolean).join(' · ') : 'Pendiente'}</td>
                        <td className="num">{formato[c.moneda](c.neto)}</td>
                        <td className="num">{c.saldo_segun_registro === null ? 'Pendiente' : formato[c.moneda](c.saldo_segun_registro)}</td>
                        <td className="num">{c.diferencia_corte === null ? '—' : formato[c.moneda](c.diferencia_corte)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="campo__pista">{pendientes.length} movimientos del período por asignar a una cuenta.</p>
          </div>

          <details className="tarjeta">
            <summary>Registrar cuenta</summary>
            <form className="pila" onSubmit={abrir}>
              <div className="fila">
                <Campo etiqueta="Cuenta o gaveta" htmlFor="conc-nombre">
                  <input id="conc-nombre" name="nombre" required minLength={2} maxLength={80} />
                </Campo>
                <Campo etiqueta="Moneda original" htmlFor="conc-moneda">
                  <select id="conc-moneda" name="moneda"><option value="bs">Bs</option><option value="binance">$ Binance</option></select>
                </Campo>
              </div>
              <button type="submit" className="boton boton--confirmar" disabled={guardando}>Registrar cuenta</button>
            </form>
          </details>

          {datos.cuentas.length ? (
            <>
              <details className="tarjeta">
                <summary>Documentar corte</summary>
                <form className="pila" onSubmit={cortar}>
                  <div className="fila">
                    <Campo etiqueta="Cuenta" htmlFor="conc-corte-cuenta">
                      <select id="conc-corte-cuenta" name="cuenta" required><option value="">Elige la cuenta</option>{opcionesCuentas}</select>
                    </Campo>
                    <Campo etiqueta="Fecha del cierre" htmlFor="conc-corte-fecha">
                      <input id="conc-corte-fecha" name="fecha" type="date" required defaultValue={hasta} max={hasta} />
                    </Campo>
                    <Campo etiqueta="Saldo en moneda original" htmlFor="conc-corte-saldo">
                      <input id="conc-corte-saldo" name="saldo" required inputMode="decimal" />
                    </Campo>
                    <Campo etiqueta="Referencia de extracto o conteo" htmlFor="conc-corte-ref">
                      <input id="conc-corte-ref" name="referencia" required minLength={2} maxLength={120} />
                    </Campo>
                  </div>
                  <button type="submit" className="boton boton--confirmar" disabled={guardando}>Guardar corte</button>
                </form>
              </details>

              <details className="tarjeta">
                <summary>Asignar movimiento a una cuenta</summary>
                <form className="pila" onSubmit={asignar}>
                  <Campo etiqueta="Cuenta" htmlFor="conc-asignar-cuenta">
                    <select id="conc-asignar-cuenta" value={cuenta} onChange={(e) => { setCuenta(e.target.value); setMovimiento(''); }} required>
                      <option value="">Elige la cuenta</option>{opcionesCuentas}
                    </select>
                  </Campo>
                  <Campo etiqueta="Movimiento confirmado" htmlFor="conc-asignar-mov">
                    <select id="conc-asignar-mov" value={movimiento} onChange={(e) => setMovimiento(e.target.value)} required>
                      <option value="">Elige el movimiento</option>
                      {pendientes.filter((m) => m.moneda === elegida?.moneda && m.importe !== null).map((m) => (
                        <option key={claveMovimiento(m)} value={claveMovimiento(m)}>{etiquetaMovimiento(m)}</option>
                      ))}
                    </select>
                  </Campo>
                  <button type="submit" className="boton boton--confirmar" disabled={guardando}>Asignar movimiento</button>
                </form>
              </details>
            </>
          ) : null}

          <details className="tarjeta">
            <summary>Aplicar pago de capital</summary>
            <form className="pila" onSubmit={aplicarPago}>
              <Campo etiqueta="Salida registrada en Caja" htmlFor="conc-pago">
                <select id="conc-pago" value={pago} onChange={(e) => setPago(e.target.value)} required>
                  <option value="">Elige la salida</option>
                  {salidas.map((m) => <option key={m.id} value={m.id}>{etiquetaMovimiento(m)}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Lote o inversión" htmlFor="conc-partida">
                <select id="conc-partida" value={partida} onChange={(e) => setPartida(e.target.value)} required>
                  <option value="">Elige la partida</option>
                  {datos.partidas.filter((p) => Number(p.por_aplicar) > 0).map((p) => (
                    <option key={clavePartida(p)} value={clavePartida(p)}>
                      {p.nombre} · {CONCEPTO[p.concepto]} · por aplicar {formato[p.moneda](p.por_aplicar)}
                    </option>
                  ))}
                </select>
              </Campo>
              <div className="fila">
                <Campo etiqueta={'Importe aplicado' + (destino ? ' · ' + (destino.moneda === 'bcv' ? '$ BCV' : '$ Binance') : '')} htmlFor="conc-importe">
                  <input id="conc-importe" name="importe" inputMode="decimal" required />
                </Campo>
                <Campo etiqueta="Referencia del comprobante" htmlFor="conc-pago-ref">
                  <input id="conc-pago-ref" name="referencia" required minLength={2} maxLength={120} />
                </Campo>
              </div>
              <button type="submit" className="boton boton--confirmar" disabled={guardando}>Aplicar pago</button>
            </form>
          </details>
          <details className="tarjeta">
            <summary>Corregir un vínculo registrado</summary>
            <form className="pila" onSubmit={corregirVinculo}>
              <div className="fila">
                <Campo etiqueta="Vínculo" htmlFor="conc-correccion-tipo">
                  <select id="conc-correccion-tipo" value={tipoCorreccion}
                    onChange={(e) => { setTipoCorreccion(e.target.value); setCorregir(''); }}>
                    <option value="cuenta">Cuenta</option><option value="capital">Partida de capital</option>
                  </select>
                </Campo>
                <Campo etiqueta="Movimiento" htmlFor="conc-correccion-mov">
                  <select id="conc-correccion-mov" required value={corregir} onChange={(e) => setCorregir(e.target.value)}>
                    <option value="">Elige el movimiento</option>
                    {vinculados.map((m) => <option key={claveMovimiento(m)} value={claveMovimiento(m)}>{etiquetaMovimiento(m)}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta="Motivo" htmlFor="conc-correccion-motivo">
                  <input id="conc-correccion-motivo" name="motivo" required minLength={2} maxLength={200} />
                </Campo>
              </div>
              <button type="submit" className="boton boton--secundario" disabled={guardando}>Quitar vínculo</button>
            </form>
          </details>
        </>
      ) : null}
    </section>
  );
}
