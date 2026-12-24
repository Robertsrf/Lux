import type { AbonoDetalle, ApartadoEnTienda, LineaPedido, LineaPorVerificar } from './tipos';

export const TAREAS_PEDIDOS = [
  { id: 'vencidos', nombre: 'Vencidos', accion: 'Revisar vencimiento' },
  { id: 'comprobar', nombre: 'Por comprobar', accion: 'Revisar pago' },
  { id: 'cobrar', nombre: 'Por cobrar', accion: 'Abrir cobro' },
  { id: 'entregar', nombre: 'Por entregar', accion: 'Preparar entrega' },
  { id: 'revendedores', nombre: 'Revendedores', accion: 'Abrir pedido' },
  { id: 'otros', nombre: 'Otros pedidos', accion: 'Ver pedido' },
] as const;

export type TareaPedido = (typeof TAREAS_PEDIDOS)[number]['id'];

export function tareaDePedido(c: LineaPedido): TareaPedido {
  if (c.fase === 'vencido') return 'vencidos';
  if (c.por_revisar > 0 || c.fase === 'reportado') return 'comprobar';
  if (c.fase === 'pagado') return 'entregar';
  if (c.fase === 'esperando_pago' || c.fase === 'apartado') return 'cobrar';
  return 'otros';
}

export function tareaDeVenta(v: LineaPorVerificar, abonos: AbonoDetalle[], hoy: string): TareaPedido {
  if (v.credito_vence && v.credito_vence < hoy && v.falta_comprobada_bcv > 0) return 'vencidos';
  if (!v.pago_parcial || abonos.some((a) => !a.verificado_en && !a.anulado_en)) return 'comprobar';
  return v.falta_bcv > 0 ? 'cobrar' : 'otros';
}

export function plazoDePedido(c: LineaPedido) {
  return c.fase === 'pagado' ? null : c.vence_apartado_en ?? c.expira_en;
}

export function plazoDeRevendedor(a: ApartadoEnTienda) {
  return a.fase === 'vendido' ? null : a.plazo_lux_en ?? a.expira_en;
}
