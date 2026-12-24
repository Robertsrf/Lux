-- #95. El panel comprueba los importes mostrados y recupera la misma venta al reintentar.
-- Aplicar después del #94 y antes de publicar el navegador.
begin;

create or replace function public.rv_vender_confirmado(
  p_sesion text, p_solicitud uuid, p_datos jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_revendedor bigint := rv_de_sesion(p_sesion);
  v_ambito text := 'vender-rv:' || v_revendedor;
  v_resultado jsonb;
  v_tasa tasas%rowtype;
  v_total numeric;
  v_lux numeric;
begin
  v_resultado := lux_interno.iniciar_operacion(v_ambito, p_solicitud, 'vender', p_datos);
  if v_resultado is not null then return v_resultado; end if;

  -- El abono del panel usa estas tasas. Una actualización concurrente espera
  -- hasta el final de la transacción o se detecta antes de registrar el pago.
  select * into v_tasa from tasas where vigente for share;
  if not found or v_tasa.tasa_bcv is distinct from (p_datos->>'tasa_bcv')::numeric
    or v_tasa.tasa_venta is distinct from (p_datos->>'tasa_venta')::numeric then
    raise exception using errcode='LUX01', message='Cambió la tasa. Actualiza las piezas y revisa el cobro.';
  end if;

  v_resultado := rv_vender(p_sesion, p_datos->'items', p_datos->>'cedula',
    p_datos->>'nombre', p_datos->>'apellido', p_datos->>'telefono',
    nullif(p_datos->'pago', 'null'::jsonb), (p_datos->>'cliente_id')::bigint);
  select round(sum(cantidad * precio_clienta_usd), 2), round(sum(cantidad * precio_lux_usd), 2)
    into v_total, v_lux
    from apartado_items
    where apartado_id = (v_resultado->>'id')::bigint;

  if v_total is distinct from (p_datos->>'total_usd')::numeric
    or v_lux is distinct from (p_datos->>'lux_usd')::numeric then
    raise exception using errcode='LUX01', message='Cambió el precio o el inventario. Actualiza las piezas y revisa el cobro.';
  end if;

  v_resultado := v_resultado || jsonb_build_object('lux_usd', v_lux);
  update lux_interno.operaciones_de_venta set resultado=v_resultado
   where ambito=v_ambito and solicitud=p_solicitud;
  return v_resultado;
end;
$$;
revoke all on function public.rv_vender_confirmado(text, uuid, jsonb) from public;
grant execute on function public.rv_vender_confirmado(text, uuid, jsonb) to anon, authenticated;

commit;
