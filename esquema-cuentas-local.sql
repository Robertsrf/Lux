-- =====================================================================
-- #82 · esquema-cuentas-local.sql
-- La inversión del local, aparte en Las cuentas (pedido del dueño del
-- 15/12/2026: "la inversión de cosas del local, mobiliario, etc. debe ir
-- ahí pero que salga aparte de la cuenta general: necesitamos ver bien el
-- flujo de todo y aparte cuánto se ha pagado de eso").
-- Depende del 81. Se puede correr varias veces.
--
-- QUÉ HACE
-- `admin_libro` gana `p_local boolean default null` al final:
--   null  · todo, como antes (el navegador de antes manda dos argumentos);
--   false · el flujo sin lo del local (exhibidores de los lotes e
--           Inversiones), con su saldo anterior sin ello;
--   true  · solo lo del local, con lo invertido antes como saldo anterior.
-- Se borra la firma de dos y se crea la de tres: una sola. Mismas reglas
-- (libro_movimientos), mismo guardián.
--
-- DEBERÍA DAR
--   Para cualquier período, el neto de false + el de true = el de null.
--   Como vendedora, `select * from admin_libro(null, null, true)` falla.
-- =====================================================================

drop function if exists admin_libro(date, date);

create or replace function admin_libro(p_desde date default null, p_hasta date default null, p_local boolean default null)
returns table (dia date, momento timestamptz, tipo text, categoria text, metodo text, signo int,
               bs numeric, binance numeric, bcv numeric, por_verificar boolean,
               venta_id bigint, reserva_id bigint, apartado_id bigint, lote_id bigint,
               caja_id bigint, inversion_id bigint, detalle text)
language plpgsql
stable
security definer
set search_path = public
as $fn$
#variable_conflict use_column
declare
  v_hasta date := coalesce(p_hasta, hoy_ve());
begin
  if not es_admin() then
    raise exception 'Solo un administrador ve las cuentas.';
  end if;
  if p_desde is not null and p_desde > v_hasta then
    raise exception 'El período no es válido: la fecha de inicio va antes que la final.';
  end if;

  if p_desde is not null then
    return query
    select p_desde - 1, null::timestamptz, 'saldo_anterior'::text, null::text, null::text,
           case when coalesce(sum(l.signo * l.bcv), 0) < 0 then -1 else 1 end,
           round(abs(coalesce(sum(l.signo * l.bs), 0)), 2),
           round(abs(coalesce(sum(l.signo * l.binance), 0)), 2),
           round(abs(coalesce(sum(l.signo * l.bcv), 0)), 2),
           false, null::bigint, null::bigint, null::bigint, null::bigint, null::bigint, null::bigint,
           null::text
      from libro_movimientos(date '2000-01-01', p_desde - 1) l
     where p_local is null or (l.tipo in ('lote_exhibidores', 'inversion')) = p_local;
  end if;

  return query
  select l.dia, l.momento, l.tipo, l.categoria, l.metodo, l.signo,
         round(l.bs, 2), round(l.binance, 2), round(l.bcv, 2), l.por_verificar,
         l.venta_id, l.reserva_id, l.apartado_id, l.lote_id, l.caja_id, l.inversion_id, l.detalle
    from libro_movimientos(coalesce(p_desde, date '2000-01-01'), v_hasta) l
   where p_local is null or (l.tipo in ('lote_exhibidores', 'inversion')) = p_local
   order by l.momento, l.tipo;
end;
$fn$;
revoke all on function admin_libro(date, date, boolean) from public, anon;
grant execute on function admin_libro(date, date, boolean) to authenticated;

notify pgrst, 'reload schema';
