import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { mensajeCuentas } from './cuentas/comun';
import { Aviso, Cargando } from '../../componentes/Piezas';
import { Banda } from '../../componentes/Banda';
import { GraficoEntroSalio } from '../../componentes/Graficos';
import { fechaVenezuelaMas, restarCifras, sumarCifras } from '../../lib/dinero';
import {
  NOMBRE_MONEDA, celdaDe, entroSalioPorDia, formatoDe, periodoDeRuta, porMes, quedoOperacion,
} from '../../lib/cuentas';
import type { ClavePeriodo, FilaFlujo, FilaMes, Moneda, Movimiento } from '../../lib/cuentas';
import { Libro } from './cuentas/Libro';
import { Meses } from './cuentas/Meses';
import { Piezas } from './cuentas/Piezas';
import { Reinvertido } from './cuentas/Reinvertido';
import { Local } from './cuentas/Local';
import { Conciliacion } from './cuentas/Conciliacion';
import '../../estilos/cuentas.css';

type Contabilidad = Record<
  'pendiente_bs' | 'pendiente_bcv' | 'pendiente_binance' | 'unidades_sin_costo' | 'unidades_sin_empaque'
  | 'extras_sin_costo_bcv' | 'equivalencias_pendientes', number
>;

type Parte = 'dia' | 'mes' | 'pieza' | 'reinv' | 'local' | 'conciliacion';
const PARTES: { clave: Parte; texto: string }[] = [
  { clave: 'dia', texto: 'Día por día' },
  { clave: 'mes', texto: 'Mes a mes' },
  { clave: 'pieza', texto: 'Cada pieza' },
  { clave: 'reinv', texto: 'Reinvertido' },
  { clave: 'local', texto: 'El local' },
  { clave: 'conciliacion', texto: 'Conciliaci?n' },
];
const PERIODOS: { clave: Exclude<ClavePeriodo, 'fechas'>; texto: string }[] = [
  { clave: 'mes', texto: 'Este mes' },
  { clave: 'mes_pasado', texto: 'Mes pasado' },
  { clave: 'anio', texto: 'Este año' },
  { clave: 'todo', texto: 'Desde el principio' },
];
const MONEDAS: Moneda[] = ['bcv', 'binance', 'bs'];

/**
 * Las cuentas (#80): todo el dinero en un sitio. Reemplaza a Flujo y Caja.
 * Arriba lo que quedó en el período; debajo, Día por día (el libro), Mes a
 * mes, Cada pieza y Reinvertido. La base cuenta (admin_libro,
 * admin_cuentas_*, admin_reinvertido); esta pantalla agrupa y dibuja.
 */
export function Cuentas() {
  const [params, setParams] = useSearchParams();
  const hoy = fechaVenezuelaMas(0);
  const periodo = periodoDeRuta(params, hoy);
  const { desde, hasta } = periodo;
  const parte = (PARTES.find((p) => p.clave === params.get('parte'))?.clave ?? 'dia') as Parte;
  const moneda = (MONEDAS.find((m) => m === params.get('moneda')) ?? 'bcv') as Moneda;

  const [libro, setLibro] = useState<Movimiento[] | null>(null);
  const [meses, setMeses] = useState<FilaMes[] | null>(null);
  const [contabilidad, setContabilidad] = useState<Contabilidad | null>(null);
  const [flujo, setFlujo] = useState<FilaFlujo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [bajando, setBajando] = useState(false);
  const [fechas, setFechas] = useState({ desde: desde ?? `${hoy.slice(0, 8)}01`, hasta });

  useEffect(() => {
    let vigente = true;
    setError(null);
    setLibro(null);
    setMeses(null);
    setContabilidad(null);
    void (async () => {
      const [l, m, f, r] = await Promise.all([
        // El flujo sin lo del local, que va aparte (#82).
        supabase.rpc('admin_libro', { p_desde: desde, p_hasta: hasta, p_local: false }),
        supabase.rpc('admin_cuentas_meses', { p_desde: desde, p_hasta: hasta }),
        supabase.rpc('admin_flujo', {}),
        supabase.rpc('admin_resumen_cuentas', { p_desde: desde, p_hasta: hasta }),
      ]);
      if (!vigente) return;
      const fallo = l.error ?? m.error ?? f.error ?? r.error;
      if (fallo) {
        setError(mensajeCuentas(fallo));
        return;
      }
      setContabilidad(r.data as Contabilidad);
      setLibro((l.data as Movimiento[] | null) ?? []);
      setMeses((m.data as FilaMes[] | null) ?? []);
      setFlujo((f.data as FilaFlujo[] | null) ?? []);
    })();
    return () => { vigente = false; };
  }, [desde, hasta, vuelta]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);

  // Todos los useMemo antes del primer return (React 310).
  const resumen = useMemo(() => {
    if (!meses) return null;
    const todos = [...porMes(meses, moneda).values()];
    const suma = (c: 'entro' | 'ganaste' | 'inversiones') => sumarCifras(todos.map((x) => x[c]));
    const entro = suma('entro');
    const quedo = sumarCifras(todos.map(quedoOperacion));
    return { entro, salio: restarCifras(entro, quedo), quedo, ganaste: suma('ganaste'), local: suma('inversiones') };
  }, [meses, moneda]);
  const teDeben = useMemo(() => {
    const f = flujo?.find((x) => x.concepto === 'te_deben');
    return f ? Number(f[moneda]) || 0 : 0;
  }, [flujo, moneda]);
  const largo = useMemo(() => {
    const d0 = desde ?? libro?.find((m) => m.tipo !== 'saldo_anterior')?.dia ?? hasta;
    return (Date.parse(hasta) - Date.parse(d0)) / 864e5 > 62;
  }, [desde, hasta, libro]);
  const grafico = useMemo(() => (libro ? entroSalioPorDia(libro, moneda, largo) : []), [libro, moneda, largo]);

  const poner = (cambios: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) { if (v === null) p.delete(k); else p.set(k, v); }
    setParams(p, { replace: true });
  };
  const elegirPeriodo = (c: ClavePeriodo) => poner({ periodo: c === 'mes' ? null : c, desde: null, hasta: null });

  async function descargar() {
    setBajando(true);
    const [l, r, k] = await Promise.all([
      supabase.rpc('admin_cuentas_lineas', { p_desde: desde, p_hasta: hasta }),
      supabase.rpc('admin_reinvertido_periodo', { p_desde: desde, p_hasta: hasta }),
      supabase.rpc('admin_libro', { p_desde: desde, p_hasta: hasta, p_local: true }),
    ]);
    const fallo = l.error ?? r.error ?? k.error;
    if (fallo) setError(mensajeCuentas(fallo));
    else {
      try {
        const { descargarCuentas } = await import('../../lib/excelCuentas');
        await descargarCuentas({ desde, hasta, libro: libro ?? [], local: ((k.data as Movimiento[] | null) ?? []).filter((x) => x.tipo !== 'saldo_anterior'), meses: meses ?? [], lineas: l.data ?? [], reinvertido: r.data ?? [], contabilidad: contabilidad ?? undefined });
      } catch (e) {
        setError(`No se pudo armar el Excel: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    setBajando(false);
  }

  const fmt = formatoDe(moneda);
  const textoPeriodo = periodo.clave === 'todo' ? 'Desde el principio'
    : periodo.clave === 'fechas' ? `Del ${desde} al ${hasta}`
    : PERIODOS.find((p) => p.clave === periodo.clave)?.texto ?? '';

  return (
    <div className="pagina cuentas">
      <header className="encabezado-pagina">
        <div>
          <h1>Las cuentas</h1>
          <p>Todo el dinero en un sitio: qué entró, qué salió, en qué se fue y qué dejó cada pieza.</p>
        </div>
        <button type="button" className="boton boton--secundario" onClick={() => void descargar()} disabled={bajando || !libro}>
          {bajando ? 'Armando el Excel' : 'Descargar Excel'}
        </button>
      </header>

      <div className="cuentas__controles">
        <div className="selector-periodo" role="group" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p.clave} type="button" aria-pressed={periodo.clave === p.clave} onClick={() => elegirPeriodo(p.clave)}>
              {p.texto}
            </button>
          ))}
        </div>
        <form
          className="cuentas__fechas"
          onSubmit={(e) => { e.preventDefault(); poner({ periodo: null, desde: fechas.desde, hasta: fechas.hasta }); }}
        >
          <label>Desde <input type="date" max={hoy} value={fechas.desde} onChange={(e) => setFechas((f) => ({ ...f, desde: e.target.value }))} /></label>
          <label>Hasta <input type="date" max={hoy} value={fechas.hasta} onChange={(e) => setFechas((f) => ({ ...f, hasta: e.target.value }))} /></label>
          <button type="submit" className="boton boton--secundario boton--pequeno" aria-pressed={periodo.clave === 'fechas'}>Ver esas fechas</button>
        </form>
        <div className="selector-periodo" role="group" aria-label="Ver en">
          {MONEDAS.map((m) => (
            <button key={m} type="button" aria-pressed={moneda === m} onClick={() => poner({ moneda: m === 'bcv' ? null : m })}>
              {NOMBRE_MONEDA[m]}
            </button>
          ))}
        </div>
      </div>

      {error ? <Aviso tono="error">{error}</Aviso> : null}
      {!resumen && !error ? <Cargando texto="Sacando las cuentas" /> : null}

      {resumen ? (
        <>
          <Banda
            etiqueta={`Neto registrado de la operación · ${textoPeriodo}`}
            cifra={fmt(resumen.quedo)}
            detalle={resumen.local > 0
              ? `Lo que entró menos los gastos, la mercancía y los retiros. Aparte, invertiste ${fmt(resumen.local)} en el local (ver "El local").`
              : 'Lo que entró menos los gastos, la mercancía y los retiros. Lo del local va aparte, en "El local".'}
            cuadritos={[
              { etiqueta: 'Entradas confirmadas', valor: fmt(resumen.entro) },
              { etiqueta: 'Por verificar en el período', valor: fmt(contabilidad?.[('pendiente_' + moneda) as 'pendiente_bs' | 'pendiente_bcv' | 'pendiente_binance'] ?? 0) },
              { etiqueta: 'Salió', valor: fmt(resumen.salio) },
              { etiqueta: 'Resultado registrado', valor: fmt(resumen.ganaste) },
              { etiqueta: 'Te deben hoy', valor: fmt(teDeben) },
            ]}
          />
          {contabilidad && (contabilidad.unidades_sin_costo > 0 || contabilidad.unidades_sin_empaque > 0
            || contabilidad.extras_sin_costo_bcv > 0 || contabilidad.equivalencias_pendientes > 0) ? (
            <p className="campo__pista">
              Resultado parcial. Quedan {contabilidad.unidades_sin_costo} unidades con costo pendiente,
              {' '}{contabilidad.unidades_sin_empaque} con empaque pendiente, {contabilidad.equivalencias_pendientes} conversiones
              y {formatoDe('bcv')(contabilidad.extras_sin_costo_bcv)} en extras por conciliar.
            </p>
          ) : null}
          <section className="tarjeta cuentas__grafico" aria-labelledby="cuentas-grafico">
            <h2 id="cuentas-grafico">{largo ? 'Mes por mes' : 'Día por día'}: lo que entró y lo que salió · {NOMBRE_MONEDA[moneda]}</h2>
            <GraficoEntroSalio datos={grafico} formato={fmt} eje={celdaDe(moneda)} vacio="Nada entró ni salió en este período." />
          </section>
        </>
      ) : null}

      <nav className="selector-periodo cuentas__partes" aria-label="Partes de las cuentas">
        {PARTES.map((p) => (
          <button key={p.clave} type="button" aria-pressed={parte === p.clave} onClick={() => poner({ parte: p.clave === 'dia' ? null : p.clave })}>
            {p.texto}
          </button>
        ))}
      </nav>

      {parte === 'dia' && libro ? <Libro movs={libro} moneda={moneda} hoy={hoy} desde={desde} hasta={hasta} alCambiar={recargar} vuelta={vuelta} /> : null}
      {parte === 'mes' && meses && libro ? <Meses filas={meses} libro={libro} moneda={moneda} hoy={hoy} /> : null}
      {parte === 'pieza' ? <Piezas desde={desde} hasta={hasta} moneda={moneda} meses={meses ?? []} /> : null}
      {parte === 'reinv' ? <Reinvertido flujo={flujo ?? []} moneda={moneda} /> : null}
      {parte === 'local' ? <Local desde={desde} hasta={hasta} moneda={moneda} /> : null}
      {parte === 'conciliacion' ? <Conciliacion desde={desde} hasta={hasta} alCambiar={recargar} /> : null}
    </div>
  );
}
