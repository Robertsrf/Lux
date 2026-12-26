import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Cargando } from '../../componentes/Piezas';
import { Banda } from '../../componentes/Banda';
import { Icono } from '../../componentes/Iconos';
import { useTasa } from '../../hooks/useTasa';
import { pendientesDeInicio } from '../../lib/inicio';
import type { ResumenInicio } from '../../lib/inicio';
import {
  fechaVenezuelaMas, formatearBcv, formatearEntero, formatearPorcentaje, formatearTasa,
} from '../../lib/dinero';

interface Cobertura {
  cubierto_pct: number | null;
  piezas_vendidas: number | null;
  piezas_faltantes: number | null;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Inicio del administrador (fase 9): lo que le toca hacer hoy y cómo va el
 * mes. Nada se cuenta aquí: "Para hoy" sale de `admin_inicio()` (#76), lo
 * vendido de `v_ventas_por_dia`, lo cubierto de `v_cobertura_mes` (con el
 * plan de Costos) y "Si se vende todo" de `admin_flujo()` (#75).
 *
 * Sin el #76, la banda sale igual y "Para hoy" dice que falta instalarlo.
 */
export function Inicio() {
  const { tasa } = useTasa();
  const [resumen, setResumen] = useState<ResumenInicio | null>(null);
  const [falta76, setFalta76] = useState(false);
  const [cuentas, setCuentas] = useState<{
    facturado_bcv: number; cobrado_bcv: number; pendiente_bcv: number; resultado_registrado_bcv: number;
    unidades_sin_costo: number; unidades_sin_empaque: number; extras_sin_costo_bcv: number;
    equivalencias_pendientes: number;
  } | null>(null);
  const [cobertura, setCobertura] = useState<Cobertura | null>(null);
  const [deuda, setDeuda] = useState<number | null>(null);
  const [errores, setErrores] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);
  const [intento, setIntento] = useState(0);

  const hoy = fechaVenezuelaMas(0);
  const desde = `${hoy.slice(0, 8)}01`;

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setFalta76(false);
    setResumen(null);
    setCuentas(null);
    setCobertura(null);
    setDeuda(null);
    void (async () => {
      const [ini, ventas, cob, flujo] = await Promise.all([
        supabase.rpc('admin_inicio'),
        supabase.rpc('admin_resumen_cuentas', { p_desde: desde, p_hasta: hoy }),
        supabase.from('v_cobertura_mes').select('cubierto_pct, piezas_vendidas, piezas_faltantes').maybeSingle(),
        supabase.rpc('admin_flujo', {}),
      ]);
      if (!vigente) return;
      const mal: string[] = [];
      // Cuatro consultas, cuatro errores que mirar (Trampas: "si lanzas N
      // consultas, miras N errores").
      if (ini.error) {
        if (ini.error.code === 'PGRST202' || ini.error.code === '42883') setFalta76(true);
        else mal.push(mensajeDeError(ini.error));
      } else setResumen(ini.data as ResumenInicio);
      if (ventas.error) mal.push(mensajeDeError(ventas.error));
      else setCuentas(ventas.data as typeof cuentas);
      if (cob.error) mal.push(mensajeDeError(cob.error));
      else setCobertura((cob.data as Cobertura | null) ?? null);
      if (flujo.error) mal.push(mensajeDeError(flujo.error));
      else {
        const fila = ((flujo.data as { concepto: string; bcv: number }[] | null) ?? []).find((f) => f.concepto === 'te_deben');
        setDeuda(fila ? Number(fila.bcv) : null);
      }
      setErrores(mal);
      setCargando(false);
    })();
    return () => { vigente = false; };
  }, [desde, hoy, intento]);

  // Todos los useMemo antes del primer return (React 310).
  const pendientes = useMemo(() => pendientesDeInicio(resumen), [resumen]);
  const ordenados = [...pendientes].sort((a, b) => Number(b.urgente) - Number(a.urgente));
  const mes = MESES[Number(hoy.slice(5, 7)) - 1] ?? '';

  if (cargando) return <div className="pagina"><Cargando texto="Abriendo el Inicio" /></div>;

  const parcial = Boolean(cuentas && (cuentas.unidades_sin_costo || cuentas.unidades_sin_empaque || cuentas.extras_sin_costo_bcv || cuentas.equivalencias_pendientes));
  const cubierto = cobertura?.cubierto_pct == null ? null : Number(cobertura.cubierto_pct);

  return (
    <div className="pagina inicio">
      <header className="encabezado-pagina">
        <div>
          <h1>Inicio</h1>
          <p>Lo que te toca hoy y cómo va el mes.</p>
        </div>
        {tasa ? (
          <p className="inicio__tasa cifra">BCV {formatearTasa(tasa.tasa_bcv)} · Binance {formatearTasa(tasa.tasa_venta)}</p>
        ) : null}
      </header>

      {errores.length ? (
        <Aviso tono="error" titulo="Algunas cifras no están disponibles">
          {errores.map((e, i) => <p key={i}>{e}</p>)}
          <button type="button" className="boton boton--secundario" onClick={() => setIntento((i) => i + 1)}>Volver a consultar</button>
        </Aviso>
      ) : null}

      <section aria-label={'Cifras de ' + mes} className="admin-indicadores">
        {[
          { texto: 'Facturado este mes', valor: cuentas?.facturado_bcv, a: '/admin/cuentas?periodo=mes&moneda=bcv&parte=mes' },
          { texto: 'Cobrado verificado este mes', valor: cuentas?.cobrado_bcv, a: '/admin/cuentas?periodo=mes&moneda=bcv&parte=dia' },
          { texto: 'Por verificar este mes', valor: cuentas?.pendiente_bcv, a: '/venta/pedidos' },
          { texto: 'Por cobrar hoy', valor: deuda, a: '/admin/credito' },
          { texto: parcial ? 'Resultado registrado parcial' : 'Resultado registrado este mes', valor: cuentas?.resultado_registrado_bcv, a: '/admin/cuentas?periodo=mes&moneda=bcv&parte=mes' },
        ].map((d) => (
          <Link className="admin-indicador" to={d.a} key={d.texto}>
            <span>{d.texto}</span><strong>{d.valor == null ? 'No disponible' : formatearBcv(d.valor)}</strong>
          </Link>
        ))}
      </section>

      <section className="para-hoy" aria-labelledby="para-hoy-titulo">
        <h2 id="para-hoy-titulo">Para hoy</h2>
        {falta76 ? (
          <Aviso tono="alerta">Falta instalar el SQL #76 (esquema-inicio-y-rastro.sql): sin él, aquí no sale lo pendiente.</Aviso>
        ) : !resumen ? (
          <p role="status">No se pudieron consultar las tareas pendientes.</p>
        ) : ordenados.length === 0 ? (
          <p className="para-hoy__nada">Nada pendiente por ahora.</p>
        ) : (
          <ul className="para-hoy__lista">
            {ordenados.map((p) => (
              <li key={p.clave}>
                <Link to={p.a} className={p.urgente ? 'para-hoy__fila para-hoy__fila--urgente' : 'para-hoy__fila'}>
                  <span className="para-hoy__cuantos cifra" aria-hidden="true">{p.cuantos}</span>
                  <span className="para-hoy__texto">
                    <span className="para-hoy__que">{p.texto}</span>
                    {p.detalle ? <span className="para-hoy__detalle">{p.detalle}</span> : null}
                  </span>
                  <Icono nombre="adelante" className="icono icono--sm" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {cobertura ? <Banda
        etiqueta="Avance de la meta mensual"
        cifra={cobertura.piezas_vendidas == null ? '—' : formatearEntero(cobertura.piezas_vendidas)}
        moneda={cobertura.piezas_vendidas === 1 ? 'pieza vendida' : 'piezas vendidas'}
        progreso={cubierto == null ? null : {
          texto: 'Cobertura del presupuesto de Costos',
          valor: formatearPorcentaje(cubierto, 0),
          pct: cubierto,
        }}
        detalle={<Link className="banda__accion" to="/admin/costos">{cobertura.piezas_faltantes
          ? 'Faltan ' + formatearEntero(cobertura.piezas_faltantes) + ' para cubrir el presupuesto · Ver plan'
          : 'Ver el plan de ventas'}<Icono nombre="adelante" className="icono icono--sm" /></Link>}
      /> : null}
    </div>
  );
}
