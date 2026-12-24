import { supabase } from './supabase';
import type { Perfil } from './tipos';

/**
 * Supabase Auth trabaja con correo + contrasena. Aqui se arma un correo
 * sintetico a partir del nombre de usuario que la gente escribe en la tienda.
 */
const DOMINIO_SINTETICO = 'lux.local';

function correoDesdeUsuario(usuario: string): string {
  return `${usuario.trim().toLowerCase()}@${DOMINIO_SINTETICO}`;
}

/**
 * Contrasena derivada del PIN de la vendedora.
 *
 * SE HONESTO CON ESTO: un PIN de 4 digitos son 10.000 combinaciones y este
 * sitio es estatico, asi que cualquiera puede leer esta funcion en el bundle y
 * probarlas todas contra Supabase. No es un secreto fuerte y no pretende serlo.
 *
 * Lo que lo hace aceptable:
 *  - Los administradores NO usan PIN: usan contrasena larga real. Los costos,
 *    los lotes y los margenes viven detras de esa puerta, no de esta.
 *  - El alcance maximo de la vendedora es leer `v_catalogo_venta` y registrar
 *    ventas. No puede leer costos ni borrar nada: lo impide RLS, no el PIN.
 *  - Hay que activar el rate limiting de Auth en Supabase.
 *  - Hay que rotar el PIN cuando cambie el personal.
 *  - Las vendedoras que crea el administrador desde su pantalla llevan PIN
 *    de SEIS digitos (un millon de combinaciones por cuenta): con varias
 *    vendedoras hay varias puertas. Los cuatro digitos quedan solo para la
 *    cuenta de antes, hasta que el dueno le de su codigo propio.
 *
 * No agregues validaciones en el navegador para "compensar" esto. No compensan.
 *
 * OJO: si cambias esta receta, cambia tambien scripts/derivar-pin.mjs (la
 * vendedora de antes) y supabase/functions/vendedoras (las del local, que
 * crea el administrador desde su pantalla). Si no coinciden, nadie entra.
 */
function contrasenaDesdePin(pin: string): string {
  return `lux.${pin.trim()}.emory`;
}

export async function entrarConCodigo(codigo: string) {
  const limpio = codigo.trim();
  if (!limpio) {
    return { error: { message: 'Escribe tu código.' } };
  }

  // Cada PIN de mostrador corresponde a una única cuenta.
  if (/^\d{8}$/.test(limpio)) {
    return supabase.auth.signInWithPassword({
      email: correoDesdeUsuario(`vendedora${limpio.slice(0, 2)}`),
      password: contrasenaDesdePin(limpio.slice(2)),
    });
  }
  if (/^\d{4}$/.test(limpio)) {
    return supabase.auth.signInWithPassword({
      email: correoDesdeUsuario('vendedora'),
      password: contrasenaDesdePin(limpio),
    });
  }
  if (limpio.length < 16 || /^\d+$/.test(limpio)) {
    return { error: { message: 'Revisa tu código. La contraseña de administración tiene al menos 16 caracteres.' } };
  }

  // Si Auth limita los intentos o falla la conexión, termina aquí.
  const respuesta = await supabase.auth.signInWithPassword({
    email: correoDesdeUsuario('admin'),
    password: limpio,
  });
  if (respuesta.error?.code !== 'invalid_credentials') return respuesta;
  return supabase.auth.signInWithPassword({
    email: correoDesdeUsuario('socio'),
    password: limpio,
  });
}

export async function cerrarSesion() {
  return supabase.auth.signOut();
}

/** Lee el perfil del usuario en sesion. `perfiles` deja ver la fila propia. */
export async function cargarPerfil(userId: string): Promise<Perfil | null> {
  const { data, error } = await supabase
    .from('perfiles')
    .select('id, nombre, rol, activo')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  return (data as Perfil | null) ?? null;
}
