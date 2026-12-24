import { useRef } from 'react';
import { supabase } from '../lib/supabase';
import { uuidAlAzar } from '../lib/uuid';

/** Reusa la solicitud si la conexión falla y se envían los mismos datos otra vez. */
export function useOperacionDeVenta(publica = false) {
  const intentos = useRef(new Map<string, string>());
  const enCurso = useRef(new Map<string, PromiseLike<{ data: unknown; error: unknown }>>());

  return async (operacion: string, datos: Record<string, unknown>) => {
    const firma = JSON.stringify([operacion, datos]);
    let llamada = enCurso.current.get(firma);
    if (!llamada) {
      const solicitud = intentos.current.get(firma) ?? uuidAlAzar();
      intentos.current.set(firma, solicitud);
      llamada = supabase.rpc(publica ? 'reportar_pago_una_vez' : 'total_esperado' in datos ? 'operar_venta_cotizada' : 'operar_venta', {
        p_operacion: operacion, p_solicitud: solicitud, p_datos: datos,
      }).then((respuesta) => respuesta);
      enCurso.current.set(firma, llamada);
    }
    try {
      const respuesta = await llamada;
      if (!respuesta.error) intentos.current.delete(firma);
      return respuesta;
    } finally {
      enCurso.current.delete(firma);
    }
  };
}