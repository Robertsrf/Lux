-- #88. Cuentas reconocidas y equivalencias históricas. Depende de #87.
begin;
set local search_path = public, lux_interno, extensions;

alter table public.venta_items
  add column if not exists empaque_bcv_snap numeric(12,4) check (empaque_bcv_snap >= 0),
  add column if not exists empaque_reutilizable boolean not null default false;

alter table public.ventas
  add column if not exists extra_tipo text check (extra_tipo in ('fuera_catalogo','recuperacion_descuento')),
  add column if not exists extra_oferta_codigo_id bigint;

alter table public.lotes
  add column if not exists tasa_bcv_compra numeric(12,4) check (tasa_bcv_compra > 0),
  add column if not exists fecha_pago_compra date,
  add column if not exists comprobante_compra text;

alter table public.inversiones
  add column if not exists tasa_bcv_pago numeric(12,4) check (tasa_bcv_pago > 0),
  add column if not exists tasa_binance_pago numeric(12,4) check (tasa_binance_pago > 0),
  add column if not exists comprobante_pago text;

create or replace function lux_interno.congelar_empaque()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.cantidad > 0 then
    new.empaque_bcv_snap := case when new.es_dije then 0 else
      coalesce((select valor from configuracion where clave = 'empaque_por_pieza_usd'), 0) end;
  elsif new.devuelve_item_id is not null then
    select empaque_bcv_snap into new.empaque_bcv_snap from venta_items where id = new.devuelve_item_id;
  end if;
  return new;
end;
$$;

drop trigger if exists zz_congelar_empaque on public.venta_items;
create trigger zz_congelar_empaque before insert on public.venta_items
for each row execute function lux_interno.congelar_empaque();

-- El libro conserva los montos originales en sus fuentes. Con este lector,
-- todos los acumulados de caja suman las mismas cifras a dos decimales.
create or replace function lux_interno.pagos_por_verificar(p_desde date, p_hasta date)
returns table(bs numeric, binance numeric, bcv numeric)
language sql stable set search_path = public as $$
  select round(v.total_bs, 2), round(v.total_usd, 2), round(v.total_bs / v.tasa_bcv_usada, 2)
    from ventas v
   where not v.anulada and v.devolucion_de is null and not v.pago_parcial and v.por_verificar
     and not exists (select 1 from abonos a where a.venta_id = v.id and a.anulado_en is null)
     and dia_ve(v.fecha) between p_desde and p_hasta
  union all
  select round(a.monto_bs, 2), round(a.monto_bs / nullif(a.tasa_venta,0), 2), round(a.monto_bcv, 2)
    from abonos a
    left join ventas v on v.id = a.venta_id
   where a.anulado_en is null and a.verificado_en is null
     and (v.id is null or not v.anulada)
     and dia_ve(a.fecha) between p_desde and p_hasta;
$$;

-- Costo exacto asignado por FIFO. Un retiro en una venta aún editable reduce
-- las asignaciones activas. Una nota de crédito tiene su propia asignación.
create or replace view lux_interno.costo_lineas_venta as
select i.id as item_id,
       case when i.cantidad_sin_costo_snap is null or (o.id is not null and o.cantidad_sin_costo_snap is null) then i.costo_puesto_usd_snap * i.cantidad
            else coalesce(x.costo, 0) end as mercancia_binance,
       case when o.id is not null and o.cantidad_sin_costo_snap is null then 0 else coalesce(x.sin_costo, 0) end as unidades_sin_costo,
       case when i.cantidad < 0 and not i.empaque_reutilizable then 0
            when i.es_dije then 0
            else i.empaque_bcv_snap * i.cantidad end as empaque_bcv,
       i.cantidad * coalesce(i.costo_operativo_usd_snap, 0) as operativo_referencia_bcv
  from venta_items i
  left join venta_items o on o.id=i.devuelve_item_id
  left join lateral (
    select sum(q.signo * q.cantidad * (c.mercancia_usd + c.flete_usd)) as costo,
           coalesce(sum(q.signo * q.cantidad) filter (where c.mercancia_usd is null or c.flete_usd is null), 0) as sin_costo
      from (
        select m.capa_id, m.cantidad, case when m.tipo = 'venta' then 1 else -1 end as signo
          from lux_interno.movimientos_stock m where m.venta_item_id = i.id
        union all
        select r.capa_id, r.cantidad, -1
          from lux_interno.movimientos_stock m join lux_interno.movimientos_stock r on r.revierte_id = m.id
         where m.venta_item_id = i.id and m.tipo = 'venta' and r.venta_item_id is null
      ) q join lux_interno.capas_stock c on c.id = q.capa_id
  ) x on i.cantidad_sin_costo_snap is not null;

create or replace view lux_interno.resultado_ventas as
select v.id, v.fecha, v.devolucion_de, v.tasa_bcv_usada as bcv, v.tasa_venta_usada as binance,
       v.total_bs as facturado_bs,
       coalesce(m.piezas, 0) as piezas,
       coalesce(m.mercancia_binance, 0) as mercancia_binance,
       coalesce(m.empaque_bcv, 0) as empaque_bcv,
       coalesce(m.operativo_referencia_bcv, 0) as operativo_referencia_bcv,
       coalesce(m.sin_costo, 0) as unidades_sin_costo,
       coalesce(m.sin_empaque, 0) as unidades_sin_empaque,
       case when v.extra_tipo = 'recuperacion_descuento' then 0 else v.extra_bs end as extra_sin_costo_bs,
       (v.total_bs - case when v.extra_tipo = 'recuperacion_descuento' then 0 else v.extra_bs end)
         / v.tasa_bcv_usada - coalesce(m.mercancia_binance, 0) * v.tasa_venta_usada / v.tasa_bcv_usada
         - coalesce(m.empaque_bcv, 0) as contribucion_parcial_bcv
  from ventas v left join lateral (
    select sum(i.cantidad) as piezas, sum(c.mercancia_binance) as mercancia_binance,
           sum(c.empaque_bcv) as empaque_bcv, sum(c.operativo_referencia_bcv) as operativo_referencia_bcv,
           sum(abs(c.unidades_sin_costo)) as sin_costo, sum(abs(i.cantidad)) filter (where c.empaque_bcv is null) as sin_empaque
      from venta_items i join lux_interno.costo_lineas_venta c on c.item_id = i.id
     where i.venta_id = v.id and i.cantidad <> 0
  ) m on true
 where not v.anulada;

create or replace view public.v_ventas_por_dia with (security_invoker = off) as
select dia_ve(v.fecha) as dia,
       count(*) filter (where v.devolucion_de is null) as ventas,
       coalesce(sum(v.piezas), 0)::numeric as piezas,
       sum(v.facturado_bs) as total_bs,
       sum(v.facturado_bs / v.bcv) as total_usd,
       sum(v.mercancia_binance * v.binance / v.bcv + v.operativo_referencia_bcv) as costo_usd,
       sum(v.contribucion_parcial_bcv + v.empaque_bcv - v.operativo_referencia_bcv) as ganancia_usd,
       sum(v.mercancia_binance * v.binance / v.bcv) as mercancia_usd,
       sum(v.contribucion_parcial_bcv) as contribucion_usd,
       sum(v.extra_sin_costo_bs / v.bcv) as extra_bcv,
       sum(v.unidades_sin_costo) as unidades_sin_costo,
       sum(v.unidades_sin_empaque) as unidades_sin_empaque
  from lux_interno.resultado_ventas v
 where es_admin()
 group by dia_ve(v.fecha);

create or replace function public.admin_resumen_cuentas(p_desde date default null, p_hasta date default null)
returns jsonb language plpgsql stable security definer set search_path = public, lux_interno as $$
declare
  v_desde date := coalesce(p_desde, date '2000-01-01');
  v_hasta date := coalesce(p_hasta, hoy_ve());
  v_salida jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador ve las cuentas.'; end if;
  if v_desde > v_hasta then raise exception 'La fecha inicial debe ser anterior o igual a la final.'; end if;
  with v as (
    select coalesce(sum(facturado_bs / bcv), 0) as facturado_bcv,
           coalesce(sum(contribucion_parcial_bcv), 0) as contribucion_bcv,
           coalesce(sum(unidades_sin_costo), 0) as unidades_sin_costo,
           coalesce(sum(unidades_sin_empaque), 0) as unidades_sin_empaque,
           coalesce(sum(extra_sin_costo_bs / bcv), 0) as extras_sin_costo_bcv
      from resultado_ventas where dia_ve(fecha) between v_desde and v_hasta
  ), caja as (
    select coalesce(sum(bcv) filter (where tipo in ('venta','abono')), 0) as cobrado_bcv,
           coalesce(sum(bcv) filter (where tipo = 'devolucion'), 0) as devuelto_bcv,
           coalesce(sum(bcv) filter (where tipo = 'aporte'), 0) as aportado_bcv,
           coalesce(sum(bcv) filter (where tipo = 'gasto' and categoria not in ('mercancia','empaque')), 0) as gastos_bcv,
           coalesce(sum(signo * bcv) filter (where tipo not in ('lote_mercancia','lote_exhibidores','inversion')), 0) as caja_registrada_bcv,
           count(*) filter (where bcv is null) as equivalencias_pendientes
      from libro_movimientos(v_desde, v_hasta) where not por_verificar
  ), pendiente as (
    select coalesce(sum(bs),0) as bs, coalesce(sum(binance),0) as binance, coalesce(sum(bcv),0) as bcv
      from pagos_por_verificar(v_desde, v_hasta)
  )
  select jsonb_build_object('facturado_bcv',round(v.facturado_bcv,2),
    'cobrado_bcv',caja.cobrado_bcv,'devuelto_bcv',caja.devuelto_bcv,'aportado_bcv',caja.aportado_bcv,
    'pendiente_bs',pendiente.bs,'pendiente_binance',pendiente.binance,'pendiente_bcv',pendiente.bcv,
    'caja_registrada_bcv',caja.caja_registrada_bcv,'contribucion_bcv',round(v.contribucion_bcv,2),
    'resultado_registrado_bcv', round(v.contribucion_bcv-caja.gastos_bcv,2),'gastos_registrados_bcv',caja.gastos_bcv,
    'unidades_sin_costo',v.unidades_sin_costo,'unidades_sin_empaque',v.unidades_sin_empaque,
    'extras_sin_costo_bcv',round(v.extras_sin_costo_bcv,2),'equivalencias_pendientes',caja.equivalencias_pendientes)
    into v_salida from v cross join caja cross join pendiente;
  return v_salida;
end;
$$;

create or replace function public.admin_documentar_compra_lote(
  p_lote_id bigint, p_fecha date, p_tasa_bcv numeric, p_comprobante text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador documenta una compra.'; end if;
  if p_fecha is null or p_fecha > hoy_ve() or p_tasa_bcv is null or p_tasa_bcv <= 0 or p_tasa_bcv = 'NaN'::numeric
      or nullif(btrim(p_comprobante), '') is null then
    raise exception 'Indica fecha efectiva, tasa BCV y comprobante de compra.';
  end if;
  update lotes set fecha_pago_compra = p_fecha, tasa_bcv_compra = p_tasa_bcv, comprobante_compra = btrim(p_comprobante)
   where id = p_lote_id and (comprobante_compra is null or
      (fecha_pago_compra, tasa_bcv_compra, comprobante_compra) is not distinct from (p_fecha, p_tasa_bcv, btrim(p_comprobante)));
  if not found then raise exception 'El lote ya tiene un comprobante distinto o dejó de estar disponible.'; end if;
end;
$$;

revoke all on function lux_interno.congelar_empaque(), lux_interno.pagos_por_verificar(date,date) from public, anon, authenticated;
revoke all on function public.admin_resumen_cuentas(date,date), public.admin_documentar_compra_lote(bigint,date,numeric,text) from public, anon, authenticated;
grant execute on function public.admin_resumen_cuentas(date,date), public.admin_documentar_compra_lote(bigint,date,numeric,text) to authenticated;
create or replace function lux_interno.tipificar_extra()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.extra_bs <> 0 and new.extra_tipo is null then
    if new.devolucion_de is null then
      new.extra_tipo := 'fuera_catalogo';
    else
      select i.oferta_codigo_id into new.extra_oferta_codigo_id
        from venta_items i where i.venta_id = new.id and i.oferta_codigo_id is not null
       order by i.id limit 1;
      if new.extra_oferta_codigo_id is not null then new.extra_tipo := 'recuperacion_descuento'; end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists tipificar_extra on ventas;
create trigger tipificar_extra before insert or update of extra_bs on ventas
for each row execute function lux_interno.tipificar_extra();
revoke all on function lux_interno.tipificar_extra() from public, anon, authenticated;

create or replace function public.te_dejo_lineas(p_desde date, p_hasta date)
returns table(venta_id bigint, item_id bigint, dia date, momento timestamptz, modelo_id bigint,
  familia bigint, cantidad integer, es_dije boolean, motivo_rebaja text,
  cobrado_bs numeric, cobrado_binance numeric, cobrado_bcv numeric,
  mercancia_bs numeric, mercancia_binance numeric, mercancia_bcv numeric,
  empaque_bs numeric, empaque_binance numeric, empaque_bcv numeric,
  te_dejo_bs numeric, te_dejo_binance numeric, te_dejo_bcv numeric)
language sql stable security definer set search_path = public, lux_interno as $$
  with l as (
    select v.id as venta_id, i.id as item_id, dia_ve(v.fecha) as dia, v.fecha,
           i.modelo_id, coalesce(m.familia_id,m.id) as familia, i.cantidad, i.es_dije, i.motivo_rebaja,
           v.tasa_bcv_usada as tb, v.tasa_venta_usada as tv, i.precio_unitario_bs*i.cantidad as cob_bs,
           c.mercancia_binance as mer_bin, c.empaque_bcv as emp_bcv,
           i.precio_unitario_bs*i.cantidad - c.mercancia_binance*v.tasa_venta_usada -
             coalesce(c.empaque_bcv,0)*v.tasa_bcv_usada as contrib_bs
      from ventas v join venta_items i on i.venta_id=v.id and i.cantidad<>0
      join modelos m on m.id=i.modelo_id join costo_lineas_venta c on c.item_id=i.id
     where not v.anulada and v.fecha >= (p_desde::timestamp at time zone 'America/Caracas')
       and v.fecha < ((p_hasta+1)::timestamp at time zone 'America/Caracas')
    union all
    select v.id, null::bigint, dia_ve(v.fecha), v.fecha, null::bigint, null::bigint, 0, false,
           coalesce(v.extra_tipo, 'extra_por_conciliar'), v.tasa_bcv_usada, v.tasa_venta_usada, v.extra_bs,
           case when v.extra_tipo='recuperacion_descuento' then 0 end,
           case when v.extra_tipo='recuperacion_descuento' then 0 end,
           case when v.extra_tipo='recuperacion_descuento' then v.extra_bs end
      from ventas v where not v.anulada and v.extra_bs<>0
       and v.fecha >= (p_desde::timestamp at time zone 'America/Caracas')
       and v.fecha < ((p_hasta+1)::timestamp at time zone 'America/Caracas')
  )
  select venta_id,item_id,dia,fecha,modelo_id,familia,cantidad,es_dije,motivo_rebaja,
         cob_bs,cob_bs/tv,cob_bs/tb,mer_bin*tv,mer_bin,mer_bin*tv/tb,emp_bcv*tb,emp_bcv*tb/tv,emp_bcv,
         contrib_bs,contrib_bs/tv,contrib_bs/tb from l;
$$;

create or replace view lux_interno.inventario_lote as
with fisico as (
  select c.lote_id, sum(s.cantidad) as unidades,
         sum(s.cantidad*(c.mercancia_usd+c.flete_usd)) as valor,
         sum(s.cantidad) filter (where c.mercancia_usd is null) as unidades_sin_costo
    from capas_stock c join saldos_stock s on s.capa_id=c.id where s.cantidad>0 group by c.lote_id
), movimientos as (
  select c.lote_id,
         sum(case when m.tipo='venta' then m.cantidad when m.tipo='devolucion' then -m.cantidad else 0 end) as vendidas,
         sum(case when m.tipo='venta' then m.cantidad when m.tipo='devolucion' then -m.cantidad else 0 end)
           filter (where c.mercancia_usd is null) as vendidas_sin_costo,
         sum(case when m.tipo='venta' then m.cantidad when m.tipo='devolucion' then -m.cantidad else 0 end
            *(c.mercancia_usd+c.flete_usd)) as costo_vendido,
         sum(case when m.desde_id is null then -m.cantidad when m.hacia_id is null then m.cantidad else 0 end)
           filter (where m.tipo in ('conteo','reversion_conteo','ajuste') and c.lote_id is not null) as bajas,
         sum(case when m.desde_id is null then -m.cantidad when m.hacia_id is null then m.cantidad else 0 end
           *(c.mercancia_usd+c.flete_usd)) filter (where m.tipo in ('conteo','reversion_conteo','ajuste')) as costo_bajas
    from movimientos_stock m join capas_stock c on c.id=m.capa_id
   group by c.lote_id
), camino as (
  select p.lote_id, sum(p.cantidad) filter (where l.en_camino) as unidades,
         sum(p.cantidad) filter (where l.en_camino and p.costo_compra_usd is null) as unidades_sin_costo,
         sum(p.cantidad*(p.costo_compra_usd+coalesce(
           l.costo_flete_usd / nullif(l.piezas_mercancia+l.unidades_exhibidores,0),0)))
           filter (where l.en_camino) as valor,
         sum(p.cantidad-coalesce(p.recibida,0)) filter (where not l.en_camino) as faltan
    from por_llegar p join lotes l on l.id=p.lote_id group by p.lote_id
), lotes_y_apertura as (
  select id, codigo, costo_mercancia_usd+flete_mercancia_usd as comprado, piezas_mercancia from lotes
  union all select null::bigint, 'Origen pendiente', 0::numeric, 0
   where exists(select 1 from fisico where lote_id is null)
      or exists(select 1 from movimientos where lote_id is null)
)
select l.id as lote_id, l.codigo, l.comprado, l.piezas_mercancia,
       coalesce(f.unidades,0) as fisico, coalesce(f.unidades_sin_costo,0) as fisico_sin_costo,
       coalesce(f.valor,0) as costo_fisico,
       coalesce(v.vendidas,0) as vendidas, coalesce(v.vendidas_sin_costo,0) as vendidas_sin_costo,
       coalesce(v.costo_vendido,0) as costo_vendido, coalesce(v.bajas,0) as bajas,
       coalesce(v.costo_bajas,0) as costo_bajas, coalesce(c.unidades,0) as camino,
       coalesce(c.unidades_sin_costo,0) as camino_sin_costo, coalesce(c.valor,0) as costo_camino,
       coalesce(c.faltan,0) as recepcion_por_conciliar,
       l.comprado-coalesce(f.valor,0)-coalesce(v.costo_vendido,0)-coalesce(c.valor,0)-coalesce(v.costo_bajas,0) as importe_por_conciliar
  from lotes_y_apertura l
  left join fisico f on f.lote_id is not distinct from l.id
  left join movimientos v on v.lote_id is not distinct from l.id
  left join camino c on c.lote_id=l.id;

create or replace view public.v_inventario_conciliacion with (security_invoker=off) as
select * from lux_interno.inventario_lote where es_admin();
revoke all on public.v_inventario_conciliacion from public, anon, authenticated;
grant select on public.v_inventario_conciliacion to authenticated;

create or replace function public.sin_rastro_por_lote()
returns table(lote_id bigint,codigo text,comprado numeric,vendido numeric,en_tienda numeric,en_camino numeric,sin_rastro numeric)
language sql stable security definer set search_path = public, lux_interno as $$
  select lote_id,codigo,round(comprado,2),round(costo_vendido,2),round(costo_fisico,2),
         round(costo_camino,2),round(importe_por_conciliar,2)
    from inventario_lote order by lote_id desc nulls last;
$$;

CREATE OR REPLACE FUNCTION public.salidas_capital(p_desde date, p_hasta date)
 RETURNS TABLE(dia date, momento timestamp with time zone, concepto text, lote_id bigint, inversion_id bigint, detalle text, bs numeric, binance numeric, bcv numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with lote as (
    select l.*, coalesce(l.fecha_pago_compra, least(l.fecha_llegada, dia_ve(l.creado_en))) as d
      from lotes l
  ),
  lote_t as (
    select l.*, l.tasa_bcv_compra as t_bcv,
           case when dia_ve(l.creado_en) = l.d then l.creado_en
                else (l.d + time '12:00') at time zone 'America/Caracas' end as m
      from lote l
     where l.d between p_desde and p_hasta
  )
  select d, m, 'mercancia', id, null::bigint,
         codigo || ' · mercancía $' || cifra_ve(costo_mercancia_usd) || ' + flete $'
                || cifra_ve(flete_mercancia_usd) || ' Binance' || case when comprobante_compra is null then ' · por conciliar' else ' · ' || comprobante_compra end,
         (costo_mercancia_usd + flete_mercancia_usd) * tasa_binance_compra,
         costo_mercancia_usd + flete_mercancia_usd,
         (costo_mercancia_usd + flete_mercancia_usd) * tasa_binance_compra / t_bcv
    from lote_t
  union all
  select d, m, 'exhibidores', id, null::bigint,
         codigo || ' · exhibidores $' || cifra_ve(costo_exhibidores_usd) || ' + flete $'
                || cifra_ve(costo_flete_usd - flete_mercancia_usd) || ' Binance' || case when comprobante_compra is null then ' · por conciliar' else ' · ' || comprobante_compra end,
         (costo_exhibidores_usd + costo_flete_usd - flete_mercancia_usd) * tasa_binance_compra,
         costo_exhibidores_usd + costo_flete_usd - flete_mercancia_usd,
         (costo_exhibidores_usd + costo_flete_usd - flete_mercancia_usd) * tasa_binance_compra / t_bcv
    from lote_t
  union all
  select i.fecha,
         case when dia_ve(i.creado_en) = i.fecha then i.creado_en
              else (i.fecha + time '12:00') at time zone 'America/Caracas' end,
         'mobiliario', null::bigint, i.id, i.nombre || coalesce(' · ' || i.comprobante_pago, ' · por conciliar'),
         case when i.moneda = 'bcv' then i.monto_usd * i.tasa_bcv_pago else i.monto_usd * i.tasa_binance_pago end,
         case when i.moneda = 'bcv' then i.monto_usd * i.tasa_bcv_pago / i.tasa_binance_pago else i.monto_usd end,
         case when i.moneda = 'bcv' then i.monto_usd else i.monto_usd * i.tasa_binance_pago / i.tasa_bcv_pago end
    from inversiones i
   where i.activo and i.fecha between p_desde and p_hasta;
$function$;

CREATE OR REPLACE FUNCTION public.libro_movimientos(p_desde date, p_hasta date)
 RETURNS TABLE(dia date, momento timestamp with time zone, tipo text, categoria text, metodo text, signo integer, bs numeric, binance numeric, bcv numeric, por_verificar boolean, venta_id bigint, reserva_id bigint, apartado_id bigint, lote_id bigint, caja_id bigint, inversion_id bigint, detalle text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.fecha, c.momento,
         case when c.origen = 'venta' then 'venta'
              when c.origen = 'abono' then 'abono'
              when c.categoria in ('retiro', 'aporte', 'devolucion', 'otro_ingreso') then c.categoria
              when c.tipo = 'entrada' then 'otro_ingreso'
              else 'gasto' end,
         c.categoria, c.metodo::text,
         case when c.tipo = 'entrada' then 1 else -1 end,
         round(c.bs,2), round(c.binance,2), round(c.bcv,2), false,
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
   where not c.por_verificar and (c.origen <> 'venta' or not exists (
     select 1 from abonos aa where aa.venta_id = c.venta_id and aa.anulado_en is null))
  union all
  select k.dia, k.momento,
         case k.concepto when 'mercancia' then 'lote_mercancia'
                         when 'exhibidores' then 'lote_exhibidores'
                         else 'inversion' end,
         null::text, null::text, -1,
         round(k.bs,2), round(k.binance,2), round(k.bcv,2), false,
         null::bigint, null::bigint, null::bigint, k.lote_id, null::bigint, k.inversion_id, k.detalle
    from salidas_capital(p_desde, p_hasta) k
   where coalesce(k.bs, k.binance, k.bcv) <> 0;
$function$;

CREATE OR REPLACE FUNCTION public.admin_libro(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date, p_local boolean DEFAULT NULL::boolean)
 RETURNS TABLE(dia date, momento timestamp with time zone, tipo text, categoria text, metodo text, signo integer, bs numeric, binance numeric, bcv numeric, por_verificar boolean, venta_id bigint, reserva_id bigint, apartado_id bigint, lote_id bigint, caja_id bigint, inversion_id bigint, detalle text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
           1, -- El renglón de apertura ya lleva el signo en cada moneda.
           coalesce(sum(l.signo * l.bs), 0),
           coalesce(sum(l.signo * l.binance), 0),
           coalesce(sum(l.signo * l.bcv), 0),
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
   order by l.momento, l.tipo, l.venta_id, l.caja_id, l.lote_id, l.inversion_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.flujo_negocio(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(orden integer, grupo text, concepto text, bs numeric, binance numeric, bcv numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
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
  libro as (
    select * from libro_movimientos(v_desde, v_hasta)
  ),
  filas as (
    select case when l.signo > 0 then 40 else 10 end as orden,
           case when l.signo > 0 then 'entro' else 'salio' end as grupo,
           k.concepto, sum(l.bs) as bs, sum(l.binance) as binance, sum(l.bcv) as bcv
      from libro l cross join lateral (values (case l.tipo
        when 'lote_mercancia' then 'mercancia' when 'lote_exhibidores' then 'exhibidores'
        when 'inversion' then 'mobiliario' when 'venta' then 'ventas' when 'abono' then 'abonos'
        else 'caja:' || coalesce(l.categoria,l.tipo) end)) k(concepto)
     group by l.signo,k.concepto
  ),
  sin_comprobar as (
    select sum(bs) as bs, sum(binance) as binance, sum(bcv) as bcv
      from lux_interno.pagos_por_verificar(v_desde,v_hasta)
  ),
  dinero as (
    select sum(case when f.grupo = 'entro' then 1 else -1 end * coalesce(f.bs, 0))      as bs,
           sum(case when f.grupo = 'entro' then 1 else -1 end * coalesce(f.binance, 0)) as binance,
           sum(case when f.grupo = 'entro' then 1 else -1 end * coalesce(f.bcv, 0))     as bcv
      from filas f
  ),
  inventario as (
    select sum(costo_fisico) as fisico, sum(costo_camino) as camino,
           sum(importe_por_conciliar) as por_conciliar from lux_interno.inventario_lote
  ),
  valor_fisico as (
    select sum(s.cantidad*(c.mercancia_usd+c.flete_usd)*c.tasa_binance) as bs,
           sum(s.cantidad*(c.mercancia_usd+c.flete_usd)*c.tasa_binance/l.tasa_bcv_compra) as bcv
      from lux_interno.saldos_stock s join lux_interno.capas_stock c on c.id=s.capa_id
      join lotes l on l.id=c.lote_id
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
     where a.anulado_en is null and a.verificado_en is not null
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
    select sum(lux_interno.falta_comprobada_bcv(v.id)) as bcv
      from ventas v
     where v.pago_parcial and v.por_verificar and not v.anulada and v.devolucion_de is null
  ),
  queda as (
    select 60 as orden, 'dinero'::text as concepto, d.bs, d.binance, d.bcv from dinero d
    union all
    select 61, 'mercancia_costo', f.bs, i.fisico, f.bcv from inventario i cross join valor_fisico f
    union all
    select 62, 'mercancia_en_camino', null::numeric, i.camino, null::numeric from inventario i
    union all
    select 63, 'mercancia_sin_rastro', null::numeric, i.por_conciliar, null::numeric from inventario i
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
    select f.orden, f.grupo, f.concepto, f.bs, f.binance, f.bcv from filas f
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_cuentas_meses(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(mes date, concepto text, bs numeric, binance numeric, bcv numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_desde date := coalesce(p_desde, date '2000-01-01');
  v_hasta date := coalesce(p_hasta, hoy_ve());
begin
  if not es_admin() then
    raise exception 'Solo un administrador ve las cuentas.';
  end if;

  return query
  with
  lib as (
    select date_trunc('month', l.dia)::date as mes, l.* from libro_movimientos(v_desde, v_hasta) l where not l.por_verificar
  ),
  ven as (
    select date_trunc('month', t.dia)::date as mes, t.* from te_dejo_lineas(v_desde, v_hasta) t
  ),
  meses as (
    select generate_series(min(x.mes), max(x.mes), interval '1 month')::date as mes
      from (select lib.mes from lib union all select ven.mes from ven) x
  ),
  conceptos(orden, concepto) as (
    values (1, 'entro'), (2, 'aportes'), (3, 'gastos_tienda'), (4, 'empaque_pagado'), (5, 'mercancia'),
           (6, 'inversiones'), (7, 'retiros'), (8, 'devoluciones'), (9, 'quedo'), (10, 'vendido'),
           (11, 'mercancia_vendida'), (12, 'empaque'), (13, 'te_dejo'), (14, 'gastos_ganancia'), (15, 'ganaste')
  ),
  dinero as (
    select lib.mes, k.concepto,
           sum(lib.bs) as bs, sum(lib.binance) as binance, sum(lib.bcv) as bcv
      from lib
      cross join lateral (values
        (case when lib.signo > 0 then 'entro' end),
        (case when lib.tipo = 'aporte' then 'aportes' end),
        (case when lib.tipo = 'gasto' and lib.categoria <> 'mercancia' then 'gastos_tienda' end),
        (case when lib.tipo = 'gasto' and lib.categoria = 'empaque' then 'empaque_pagado' end),
        (case when lib.tipo = 'lote_mercancia' or (lib.tipo = 'gasto' and lib.categoria = 'mercancia') then 'mercancia' end),
        (case when lib.tipo in ('lote_exhibidores', 'inversion') then 'inversiones' end),
        (case when lib.tipo = 'retiro' then 'retiros' end),
        (case when lib.tipo = 'devolucion' then 'devoluciones' end)
      ) k(concepto)
     where k.concepto is not null
     group by lib.mes, k.concepto
    union all
    select lib.mes, 'quedo', sum(lib.signo * lib.bs), sum(lib.signo * lib.binance), sum(lib.signo * lib.bcv)
      from lib group by lib.mes
  ),
  vendido as (
    select ven.mes, k.concepto, sum(k.bs) as bs, sum(k.binance) as binance, sum(k.bcv) as bcv
      from ven
      cross join lateral (values
        ('vendido', ven.cobrado_bs, ven.cobrado_binance, ven.cobrado_bcv),
        ('mercancia_vendida', ven.mercancia_bs, ven.mercancia_binance, ven.mercancia_bcv),
        ('empaque', ven.empaque_bs, ven.empaque_binance, ven.empaque_bcv),
        ('te_dejo', ven.te_dejo_bs, ven.te_dejo_binance, ven.te_dejo_bcv)
      ) k(concepto, bs, binance, bcv)
     group by ven.mes, k.concepto
  ),
  base as (
    select * from dinero union all select * from vendido
  ),
  rejilla as (
    select me.mes, c.orden, c.concepto,
           coalesce(b.bs, 0) as bs, coalesce(b.binance, 0) as binance, coalesce(b.bcv, 0) as bcv
      from meses me cross join conceptos c
      left join base b on b.mes = me.mes and b.concepto = c.concepto
  ),
  calc as (
    select r.mes, r.orden, r.concepto,
           case r.concepto
             when 'gastos_ganancia' then g.bs - e.bs
             when 'ganaste' then t.bs - (g.bs - e.bs)
             else r.bs end as bs,
           case r.concepto
             when 'gastos_ganancia' then g.binance - e.binance
             when 'ganaste' then t.binance - (g.binance - e.binance)
             else r.binance end as binance,
           case r.concepto
             when 'gastos_ganancia' then g.bcv - e.bcv
             when 'ganaste' then t.bcv - (g.bcv - e.bcv)
             else r.bcv end as bcv
      from rejilla r
      join rejilla g on g.mes = r.mes and g.concepto = 'gastos_tienda'
      join rejilla e on e.mes = r.mes and e.concepto = 'empaque_pagado'
      join rejilla t on t.mes = r.mes and t.concepto = 'te_dejo'
  )
  select c.mes, c.concepto, round(c.bs, 2), round(c.binance, 2), round(c.bcv, 2)
    from calc c
   order by c.mes, c.orden;
end;
$function$;

create or replace function admin_cuentas_lineas(p_desde date default null, p_hasta date default null,
                                                p_familia bigint default null)
returns table (venta_id bigint, item_id bigint, dia date, momento timestamptz, modelo_id bigint,
               familia bigint, cantidad int, es_dije boolean, motivo_rebaja text,
               cobrado_bs numeric, cobrado_binance numeric, cobrado_bcv numeric,
               mercancia_bs numeric, mercancia_binance numeric, mercancia_bcv numeric,
               empaque_bs numeric, empaque_binance numeric, empaque_bcv numeric,
               te_dejo_bs numeric, te_dejo_binance numeric, te_dejo_bcv numeric,
               nombre text, variante text, categoria text, cliente text, devolucion boolean)
language plpgsql
stable
security definer
set search_path = public
as $fn$
#variable_conflict use_column
begin
  if not es_admin() then
    raise exception 'Solo un administrador ve las cuentas.';
  end if;

  return query
  with detalle as (
    select t.venta_id,t.item_id,t.dia,t.momento,t.modelo_id,t.familia,t.cantidad,t.es_dije,t.motivo_rebaja,
           case when t.cobrado_bs is not null then
             round(sum(t.cobrado_bs) over w, 2) -
             round(coalesce(sum(t.cobrado_bs) over anteriores, 0), 2)
           end as cobrado_bs,
           case when t.cobrado_binance is not null then
             round(sum(t.cobrado_binance) over w, 2) -
             round(coalesce(sum(t.cobrado_binance) over anteriores, 0), 2)
           end as cobrado_binance,
           case when t.cobrado_bcv is not null then
             round(sum(t.cobrado_bcv) over w, 2) -
             round(coalesce(sum(t.cobrado_bcv) over anteriores, 0), 2)
           end as cobrado_bcv,
           case when t.mercancia_bs is not null then
             round(sum(t.mercancia_bs) over w, 2) -
             round(coalesce(sum(t.mercancia_bs) over anteriores, 0), 2)
           end as mercancia_bs,
           case when t.mercancia_binance is not null then
             round(sum(t.mercancia_binance) over w, 2) -
             round(coalesce(sum(t.mercancia_binance) over anteriores, 0), 2)
           end as mercancia_binance,
           case when t.mercancia_bcv is not null then
             round(sum(t.mercancia_bcv) over w, 2) -
             round(coalesce(sum(t.mercancia_bcv) over anteriores, 0), 2)
           end as mercancia_bcv,
           case when t.empaque_bs is not null then
             round(sum(t.empaque_bs) over w, 2) -
             round(coalesce(sum(t.empaque_bs) over anteriores, 0), 2)
           end as empaque_bs,
           case when t.empaque_binance is not null then
             round(sum(t.empaque_binance) over w, 2) -
             round(coalesce(sum(t.empaque_binance) over anteriores, 0), 2)
           end as empaque_binance,
           case when t.empaque_bcv is not null then
             round(sum(t.empaque_bcv) over w, 2) -
             round(coalesce(sum(t.empaque_bcv) over anteriores, 0), 2)
           end as empaque_bcv,
           case when t.te_dejo_bs is not null then
             round(sum(t.te_dejo_bs) over w, 2) -
             round(coalesce(sum(t.te_dejo_bs) over anteriores, 0), 2)
           end as te_dejo_bs,
           case when t.te_dejo_binance is not null then
             round(sum(t.te_dejo_binance) over w, 2) -
             round(coalesce(sum(t.te_dejo_binance) over anteriores, 0), 2)
           end as te_dejo_binance,
           case when t.te_dejo_bcv is not null then
             round(sum(t.te_dejo_bcv) over w, 2) -
             round(coalesce(sum(t.te_dejo_bcv) over anteriores, 0), 2)
           end as te_dejo_bcv
      from te_dejo_lineas(coalesce(p_desde, date '2000-01-01'), coalesce(p_hasta, hoy_ve())) t
      window w as (partition by date_trunc('month', t.dia)
                   order by t.momento,t.venta_id,t.item_id),
             anteriores as (w rows between unbounded preceding and 1 preceding)
  )
  select t.venta_id, t.item_id, t.dia, t.momento, t.modelo_id, t.familia, t.cantidad, t.es_dije,
         t.motivo_rebaja,
         t.cobrado_bs, t.cobrado_binance, t.cobrado_bcv,
         t.mercancia_bs, t.mercancia_binance, t.mercancia_bcv,
         t.empaque_bs, t.empaque_binance, t.empaque_bcv,
         t.te_dejo_bs, t.te_dejo_binance, t.te_dejo_bcv,
         coalesce(m.nombre, case when t.motivo_rebaja = 'recuperacion_descuento' then 'Descuento recuperado' else 'Extra por conciliar' end), nullif(btrim(m.variante), ''), m.categoria,
         coalesce(k.nombre_completo, v.cliente_nombre), v.devolucion_de is not null
    from detalle t
    left join modelos m on m.id = t.modelo_id
    join ventas v on v.id = t.venta_id
    left join clientes k on k.id = v.cliente_id
   where p_familia is null or t.familia = p_familia
   order by t.momento, t.item_id;
end;
$fn$;
revoke all on function admin_cuentas_lineas(date, date, bigint) from public, anon;
grant execute on function admin_cuentas_lineas(date, date, bigint) to authenticated;

create or replace function public.operar_venta(p_operacion text, p_solicitud uuid, p_datos jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_ambito text;
  v_resultado jsonb;
begin
  if not es_personal() then raise exception 'Hace falta una sesión de personal activo.'; end if;
  if p_operacion in ('admin_devolver_pieza','admin_anular_venta','admin_cerrar_pedido',
      'admin_cerrar_apartado','admin_anular_credito') and not es_admin() then
    raise exception 'Hace falta una sesión de administrador.';
  end if;
  v_ambito := auth.uid()::text;
  v_resultado := lux_interno.iniciar_operacion(v_ambito, p_solicitud, p_operacion, p_datos);
  if v_resultado is not null then return v_resultado; end if;

  perform lux_interno.comprobar_cantidad_devolucion(p_operacion, p_datos);
  case p_operacion
    when 'quitar_de_pedido' then
      v_resultado := to_jsonb(public.quitar_de_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'quitar_de_venta' then
      v_resultado := to_jsonb(public.quitar_de_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'cambiar_en_pedido' then
      v_resultado := to_jsonb(public.cambiar_en_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_quitar_modelo => (p_datos->>'p_quitar_modelo')::bigint,
        p_quitar_cantidad => (p_datos->>'p_quitar_cantidad')::integer,
        p_agregar_modelo => (p_datos->>'p_agregar_modelo')::bigint,
        p_agregar_cantidad => (p_datos->>'p_agregar_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'cambiar_en_venta' then
      v_resultado := to_jsonb(public.cambiar_en_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_quitar_modelo => (p_datos->>'p_quitar_modelo')::bigint,
        p_quitar_cantidad => (p_datos->>'p_quitar_cantidad')::integer,
        p_agregar_modelo => (p_datos->>'p_agregar_modelo')::bigint,
        p_ubicacion_id => (p_datos->>'p_ubicacion_id')::bigint,
        p_agregar_cantidad => (p_datos->>'p_agregar_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric));
    when 'agregar_a_pedido' then
      v_resultado := to_jsonb(public.agregar_a_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'agregar_a_venta' then
      v_resultado := to_jsonb(public.agregar_a_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_ubicacion_id => (p_datos->>'p_ubicacion_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'admin_devolver_pieza' then
      v_resultado := to_jsonb(public.admin_devolver_pieza(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_modelo_id => (p_datos->>'p_modelo_id')::bigint,
        p_cantidad => (p_datos->>'p_cantidad')::integer,
        p_ubicacion_id => (p_datos->>'p_ubicacion_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text));
      if coalesce((p_datos->>'p_empaque_reutilizable')::boolean,false) then
        update venta_items set empaque_reutilizable = true
         where venta_id = (v_resultado #>> '{}')::bigint and cantidad < 0;
      end if;
    when 'admin_cerrar_pedido' then
      perform public.admin_cerrar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'admin_cerrar_apartado' then
      perform public.admin_cerrar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'admin_anular_credito' then
      perform public.admin_anular_credito(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_devolver => (p_datos->>'p_devolver')::boolean,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'admin_anular_venta' then
      perform public.admin_anular_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'anular_venta_por_verificar' then
      perform public.anular_venta_por_verificar(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_motivo => (p_datos->>'p_motivo')::text);
      v_resultado := 'null'::jsonb;
    when 'registrar_abono' then
      v_resultado := to_jsonb(public.registrar_abono(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text));
    when 'abonar_pedido' then
      v_resultado := to_jsonb(public.abonar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, true)));
    when 'abonar_apartado' then
      v_resultado := to_jsonb(public.abonar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, true)));
    when 'abonar_venta' then
      v_resultado := to_jsonb(public.abonar_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, false)));
    when 'verificar_abono' then
      perform public.verificar_abono(
        p_abono_id => (p_datos->>'p_abono_id')::bigint);
      v_resultado := 'null'::jsonb;
    when 'anular_abono' then
      v_resultado := to_jsonb(public.anular_abono(
        p_abono_id => (p_datos->>'p_abono_id')::bigint,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'editar_abono' then
      v_resultado := to_jsonb(public.editar_abono(
        p_abono_id => (p_datos->>'p_abono_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text,
        p_motivo => (p_datos->>'p_motivo')::text));
    when 'verificar_venta' then
      perform public.verificar_venta(
        p_venta_id => (p_datos->>'p_venta_id')::bigint);
      v_resultado := 'null'::jsonb;
    when 'entregar_pedido' then
      v_resultado := to_jsonb(public.entregar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_monto => (p_datos->>'p_monto')::numeric,
        p_referencia => (p_datos->>'p_referencia')::text));
    when 'cobrar_pedido' then
      v_resultado := to_jsonb(public.cobrar_pedido(
        p_reserva_id => (p_datos->>'p_reserva_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text));
    when 'aprobar_apartado' then
      v_resultado := to_jsonb(public.aprobar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint));
    when 'cobrar_apartado' then
      v_resultado := to_jsonb(public.cobrar_apartado(
        p_apartado_id => (p_datos->>'p_apartado_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_por_verificar => coalesce((p_datos->>'p_por_verificar')::boolean, false)));
    when 'registrar_venta' then
      v_resultado := to_jsonb(public.registrar_venta(
        p_tipo => (p_datos->>'p_tipo')::text,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_kit_id => (p_datos->>'p_kit_id')::bigint,
        p_cliente_nombre => (p_datos->>'p_cliente_nombre')::text,
        p_cliente_telefono => (p_datos->>'p_cliente_telefono')::text,
        p_notas => (p_datos->>'p_notas')::text,
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_cliente_cedula => (p_datos->>'p_cliente_cedula')::text,
        p_cliente_apellido => (p_datos->>'p_cliente_apellido')::text,
        p_por_verificar => coalesce((p_datos->>'p_por_verificar')::boolean, false),
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_extra_bs => (p_datos->>'p_extra_bs')::numeric,
        p_extra_nota => (p_datos->>'p_extra_nota')::text,
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end));
    when 'vender_a_credito' then
      v_resultado := to_jsonb(public.vender_a_credito(
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_pago_monto => (p_datos->>'p_pago_monto')::numeric,
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_pago_verificado => coalesce((p_datos->>'p_pago_verificado')::boolean, false),
        p_extra_bs => (p_datos->>'p_extra_bs')::numeric,
        p_extra_nota => (p_datos->>'p_extra_nota')::text,
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end,
        p_para_inventario => coalesce((p_datos->>'p_para_inventario')::boolean, false),
        p_dias => (p_datos->>'p_dias')::integer));
    when 'vender_para_inventario' then
      v_resultado := to_jsonb(public.vender_para_inventario(
        p_tipo => (p_datos->>'p_tipo')::text,
        p_metodo => (p_datos->>'p_metodo')::text,
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_cliente_nombre => (p_datos->>'p_cliente_nombre')::text,
        p_cliente_telefono => (p_datos->>'p_cliente_telefono')::text,
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_cliente_cedula => (p_datos->>'p_cliente_cedula')::text,
        p_cliente_apellido => (p_datos->>'p_cliente_apellido')::text,
        p_notas => (p_datos->>'p_notas')::text,
        p_por_verificar => coalesce((p_datos->>'p_por_verificar')::boolean, false),
        p_pago_referencia => (p_datos->>'p_pago_referencia')::text,
        p_extra_bs => (p_datos->>'p_extra_bs')::numeric,
        p_extra_nota => (p_datos->>'p_extra_nota')::text,
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end));
    when 'apartar_en_tienda' then
      v_resultado := to_jsonb(public.apartar_en_tienda(
        p_items => nullif(p_datos->'p_items', 'null'::jsonb),
        p_pagos => nullif(p_datos->'p_pagos', 'null'::jsonb),
        p_cliente_id => (p_datos->>'p_cliente_id')::bigint,
        p_cliente_cedula => (p_datos->>'p_cliente_cedula')::text,
        p_cliente_nombre => (p_datos->>'p_cliente_nombre')::text,
        p_cliente_apellido => (p_datos->>'p_cliente_apellido')::text,
        p_cliente_telefono => (p_datos->>'p_cliente_telefono')::text,
        p_verificado => coalesce((p_datos->>'p_verificado')::boolean, true),
        p_codigos => case when jsonb_typeof(p_datos->'p_codigos') = 'array'
          then array(select jsonb_array_elements_text(p_datos->'p_codigos')) end));
    else raise exception 'La operación no está disponible.';
  end case;
  update lux_interno.operaciones_de_venta set resultado = coalesce(v_resultado, 'null'::jsonb)
  where ambito = v_ambito and solicitud = p_solicitud;
  return v_resultado;
end;
$$;
revoke all on function public.operar_venta(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.operar_venta(text, uuid, jsonb) to authenticated;

-- El token del pedido delimita también el reintento de su reporte público.

create or replace view lux_interno.recuperacion as
with patrimonio as (
  select coalesce(sum(bcv) filter(where concepto='mercancia'),0) as mercancia_bcv,
         coalesce(sum(binance) filter(where concepto='mercancia'),0) as mercancia_binance,
         coalesce(sum(bcv) filter(where concepto='exhibidores'),0) as exhibidores_bcv,
         coalesce(sum(bcv) filter(where concepto='mobiliario'),0) as mobiliario_bcv,
         count(*) filter (where bcv is null) as partidas_pendientes
    from salidas_capital(date '2000-01-01',hoy_ve())
), stock as (
  select coalesce(sum(costo_fisico),0) as fisico, coalesce(sum(costo_camino),0) as camino,
         coalesce(sum(importe_por_conciliar),0) as conciliar,
         coalesce(sum(fisico_sin_costo),0) as fisico_sin_costo,
         coalesce(sum(camino_sin_costo),0) as camino_sin_costo,
         coalesce(sum(json_bcv.costo_fisico_bcv),0) as fisico_bcv
    from lux_interno.inventario_lote l
    left join lateral (
      select sum(s.cantidad*(c.mercancia_usd+c.flete_usd)*c.tasa_binance / b.tasa_bcv_compra) as costo_fisico_bcv
        from lux_interno.capas_stock c join lux_interno.saldos_stock s on s.capa_id=c.id
        join lotes b on b.id=c.lote_id where b.id=l.lote_id
    ) json_bcv on true
), ventas as (
  select coalesce(sum(contribucion_parcial_bcv),0) as contribucion,
         coalesce(sum(facturado_bs/bcv),0) as ingreso,
         coalesce(sum(mercancia_binance*binance/bcv),0) as vendido_bcv,
         coalesce(sum(mercancia_binance),0) as vendido_binance,
         coalesce(sum(piezas),0)::bigint as piezas,
         coalesce(sum(unidades_sin_costo),0) as sin_costo,
         coalesce(sum(unidades_sin_empaque),0) as sin_empaque,
         min(fecha) as primera from lux_interno.resultado_ventas
), gastos as (
  select coalesce(sum(bcv),0) as registrados from libro_movimientos(date '2000-01-01',hoy_ve())
   where tipo='gasto' and categoria not in ('mercancia','empaque') and not por_verificar
), plan as (
  select coalesce(sum(monto_bcv),0) as presupuesto from gastos_fijos_partidas_admin() where orden<=4
)
select round(p.mercancia_bcv,2) as invertido_mercancia_usd,
       round(p.exhibidores_bcv,2) as invertido_exhibidores_usd,
       round(p.mobiliario_bcv,2) as invertido_mobiliario_usd,
       round(p.exhibidores_bcv+p.mobiliario_bcv,2) as invertido_activos_usd,
       round(p.mercancia_bcv+p.exhibidores_bcv+p.mobiliario_bcv,2) as invertido_total_usd,
       round(v.vendido_bcv,2) as mercancia_recuperada_usd,
       round(s.fisico_bcv,2) as mercancia_en_vitrina_usd,
       round(v.contribucion-g.registrados,2) as ganancia_acumulada_usd,
       round(v.ingreso,2) as ingreso_acumulado_usd, v.piezas as piezas_vendidas,
       case when p.partidas_pendientes=0 then
         round((v.contribucion-g.registrados)*100/nullif(p.exhibidores_bcv+p.mobiliario_bcv,0),1) end as activos_recuperado_pct,
       round(v.vendido_binance*100/nullif(p.mercancia_binance,0),1) as mercancia_recuperada_pct,
       round(p.mercancia_binance,2) as invertido_mercancia_real_usd,
       round(v.vendido_binance,2) as mercancia_vendida_real_usd,
       round(s.fisico,2) as mercancia_en_vitrina_real_usd,
       round(v.contribucion,2) as contribucion_acumulada_usd,
       round(g.registrados,2) as gastos_operativos_acumulados_usd,
       round(coalesce(extract(epoch from now()-v.primera)/86400/30.44,0),1) as meses_abierta,
       round(pl.presupuesto,2) as gastos_operativos_mes_usd,
       round(s.camino,2) as mercancia_en_camino_binance,
       round(s.conciliar,2) as mercancia_por_conciliar_binance,
       s.fisico_sin_costo as piezas_fisicas_sin_costo,
       s.camino_sin_costo as piezas_en_camino_sin_costo,
       p.partidas_pendientes as equivalencias_pendientes,
       v.sin_costo as piezas_vendidas_sin_costo, v.sin_empaque as piezas_vendidas_sin_empaque
  from patrimonio p cross join stock s cross join ventas v cross join gastos g cross join plan pl
 where es_admin();

-- La recuperación necesita auxiliares contables que no pueden invocarse
-- desde la API. Comprobar al administrador antes de consultar las cifras.
create or replace function lux_interno.recuperacion_admin()
returns setof lux_interno.recuperacion
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if public.es_admin() then
    return query select * from lux_interno.recuperacion;
  end if;
end $$;
revoke all on function lux_interno.recuperacion_admin() from public, anon, authenticated;
grant execute on function lux_interno.recuperacion_admin() to authenticated;
create or replace view public.v_recuperacion with (security_invoker=off) as
select * from lux_interno.recuperacion_admin();

revoke all on all tables in schema lux_interno from public, anon, authenticated;

create or replace function plan_ventas()
returns setof plan_ventas_fila
language sql
stable
security definer
set search_path = public
as $fn$
  with t as (
    select coalesce((select tasa_venta / tasa_bcv from tasas where vigente limit 1), 1) as brecha
  ),
  cfg as (
    select
      coalesce(gastos_fijos_mes_bcv(), 0) as gastos,
      coalesce((select valor from configuracion where clave = 'empaque_por_pieza_usd'), 0) as empaque,
      coalesce((select valor from configuracion where clave = 'ganancia_mensual_objetivo_usd'), 0) as meta,
      coalesce((select valor from configuracion where clave = 'dias_abiertos_mes'), 0) as dias,
      coalesce(lux_interno.factor_merma(), 1) as merma
  ),
  vendido as (
    select
      coalesce(sum(i.cantidad) filter (where not i.es_dije), 0) as piezas,
      coalesce(sum(i.precio_unitario_bs * i.cantidad / v.tasa_bcv_usada), 0) as ingreso_bcv,
      coalesce(sum(i.costo_puesto_usd_snap * i.cantidad), 0) as costo_binance
    from venta_items i
    join ventas v on v.id = i.venta_id and not v.anulada
    where v.fecha >= now() - interval '90 days'
  ),
  vitrina as (
    select
      coalesce(sum(e.cantidad), 0) as piezas,
      coalesce(sum(e.cantidad * coalesce(m.precio_override_usd, g.precio_usd)), 0) as precio_bcv,
      coalesce(sum(e.cantidad * m.costo_puesto_usd), 0) as costo_binance
    from existencias e
    join modelos m on m.id = e.modelo_id and m.activo
    left join grupos_precio g on g.id = m.grupo_precio_id
    where e.cantidad > 0
      and coalesce(m.precio_override_usd, g.precio_usd) is not null
      and m.armado is distinct from 'dije'
  ),
  base as (
    select
      case when d.piezas >= 20 then 'ventas'
           when w.piezas > 0  then 'vitrina'
           else 'nada' end as origen,
      case when d.piezas >= 20 then d.piezas else w.piezas end as piezas,
      case when d.piezas >= 20 then d.ingreso_bcv / d.piezas
           when w.piezas > 0  then w.precio_bcv / w.piezas end as precio_bcv,
      case when d.piezas >= 20 then d.costo_binance / d.piezas
           when w.piezas > 0  then w.costo_binance / w.piezas end as costo_binance
    from vendido d cross join vitrina w
  ),
  mes as (
    select coalesce(sum(v.piezas), 0) as piezas,
           coalesce(sum(v.contribucion_parcial_bcv), 0) as contribucion
      from lux_interno.resultado_ventas v
     where v.fecha >= inicio_mes_ve() and dia_ve(v.fecha) <= hoy_ve()
  ),
  cal as (
    select
      extract(day from hoy_ve())::int as dia,
      extract(day from date_trunc('month', hoy_ve()) + interval '1 month' - interval '1 day')::int as dias
  ),
  -- Dos "días" distintos, con nombres distintos: los que abre la tienda
  -- (para la meta diaria) y los que tiene el mes (para el ritmo).
  c as (
    select
      b.origen, b.piezas, b.precio_bcv, b.costo_binance,
      cfg.gastos, cfg.empaque, cfg.meta, cfg.dias as dias_abiertos, cfg.merma, t.brecha,
      b.costo_binance * t.brecha * cfg.merma as costo_bcv,
      b.precio_bcv - b.costo_binance * t.brecha * cfg.merma - cfg.empaque as contrib,
      mes.piezas as vendidas_mes,
      mes.contribucion as contrib_mes,
      cal.dia, cal.dias as dias_mes
    from base b cross join cfg cross join t cross join mes cross join cal
  )
  select
    round(gastos, 2)::numeric,
    round(empaque, 4)::numeric,
    origen::text,
    piezas::numeric,
    round(precio_bcv, 2)::numeric,
    round(costo_binance, 4)::numeric,
    round(costo_bcv, 4)::numeric,
    round(brecha, 4)::numeric,
    round((merma - 1) * 100, 2)::numeric,
    round(contrib, 4)::numeric,
    (case when precio_bcv > 0 then round(contrib / precio_bcv * 100, 1) end)::numeric,
    (case when contrib > 0 then ceil(gastos / contrib) end)::numeric,
    round(meta, 2)::numeric,
    (case when contrib > 0 and meta > 0 then ceil((gastos + meta) / contrib) end)::numeric,
    dias_abiertos::numeric,
    (case when contrib > 0 and dias_abiertos > 0 then ceil(gastos / contrib / dias_abiertos) end)::numeric,
    (case when contrib > 0 and meta > 0 and dias_abiertos > 0
          then ceil((gastos + meta) / contrib / dias_abiertos) end)::numeric,
    vendidas_mes::numeric,
    round(contrib_mes, 2)::numeric,
    dia::int,
    dias_mes::int,
    (case when dia > 0 then round(vendidas_mes::numeric / dia * dias_mes, 0) end)::numeric,
    round(contrib_mes - gastos, 2)::numeric,
    (case when dia > 0 then round(contrib_mes / dia * dias_mes - gastos, 2) end)::numeric,
    (case when dia > 0 and brecha > 0
          then round((contrib_mes / dia * dias_mes - gastos) / brecha, 2) end)::numeric
  from c;
$fn$;

create or replace view lux_interno.valor_stock_activo as
select m.id,m.categoria,coalesce(s.activo,0) as cantidad,
       coalesce(s.activo_sin_costo,0) as sin_costo,
       coalesce(s.costo_activo_binance,0) as costo,
       coalesce(m.precio_override_usd,g.precio_usd) as precio_bcv
  from modelos m left join grupos_precio g on g.id=m.grupo_precio_id
  left join lotes l on l.id=m.lote_id
  left join lux_interno.stock_fifo s on s.modelo_id=m.id
 where m.activo and not coalesce(l.en_camino,false);

create or replace view public.v_valor_inventario with (security_invoker=off) as
with tasa as (select tasa_venta/tasa_bcv as brecha from tasas where vigente)
select count(*) filter(where v.cantidad>0) as modelos_con_existencia,
       count(*) as modelos_activos, coalesce(sum(v.cantidad),0)::numeric as piezas,
       round(coalesce(sum(v.costo),0)*(select brecha from tasa),2) as costo_bcv,
       round(coalesce(sum(v.costo),0),2) as costo_real_usd,
       round(coalesce(sum(v.cantidad*v.precio_bcv),0),2) as precio_bcv,
       case when coalesce(sum(v.sin_costo),0)=0 then
         round(sum(v.cantidad*v.precio_bcv-v.costo*(select brecha from tasa)),2) end as margen_bruto_bcv,
       case when coalesce(sum(v.sin_costo),0)=0 then
         round(100*sum(v.cantidad*v.precio_bcv-v.costo*(select brecha from tasa))
           /nullif(sum(v.cantidad*v.precio_bcv),0),1) end as margen_bruto_pct,
       coalesce(sum(v.cantidad) filter(where v.precio_bcv is null),0)::numeric as piezas_sin_precio,
       coalesce(sum(v.sin_costo),0) as piezas_sin_costo
  from lux_interno.valor_stock_activo v where es_admin() having es_admin();

create or replace view public.v_valor_por_categoria with (security_invoker=off) as
with tasa as (select tasa_venta/tasa_bcv as brecha from tasas where vigente)
select v.categoria,sum(v.cantidad)::numeric as piezas,
       round(sum(v.costo)*(select brecha from tasa),2) as costo_bcv,
       case when sum(v.sin_costo)=0 then round(sum(v.cantidad*v.precio_bcv-v.costo*(select brecha from tasa)),2) end as margen_bruto_bcv,
       round(sum(v.cantidad*v.precio_bcv),2) as precio_bcv,
       sum(v.sin_costo) as piezas_sin_costo
  from lux_interno.valor_stock_activo v where v.cantidad>0 and es_admin()
 group by v.categoria order by sum(v.cantidad*v.precio_bcv) desc;

create or replace function lux_interno.proteger_compra_documentada()
returns trigger language plpgsql set search_path = public as $fn$
begin
  if old.comprobante_compra is not null and
    (old.tasa_binance_compra,old.tasa_bcv_compra,old.fecha_pago_compra,old.comprobante_compra,
     old.costo_mercancia_usd,old.costo_flete_usd,old.costo_exhibidores_usd,old.piezas_mercancia,old.unidades_exhibidores)
     is distinct from
    (new.tasa_binance_compra,new.tasa_bcv_compra,new.fecha_pago_compra,new.comprobante_compra,
     new.costo_mercancia_usd,new.costo_flete_usd,new.costo_exhibidores_usd,new.piezas_mercancia,new.unidades_exhibidores)
  then raise exception 'La compra está documentada. Registra una corrección con su comprobante.'; end if;
  return new;
end;
$fn$;
drop trigger if exists proteger_compra_documentada on public.lotes;
create trigger proteger_compra_documentada before update on public.lotes
for each row execute function lux_interno.proteger_compra_documentada();
revoke all on function lux_interno.proteger_compra_documentada() from public, anon, authenticated;

revoke all on lux_interno.valor_stock_activo from public, anon, authenticated;

create or replace view public.v_lotes_admin with (security_invoker=off) as
 SELECT id,
    codigo,
    fecha_llegada,
    tasa_binance_compra,
    costo_mercancia_usd,
    costo_exhibidores_usd,
    costo_flete_usd,
    notas,
    creado_en,
    piezas_mercancia,
    unidades_exhibidores,
    flete_mercancia_usd,
    (costo_flete_usd - flete_mercancia_usd) AS flete_exhibidores_usd,
    (costo_exhibidores_usd + (costo_flete_usd - flete_mercancia_usd)) AS capex_total_usd,
        CASE
            WHEN ((piezas_mercancia + unidades_exhibidores) > 0) THEN round((costo_flete_usd / ((piezas_mercancia + unidades_exhibidores))::numeric), 4)
            ELSE NULL::numeric
        END AS flete_por_unidad_usd,
    ( SELECT count(*) AS count
           FROM modelos m
          WHERE (m.lote_id = l.id)) AS modelos_cargados,
    en_camino,
    liberado_en,
    ( SELECT pf.nombre
           FROM perfiles pf
          WHERE (pf.id = l.liberado_por)) AS liberado_por,
    (COALESCE(( SELECT sum(p.cantidad) AS sum
           FROM (por_llegar p
             JOIN modelos m ON ((m.id = p.modelo_id)))
          WHERE ((p.lote_id = l.id) AND m.activo)), (0)::bigint))::integer AS piezas_esperadas,
    (( SELECT sum(p.recibida) AS sum
           FROM por_llegar p
          WHERE (p.lote_id = l.id)))::integer AS piezas_recibidas,
    l.tasa_bcv_compra,
    l.fecha_pago_compra,
    l.comprobante_compra
   FROM lotes l
  WHERE es_admin();;

create or replace function admin_reinvertido_periodo(p_desde date, p_hasta date)
returns table (mes date, devolvieron_binance numeric, devolvieron_bcv numeric,
               lotes_binance numeric, lotes_bcv numeric)
language plpgsql
stable
security definer
set search_path = public
as $fn$
#variable_conflict use_column
begin
  if not es_admin() then
    raise exception 'Solo un administrador ve las cuentas.';
  end if;

  return query
  with
  dev as (
    select date_trunc('month', t.dia)::date as mes,
           sum(t.mercancia_binance) as bin, sum(t.mercancia_bcv) as bcv
      from te_dejo_lineas(coalesce(p_desde, date '2000-01-01'), coalesce(p_hasta, hoy_ve())) t group by 1
  ),
  lot as (
    select date_trunc('month', k.dia)::date as mes, sum(k.binance) as bin, sum(k.bcv) as bcv
      from salidas_capital(coalesce(p_desde, date '2000-01-01'), coalesce(p_hasta, hoy_ve())) k where k.concepto = 'mercancia' group by 1
  ),
  meses as (
    select generate_series(min(x.mes), date_trunc('month', coalesce(p_hasta, hoy_ve()))::date, interval '1 month')::date as mes
      from (select dev.mes from dev union all select lot.mes from lot) x
    having min(x.mes) is not null
  )
  select me.mes,
         round(coalesce(d.bin, 0), 2), round(coalesce(d.bcv, 0), 2),
         round(coalesce(l.bin, 0), 2), round(case when l.mes is null then 0 else l.bcv end, 2)
    from meses me
    left join dev d on d.mes = me.mes
    left join lot l on l.mes = me.mes
   order by me.mes;
end;
$fn$;
revoke all on function admin_reinvertido_periodo(date,date) from public, anon;
grant execute on function admin_reinvertido_periodo(date,date) to authenticated;

notify pgrst, 'reload schema';

commit;
