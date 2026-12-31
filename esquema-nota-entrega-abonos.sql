-- #98. Abonos y saldo comprobado para la nota de entrega.
begin;

create or replace function public.nota_de_entrega_con_abonos(p_tipo text, p_id bigint)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_nota jsonb;
  v_venta_id bigint;
  v_reserva_id bigint;
  v_apartado_id bigint;
  v_liquidada boolean := false;
  v_abonos jsonb;
  v_pendientes numeric;
  v_pagado numeric;
  v_devuelto numeric;
  v_saldo numeric;
begin
  -- La nota original comprueba el perfil activo y el acceso al documento.
  v_nota := public.nota_de_entrega(p_tipo, p_id);

  if p_tipo = 'venta' then
    v_venta_id := p_id;
    select r.id into v_reserva_id from public.reservas r where r.venta_id = p_id order by r.id limit 1;
    select a.id into v_apartado_id from public.apartados a where a.venta_id = p_id order by a.id limit 1;
  elsif p_tipo = 'pedido' then
    v_reserva_id := p_id;
  else
    v_apartado_id := p_id;
    select a.venta_id into v_venta_id from public.apartados a where a.id = p_id;
  end if;

  if v_venta_id is not null then
    select not v.por_verificar and not v.anulada into v_liquidada from public.ventas v where v.id = v_venta_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'fecha', coalesce(a.pago_fecha, (a.fecha at time zone 'America/Caracas')::date),
           'metodo', a.metodo, 'monto_bs', a.monto_bs, 'monto_usd', a.monto_usd,
           'monto_bcv', round(a.monto_bcv, 4), 'tasa_bcv', a.tasa_bcv, 'tasa_venta', a.tasa_venta,
           'verificado', a.verificado_en is not null
         ) order by coalesce(a.pago_fecha, (a.fecha at time zone 'America/Caracas')::date), a.fecha, a.id), '[]'::jsonb),
         coalesce(sum(a.monto_bcv) filter (where a.verificado_en is null), 0)
    into v_abonos, v_pendientes
  from public.abonos a
  where a.anulado_en is null
    and case when v_reserva_id is not null then a.reserva_id = v_reserva_id
             when v_apartado_id is not null then a.apartado_id = v_apartado_id
             else a.venta_id = v_venta_id end;

  v_pagado := lux_interno.pagado_neto_bcv(v_venta_id, v_reserva_id, v_apartado_id, null, true);
  v_devuelto := lux_interno.devuelto_bcv(v_venta_id, v_reserva_id, v_apartado_id);
  -- Un reintegro posterior al cierre baja el pago neto sin reabrir la venta.
  if v_nota->>'total_bcv' is not null then
    v_saldo := case when v_liquidada then 0
                    when p_tipo = 'venta' then lux_interno.falta_comprobada_bcv(v_venta_id)
                    else lux_interno.saldo_padre_bcv(v_venta_id, v_reserva_id, v_apartado_id, null, true) end;
    if v_saldo < 0.005 then v_saldo := 0; end if;
  end if;

  return v_nota || jsonb_build_object(
    'abonos', v_abonos, 'abonos_por_verificar_bcv', round(v_pendientes, 4),
    'pagado_neto_bcv', round(v_pagado, 4), 'devuelto_bcv', round(v_devuelto, 4), 'saldo_bcv', round(v_saldo, 4)
  );
end;
$fn$;

revoke all on function public.nota_de_entrega_con_abonos(text, bigint) from public, anon;
grant execute on function public.nota_de_entrega_con_abonos(text, bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
