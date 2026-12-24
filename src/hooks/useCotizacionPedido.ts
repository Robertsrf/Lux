import { useEffect, useRef, useState } from 'react';
import { mensajeDeError, supabase } from '../lib/supabase';
import { uuidAlAzar } from '../lib/uuid';

type Consulta = 'cotizacion_reserva' | 'rv_cotizar_apartado';
type Confirmacion = 'confirmar_pedido_cotizado' | 'rv_confirmar_apartado_cotizado';

export function useCotizacionPedido<T>(rpc: Consulta, argumentos: object | null, revisando: boolean) {
  const clave = argumentos ? JSON.stringify(argumentos) : null;
  const [revision, setRevision] = useState(0);
  const [respuesta, setRespuesta] = useState<{
    clave: string; revision: number; revisando: boolean; datos: T | null; error: string | null;
  } | null>(null);
  const vigente = respuesta?.clave === clave && respuesta.revision === revision && respuesta.revisando === revisando
    ? respuesta
    : null;

  useEffect(() => {
    if (!clave) return;
    const controller = new AbortController();
    const reloj = window.setTimeout(() => {
      void (async () => {
        const { data, error } = await supabase.rpc(rpc, JSON.parse(clave)).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        setRespuesta({
          clave, revision, revisando,
          datos: error ? null : data as T | null,
          error: error ? mensajeDeError(error) : data ? null : 'La cotización no está disponible.',
        });
      })();
    }, 250);
    return () => { controller.abort(); window.clearTimeout(reloj); };
  }, [clave, revision, revisando, rpc]);

  return {
    datos: vigente?.datos ?? null,
    error: vigente?.error ?? null,
    calculando: clave !== null && !vigente,
    actualizar: () => setRevision((r) => r + 1),
  };
}

export function useConfirmarCotizacion() {
  const anterior = useRef<{ clave: string; solicitud: string } | null>(null);
  const enCurso = useRef(false);
  const [enviando, setEnviando] = useState(false);

  async function confirmar(rpc: Confirmacion, datos: object) {
    if (enCurso.current) return null;
    const clave = JSON.stringify(datos);
    if (anterior.current?.clave !== clave) anterior.current = { clave, solicitud: uuidAlAzar() };
    enCurso.current = true;
    setEnviando(true);
    try {
      return await supabase.rpc(rpc, { p_solicitud: anterior.current.solicitud, p_datos: datos });
    } catch {
      return { data: null, error: { code: '', message: 'Se interrumpió la conexión. Intenta de nuevo para recuperar la confirmación.' } };
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  }

  return { confirmar, enviando };
}
