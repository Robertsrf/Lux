import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, mensajeDeError } from '../../lib/supabase';
import { Aviso, Cargando, Vacio } from '../../componentes/Piezas';
import { formatearEntero } from '../../lib/dinero';
import { useOperacionDeConteo } from '../../hooks/useOperacionDeVenta';
import type { CuadreUbicacion } from '../../lib/tipos';

/**
 * Lo que esperaba el sistema CUANDO se contó, guardado en el conteo. No
 * `esperado`, que es la existencia de ahora: una venta después del conteo
 * la mueve y la frase dejaba de cuadrar con la diferencia.
 */
function esperabaAlContar(f: CuadreUbicacion): number {
  return (f.cantidad_contada ?? 0) - (f.diferencia ?? 0);
}

export function Cierre() {
  const [filas, setFilas] = useState<CuadreUbicacion[]>([]);
  const [contado, setContado] = useState<Record<number, string>>({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [guardadas, setGuardadas] = useState<number[]>([]);
  const guardandoAhora = useRef(false);
  const operar = useOperacionDeConteo();

  const cargar = useCallback(async () => {
    setCargando(true);
    const { data, error: err } = await supabase
      .from('v_cuadre_dia')
      .select('ubicacion_id, ubicacion, orden, esperado, conteo_id, cantidad_contada, diferencia, contado_en')
      .order('orden', { ascending: true });
    setErrorLectura(err ? mensajeDeError(err) : null);
    if (!err) setFilas((data as CuadreUbicacion[] | null) ?? []);
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const escritas = filas
    .map(({ ubicacion_id }) => [ubicacion_id, contado[ubicacion_id] ?? ''] as const)
    .filter(([, valor]) => valor.trim() !== '');
  // Un número de piezas es un entero desde cero. "12,5" o "-1" llegaban a la
  // base, que respondía con un error de tipos que no decía qué ubicación.
  const ilegibles = escritas.filter(([, v]) => !/^\d+$/.test(v.trim()) || Number(v) > 2147483647);

  async function guardarTodo() {
    if (guardandoAhora.current || escritas.length === 0) return;
    if (ilegibles.length > 0) {
      const donde = ilegibles.map(([id]) => filas.find((f) => f.ubicacion_id === id)?.ubicacion ?? 'una ubicación');
      setError(`${donde.join(', ')}: escribe solo cuántas piezas hay, un número entero.`);
      return;
    }
    guardandoAhora.current = true;
    setGuardando(true);
    setError(null);
    setGuardadas([]);
    try {
      for (const [ubicacion, valor] of escritas) {
        const { error: err } = await operar('cerrar_dia', {
          p_ubicacion_id: ubicacion,
          p_contado: Number(valor),
          p_notas: null,
        });
        if (err) {
          const nombre = filas.find((f) => f.ubicacion_id === ubicacion)?.ubicacion ?? 'Una ubicación';
          setError(nombre + ': ' + mensajeDeError(err) + ' Vuelve a guardar las ubicaciones pendientes.');
          break;
        }
        setGuardadas((prev) => [...prev, ubicacion]);
        setContado((prev) => {
          const pendientes = { ...prev };
          delete pendientes[ubicacion];
          return pendientes;
        });
      }
      await cargar();
    } finally {
      guardandoAhora.current = false;
      setGuardando(false);
    }
  }

  if (cargando && filas.length === 0) return <Cargando texto="Preparando el cierre" />;


  const descuadres = filas.filter((f) => f.diferencia !== null && f.diferencia !== 0);
  const faltan = filas.filter((f) => f.conteo_id === null).length;

  return (
    <div className="pagina pagina--angosta mostrador">
      <div className="encabezado-pagina">
        <div>
          <h1>Cierre del día</h1>
          <p>
            {errorLectura ? 'Vuelve a cargar las ubicaciones para ver el cierre.' : faltan === 0
              ? 'Ya contaste todas las ubicaciones de hoy.'
              : `Cuenta las piezas de cada ubicación y anota el número. Faltan ${faltan}.`}
          </p>
        </div>
      </div>

      {errorLectura ? <Aviso tono="error" titulo="No se pudo leer el cierre">{errorLectura}
        <button type="button" className="boton boton--secundario" onClick={() => void cargar()}>Reintentar lectura</button>
      </Aviso> : null}
      {guardadas.length > 0 ? <Aviso tono="exito">Guardadas: {filas.filter((f) => guardadas.includes(f.ubicacion_id)).map((f) => f.ubicacion).join(', ')}.</Aviso> : null}
      {error ? <Aviso tono="error" titulo="No se pudo guardar el conteo">{error}</Aviso> : null}

      {descuadres.length > 0 ? (
        <Aviso tono="error" titulo="El inventario no cuadra">
          {descuadres.map((d) => (
            <div key={d.ubicacion_id}>
              {d.ubicacion}: contaste {d.cantidad_contada} y el sistema esperaba {esperabaAlContar(d)}
              {' '}({d.diferencia! > 0 ? `sobran ${d.diferencia}` : `faltan ${Math.abs(d.diferencia!)}`}).
            </div>
          ))}
          Avisa al administrador antes de irte.
        </Aviso>
      ) : null}

      {errorLectura && filas.length === 0 ? null : filas.length === 0 ? (
        <Vacio titulo="No hay ubicaciones que cuadrar">
          <p>Un administrador tiene que marcar cuáles ubicaciones entran en el cuadre.</p>
        </Vacio>
      ) : (
        <div className="tarjeta">
          <ul className="cuadre">
            {filas.map((f) => {
              const yaContada = f.conteo_id !== null;
              const cuadra = f.diferencia === 0;
              return (
                <li className="cuadre__fila" key={f.ubicacion_id}>
                  <div className="cuadre__quien">
                    {/* El nombre de la ubicacion ES la etiqueta del campo. */}
                    <label className="cuadre__nombre" htmlFor={`contado-${f.ubicacion_id}`}>
                      {f.ubicacion}
                    </label>
                    {/* A CIEGAS, como el conteo semanal: antes decía "Espera
                        38" junto al campo, y lo fácil era escribir 38 sin
                        contar. La cifra del sistema sale después de guardar.
                        Y decía "faltan 2" cuando sobraban dos. */}
                    <span className={yaContada && !cuadra ? 'cuadre__nota cuadre__nota--mal' : 'cuadre__nota'}>
                      {!yaContada
                        ? 'Sin contar hoy'
                        : cuadra
                          ? `Contaste ${formatearEntero(f.cantidad_contada)}, cuadra`
                          : `Contaste ${formatearEntero(f.cantidad_contada)} y el sistema esperaba ${formatearEntero(esperabaAlContar(f))}: `
                            + (f.diferencia! > 0 ? `sobran ${f.diferencia}` : `faltan ${Math.abs(f.diferencia!)}`)}
                    </span>
                  </div>
                  <input
                    id={`contado-${f.ubicacion_id}`}
                    className="cuadre__campo"
                    type="number"
                    min="0"
                    step="1"
                    disabled={guardando}
                    inputMode="numeric"
                    placeholder={yaContada ? 'De nuevo' : '0'}
                    value={contado[f.ubicacion_id] ?? ''}
                    onChange={(e) => setContado((c) => ({ ...c, [f.ubicacion_id]: e.target.value }))}
                  />
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            className="boton cuadre__guardar"
            disabled={guardando || escritas.length === 0}
            onClick={() => void guardarTodo()}
          >
            {guardando
              ? 'Guardando'
              : escritas.length === 0
                ? 'Escribe al menos un número'
                : `Guardar ${escritas.length === 1 ? 'el conteo' : `los ${escritas.length} conteos`}`}
          </button>
        </div>
      )}
    </div>
  );
}
