import { mensajeDeError } from '../../../lib/supabase';

/** Sin el #80 la base no tiene las funciones de Las cuentas: se dice, no se rompe. */
export function mensajeCuentas(err: Parameters<typeof mensajeDeError>[0] & { code?: string }): string {
  return err.code === 'PGRST202' || err.code === '42883'
    ? 'Falta instalar un SQL de Las cuentas: el #80 (esquema-las-cuentas.sql) o el #82 (esquema-cuentas-local.sql).'
    : mensajeDeError(err);
}
