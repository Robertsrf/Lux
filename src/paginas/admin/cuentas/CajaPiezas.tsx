import { useCallback, useEffect, useState } from 'react';
import { supabase, mensajeDeError } from '../../../lib/supabase';
import { Aviso, Campo } from '../../../componentes/Piezas';
import {
  abonoEnBcv, formatearBcv, formatearBinance, formatearBs, formatearMonto, leerCifra, restarCifras, sumarCifras,
} from '../../../lib/dinero';
import type { Tasas } from '../../../lib/dinero';
import { CATEGORIAS_CAJA, METODOS_EN_DOLARES, METODOS_PAGO, PIDE_REFERENCIA } from '../../../lib/tipos';
import type { CajaPorMetodo, MetodoPago, TipoCaja } from '../../../lib/tipos';

/**
 * Lo de la Caja que vive en Las cuentas (#80): anotar un gasto o un aporte,
 * anularlo y cuadrar la gaveta por forma de pago. Movido tal cual de la
 * pantalla Caja: las reglas son las de `admin_anotar_caja`,
 * `admin_anular_caja` y `admin_caja_por_metodo`.
 */

const textoMetodo = (m: MetodoPago) => METODOS_PAGO.find((x) => x.valor === m)?.texto ?? m;

/** Una cifra en la moneda de su forma de pago (en dólares, la cifra sola: el renglón lo dice). */
function enSuMoneda(bs: number, usd: number | null, enDolares: boolean): string {
  return enDolares ? formatearMonto(usd ?? 0) : formatearBs(bs);
}

/** Lo ya escrito antes, para que "Agua potable" no se teclee todos los días. */
export function useConceptosCaja(): [string[], () => Promise<void>] {
  const [conceptos, setConceptos] = useState<string[]>([]);
  const cargar = useCallback(async () => {
    const { data } = await supabase.from('v_caja').select('concepto')
      .order('registrado_en', { ascending: false }).limit(300);
    const vistos = new Set<string>();
    for (const f of (data as { concepto: string }[] | null) ?? []) vistos.add(f.concepto);
    setConceptos([...vistos]);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  return [conceptos, cargar];
}

/**
 * Anula un movimiento de la caja, con su motivo. Devuelve el error, o null
 * si se anuló o si se arrepintió (`false` en ese caso).
 */
export async function anularCaja(id: number, concepto: string, cifra: string): Promise<string | null | false> {
  const motivo = window.prompt(
    `¿Anular "${concepto}", ${cifra}?\n\nDeja de contar en la caja y se queda en la lista como anulado. Si quieres, escribe por qué:`,
    '',
  );
  if (motivo === null) return false;
  const { error } = await supabase.rpc('admin_anular_caja', { p_id: id, p_motivo: motivo.trim() || null });
  return error ? mensajeDeError(error) : null;
}

/** Lo que entró y salió por cada forma de pago, en su moneda: "¿cuadra la gaveta?". */
export function usePorMetodo(desde: string, hasta: string, vuelta: number) {
  const [filas, setFilas] = useState<CajaPorMetodo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    setFilas(null);
    void (async () => {
      const { data, error: err } = await supabase.rpc('admin_caja_por_metodo', { p_desde: desde, p_hasta: hasta });
      if (!vigente) return;
      setError(err ? mensajeDeError(err) : null);
      setFilas((data as CajaPorMetodo[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, [desde, hasta, vuelta]);
  return { filas, error };
}

export function Gaveta({ porMetodo }: { porMetodo: CajaPorMetodo[] }) {
  const totales = {
    entroBcv: sumarCifras(porMetodo.map((f) => f.entro_bcv)),
    salioBcv: sumarCifras(porMetodo.map((f) => f.salio_bcv)),
    entroBs: sumarCifras(porMetodo.map((f) => f.entro_bs)),
    salioBs: sumarCifras(porMetodo.map((f) => f.salio_bs)),
  };
  const t = { ...totales, quedaBcv: restarCifras(totales.entroBcv, totales.salioBcv), quedaBs: restarCifras(totales.entroBs, totales.salioBs) };
  return (
              <div className="libro-envoltura">
              <table className="libro">
                <thead>
                  <tr>
                    <th scope="col">Forma de pago</th>
                    <th scope="col" className="num solo-ancho">Entró</th>
                    <th scope="col" className="num solo-ancho">Salió</th>
                    <th scope="col" className="num">Queda</th>
                  </tr>
                </thead>
                <tbody>
                  {porMetodo.map((f) => {
                    const entro = enSuMoneda(f.entro_bs, f.entro_usd, f.en_dolares);
                    const salio = enSuMoneda(f.salio_bs, f.salio_usd, f.en_dolares);
                    const queda = f.en_dolares
                      ? formatearMonto(restarCifras(f.entro_usd, f.salio_usd))
                      : formatearBs(restarCifras(f.entro_bs, f.salio_bs));
                    const sinVerificar = f.en_dolares ? (f.por_verificar_usd ?? 0) > 0 : f.por_verificar_bs > 0;
                    return (
                      <tr key={f.metodo}>
                        <th scope="row">
                          <span className="libro__forma">{textoMetodo(f.metodo)}</span>
                          {f.en_dolares ? <span className="libro__nota">En dólares Binance</span> : null}
                          {/* En el teléfono se caen las dos columnas del medio:
                              lo que entró y salió baja aquí, en una línea. */}
                          <span className="libro__nota libro__detalle">
                            {f.entro_bs > 0 ? <>Entró <span>{entro}</span></> : null}
                            {f.entro_bs > 0 && f.salio_bs > 0 ? ' · ' : null}
                            {f.salio_bs > 0 ? <>{f.entro_bs > 0 ? 'salió' : 'Salió'} <span>{salio}</span></> : null}
                          </span>
                          {f.cobros > 0 ? (
                            <span className="libro__nota">{f.cobros} {f.cobros === 1 ? 'cobro' : 'cobros'}</span>
                          ) : null}
                          {sinVerificar ? (
                            <span className="libro__nota libro__nota--alerta">
                              {enSuMoneda(f.por_verificar_bs, f.por_verificar_usd, f.en_dolares)} por verificar
                            </span>
                          ) : null}
                        </th>
                        <td className="num libro__cifra solo-ancho">{f.entro_bs > 0 ? entro : '—'}</td>
                        <td className="num libro__cifra solo-ancho">{f.salio_bs > 0 ? salio : '—'}</td>
                        <td className="num libro__cifra libro__cifra--queda">{queda}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">En dólares BCV</th>
                    <td className="num libro__cifra solo-ancho">{formatearMonto(t.entroBcv)}</td>
                    <td className="num libro__cifra solo-ancho">{formatearMonto(t.salioBcv)}</td>
                    <td className="num libro__cifra libro__cifra--queda">{formatearMonto(t.quedaBcv)}</td>
                  </tr>
                  <tr>
                    <th scope="row">En bolívares</th>
                    <td className="num libro__cifra solo-ancho">{formatearBs(t.entroBs)}</td>
                    <td className="num libro__cifra solo-ancho">{formatearBs(t.salioBs)}</td>
                    <td className="num libro__cifra libro__cifra--queda">{formatearBs(t.quedaBs)}</td>
                  </tr>
                </tfoot>
              </table>
              </div>
  );
}

/**
 * El formulario de anotar. Se queda con el tipo, la categoría, la forma de
 * pago y el día después de guardar: el que anota tres gastos seguidos del
 * mismo día en efectivo no los vuelve a elegir.
 */
export function AnotarCaja({ hoy, tasa, conceptos, alAnotar }: {
  hoy: string;
  tasa: Tasas | null;
  conceptos: string[];
  alAnotar: (fecha: string) => Promise<void>;
}) {
  const [tipo, setTipo] = useState<TipoCaja>('salida');
  const [categoria, setCategoria] = useState('otro_gasto');
  const [concepto, setConcepto] = useState('');
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo_bs');
  const [monto, setMonto] = useState('');
  const [referencia, setReferencia] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  const categorias = CATEGORIAS_CAJA.filter((c) => c.tipo === tipo);
  const enDolares = METODOS_EN_DOLARES.includes(metodo);
  const valor = leerCifra(monto) ?? NaN;
  const hayMonto = Number.isFinite(valor) && valor > 0;
  const hayConcepto = concepto.trim().length >= 2;
  const falta = [!hayConcepto ? 'qué fue' : null, !hayMonto ? 'cuánto' : null].filter(Boolean);
  const equivale = hayMonto && tasa && fecha === hoy ? abonoEnBcv(valor, enDolares, tasa) : null;

  function cambiarTipo(t: TipoCaja) {
    setTipo(t);
    setCategoria(t === 'salida' ? 'otro_gasto' : 'aporte');
    setHecho(null);
  }

  async function anotar(ev: React.FormEvent) {
    ev.preventDefault();
    if (falta.length > 0 || guardando) return;
    setGuardando(true);
    setError(null);
    setHecho(null);
    const { error: err } = await supabase.rpc('admin_anotar_caja', {
      p_tipo: tipo,
      p_fecha: fecha,
      p_categoria: categoria,
      p_concepto: concepto.trim(),
      p_metodo: metodo,
      p_monto: valor,
      p_referencia: PIDE_REFERENCIA.includes(metodo) ? referencia.trim() || null : null,
    });
    setGuardando(false);
    if (err) {
      setError(mensajeDeError(err));
      return;
    }
    const cifra = enDolares ? formatearBinance(valor) : formatearBs(valor);
    setHecho(`${tipo === 'salida' ? 'Salida anotada' : 'Entrada anotada'}: ${concepto.trim()}, ${cifra}.`);
    setConcepto('');
    setMonto('');
    setReferencia('');
    await alAnotar(fecha);
  }

  return (
    <form className="tarjeta caja-anotar" onSubmit={(e) => void anotar(e)} noValidate>
      <h2>Anotar</h2>

      <div className="metodos-pago caja__vista" role="group" aria-label="Qué pasó con el dinero">
        <button type="button" aria-pressed={tipo === 'salida'} onClick={() => cambiarTipo('salida')}>Salió dinero</button>
        <button type="button" aria-pressed={tipo === 'entrada'} onClick={() => cambiarTipo('entrada')}>Entró dinero</button>
      </div>
      <p className="campo__pista caja-anotar__que">
        {tipo === 'salida'
          ? 'Un gasto, un pago o un retiro.'
          : 'Solo lo que no es una venta, como el dinero que metes a la caja. Las ventas entran solas.'}
      </p>

      <Campo etiqueta="Qué fue" htmlFor="caja-concepto">
        <input
          id="caja-concepto"
          list="caja-conceptos"
          maxLength={120}
          autoComplete="off"
          value={concepto}
          onChange={(e) => { setConcepto(e.target.value); setHecho(null); }}
        />
        <datalist id="caja-conceptos">
          {conceptos.map((c) => <option key={c} value={c} />)}
        </datalist>
      </Campo>

      <div className="fila">
        <Campo
          etiqueta="Categoría"
          htmlFor="caja-categoria"
          pista={categoria === 'mercancia' || categoria === 'transporte'
            ? 'Los lotes se anotan en Lotes. Si anotas aquí un lote, el Flujo lo cuenta dos veces.'
            : undefined}
        >
          <select id="caja-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {categorias.map((c) => <option key={c.valor} value={c.valor}>{c.texto}</option>)}
          </select>
        </Campo>
        <Campo
          etiqueta="Qué día"
          htmlFor="caja-fecha"
          pista={fecha !== hoy ? 'Se pasa a dólares con la tasa de ese día.' : undefined}
        >
          <input
            id="caja-fecha"
            type="date"
            max={hoy}
            value={fecha}
            onChange={(e) => setFecha(e.target.value || hoy)}
          />
        </Campo>
      </div>

      <div className="fila">
        <Campo etiqueta={tipo === 'salida' ? 'Cómo se pagó' : 'Cómo entró'} htmlFor="caja-metodo">
          <select id="caja-metodo" value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
            {METODOS_PAGO.map((m) => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={enDolares ? 'Cuánto · $' : 'Cuánto · Bs'} htmlFor="caja-monto">
          <input
            id="caja-monto"
            inputMode="decimal"
            autoComplete="off"
            value={monto}
            onChange={(e) => { setMonto(e.target.value); setHecho(null); }}
          />
        </Campo>
      </div>

      {PIDE_REFERENCIA.includes(metodo) ? (
        <Campo etiqueta="Referencia" htmlFor="caja-referencia" pista="Si la tienes a mano. No es obligatoria.">
          <input
            id="caja-referencia"
            inputMode="numeric"
            autoComplete="off"
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
          />
        </Campo>
      ) : null}

      <p className="campo__pista caja-anotar__equivale" aria-live="polite">
        {!hayMonto
          ? ' '
          : fecha !== hoy
            ? 'Al guardarlo se pasa a dólares BCV con la tasa de ese día.'
            : !tasa
              ? 'No hay tasa vigente: fíjala en Tasas antes de anotar.'
              : equivale
                ? `Son ${formatearBs(equivale.bs)}, ${formatearBcv(equivale.bcv)} a la tasa de hoy.`
                : ' '}
      </p>

      {error ? <p className="campo__error" role="alert">{error}</p> : null}

      <div className="acciones">
        <button type="submit" className="boton" disabled={guardando || falta.length > 0}>
          {guardando ? 'Anotando' : tipo === 'salida' ? 'Anotar salida' : 'Anotar entrada'}
        </button>
      </div>
      {falta.length > 0 && !hecho ? (
        <p className="campo__pista">Falta: {falta.join(' y ')}.</p>
      ) : null}
      {hecho ? <Aviso tono="exito">{hecho}</Aviso> : null}
    </form>
  );
}
