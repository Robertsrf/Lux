import { supabase } from './supabase';
import { esDeLaTienda } from './direccion';
import { uuidAlAzar } from './uuid';

/**
 * Las visitas al catálogo en línea (esquema-visitas-catalogo.sql).
 *
 * Cada teléfono guarda un número al azar la primera vez que abre el
 * catálogo y lo manda en cada visita: la base cuenta una persona por día
 * y aparte cuántas veces lo abrió. No es un dato de nadie: ni nombre, ni
 * teléfono, ni cédula. Con sesión (alguien de la tienda) la base no cuenta.
 */

const CLAVE = 'lux-visitante';

export function visitante(): string {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado) return guardado;
    const nuevo = uuidAlAzar();
    localStorage.setItem(CLAVE, nuevo);
    return nuevo;
  } catch {
    // Navegación privada o almacenamiento bloqueado: cuenta como alguien
    // nuevo cada vez. Se pierde precisión, no el catálogo.
    return uuidAlAzar();
  }
}

/** La llama el catálogo al abrirse. Si falla, la clienta no se entera. */
export function registrarVisita(): void {
  // Abrir el catálogo en desarrollo (npm run dev) lee la base de verdad:
  // sin esto, cada prueba contaba como una clienta.
  // Ni el personal: un teléfono que llegó desde entrar. (lib/direccion.ts).
  if (import.meta.env.DEV || esDeLaTienda()) return;
  void (async () => {
    try {
      await supabase.rpc('registrar_visita', { p_visitante: visitante() });
    } catch {
      // Sin red o sin la función todavía: el catálogo sigue igual.
    }
  })();
}
