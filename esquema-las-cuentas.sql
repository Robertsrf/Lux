-- =====================================================================
-- #80 · esquema-las-cuentas.sql
-- Las cuentas: todo el dinero en un sitio (pedido del dueño del 15/12/2026:
-- "verlo línea por línea, por día, completo de gastos: de dónde sale el
-- dinero, cuánto se ha ganado de cada pieza, cuánto se ha reinvertido con
-- los nuevos envíos"; diseño en
-- docs/superpowers/specs/2026-12-15-las-cuentas-design.md).
-- Depende del 79. Se puede correr varias veces.
--
-- QUÉ HACE
-- No crea tablas: solo funciones de lectura, sobre las reglas que ya hay.
-- 1. EL LIBRO. `caja_flujo` gana al final `momento`, `venta_id`,
--    `abono_id` y `caja_id` (mismas filas; se borra y se crea).
--    `salidas_capital` (interna) da una fila por lote (mercancía y
--    exhibidores, con su flete) y por inversión, con la regla de día y
--    tasas que tenía `flujo_negocio`; `flujo_negocio` (misma firma, mismo
--    resultado) ahora las suma de ahí. `libro_movimientos` (interna) junta
--    las dos, una fila por movimiento con su detalle, y `admin_libro` la da
--    al administrador con el saldo de lo anterior.
-- 2. MESES, PIEZAS Y REINVERTIDO. `te_dejo_lineas` (interna) es la cuenta
--    de lo que dejó cada línea vendida, la misma de `plan_ventas`:
--    cobrado − mercancía y flete (congelados al vender) − empaque.
--    `admin_cuentas_meses`, `admin_cuentas_piezas`, `admin_cuentas_lineas`
--    y `admin_reinvertido`, solo del administrador.
--
-- DEBERÍA DAR
--   Como administrador, `select count(*) from admin_libro(null, null)`
--   responde; como vendedora, "Solo un administrador...".
--   La suma de `quedo` de `admin_cuentas_meses(null, null)` es el `bcv` de
--   la fila `dinero` de `admin_flujo()`.
-- Probado en PGlite con la instalación entera (ver INSTALACION.md, #80).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. EL LIBRO
-- ---------------------------------------------------------------------

-- Dinero de una cifra, como se escribe aquí: "1.234,50".
create or replace function cifra_ve(p numeric)
returns text
language sql
immutable
set search_path = public
as $fn$
  select translate(to_char(round(coalesce(p, 0), 2), 'FM999,999,999,990.00'), ',.', '.,');
$fn$;
revoke all on function cifra_ve(numeric) from public, anon, authenticated;

-- caja_flujo: las mismas filas de siempre, con sus ids al final.
drop function if exists caja_flujo(date, date);
create function caja_flujo(p_desde date, p_hasta date)
returns table (
  fecha         date,
  metodo        metodo_pago,
  tipo          text,
  origen        text,
  categoria     text,
  bs            numeric,
  usd           numeric,
  bcv           numeric,
  por_verificar boolean,
  binance       numeric,
  momento       timestamptz,
  venta_id      bigint,
  abono_id      bigint,
  caja_id       bigint
)
language sql
stable
security definer
set search_path = public
as $fn$
  with r as (
    select (p_desde::timestamp at time zone 'America/Caracas')       as desde,
           ((p_hasta + 1)::timestamp at time zone 'America/Caracas') as hasta
  )
  select (v.fecha at time zone 'America/Caracas')::date,
         v.metodo,
         'entrada',
         'venta',
         null::text,
         v.total_bs,
         case when metodo_en_dolares(v.metodo) then v.total_usd end,
         v.total_bs / nullif(v.tasa_bcv_usada, 0),
         v.por_verificar,
         v.total_usd,
         v.fecha,
         v.id,
         null::bigint,
         null::bigint
    from ventas v, r
   where not v.anulada
     and not v.pago_parcial
     and v.devolucion_de is null
     and v.fecha >= r.desde and v.fecha < r.hasta
  union all
  select (a.fecha at time zone 'America/Caracas')::date,
         a.metodo,
         'entrada',
         'abono',
         null::text,
         a.monto_bs,
         a.monto_usd,
         a.monto_bcv,
         a.verificado_en is null,
         a.monto_bs / nullif(a.tasa_venta, 0),
         a.fecha,
         a.venta_id,
         a.id,
         null::bigint
    from abonos a
    left join ventas v on v.id = a.venta_id
    cross join r
   where a.anulado_en is null
     -- #71: los de una venta a crédito anulada diciendo qué pasó con el
     -- dinero siguen en su día: llegaron de verdad.
     and (v.id is null or not v.anulada or v.credito_cierre is not null)
     and (a.origen = 'tienda' or a.verificado_en is not null)
     and a.fecha >= r.desde and a.fecha < r.hasta
  union all
  select c.fecha,
         c.metodo,
         c.tipo,
         'anotado',
         c.categoria,
         c.monto_bs,
         c.monto_usd,
         c.monto_bcv,
         false,
         c.monto_bs / nullif(c.tasa_venta, 0),
         case when dia_ve(c.registrado_en) = c.fecha then c.registrado_en
              else (c.fecha + time '12:00') at time zone 'America/Caracas' end,
         null::bigint,
         null::bigint,
         c.id
    from caja_movimientos c
   where c.anulado_en is null
     and c.fecha between p_desde and p_hasta;
$fn$;
revoke all on function caja_flujo(date, date) from public, anon, authenticated;

-- Lo que salió en lotes (mercancía y exhibidores, cada uno con su parte del
-- flete) y en inversiones, una fila por cada uno. La regla que tenía
-- flujo_negocio: el día de un lote es el más temprano entre su llegada y
-- cuándo se cargó; a bolívares con lo que se pagó el dólar (su
-- tasa_binance_compra) y a $ BCV con la tasa BCV de ese día. Sin redondear:
-- quien la suma, redondea. Las filas en cero se quedan (flujo_negocio las
-- cuenta); el libro las salta.
create or replace function salidas_capital(p_desde date, p_hasta date)
returns table (dia date, momento timestamptz, concepto text, lote_id bigint, inversion_id bigint,
               detalle text, bs numeric, binance numeric, bcv numeric)
language sql
stable
security definer
set search_path = public
as $fn$
  with lote as (
    select l.*, least(l.fecha_llegada, dia_ve(l.creado_en)) as d
      from lotes l
  ),
  lote_t as (
    select l.*, (select x.tasa_bcv from tasas_del_dia(l.d) x) as t_bcv,
           case when dia_ve(l.creado_en) = l.d then l.creado_en
                else (l.d + time '12:00') at time zone 'America/Caracas' end as m
      from lote l
     where l.d between p_desde and p_hasta
  )
  select d, m, 'mercancia', id, null::bigint,
         codigo || ' · mercancía $' || cifra_ve(costo_mercancia_usd) || ' + flete $'
                || cifra_ve(flete_mercancia_usd) || ' Binance',
         (costo_mercancia_usd + flete_mercancia_usd) * tasa_binance_compra,
         costo_mercancia_usd + flete_mercancia_usd,
         (costo_mercancia_usd + flete_mercancia_usd) * tasa_binance_compra / t_bcv
    from lote_t
  union all
  select d, m, 'exhibidores', id, null::bigint,
         codigo || ' · exhibidores $' || cifra_ve(costo_exhibidores_usd) || ' + flete $'
                || cifra_ve(costo_flete_usd - flete_mercancia_usd) || ' Binance',
         (costo_exhibidores_usd + costo_flete_usd - flete_mercancia_usd) * tasa_binance_compra,
         costo_exhibidores_usd + costo_flete_usd - flete_mercancia_usd,
         (costo_exhibidores_usd + costo_flete_usd - flete_mercancia_usd) * tasa_binance_compra / t_bcv
    from lote_t
  union all
  select i.fecha,
         case when dia_ve(i.creado_en) = i.fecha then i.creado_en
              else (i.fecha + time '12:00') at time zone 'America/Caracas' end,
         'mobiliario', null::bigint, i.id, i.nombre,
         case when i.moneda = 'bcv' then i.monto_usd * t.tasa_bcv else i.monto_usd * t.tasa_venta end,
         case when i.moneda = 'bcv' then i.monto_usd * t.tasa_bcv / t.tasa_venta else i.monto_usd end,
         case when i.moneda = 'bcv' then i.monto_usd else i.monto_usd * t.tasa_venta / t.tasa_bcv end
    from inversiones i cross join lateral tasas_del_dia(i.fecha) t
   where i.activo and i.fecha between p_desde and p_hasta;
$fn$;
revoke all on function salidas_capital(date, date) from public, anon, authenticated;

-- flujo_negocio: la misma firma y el mismo resultado; lo que salió en lotes
-- e inversiones lo suma de salidas_capital (una regla, un sitio).
create or replace function flujo_negocio(p_desde date default null, p_hasta date default null)
returns table (orden int, grupo text, concepto text, bs numeric, binance numeric, bcv numeric)
language plpgsql
stable
security definer
set search_path = public
as $fn$
#variable_conflict use_column
declare
  v_desde date := coalesce(p_desde, date '2000-01-01');
  v_hasta date := coalesce(p_hasta, hoy_ve());
  v_t_bcv   numeric;
  v_t_venta numeric;
begin
  select t.tasa_bcv, t.tasa_venta into v_t_bcv, v_t_venta from tasas t where t.vigente limit 1;
  if v_t_bcv is null then
    select x.tasa_bcv, x.tasa_venta into v_t_bcv, v_t_venta from tasas_del_dia(hoy_ve()) x;
  end if;

  return query
  with
  lote as (
    select l.*, least(l.fecha_llegada, dia_ve(l.creado_en)) as dia,
           (select x.tasa_bcv from tasas_del_dia(least(l.fecha_llegada, dia_ve(l.creado_en))) x) as t_bcv
      from lotes l
  ),
  capital as (
    select * from salidas_capital(v_desde, v_hasta)
  ),
  salio_lotes as (
    select k.concepto, sum(k.bs) as bs, sum(k.binance) as binance, sum(k.bcv) as bcv
      from capital k where k.concepto in ('mercancia', 'exhibidores') group by k.concepto
  ),
  salio_inv as (
    select k.concepto, sum(k.bs) as bs, sum(k.binance) as binance, sum(k.bcv) as bcv
      from capital k where k.concepto = 'mobiliario' group by k.concepto
  ),
  caja as (
    select * from caja_flujo(v_desde, v_hasta)
  ),
  filas as (
    select 10 as orden, 'salio'::text as grupo, s.concepto, s.bs, s.binance, s.bcv from salio_lotes s
    union all
    select 20, 'salio', s.concepto, s.bs, s.binance, s.bcv from salio_inv s
    union all
    select 30, 'salio', 'caja:' || c.categoria, sum(c.bs), sum(c.binance), sum(c.bcv)
      from caja c where c.tipo = 'salida' group by c.categoria
    union all
    select 40, 'entro', 'ventas', sum(c.bs), sum(c.binance), sum(c.bcv) from caja c where c.origen = 'venta'
    union all
    select 41, 'entro', 'abonos', sum(c.bs), sum(c.binance), sum(c.bcv) from caja c where c.origen = 'abono'
    union all
    select 42, 'entro', 'caja:' || c.categoria, sum(c.bs), sum(c.binance), sum(c.bcv)
      from caja c where c.tipo = 'entrada' and c.origen = 'anotado' group by c.categoria
  ),
  sin_comprobar as (
    select sum(c.bs) as bs, sum(c.binance) as binance, sum(c.bcv) as bcv
      from caja c where c.tipo = 'entrada' and c.por_verificar
  ),
  dinero as (
    select sum(case when f.grupo = 'entro' then 1 else -1 end * coalesce(f.bs, 0))      as bs,
           sum(case when f.grupo = 'entro' then 1 else -1 end * coalesce(f.binance, 0)) as binance,
           sum(case when f.grupo = 'entro' then 1 else -1 end * coalesce(f.bcv, 0))     as bcv
      from filas f
  ),
  -- La mercancía a lo que costó, con las tasas de su lote (las mismas con
  -- que salió), para que lo comprado, lo vendido, lo que hay y lo que viene
  -- se resten en la misma moneda. Sin lote, las de hoy.
  costo_m as (
    select m.id, m.costo_puesto_usd as c,
           coalesce(l.tasa_binance_compra, v_t_venta) as t_compra,
           coalesce(l.t_bcv, v_t_bcv) as t_bcv
      from modelos m left join lote l on l.id = m.lote_id
  ),
  en_tienda as (
    select sum(e.cantidad * c.c * c.t_compra) as bs, sum(e.cantidad * c.c) as binance,
           sum(e.cantidad * c.c * c.t_compra / c.t_bcv) as bcv
      from existencias e join costo_m c on c.id = e.modelo_id
  ),
  en_camino as (
    select sum(p.cantidad * c.c * c.t_compra) as bs, sum(p.cantidad * c.c) as binance,
           sum(p.cantidad * c.c * c.t_compra / c.t_bcv) as bcv
      from por_llegar p
      join lotes l on l.id = p.lote_id and l.en_camino
      join costo_m c on c.id = p.modelo_id
  ),
  vendido as (
    select sum(i.cantidad * i.costo_puesto_usd_snap * c.t_compra) as bs,
           sum(i.cantidad * i.costo_puesto_usd_snap) as binance,
           sum(i.cantidad * i.costo_puesto_usd_snap * c.t_compra / c.t_bcv) as bcv
      from venta_items i
      join ventas v on v.id = i.venta_id and not v.anulada
      join costo_m c on c.id = i.modelo_id
  ),
  comprado as (
    select sum((costo_mercancia_usd + flete_mercancia_usd) * tasa_binance_compra) as bs,
           sum(costo_mercancia_usd + flete_mercancia_usd) as binance,
           sum((costo_mercancia_usd + flete_mercancia_usd) * tasa_binance_compra / t_bcv) as bcv
      from lote
  ),
  -- A la etiqueta de hoy: lo que está a la venta (activo y con precio).
  etiqueta as (
    select sum(e.cantidad * coalesce(m.precio_override_usd, g.precio_usd)) as bcv
      from existencias e
      join modelos m on m.id = e.modelo_id and m.activo
      left join grupos_precio g on g.id = m.grupo_precio_id
     where coalesce(m.precio_override_usd, g.precio_usd) is not null
  ),
  -- Lo que ya pagaron pedidos que todavía apartan sus piezas: está en lo
  -- que entró y la pieza sigue en la tienda; si no se resta, saldría dos
  -- veces en "si se vende todo". La misma regla que apartadas_de.
  abonado as (
    select sum(a.monto_bs) as bs, sum(a.monto_bs / nullif(a.tasa_venta, 0)) as binance, sum(a.monto_bcv) as bcv
      from abonos a
     where a.anulado_en is null
       and (a.origen = 'tienda' or a.verificado_en is not null)
       and (   exists (select 1 from reservas r
                        where r.id = a.reserva_id and r.venta_id is null and r.cerrada_en is null
                          and (   (r.estado = 'abierta' and r.expira_en > now())
                               or (r.estado = 'confirmada'
                                   and (r.pagado_en is not null or r.vence_apartado_en is null
                                        or r.vence_apartado_en > now()))))
            or exists (select 1 from apartados p
                        where p.id = a.apartado_id and p.venta_id is null and p.estado = 'abierto'
                          and p.cerrado_en is null and p.expira_en > now()))
  ),
  deben as (
    select sum(falta_bcv_de(v.id)) as bcv
      from ventas v
     where v.pago_parcial and v.por_verificar and not v.anulada and v.devolucion_de is null
  ),
  queda as (
    select 60 as orden, 'dinero'::text as concepto, d.bs, d.binance, d.bcv from dinero d
    union all
    select 61, 'mercancia_costo', coalesce(t.bs, 0), coalesce(t.binance, 0), coalesce(t.bcv, 0) from en_tienda t
    union all
    select 62, 'mercancia_en_camino', coalesce(c.bs, 0), coalesce(c.binance, 0), coalesce(c.bcv, 0) from en_camino c
    union all
    select 63, 'mercancia_sin_rastro',
           coalesce(k.bs, 0) - coalesce(v.bs, 0) - coalesce(t.bs, 0) - coalesce(c.bs, 0),
           coalesce(k.binance, 0) - coalesce(v.binance, 0) - coalesce(t.binance, 0) - coalesce(c.binance, 0),
           coalesce(k.bcv, 0) - coalesce(v.bcv, 0) - coalesce(t.bcv, 0) - coalesce(c.bcv, 0)
      from comprado k, vendido v, en_tienda t, en_camino c
    union all
    -- Lo que se mide hoy: de $ BCV a bolívares y a $ Binance con la tasa vigente.
    select 64, 'mercancia_etiqueta', coalesce(e.bcv, 0) * v_t_bcv, coalesce(e.bcv, 0) * v_t_bcv / v_t_venta,
           coalesce(e.bcv, 0) from etiqueta e
    union all
    select 65, 'abonado_sin_entregar', -coalesce(a.bs, 0), -coalesce(a.binance, 0), -coalesce(a.bcv, 0) from abonado a
    union all
    select 66, 'te_deben', coalesce(d.bcv, 0) * v_t_bcv, coalesce(d.bcv, 0) * v_t_bcv / v_t_venta,
           coalesce(d.bcv, 0) from deben d
  ),
  todo as (
    select f.orden, f.grupo, f.concepto, f.bs, f.binance, f.bcv from filas f where f.bs is not null
    union all
    select 50, 'nota', 'entro_sin_comprobar', coalesce(s.bs, 0), coalesce(s.binance, 0), coalesce(s.bcv, 0)
      from sin_comprobar s
    union all
    select q.orden, 'queda', q.concepto, q.bs, q.binance, q.bcv from queda q
    union all
    select 67, 'queda', 'si_se_vende', sum(q.bs), sum(q.binance), sum(q.bcv)
      from queda q where q.concepto in ('dinero', 'mercancia_etiqueta', 'abonado_sin_entregar', 'te_deben')
  )
  select t.orden, t.grupo, t.concepto, round(t.bs, 2), round(t.binance, 2), round(t.bcv, 2)
    from todo t
   order by t.orden, t.concepto;
end;
$fn$;
revoke all on function flujo_negocio(date, date) from public, anon, authenticated;

-- El nombre de una pieza como se dice: "Cadena cubana 45 cm".
create or replace function nombre_pieza(p_modelo bigint)
returns text
language sql
stable
set search_path = public
as $fn$
  select m.nombre || coalesce(' ' || nullif(btrim(m.variante), ''), '') from modelos m where m.id = p_modelo;
$fn$;
revoke all on function nombre_pieza(bigint) from public, anon, authenticated;

-- Una fila por movimiento de dinero: lo de caja_flujo (ventas cobradas
-- completas, cada abono el día que llegó, lo anotado en la caja) y lo de
-- salidas_capital (lotes e inversiones). Montos positivos; `signo` +1 si
-- entra, −1 si sale.
create or replace function libro_movimientos(p_desde date, p_hasta date)
returns table (dia date, momento timestamptz, tipo text, categoria text, metodo text, signo int,
               bs numeric, binance numeric, bcv numeric, por_verificar boolean,
               venta_id bigint, reserva_id bigint, apartado_id bigint, lote_id bigint,
               caja_id bigint, inversion_id bigint, detalle text)
language sql
stable
security definer
set search_path = public
as $fn$
  select c.fecha, c.momento,
         case when c.origen = 'venta' then 'venta'
              when c.origen = 'abono' then 'abono'
              when c.categoria in ('retiro', 'aporte', 'devolucion', 'otro_ingreso') then c.categoria
              when c.tipo = 'entrada' then 'otro_ingreso'
              else 'gasto' end,
         c.categoria, c.metodo::text,
         case when c.tipo = 'entrada' then 1 else -1 end,
         c.bs, c.binance, c.bcv, c.por_verificar,
         coalesce(c.venta_id, a.venta_id), a.reserva_id, a.apartado_id, null::bigint,
         c.caja_id, null::bigint,
         case
           when c.origen = 'venta' then
             (select string_agg(nombre_pieza(i.modelo_id) || ' ×' || i.cantidad, ', ' order by i.id)
                from venta_items i where i.venta_id = c.venta_id and i.cantidad <> 0)
             || coalesce(' · ' || (select coalesce(k.nombre_completo, v.cliente_nombre)
                                     from ventas v left join clientes k on k.id = v.cliente_id
                                    where v.id = c.venta_id), '')
           when c.origen = 'abono' then
             case when a.reserva_id is not null then
                    'Pedido LX-' || upper(left(replace((select r.token::text from reservas r where r.id = a.reserva_id), '-', ''), 6))
                  when a.apartado_id is not null then 'Pedido de revendedor #' || a.apartado_id
                  else 'Venta #' || a.venta_id end
           else (select m.concepto from caja_movimientos m where m.id = c.caja_id)
         end
    from caja_flujo(p_desde, p_hasta) c
    left join abonos a on a.id = c.abono_id
  union all
  select k.dia, k.momento,
         case k.concepto when 'mercancia' then 'lote_mercancia'
                         when 'exhibidores' then 'lote_exhibidores'
                         else 'inversion' end,
         null::text, null::text, -1,
         k.bs, k.binance, k.bcv, false,
         null::bigint, null::bigint, null::bigint, k.lote_id, null::bigint, k.inversion_id, k.detalle
    from salidas_capital(p_desde, p_hasta) k
   where k.bs <> 0;
$fn$;
revoke all on function libro_movimientos(date, date) from public, anon, authenticated;

-- El libro del administrador. Con `p_desde`, el primer renglón es
-- 'saldo_anterior': todo lo de antes, neto (signo +1 si quedó a favor).
create or replace function admin_libro(p_desde date default null, p_hasta date default null)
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
      from libro_movimientos(date '2000-01-01', p_desde - 1) l;
  end if;

  return query
  select l.dia, l.momento, l.tipo, l.categoria, l.metodo, l.signo,
         round(l.bs, 2), round(l.binance, 2), round(l.bcv, 2), l.por_verificar,
         l.venta_id, l.reserva_id, l.apartado_id, l.lote_id, l.caja_id, l.inversion_id, l.detalle
    from libro_movimientos(coalesce(p_desde, date '2000-01-01'), v_hasta) l
   order by l.momento, l.tipo;
end;
$fn$;
revoke all on function admin_libro(date, date) from public, anon;
grant execute on function admin_libro(date, date) to authenticated;

notify pgrst, 'reload schema';
