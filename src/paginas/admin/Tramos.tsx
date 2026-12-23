import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Ayuda, Campo, Cargando, Vacio } from '../../componentes/Piezas';
import { aplicarDescuento, formatearBinance, formatearMonto, formatearPorcentaje } from '../../lib/dinero';
import type { Tramo } from '../../lib/tipos';
import { categoriaConDescuento } from '../../lib/tiposProducto';
import { useTiposProducto } from '../../hooks/useTiposProducto';

interface Riesgo { nombre: string; margen: number }

/**
 * Tramos de mayoreo: cuantas piezas hay que llevar para que baje el precio,
 * y cuanto baja. El descuento se aplica sobre lo que ya valen las piezas
 * elegidas, asi que quien se lleva lo caro paga proporcionalmente mas.
 *
 * Un porcentaje no conoce el costo: por eso esta pantalla calcula, para
 * cada tramo, el peor margen que quedaria en todo el catalogo y avisa si
 * alguna pieza se iria por debajo del costo.
 */
export function Tramos() {
  const tiposProducto = useTiposProducto();
  const [tramos, setTramos] = useState<Tramo[]>([]);
  const [piezas, setPiezas] = useState<{ nombre: string; precio: number; costo: number; categoria: string | null }[]>([]);
  const [minPiezas, setMinPiezas] = useState('');
  const [descuento, setDescuento] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const [t, c] = await Promise.all([
      supabase.from('tramos_mayoreo').select('id, min_piezas, descuento_pct, activo').order('min_piezas'),
      supabase.from('v_catalogo_admin').select('nombre, categoria, precio_usd_real, costo_puesto_usd').limit(2000),
    ]);
    // Dos consultas, dos errores mirados: sin las piezas, la columna del
    // peor margen salía vacía sin decir por qué.
    const fallo = t.error ?? c.error;
    setError(fallo ? mensajeDeError(fallo) : null);
    setTramos((t.data as Tramo[] | null) ?? []);
    setPiezas(((c.data as { nombre: string; categoria: string | null; precio_usd_real: number | null; costo_puesto_usd: number }[] | null) ?? [])
      .filter((p) => p.precio_usd_real !== null)
      .map((p) => ({ nombre: p.nombre, categoria: p.categoria, precio: Number(p.precio_usd_real), costo: Number(p.costo_puesto_usd) })));
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  /** El peor margen que dejaria ese descuento en todo el catalogo. */
  const peorMargen = useCallback((pct: number): Riesgo | null => {
    let peor: Riesgo | null = null;
    for (const p of piezas) {
      // Solo las joyas reciben el descuento por cantidad (#84).
      if (!categoriaConDescuento(p.categoria, tiposProducto)) continue;
      const margen = (aplicarDescuento(p.precio, pct) ?? 0) - p.costo;
      if (!peor || margen < peor.margen) peor = { nombre: p.nombre, margen };
    }
    return peor;
  }, [piezas, tiposProducto]);

  const riesgoNuevo = useMemo(
    () => (descuento ? peorMargen(Number(descuento)) : null),
    [descuento, peorMargen],
  );

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error: err } = await supabase.from('tramos_mayoreo').insert({
      min_piezas: Number(minPiezas),
      descuento_pct: Number(descuento),
    });
    if (err) setError(mensajeDeError(err));
    else { setMinPiezas(''); setDescuento(''); await cargar(); }
  }

  async function alternar(t: Tramo) {
    const { error: err } = await supabase.from('tramos_mayoreo').update({ activo: !t.activo }).eq('id', t.id);
    if (err) setError(mensajeDeError(err)); else await cargar();
  }

  async function borrar(t: Tramo) {
    if (!window.confirm(`Borrar el tramo desde ${t.min_piezas} piezas?`)) return;
    const { error: err } = await supabase.from('tramos_mayoreo').delete().eq('id', t.id);
    if (err) setError(mensajeDeError(err)); else await cargar();
  }

  if (cargando) return <Cargando texto="Cargando tramos" />;

  return (
    <div className="pagina pagina--angosta">
      <div className="encabezado-pagina">
        <div>
          <h1>Tramos de mayoreo</h1>
          <p>Desde cuantas piezas aplica cada descuento. Es solo para joyas: relojes, carteras y perfumes van a su etiqueta.</p>
        </div>
      </div>

      <Ayuda titulo="Cómo funciona el descuento por cantidad">
        <p>
          Un tramo dice: <em>desde tantas piezas, tanto por ciento de
          descuento</em>. Se aplica sobre lo que valen las piezas que la
          mayorista eligio, no sobre un precio fijo por pieza.
        </p>
        <p>
          Es a proposito. Con precio fijo por pieza, un pedido de puras piezas
          baratas y otro de puras caras pagarian lo mismo, y uno de los dos te
          deja perdiendo.
        </p>
        <p>
          <strong>Ninguna pieza baja de su piso.</strong> Con el tramo, cada
          pieza se cobra con el descuento pero nunca por debajo de lo que
          todavía deja el margen mínimo que fijaste en Costos: en las de margen
          fino, el descuento se queda más corto. Lo hacen igual el mostrador,
          el catálogo y la base.
        </p>
        <p>
          <strong>Sin tramos activos no hay descuento por cantidad:</strong> se
          cobra la etiqueta, en el mostrador y en el catálogo. Se sigue pudiendo
          pedir desde una pieza.
        </p>
      </Ayuda>


      {error ? <Aviso tono="error" titulo="No se pudo guardar">{error}</Aviso> : null}

      {tramos.filter((t) => t.activo).length === 0 ? (
        <Aviso tono="alerta" titulo="No hay descuento por cantidad">
          Sin ningún tramo activo, quien se lleve muchas piezas paga la etiqueta
          completa, en el mostrador y en el catálogo. Carga al menos uno.
        </Aviso>
      ) : null}

      <form className="tarjeta" onSubmit={(e) => void agregar(e)}>
        <h2>Agregar tramo</h2>
        <hr className="divisor" />
        <div className="fila">
          <Campo etiqueta="Desde cuantas piezas" htmlFor="t-min">
            <input id="t-min" type="number" min="1" step="1" required value={minPiezas} onChange={(e) => setMinPiezas(e.target.value)} />
          </Campo>
          <Campo etiqueta="Descuento %" htmlFor="t-desc" pista="Sobre el total de lo que elija, no sobre cada pieza por separado.">
            <input id="t-desc" type="number" min="1" max="99" step="0.5" required value={descuento} onChange={(e) => setDescuento(e.target.value)} />
          </Campo>
        </div>

        {riesgoNuevo ? (
          <Aviso tono={riesgoNuevo.margen < 0 ? 'error' : riesgoNuevo.margen < 1 ? 'alerta' : 'exito'}>
            {riesgoNuevo.margen < 0
              ? `Cuidado: con ${descuento} % de descuento, "${riesgoNuevo.nombre}" se venderia por debajo de lo que costo la mercancia (${formatearBinance(riesgoNuevo.margen)} de margen). La base no lo deja pasar del piso, asi que en esa pieza el descuento se quedaria corto.`
              : `Con ${descuento} % de descuento, la pieza mas ajustada del catalogo ("${riesgoNuevo.nombre}") aun deja ${formatearBinance(riesgoNuevo.margen)} por encima de lo que costo la mercancia.`}
          </Aviso>
        ) : null}

        <div className="acciones">
          <button type="submit" className="boton">Agregar tramo</button>
        </div>
      </form>

      <h2 className="seccion-titulo">Tramos cargados</h2>

      {tramos.length === 0 ? (
        <Vacio titulo="Aún no hay tramos">
          <p>Carga el primero arriba. Por ejemplo: desde 6 piezas, tanto por ciento de descuento.</p>
        </Vacio>
      ) : (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th className="num">Desde</th>
                <th className="num">Descuento</th>
                <th className="num">Peor margen del catálogo · $ Binance</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tramos.map((t) => {
                const riesgo = peorMargen(Number(t.descuento_pct));
                return (
                  <tr key={t.id}>
                    <td className="num">{t.min_piezas} piezas</td>
                    <td className="num precio">{formatearPorcentaje(t.descuento_pct)}</td>
                    <td className={riesgo && riesgo.margen < 0 ? 'num negativo' : 'num'}>
                      {riesgo ? formatearMonto(riesgo.margen) : '—'}
                      {riesgo ? <div className="celda-nota">{riesgo.nombre}</div> : null}
                    </td>
                    <td>{t.activo ? <span className="etiqueta etiqueta--exito">Activo</span> : <span className="etiqueta">Inactivo</span>}</td>
                    <td>
                      <div className="grupo-botones grupo-botones--firme">
                        <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => void alternar(t)}>
                          {t.activo ? 'Desactivar' : 'Activar'}
                        </button>
                        <button type="button" className="boton boton--peligro boton--pequeno" onClick={() => void borrar(t)}>
                          Borrar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr><td colSpan={5}>El peor margen se calcula contra las {piezas.filter((p) => categoriaConDescuento(p.categoria, tiposProducto)).length} joyas del catalogo con precio</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
