-- #90. Pagos parciales de capital y conciliación documentada de caja.
begin;

create table if not exists lux_interno.pagos_capital (
  caja_id bigint primary key references public.caja_movimientos(id),
  lote_id bigint references public.lotes(id),
  inversion_id bigint references public.inversiones(id),
  concepto text not null,
  importe_aplicado numeric(16,4) not null check (importe_aplicado>0 and importe_aplicado<>'NaN'::numeric),
  referencia text not null check (length(btrim(referencia)) between 2 and 120),
  registrado_por uuid not null references public.perfiles(id),
  registrado_en timestamptz not null default now(),
  check (
    (concepto in ('mercancia','exhibidores') and lote_id is not null and inversion_id is null)
    or (concepto='mobiliario' and inversion_id is not null and lote_id is null)
  )
);
create index if not exists pagos_capital_lote_idx on lux_interno.pagos_capital(lote_id,concepto) where lote_id is not null;
create index if not exists pagos_capital_inversion_idx on lux_interno.pagos_capital(inversion_id) where inversion_id is not null;

create table if not exists lux_interno.cuentas_tesoreria (
  id bigint generated always as identity primary key,
  nombre text not null unique check (length(btrim(nombre)) between 2 and 80),
  moneda text not null check (moneda in ('bs','binance')),
  creada_en timestamptz not null default now()
);
create table if not exists lux_interno.movimientos_tesoreria (
  id bigint generated always as identity primary key,
  cuenta_id bigint not null references lux_interno.cuentas_tesoreria(id),
  venta_id bigint unique references public.ventas(id),
  abono_id bigint unique references public.abonos(id),
  caja_id bigint unique references public.caja_movimientos(id),
  registrado_por uuid not null references public.perfiles(id),
  registrado_en timestamptz not null default now(),
  check (num_nonnulls(venta_id,abono_id,caja_id)=1)
);
create index if not exists movimientos_tesoreria_cuenta_idx on lux_interno.movimientos_tesoreria(cuenta_id);
create table if not exists lux_interno.cortes_tesoreria (
  cuenta_id bigint references lux_interno.cuentas_tesoreria(id),
  fecha date not null,
  saldo numeric(16,2) not null check (saldo<>'NaN'::numeric),
  referencia text not null check (length(btrim(referencia)) between 2 and 120),
  verificado_por uuid not null references public.perfiles(id),
  verificado_en timestamptz not null default now(),
  primary key (cuenta_id,fecha)
);

create or replace view lux_interno.capital_por_pagar as
with partida as (
  select l.id as lote_id,null::bigint as inversion_id,'mercancia'::text as concepto,l.codigo as nombre,
         'binance'::text as moneda,l.costo_mercancia_usd+l.flete_mercancia_usd as total
    from lotes l
  union all
  select l.id,null::bigint,'exhibidores',l.codigo,'binance',
         l.costo_exhibidores_usd+l.costo_flete_usd-l.flete_mercancia_usd from lotes l
  union all
  select null::bigint,i.id,'mobiliario',i.nombre,case when i.moneda='bcv' then 'bcv' else 'binance' end,i.monto_usd
    from inversiones i where i.activo
), pagado as (
  select q.lote_id,q.inversion_id,q.concepto,sum(q.importe_aplicado) as pagado
    from lux_interno.pagos_capital q join caja_movimientos c on c.id=q.caja_id and c.anulado_en is null
   group by q.lote_id,q.inversion_id,q.concepto
)
select p.*,coalesce(q.pagado,0) as pagado,p.total-coalesce(q.pagado,0) as por_aplicar
  from partida p left join pagado q on q.concepto=p.concepto and
    (q.lote_id=p.lote_id or q.inversion_id=p.inversion_id)
 where p.total>0 or q.pagado>0;

create or replace function public.admin_aplicar_pago_capital(
  p_caja_id bigint,p_lote_id bigint,p_inversion_id bigint,p_concepto text,p_importe numeric,p_referencia text
) returns void language plpgsql security definer set search_path = public, lux_interno as $$
declare
  v_caja caja_movimientos%rowtype;
  v_previo pagos_capital%rowtype;
  v_partida record;
begin
  if not es_admin() then raise exception 'Solo un administrador concilia pagos de capital.'; end if;
  if p_importe is null or p_importe<=0 or p_importe='NaN'::numeric or p_importe<>round(p_importe,4)
      or length(btrim(coalesce(p_referencia,''))) not between 2 and 120
      or num_nonnulls(p_lote_id,p_inversion_id)<>1 then
    raise exception 'Indica la partida, el importe aplicado y el comprobante.';
  end if;
  if p_lote_id is not null then
    perform 1 from lotes where id=p_lote_id for update;
  else
    perform 1 from inversiones where id=p_inversion_id and activo for update;
  end if;
  if not found then raise exception 'La compra o inversión ya no está disponible.'; end if;
  select * into v_caja from caja_movimientos where id=p_caja_id for update;
  if not found or v_caja.anulado_en is not null or v_caja.tipo<>'salida'
     or v_caja.categoria not in ('mercancia','transporte','otro_gasto') then
    raise exception 'Elige una salida vigente de mercancía, transporte u otro gasto.';
  end if;
  select * into v_previo from pagos_capital where caja_id=p_caja_id;
  if found then
    if (v_previo.lote_id,v_previo.inversion_id,v_previo.concepto,v_previo.importe_aplicado,v_previo.referencia)
       is distinct from (p_lote_id,p_inversion_id,p_concepto,p_importe,btrim(p_referencia)) then
      raise exception 'Ese desembolso ya está aplicado a una partida.';
    end if;
    return;
  end if;
  select * into v_partida from capital_por_pagar p
   where (p.lote_id,p.inversion_id,p.concepto) is not distinct from (p_lote_id,p_inversion_id,p_concepto);
  if not found or v_partida.por_aplicar<p_importe then
    raise exception 'El importe supera lo que queda por aplicar a esa partida.';
  end if;

  insert into pagos_capital(caja_id,lote_id,inversion_id,concepto,importe_aplicado,referencia,registrado_por)
  values (p_caja_id,p_lote_id,p_inversion_id,p_concepto,p_importe,btrim(p_referencia),auth.uid());
end;
$$;

create or replace function public.admin_abrir_cuenta_tesoreria(p_nombre text,p_moneda text)
returns bigint language plpgsql security definer set search_path = public, lux_interno as $$
declare
  v_id bigint;
begin
  if not es_admin() then raise exception 'Solo un administrador registra cuentas.'; end if;
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 80 or p_moneda is null
      or p_moneda not in ('bs','binance') then
    raise exception 'Indica el nombre de la cuenta y la moneda que recibe.';
  end if;
  insert into cuentas_tesoreria(nombre,moneda) values (btrim(p_nombre),p_moneda)
  on conflict (nombre) do nothing returning id into v_id;
  if v_id is null then select id into v_id from cuentas_tesoreria where nombre=btrim(p_nombre) and moneda=p_moneda; end if;
  if v_id is null then raise exception 'Ya existe una cuenta con ese nombre en otra moneda.'; end if;
  return v_id;
end;
$$;

create or replace function public.admin_anotar_corte_tesoreria(p_cuenta_id bigint,p_fecha date,p_saldo numeric,p_referencia text)
returns void language plpgsql security definer set search_path = public, lux_interno as $$
begin
  if not es_admin() then raise exception 'Solo un administrador registra cortes de cuenta.'; end if;
  if p_fecha is null or p_fecha>hoy_ve() or p_saldo is null or p_saldo='NaN'::numeric or p_saldo<>round(p_saldo,2)
     or length(btrim(coalesce(p_referencia,''))) not between 2 and 120 then
    raise exception 'Indica la fecha, el saldo del extracto o gaveta y su referencia.';
  end if;
  perform 1 from cuentas_tesoreria where id=p_cuenta_id for update;
  if not found then raise exception 'Esa cuenta no está disponible.'; end if;
  insert into cortes_tesoreria(cuenta_id,fecha,saldo,referencia,verificado_por)
  values (p_cuenta_id,p_fecha,p_saldo,btrim(p_referencia),auth.uid()) on conflict do nothing;
  if not found and not exists (
    select 1 from cortes_tesoreria where cuenta_id=p_cuenta_id and fecha=p_fecha
      and (saldo,referencia)=(p_saldo,btrim(p_referencia))
  ) then raise exception 'Esa cuenta ya tiene otro corte respaldado en la fecha.'; end if;
end;
$$;

-- Una fuente de movimientos efectivos. La identidad permite enlazar tanto
-- cobros como salidas sin inferir una cuenta a partir de la forma de pago.
create or replace function lux_interno.movimientos_efectivos(p_desde date,p_hasta date)
returns table(origen text,id bigint,fecha date,metodo text,signo integer,moneda text,importe numeric,
  detalle text,cuenta_id bigint,capital_concepto text,capital_elegible boolean)
language sql stable security definer set search_path = public, lux_interno as $$
  select c.origen,
         case c.origen when 'venta' then c.venta_id when 'abono' then c.abono_id else c.caja_id end,
         c.fecha,c.metodo::text,case when c.tipo='entrada' then 1 else -1 end,
         case when metodo_en_dolares(c.metodo) then 'binance' else 'bs' end,
         round(case when metodo_en_dolares(c.metodo) then c.usd else c.bs end,2),
         case c.origen when 'venta' then 'Venta #'||c.venta_id when 'abono' then 'Abono #'||c.abono_id
              else cj.concepto end,
         t.cuenta_id,p.concepto,
         coalesce(c.origen='anotado' and c.tipo='salida' and cj.categoria in ('mercancia','transporte','otro_gasto'),false)
    from caja_flujo(p_desde,p_hasta) c
    left join caja_movimientos cj on cj.id=c.caja_id
    left join pagos_capital p on p.caja_id=c.caja_id
    left join movimientos_tesoreria t on
      (c.origen='venta' and t.venta_id=c.venta_id) or
      (c.origen='abono' and t.abono_id=c.abono_id) or t.caja_id=c.caja_id
   where not c.por_verificar and (c.origen<>'venta' or not exists (
     select 1 from abonos a where a.venta_id=c.venta_id and a.anulado_en is null));
$$;

create or replace function public.admin_asignar_movimiento_tesoreria(p_cuenta_id bigint,p_origen text,p_id bigint)
returns void language plpgsql security definer set search_path = public, lux_interno as $$
declare
  v_cuenta cuentas_tesoreria%rowtype;
  v_mov record;
  v_fecha date;
begin
  if not es_admin() then raise exception 'Solo un administrador concilia caja.'; end if;
  select * into v_cuenta from cuentas_tesoreria where id=p_cuenta_id for update;
  if not found then raise exception 'Esa cuenta no está disponible.'; end if;
  case p_origen
    when 'venta' then select dia_ve(fecha) into v_fecha from ventas where id=p_id for update;
    when 'abono' then select dia_ve(fecha) into v_fecha from abonos where id=p_id for update;
    when 'anotado' then select fecha into v_fecha from caja_movimientos where id=p_id for update;
    else raise exception 'Origen de movimiento desconocido.';
  end case;
  select * into v_mov from movimientos_efectivos(v_fecha,v_fecha) where origen=p_origen and id=p_id;
  if not found or v_mov.importe is null or v_mov.importe<=0 or v_cuenta.moneda<>v_mov.moneda then
    raise exception 'Elige un movimiento confirmado en la moneda de la cuenta.';
  end if;
  if v_mov.cuenta_id is not null then
    if v_mov.cuenta_id<>p_cuenta_id then raise exception 'El movimiento ya pertenece a otra cuenta.'; end if;
    return;
  end if;
  insert into movimientos_tesoreria(cuenta_id,venta_id,abono_id,caja_id,registrado_por)
  values (p_cuenta_id,case when p_origen='venta' then p_id end,
    case when p_origen='abono' then p_id end,case when p_origen='anotado' then p_id end,auth.uid());
end;
$$;

create or replace function public.admin_conciliacion_tesoreria(p_desde date,p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public, lux_interno as $$
declare
  v_desde date := coalesce(p_desde,date '2000-01-01');
  v_hasta date := least(coalesce(p_hasta,hoy_ve()),hoy_ve());
begin
  if not es_admin() then raise exception 'Solo un administrador ve la conciliación.'; end if;
  if v_desde>v_hasta then raise exception 'El período de conciliación no es válido.'; end if;
  return (
    with efectivo as materialized (
      select * from movimientos_efectivos(date '2000-01-01',v_hasta)
    ), cuentas as (
      select c.id,c.nombre,c.moneda,k.fecha as fecha_corte,k.saldo as saldo_corte,k.referencia,
             coalesce(m.neto,0) as neto,case when k.fecha is not null then k.saldo+coalesce(m.neto,0) end as saldo_segun_registro,
             case when anterior.fecha is not null then k.saldo-anterior.saldo-coalesce(d.neto,0) end as diferencia_corte
        from cuentas_tesoreria c
        left join lateral (select * from cortes_tesoreria k where k.cuenta_id=c.id and k.fecha<=v_hasta order by fecha desc limit 1) k on true
        left join lateral (select * from cortes_tesoreria k1 where k1.cuenta_id=c.id and k1.fecha<k.fecha order by fecha desc limit 1) anterior on true
        left join lateral (select sum(signo*importe) as neto from efectivo e where e.cuenta_id=c.id and e.fecha>coalesce(k.fecha,date '1999-12-31')) m on true
        left join lateral (select sum(signo*importe) as neto from efectivo e where e.cuenta_id=c.id and e.fecha>anterior.fecha and e.fecha<=k.fecha) d on true
    )
    select jsonb_build_object(
      'cuentas',coalesce((select jsonb_agg(c order by c.nombre) from cuentas c),'[]'::jsonb),
      'movimientos',coalesce((select jsonb_agg(e order by e.fecha desc,e.origen,e.id) from efectivo e where e.fecha>=v_desde),'[]'::jsonb),
      'partidas',coalesce((select jsonb_agg(p order by p.nombre,p.concepto) from capital_por_pagar p),'[]'::jsonb)
    )
  );
end;
$$;

revoke all on all tables in schema lux_interno from public, anon, authenticated;
revoke all on function lux_interno.movimientos_efectivos(date,date) from public, anon, authenticated;
revoke all on function public.admin_aplicar_pago_capital(bigint,bigint,bigint,text,numeric,text),
  public.admin_abrir_cuenta_tesoreria(text,text), public.admin_anotar_corte_tesoreria(bigint,date,numeric,text),
  public.admin_asignar_movimiento_tesoreria(bigint,text,bigint), public.admin_conciliacion_tesoreria(date,date)
  from public, anon, authenticated;
grant execute on function public.admin_aplicar_pago_capital(bigint,bigint,bigint,text,numeric,text),
  public.admin_abrir_cuenta_tesoreria(text,text), public.admin_anotar_corte_tesoreria(bigint,date,numeric,text),
  public.admin_asignar_movimiento_tesoreria(bigint,text,bigint), public.admin_conciliacion_tesoreria(date,date)
  to authenticated;


CREATE OR REPLACE FUNCTION public.libro_movimientos(p_desde date, p_hasta date)
 RETURNS TABLE(dia date, momento timestamp with time zone, tipo text, categoria text, metodo text, signo integer, bs numeric, binance numeric, bcv numeric, por_verificar boolean, venta_id bigint, reserva_id bigint, apartado_id bigint, lote_id bigint, caja_id bigint, inversion_id bigint, detalle text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.fecha, c.momento,
         case when pc.concepto='mercancia' then 'lote_mercancia'
              when pc.concepto='exhibidores' then 'lote_exhibidores'
              when pc.concepto='mobiliario' then 'inversion'
              when pc.caja_id is not null then 'Pago de ' || pc.concepto || ' · ' || pc.referencia
           when c.origen = 'venta' then 'venta'
              when c.origen = 'abono' then 'abono'
              when c.categoria in ('retiro', 'aporte', 'devolucion', 'otro_ingreso') then c.categoria
              when c.tipo = 'entrada' then 'otro_ingreso'
              else 'gasto' end,
         c.categoria, c.metodo::text,
         case when c.tipo = 'entrada' then 1 else -1 end,
         round(c.bs,2), round(c.binance,2), round(c.bcv,2), false,
         coalesce(c.venta_id, a.venta_id), a.reserva_id, a.apartado_id, pc.lote_id,
         c.caja_id, pc.inversion_id,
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
    left join lux_interno.pagos_capital pc on pc.caja_id=c.caja_id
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
   where coalesce(k.bs, k.binance, k.bcv) <> 0
     and not exists (
       select 1 from lux_interno.pagos_capital p
       join caja_movimientos c on c.id=p.caja_id and c.anulado_en is null
      where p.concepto=k.concepto
        and (p.lote_id=k.lote_id or p.inversion_id=k.inversion_id)
     );
$function$;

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
           coalesce(sum(signo * bcv) filter (where tipo not in ('lote_mercancia','lote_exhibidores','inversion') or caja_id is not null), 0) as caja_registrada_bcv,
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
      from libro_movimientos(coalesce(p_desde, date '2000-01-01'), coalesce(p_hasta, hoy_ve())) k where k.tipo = 'lote_mercancia' group by 1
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

create or replace function public.admin_reinvertido()
returns table (mes date,devolvieron_binance numeric,devolvieron_bcv numeric,lotes_binance numeric,lotes_bcv numeric)
language sql stable security definer set search_path = public as $$
  select * from admin_reinvertido_periodo(null,null);
$$;

create table if not exists lux_interno.correcciones_tesoreria (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('cuenta','capital')),
  vinculo jsonb not null,
  motivo text not null check (length(btrim(motivo)) between 2 and 200),
  realizado_por uuid not null references public.perfiles(id),
  realizado_en timestamptz not null default now()
);

create or replace function public.admin_desvincular_tesoreria(p_tipo text,p_origen text,p_id bigint,p_motivo text)
returns void language plpgsql security definer set search_path=public,lux_interno as $$
declare
  v_vinculo jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador corrige una conciliación.'; end if;
  if length(btrim(coalesce(p_motivo,''))) not between 2 and 200 then
    raise exception 'Escribe el motivo de la corrección.';
  end if;
  if p_tipo='capital' and p_origen='anotado' then
    perform 1 from caja_movimientos where id=p_id for update;
    delete from pagos_capital p where p.caja_id=p_id returning to_jsonb(p.*) into v_vinculo;
  elsif p_tipo='cuenta' then
    case p_origen
      when 'venta' then perform 1 from ventas where id=p_id for update;
      when 'abono' then perform 1 from abonos where id=p_id for update;
      when 'anotado' then perform 1 from caja_movimientos where id=p_id for update;
      else raise exception 'Origen de movimiento desconocido.';
    end case;
    delete from movimientos_tesoreria m
     where (p_origen='venta' and m.venta_id=p_id) or (p_origen='abono' and m.abono_id=p_id)
        or (p_origen='anotado' and m.caja_id=p_id)
     returning to_jsonb(m.*) into v_vinculo;
  else
    raise exception 'Elige el vínculo que quieres corregir.';
  end if;
  if v_vinculo is not null then
    insert into correcciones_tesoreria(tipo,vinculo,motivo,realizado_por)
    values (p_tipo,v_vinculo,btrim(p_motivo),auth.uid());
  end if;
end;
$$;

create or replace function lux_interno.proteger_capital_aplicado()
returns trigger language plpgsql set search_path=public,lux_interno as $$
begin
  if tg_table_name='lotes' then
    if exists (select 1 from capital_por_pagar p where p.lote_id=new.id and p.por_aplicar<0) then
      raise exception 'El costo del lote quedaría por debajo de sus pagos aplicados.';
    end if;
  else
    if exists (
      select 1 from pagos_capital p join caja_movimientos c on c.id=p.caja_id and c.anulado_en is null
       where p.inversion_id=new.id
       group by p.inversion_id
      having not new.activo or sum(p.importe_aplicado)>new.monto_usd
    ) then
      raise exception 'La inversión tiene pagos aplicados. Revisa la conciliación antes de cambiar el monto o retirarla.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists proteger_capital_aplicado on public.lotes;
create trigger proteger_capital_aplicado after update on public.lotes
for each row execute function lux_interno.proteger_capital_aplicado();
drop trigger if exists proteger_capital_aplicado on public.inversiones;
create trigger proteger_capital_aplicado after update on public.inversiones
for each row execute function lux_interno.proteger_capital_aplicado();

revoke all on lux_interno.correcciones_tesoreria from public, anon, authenticated;
revoke all on function lux_interno.proteger_capital_aplicado() from public, anon, authenticated;
revoke all on function public.admin_desvincular_tesoreria(text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.admin_desvincular_tesoreria(text,text,bigint,text) to authenticated;


commit;
