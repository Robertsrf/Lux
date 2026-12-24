-- #89. Devoluciones de ventas propias del revendedor. Depende de #88.
begin;

lock table public.ventas, public.venta_items, public.apartados, public.apartado_items,
  public.revendedor_ajustes in share row exclusive mode;

create table if not exists lux_interno.devoluciones_stock_rv (
  id bigint generated always as identity primary key,
  apartado_item_id bigint not null references public.apartado_items(id),
  revendedor_id bigint not null references public.revendedores(id),
  solicitud uuid not null,
  cantidad integer not null check (cantidad > 0),
  motivo text not null check (length(btrim(motivo)) between 2 and 200),
  creado_en timestamptz not null default now(),
  unique (revendedor_id, solicitud)
);
create index if not exists devoluciones_stock_rv_item_idx
  on lux_interno.devoluciones_stock_rv(apartado_item_id);

create table if not exists lux_interno.capas_rv (
  id bigint generated always as identity primary key,
  revendedor_id bigint not null references public.revendedores(id),
  modelo_id bigint not null references public.modelos(id),
  fecha_fifo timestamptz not null,
  cantidad integer not null check (cantidad >= 0),
  costo_unitario_bcv numeric check (costo_unitario_bcv >= 0),
  compra_item_id bigint unique references public.venta_items(id),
  ajuste_id bigint unique references public.revendedor_ajustes(id),
  devolucion_id bigint unique references lux_interno.devoluciones_stock_rv(id),
  apertura boolean not null default false,
  check (num_nonnulls(compra_item_id, ajuste_id, devolucion_id) + apertura::integer = 1)
);
create index if not exists capas_rv_stock_idx
  on lux_interno.capas_rv(revendedor_id, modelo_id, fecha_fifo, id) where cantidad > 0;
create unique index if not exists capas_rv_apertura_idx
  on lux_interno.capas_rv(revendedor_id, modelo_id) where apertura;

create table if not exists lux_interno.asignaciones_stock_rv (
  id bigint generated always as identity primary key,
  capa_id bigint not null references lux_interno.capas_rv(id),
  apartado_item_id bigint references public.apartado_items(id),
  ajuste_id bigint references public.revendedor_ajustes(id),
  compra_item_id bigint references public.venta_items(id),
  reverso_de bigint references lux_interno.asignaciones_stock_rv(id),
  devolucion_id bigint references lux_interno.devoluciones_stock_rv(id),
  cantidad integer not null check (cantidad > 0),
  creado_en timestamptz not null default now(),
  check (num_nonnulls(apartado_item_id, ajuste_id, compra_item_id) = 1),
  check (devolucion_id is null or reverso_de is not null)
);
create index if not exists asignaciones_stock_rv_item_idx
  on lux_interno.asignaciones_stock_rv(apartado_item_id) where apartado_item_id is not null;
create index if not exists asignaciones_stock_rv_reverso_idx
  on lux_interno.asignaciones_stock_rv(reverso_de) where reverso_de is not null;

-- Corte único. La cantidad histórica se conserva con costo pendiente;
-- las capas de compra documentadas empiezan a partir de esta migración.
create table if not exists lux_interno.corte_stock_rv (
  id boolean primary key default true check (id),
  creado_en timestamptz not null default now()
);
with corte as (
  insert into lux_interno.corte_stock_rv default values on conflict do nothing returning creado_en
)
insert into lux_interno.capas_rv(revendedor_id, modelo_id, fecha_fifo, cantidad, apertura)
select r.id, i.modelo_id, '-infinity', i.tiene, true
  from corte cross join public.revendedores r
  cross join lateral public.rv_inventario(r.id) i where i.tiene > 0;

create or replace function lux_interno.bloquear_stock_rv(p_revendedor bigint)
returns void language sql set search_path = pg_catalog as $$
  select pg_advisory_xact_lock(186743112, hashint8(p_revendedor));
$$;

create or replace function lux_interno.sacar_stock_rv(
  p_revendedor bigint, p_modelo bigint, p_cantidad integer,
  p_apartado_item bigint default null, p_ajuste bigint default null, p_compra bigint default null
) returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_capa record;
  v_toma integer;
  v_falta integer := p_cantidad;
  v_compra_trazada boolean;
begin
  perform bloquear_stock_rv(p_revendedor);
  v_compra_trazada := p_compra is not null and exists (select 1 from capas_rv where compra_item_id=p_compra);
  for v_capa in
    select id, cantidad from capas_rv
     where revendedor_id=p_revendedor and modelo_id=p_modelo and cantidad>0
       and (p_compra is null or (v_compra_trazada and compra_item_id=p_compra) or (not v_compra_trazada and apertura))
     order by fecha_fifo,id for update
  loop
    exit when v_falta=0;
    v_toma := least(v_falta,v_capa.cantidad);
    update capas_rv set cantidad=cantidad-v_toma where id=v_capa.id;
    insert into asignaciones_stock_rv(capa_id,apartado_item_id,ajuste_id,compra_item_id,cantidad)
    values (v_capa.id,p_apartado_item,p_ajuste,p_compra,v_toma);
    v_falta := v_falta-v_toma;
  end loop;
  if v_falta>0 then
    raise exception 'El inventario propio no tiene suficientes unidades de ese origen.';
  end if;
end;
$$;

create or replace function lux_interno.devolver_stock_rv(p_item bigint, p_cantidad integer, p_devolucion bigint)
returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_mov record;
  v_revendedor bigint;
  v_modelo bigint;
  v_falta integer := p_cantidad;
  v_trazado boolean := false;
  v_toma integer;
begin
  select a.revendedor_id,i.modelo_id into strict v_revendedor,v_modelo
    from apartado_items i join apartados a on a.id=i.apartado_id where i.id=p_item;
  perform bloquear_stock_rv(v_revendedor);
  for v_mov in
    select m.id,m.capa_id,m.cantidad-coalesce((select sum(r.cantidad) from asignaciones_stock_rv r
                                               where r.reverso_de=m.id),0) as disponible
      from asignaciones_stock_rv m where m.apartado_item_id=p_item and m.reverso_de is null
     order by m.id desc
  loop
    v_trazado := true;
    exit when v_falta=0;
    v_toma := least(v_falta,v_mov.disponible);
    continue when v_toma<=0;
    update capas_rv set cantidad=cantidad+v_toma where id=v_mov.capa_id;
    insert into asignaciones_stock_rv(capa_id,apartado_item_id,reverso_de,devolucion_id,cantidad)
    values (v_mov.capa_id,p_item,v_mov.id,p_devolucion,v_toma);
    v_falta := v_falta-v_toma;
  end loop;
  if v_falta>0 and v_trazado then raise exception 'La devolución supera las unidades de la venta.'; end if;
  if v_falta>0 and p_devolucion is not null then
    insert into capas_rv(revendedor_id,modelo_id,fecha_fifo,cantidad,devolucion_id)
    values (v_revendedor,v_modelo,now(),v_falta,p_devolucion);
  elsif v_falta>0 then
    insert into capas_rv(revendedor_id,modelo_id,fecha_fifo,cantidad,apertura)
    values (v_revendedor,v_modelo,'-infinity',v_falta,true)
    on conflict (revendedor_id,modelo_id) where apertura
    do update set cantidad=capas_rv.cantidad+excluded.cantidad;
  end if;
end;
$$;

create or replace function lux_interno.compra_stock_rv(
  p_revendedor bigint,p_modelo bigint,p_fecha timestamptz,p_cantidad integer,p_costo numeric,p_item bigint
) returns void language plpgsql set search_path = public, lux_interno as $$
begin
  perform bloquear_stock_rv(p_revendedor);
  insert into capas_rv(revendedor_id,modelo_id,fecha_fifo,cantidad,costo_unitario_bcv,compra_item_id)
  values (p_revendedor,p_modelo,p_fecha,p_cantidad,p_costo,p_item);
end;
$$;

create or replace function lux_interno.registrar_compra_stock_rv()
returns trigger language plpgsql set search_path = public, lux_interno as $$
declare
  i record;
begin
  if old.inventario_de is not null and new.inventario_de is distinct from old.inventario_de then
    raise exception 'La compra de inventario conserva su revendedor de origen.';
  end if;
  if old.inventario_de is null and new.inventario_de is not null and not new.anulada then
    for i in select id,modelo_id,cantidad,precio_unitario_bs from venta_items
     where venta_id=new.id and cantidad>0 order by id
    loop
      perform compra_stock_rv(new.inventario_de,i.modelo_id,new.fecha,i.cantidad,
        i.precio_unitario_bs/new.tasa_bcv_usada,i.id);
    end loop;
  elsif new.anulada and not old.anulada and old.inventario_de is not null then
    for i in select id,modelo_id,cantidad from venta_items where venta_id=new.id and cantidad>0 order by id
    loop
      perform sacar_stock_rv(old.inventario_de,i.modelo_id,i.cantidad,null,null,i.id);
    end loop;
  end if;
  return new;
end;
$$;

create or replace function lux_interno.registrar_linea_compra_rv()
returns trigger language plpgsql set search_path = public, lux_interno as $$
declare
  v_venta ventas%rowtype;
  v_original record;
begin
  select * into strict v_venta from ventas where id=new.venta_id;
  if tg_op='INSERT' and new.cantidad>0 and v_venta.inventario_de is not null and not v_venta.anulada then
    perform compra_stock_rv(v_venta.inventario_de,new.modelo_id,v_venta.fecha,new.cantidad,
      new.precio_unitario_bs/v_venta.tasa_bcv_usada,new.id);
  elsif tg_op='INSERT' and new.cantidad<0 and new.devuelve_item_id is not null then
    select i.id,v.inventario_de into v_original from venta_items i join ventas v on v.id=i.venta_id
     where i.id=new.devuelve_item_id;
    if v_original.inventario_de is not null then
      perform sacar_stock_rv(v_original.inventario_de,new.modelo_id,-new.cantidad,null,null,v_original.id);
    end if;
  elsif tg_op='UPDATE' and v_venta.inventario_de is not null and not v_venta.anulada and new.cantidad<old.cantidad then
    perform sacar_stock_rv(v_venta.inventario_de,new.modelo_id,old.cantidad-new.cantidad,null,null,new.id);
  end if;
  return new;
end;
$$;

create or replace function lux_interno.registrar_ajuste_rv()
returns trigger language plpgsql set search_path = public, lux_interno as $$
begin
  perform bloquear_stock_rv(new.revendedor_id);
  if new.cantidad>0 then
    insert into capas_rv(revendedor_id,modelo_id,fecha_fifo,cantidad,ajuste_id)
    values (new.revendedor_id,new.modelo_id,new.creado_en,new.cantidad,new.id);
  else
    perform sacar_stock_rv(new.revendedor_id,new.modelo_id,-new.cantidad,null,new.id,null);
  end if;
  return new;
end;
$$;

create or replace function lux_interno.registrar_salida_propia_rv()
returns trigger language plpgsql set search_path = public, lux_interno as $$
declare
  i record;
begin
  if new.estado='retirado' and old.estado<>'retirado' then
    for i in select id,modelo_id,cantidad from apartado_items
      where apartado_id=new.id and de_su_inventario order by modelo_id,id
    loop
      perform sacar_stock_rv(new.revendedor_id,i.modelo_id,i.cantidad,i.id);
    end loop;
  elsif old.estado='retirado' and new.estado<>'retirado' then
    for i in select i.id,i.cantidad-coalesce((select sum(d.cantidad) from devoluciones_stock_rv d
                                               where d.apartado_item_id=i.id),0) as quedan
      from apartado_items i where i.apartado_id=new.id and i.de_su_inventario order by i.modelo_id,i.id
    loop
      if i.quedan>0 then perform devolver_stock_rv(i.id,i.quedan,null); end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists compra_stock_rv on public.ventas;
create trigger compra_stock_rv after update of inventario_de,anulada on public.ventas
for each row execute function lux_interno.registrar_compra_stock_rv();
drop trigger if exists linea_compra_rv on public.venta_items;
create trigger linea_compra_rv after insert or update of cantidad on public.venta_items
for each row execute function lux_interno.registrar_linea_compra_rv();
drop trigger if exists ajuste_stock_rv on public.revendedor_ajustes;
create trigger ajuste_stock_rv after insert on public.revendedor_ajustes
for each row execute function lux_interno.registrar_ajuste_rv();
drop trigger if exists salida_propia_rv on public.apartados;
create trigger salida_propia_rv after update of estado on public.apartados
for each row execute function lux_interno.registrar_salida_propia_rv();

create or replace function lux_interno.registrar_devolucion_rv(
  p_revendedor bigint,p_apartado bigint,p_item bigint,p_cantidad integer,p_motivo text,p_solicitud uuid
) returns jsonb language plpgsql set search_path = public, lux_interno as $$
declare
  v_apartado apartados%rowtype;
  v_item apartado_items%rowtype;
  v_previa devoluciones_stock_rv%rowtype;
  v_id bigint;
  v_quedan integer;
begin
  if p_solicitud is null or coalesce(p_cantidad,0)<=0 or
     length(btrim(coalesce(p_motivo,''))) not between 2 and 200 then
    raise exception 'Indica las piezas, el motivo y la solicitud de devolución.';
  end if;
  select * into v_apartado from apartados where id=p_apartado and revendedor_id=p_revendedor for update;
  if not found then raise exception 'No encuentro ese pedido.'; end if;
  perform bloquear_stock_rv(p_revendedor);

  select * into v_previa from devoluciones_stock_rv where revendedor_id=p_revendedor and solicitud=p_solicitud;
  if found then
    if (v_previa.apartado_item_id,v_previa.cantidad,v_previa.motivo) is distinct from
       (p_item,p_cantidad,btrim(p_motivo)) then raise exception 'Esa solicitud ya se usó con otros datos.'; end if;
    return jsonb_build_object('id',v_previa.id,'cantidad',v_previa.cantidad);
  end if;
  if v_apartado.estado<>'retirado' or v_apartado.entregado_en is null then
    raise exception 'La devolución se registra después de entregar el pedido.';
  end if;
  select * into v_item from apartado_items where id=p_item and apartado_id=p_apartado and de_su_inventario;
  if not found then raise exception 'Esa pieza no pertenece a tu inventario en este pedido.'; end if;
  select v_item.cantidad-coalesce(sum(d.cantidad),0) into v_quedan
    from devoluciones_stock_rv d where d.apartado_item_id=p_item;
  if p_cantidad>v_quedan then raise exception 'Quedan % unidades de esta línea por devolver.',v_quedan; end if;

  insert into devoluciones_stock_rv(apartado_item_id,revendedor_id,solicitud,cantidad,motivo)
  values (p_item,p_revendedor,p_solicitud,p_cantidad,btrim(p_motivo)) returning id into v_id;
  perform devolver_stock_rv(p_item,p_cantidad,v_id);
  return jsonb_build_object('id',v_id,'cantidad',p_cantidad);
end;
$$;

create or replace function public.rv_devolver_de_su_inventario(
  p_sesion text,p_apartado_id bigint,p_item_id bigint,p_cantidad integer,p_motivo text,p_solicitud uuid
) returns jsonb language sql security definer set search_path = public, lux_interno as $$
  select registrar_devolucion_rv(rv_de_sesion(p_sesion),p_apartado_id,p_item_id,p_cantidad,p_motivo,p_solicitud);
$$;

revoke all on all tables in schema lux_interno from public, anon, authenticated;
revoke all on function lux_interno.bloquear_stock_rv(bigint),
  lux_interno.sacar_stock_rv(bigint,bigint,integer,bigint,bigint,bigint),
  lux_interno.devolver_stock_rv(bigint,integer,bigint),
  lux_interno.compra_stock_rv(bigint,bigint,timestamptz,integer,numeric,bigint),
  lux_interno.registrar_compra_stock_rv(), lux_interno.registrar_linea_compra_rv(),
  lux_interno.registrar_ajuste_rv(), lux_interno.registrar_salida_propia_rv(),
  lux_interno.registrar_devolucion_rv(bigint,bigint,bigint,integer,text,uuid)
  from public, anon, authenticated;
revoke all on function public.rv_devolver_de_su_inventario(text,bigint,bigint,integer,text,uuid) from public;
grant execute on function public.rv_devolver_de_su_inventario(text,bigint,bigint,integer,text,uuid) to anon, authenticated;


create or replace function lux_interno.unidades_devueltas_rv(p_item bigint)
returns integer language sql stable set search_path = lux_interno as $$
  select coalesce(sum(cantidad),0)::integer from devoluciones_stock_rv where apartado_item_id=p_item;
$$;
revoke all on function lux_interno.unidades_devueltas_rv(bigint) from public, anon, authenticated;


create table if not exists lux_interno.reembolsos_stock_rv (
  id bigint generated always as identity primary key,
  apartado_id bigint not null references public.apartados(id),
  revendedor_id bigint not null references public.revendedores(id),
  solicitud uuid not null,
  metodo public.metodo_pago not null,
  monto_original numeric(14,2) not null check (monto_original > 0),
  monto_bs numeric(14,2) not null check (monto_bs > 0),
  monto_bcv numeric(16,6) not null check (monto_bcv > 0),
  tasa_bcv numeric(12,4) not null,
  tasa_binance numeric(12,4) not null,
  referencia text not null check (length(btrim(referencia)) between 2 and 120),
  creado_en timestamptz not null default now(),
  unique (revendedor_id,solicitud)
);
create index if not exists reembolsos_stock_rv_apartado_idx on lux_interno.reembolsos_stock_rv(apartado_id);

create or replace function lux_interno.reembolsado_stock_rv(p_apartado bigint)
returns numeric language sql stable set search_path = lux_interno as $$
  select coalesce(sum(monto_bcv),0) from reembolsos_stock_rv where apartado_id=p_apartado;
$$;

create or replace function public.rv_registrar_reembolso_propio(
  p_sesion text,p_apartado_id bigint,p_metodo text,p_monto numeric,p_referencia text,p_solicitud uuid
) returns bigint language plpgsql security definer set search_path = public, lux_interno as $$
declare
  v_revendedor bigint := rv_de_sesion(p_sesion);
  v_apartado apartados%rowtype;
  v_previo reembolsos_stock_rv%rowtype;
  v_metodo metodo_pago;
  v_tasa tasas%rowtype;
  v_montos record;
  v_reembolsado numeric;
  v_credito_lineas numeric;
  v_exigible numeric;
  v_cobrado numeric;
  v_disponible numeric;
  v_id bigint;
begin
  if p_solicitud is null or p_monto is null or p_monto<=0 or p_monto='NaN'::numeric
    or p_monto<>round(p_monto,2) or length(btrim(coalesce(p_referencia,''))) not between 2 and 120 then
    raise exception 'Indica el monto desembolsado y su comprobante.';
  end if;
  v_metodo := nullif(btrim(coalesce(p_metodo,'')),'')::metodo_pago;
  if v_metodo is null then raise exception 'Indica cómo devolviste el dinero.'; end if;
  select * into v_apartado from apartados where id=p_apartado_id and revendedor_id=v_revendedor for update;
  if not found then raise exception 'No encuentro ese pedido.'; end if;
  select * into v_previo from reembolsos_stock_rv where revendedor_id=v_revendedor and solicitud=p_solicitud;
  if found then
    if (v_previo.apartado_id,v_previo.metodo,v_previo.monto_original,v_previo.referencia)
       is distinct from (p_apartado_id,v_metodo,p_monto,btrim(p_referencia)) then
      raise exception 'Esa solicitud ya se usó con otros datos.';
    end if;
    return v_previo.id;
  end if;
  if v_apartado.estado<>'retirado' or v_apartado.entregado_en is null then
    raise exception 'El pedido debe estar entregado.';
  end if;

  select coalesce(sum(i.precio_clienta_usd * unidades_devueltas_rv(i.id)),0),
         coalesce(sum(i.precio_clienta_usd * (i.cantidad-unidades_devueltas_rv(i.id))),0)
    into v_credito_lineas,v_exigible from apartado_items i where i.apartado_id=p_apartado_id;
  select coalesce(sum(b.monto_bcv),0) into v_cobrado from apartado_abonos b
   where b.apartado_id=p_apartado_id and b.anulado_en is null and b.confirmado_en is not null;
  v_reembolsado := reembolsado_stock_rv(p_apartado_id);
  v_disponible := greatest(least(v_credito_lineas,v_cobrado-v_exigible)-v_reembolsado,0);
  if v_disponible=0 then raise exception 'Este pedido no tiene saldo disponible para reembolsar.'; end if;

  select * into v_tasa from tasas where vigente;
  if not found then raise exception 'Hace falta fijar la tasa del día.'; end if;
  select * into v_montos from montos_de_abono(v_metodo,p_monto,v_tasa.tasa_venta,v_tasa.tasa_bcv);
  if v_montos.bs<=0 or round(v_montos.bcv,6)>round(v_disponible,6) then
    raise exception 'El reembolso supera el saldo disponible de % BCV.',cifra_ve(v_disponible);
  end if;

  insert into reembolsos_stock_rv(apartado_id,revendedor_id,solicitud,metodo,monto_original,
    monto_bs,monto_bcv,tasa_bcv,tasa_binance,referencia)
  values (p_apartado_id,v_revendedor,p_solicitud,v_metodo,p_monto,v_montos.bs,
    v_montos.bcv,v_tasa.tasa_bcv,v_tasa.tasa_venta,btrim(p_referencia)) returning id into v_id;
  return v_id;
end;
$$;
revoke all on lux_interno.reembolsos_stock_rv from public, anon, authenticated;
revoke all on function lux_interno.reembolsado_stock_rv(bigint) from public, anon, authenticated;
revoke all on function public.rv_registrar_reembolso_propio(text,bigint,text,numeric,text,uuid) from public;
grant execute on function public.rv_registrar_reembolso_propio(text,bigint,text,numeric,text,uuid) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.rv_inventario(p_revendedor_id bigint)
 RETURNS TABLE(modelo_id bigint, compradas integer, ajustes integer, vendidas integer, apartadas integer, tiene integer, libre integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with compras as (
    select i.modelo_id, sum(i.cantidad)::int as n
      from venta_items i
      join ventas v on v.id = i.venta_id
      left join ventas o on o.id = v.devolucion_de
     where coalesce(v.inventario_de, o.inventario_de) = p_revendedor_id
       and not v.anulada
     group by 1
  ), aj as (
    select a.modelo_id, sum(a.cantidad)::int as n
      from revendedor_ajustes a
     where a.revendedor_id = p_revendedor_id
     group by 1
  ), suyas as (
    select ai.modelo_id,
           coalesce(sum(ai.cantidad-lux_interno.unidades_devueltas_rv(ai.id)) filter (where a.estado = 'retirado'), 0)::int as vendidas,
           coalesce(sum(ai.cantidad) filter (where a.estado = 'abierto' and a.cerrado_en is null
                                                   and a.expira_en > now()), 0)::int as apartadas
      from apartado_items ai
      join apartados a on a.id = ai.apartado_id
     where a.revendedor_id = p_revendedor_id and ai.de_su_inventario
     group by 1
  ), todas as (
    select c.modelo_id from compras c union select j.modelo_id from aj j union select s.modelo_id from suyas s
  )
  select t.modelo_id,
         coalesce(c.n, 0), coalesce(j.n, 0), coalesce(s.vendidas, 0), coalesce(s.apartadas, 0),
         coalesce(c.n, 0) + coalesce(j.n, 0) - coalesce(s.vendidas, 0),
         coalesce(c.n, 0) + coalesce(j.n, 0) - coalesce(s.vendidas, 0) - coalesce(s.apartadas, 0)
    from todas t
    left join compras c on c.modelo_id = t.modelo_id
    left join aj j      on j.modelo_id = t.modelo_id
    left join suyas s   on s.modelo_id = t.modelo_id;
$function$;

CREATE OR REPLACE FUNCTION public.rv_falta_de(p_apartado_id bigint)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when x.falta < 0.005 then 0 else round(x.falta, 4) end
    from (
      select coalesce((select sum(i.precio_clienta_usd * (i.cantidad-lux_interno.unidades_devueltas_rv(i.id)))
                         from apartado_items i where i.apartado_id = p_apartado_id), 0)
           - coalesce((select sum(b.monto_bcv)
                         from apartado_abonos b
                        where b.apartado_id = p_apartado_id and b.anulado_en is null), 0)
           + lux_interno.reembolsado_stock_rv(p_apartado_id) as falta
    ) x;
$function$;

CREATE OR REPLACE FUNCTION public.rv_apartados(p_sesion text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
declare
  v_id bigint := rv_de_sesion(p_sesion);
begin
  return coalesce((
    select jsonb_agg(fila order by orden, clave)
      from (
        select case when a.estado = 'abierto' and a.expira_en > now() then 0
                    when a.estado = 'retirado' and (a.entregado_en is null or rv_falta_de(a.id) > 0) then 1
                    else 2 end as orden,
               -- Lo que espera que alguien confirme (plazo infinito) va arriba:
               -- es lo que pide atención.
               case when a.estado = 'abierto' and a.expira_en > now()
                    then extract(epoch from case when a.expira_en = 'infinity' then a.creado_en else a.expira_en end)
                    else -extract(epoch from coalesce(a.retirado_en, a.cancelado_en, least(a.expira_en, now()))) end as clave,
               jsonb_build_object(
                 'id',          a.id,
                 'token',       a.token,
                 'estado',      case when a.estado = 'abierto' and a.expira_en <= now() then 'vencido' else a.estado end,
                 'creado_en',   a.creado_en,
                 'expira_en',   case when a.expira_en = 'infinity' then null else a.expira_en end,
                 'retirado_en', a.retirado_en,
                 'cancelado_en', a.cancelado_en,
                 'motivo',      a.motivo,
                 'cliente',     jsonb_build_object('id', c.id, 'nombre', c.nombre, 'apellido', c.apellido,
                                                   'telefono', c.telefono, 'cedula', c.cedula),
                 'items',       (select jsonb_agg(jsonb_build_object(
                                          'item_id', i.id, 'devueltas', lux_interno.unidades_devueltas_rv(i.id),
                                          'modelo_id', i.modelo_id, 'sku', m.sku, 'nombre', m.nombre,
                                          'variante', m.variante, 'foto_thumb_path', m.foto_thumb_path,
                                          'cantidad', i.cantidad,
                                          'precio_usd', i.precio_clienta_usd,
                                          'precio_lux_usd', i.precio_lux_usd,
                                          'de_su_inventario', i.de_su_inventario) order by m.nombre, i.de_su_inventario desc)
                                   from apartado_items i join modelos m on m.id = i.modelo_id
                                  where i.apartado_id = a.id),
                 'total_usd',   t.cliente,
                 'reembolsado_usd', lux_interno.reembolsado_stock_rv(a.id),
                 'saldo_a_favor_usd', greatest(coalesce((select sum(b.monto_bcv) from apartado_abonos b
                    where b.apartado_id=a.id and b.anulado_en is null and b.confirmado_en is not null),0)
                    -t.cliente-lux_interno.reembolsado_stock_rv(a.id),0),
                 'lux_usd',     t.lux,
                 'abonado_usd', coalesce((select sum(b.monto_bcv) from apartado_abonos b
                                           where b.apartado_id = a.id and b.anulado_en is null), 0),
                 'falta_usd',   rv_falta_de(a.id),
                 'abonos',      coalesce((select jsonb_agg(jsonb_build_object(
                                          'id', b.id, 'fecha', b.fecha, 'metodo', b.metodo, 'monto_bs', b.monto_bs,
                                          'monto_usd', b.monto_usd, 'monto_bcv', round(b.monto_bcv, 4),
                                          'referencia', b.referencia, 'origen', b.origen,
                                          'pago_cedula', b.pago_cedula, 'pago_telefono', b.pago_telefono,
                                          'estado', case when b.anulado_en is not null then 'no_llego'
                                                         when b.confirmado_en is not null then 'recibido'
                                                         else 'por_revisar' end,
                                          'falta_despues_bcv', s.falta_despues_bcv) order by b.fecha, b.id)
                                            from apartado_abonos b
                                            join apartado_abonos_saldo s on s.id = b.id
                                           where b.apartado_id = a.id), '[]'::jsonb),
                 -- Nuevas.
                 'fase',          rv_fase_de(a.id),
                 'origen',        a.origen,
                 'reportado_en',  a.reportado_en,
                 'confirmado_en', a.confirmado_en,
                 'plazo_lux_en',  a.plazo_lux_en,
                 'vence_clienta_en', a.vence_clienta_en,
                 'entregado_en',  a.entregado_en,
                 'minimo_usd',    round(t.cliente * (select valor from configuracion where clave = 'apartado_inicial_pct') / 100, 4),
                 'lux_pagado_usd',    round(t.lux - greatest(saldo_padre_bcv(null, null, a.id), 0), 4),
                 'lux_verificado_usd', round(t.lux - greatest(saldo_padre_bcv(null, null, a.id, null, true), 0), 4),
                 'lux_falta_usd',     greatest(round(saldo_padre_bcv(null, null, a.id), 4), 0),
                 'pagos_lux',     coalesce((select jsonb_agg(jsonb_build_object(
                                          'id', x.id, 'fecha', x.fecha, 'metodo', x.metodo,
                                          'monto_bs', x.monto_bs, 'monto_usd', x.monto_usd,
                                          'monto_bcv', round(x.monto_bcv, 4), 'referencia', x.referencia,
                                          'estado', case when x.anulado_en is not null then 'no_llego'
                                                         when x.verificado_en is not null then 'recibido'
                                                         else 'por_revisar' end,
                                          'falta_despues_bcv', xs.falta_despues_bcv) order by x.fecha, x.id)
                                            from abonos x
                                            join abonos_saldo xs on xs.id = x.id
                                           where x.apartado_id = a.id), '[]'::jsonb)
               ) as fila
          from apartados a
          join revendedor_clientes c on c.id = a.cliente_id
          cross join lateral (
            select coalesce(sum(i.precio_clienta_usd * (i.cantidad-lux_interno.unidades_devueltas_rv(i.id))), 0) as cliente,
                   coalesce(sum(i.precio_lux_usd * i.cantidad), 0)     as lux
              from apartado_items i where i.apartado_id = a.id
          ) t
         where a.revendedor_id = v_id
           and ((a.estado = 'abierto' and a.expira_en > now())
                or (a.estado = 'retirado' and (a.entregado_en is null or rv_falta_de(a.id) > 0))
                or coalesce(a.retirado_en, a.cancelado_en, least(a.expira_en, now())) > now() - interval '120 days')
         order by 1, 2
         limit 300
      ) x
  ), '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.rv_resumen(p_sesion text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
declare
  v_id    bigint := rv_de_sesion(p_sesion);
  r       revendedores%rowtype;
  v_tope  record;
  v_mes   jsonb;
  v_meses jsonb;
  v_cred  numeric;
  v_fases jsonb;
  v_vent  numeric;
  v_venc  int;
begin
  select * into r from revendedores where id = v_id;
  select * into v_tope from rv_tope(v_id);
  select valor into v_vent from configuracion where clave = 'revendedor_dias_ventana';

  select jsonb_build_object(
           'piezas',    coalesce(sum(i.cantidad-lux_interno.unidades_devueltas_rv(i.id)), 0),
           'vendido_usd', coalesce(sum(i.precio_clienta_usd * (i.cantidad-lux_interno.unidades_devueltas_rv(i.id))), 0),
           'pagado_usd',  coalesce(sum(i.precio_lux_usd * i.cantidad), 0),
           -- #72: lo suyo no: no se sabe lo que pagó por cada unidad.
           'ganancia_usd', coalesce(sum((i.precio_clienta_usd - i.precio_lux_usd) * i.cantidad)
                                      filter (where not i.de_su_inventario), 0))
    into v_mes
    from apartados a
    join apartado_items i on i.apartado_id = a.id
   where a.revendedor_id = v_id and a.estado = 'retirado'
     and a.retirado_en >= date_trunc('month', now());

  select jsonb_agg(jsonb_build_object(
           'mes', to_char(m.mes, 'YYYY-MM'),
           'piezas', coalesce(x.piezas, 0),
           'vendido_usd', coalesce(x.vendido, 0),
           'ganancia_usd', coalesce(x.ganancia, 0)) order by m.mes)
    into v_meses
    from generate_series(date_trunc('month', now()) - interval '5 months',
                         date_trunc('month', now()), interval '1 month') m(mes)
    left join (
      select date_trunc('month', a.retirado_en) as mes,
             sum(i.cantidad-lux_interno.unidades_devueltas_rv(i.id)) as piezas,
             sum(i.precio_clienta_usd * (i.cantidad-lux_interno.unidades_devueltas_rv(i.id))) as vendido,
             sum((i.precio_clienta_usd - i.precio_lux_usd) * i.cantidad)
               filter (where not i.de_su_inventario) as ganancia
        from apartados a
        join apartado_items i on i.apartado_id = a.id
       where a.revendedor_id = v_id and a.estado = 'retirado'
         and a.retirado_en >= date_trunc('month', now()) - interval '5 months'
       group by 1
    ) x on x.mes = m.mes;

  -- Lo que sus clientas le deben: pedidos confirmados vigentes y vendidos.
  select coalesce(sum(rv_falta_de(a.id)), 0)
    into v_cred
    from apartados a
   where a.revendedor_id = v_id
     and (a.estado = 'retirado'
          or (a.estado = 'abierto' and a.confirmado_en is not null and a.expira_en > now()));

  select jsonb_object_agg(f.fase, f.n)
    into v_fases
    from (select rv_fase_de(a.id) as fase, count(*)::int as n
            from apartados a
           where a.revendedor_id = v_id
             and (a.estado = 'abierto' or (a.estado = 'retirado' and a.entregado_en is null))
           group by 1) f;

  select count(*)::int into v_venc
    from apartados a
   where a.revendedor_id = v_id and a.estado = 'abierto' and a.confirmado_en is not null
     and a.expira_en <= now()
     and a.expira_en > now() - make_interval(days => greatest(coalesce(v_vent, 0), 0)::int);

  return jsonb_build_object(
    'usuario',          r.usuario,
    'nombre',           r.nombre,
    'catalogo_nombre',  coalesce(r.catalogo_nombre, r.nombre),
    'catalogo_propio',  r.catalogo_nombre,
    'telefono',         r.telefono,
    'paleta',           r.paleta,
    'logo_path',        r.logo_path,
    'descuento_pct',    rv_descuento_de(v_id),
    'sobre_etiqueta_usd', coalesce((select valor from configuracion where clave = 'revendedor_sobre_etiqueta_usd'), 0),
    'dias_apartado',    0,
    'vencidos_para_bajar', coalesce((select valor from configuracion where clave = 'revendedor_vencidos_para_bajar'), 0),
    'dias_ventana',     coalesce(v_vent, 0),
    'tope',             to_jsonb(v_tope),
    'mes',              v_mes,
    'meses',            v_meses,
    'credito_usd',      round(v_cred, 2),
    'abiertos',         (select count(*)::int from apartados a
                          where a.revendedor_id = v_id and a.estado = 'abierto' and a.expira_en > now()),
    'por_vencer',       coalesce((v_fases->>'por_pagar_lux')::int, 0),
    'vencidos',         v_venc,
    -- Nuevas.
    'fases',            coalesce(v_fases, '{}'::jsonb),
    'horas_pago',       (select valor from configuracion where clave = 'revendedor_horas_pago'),
    'horas_para_pagar', (select valor from configuracion where clave = 'revendedor_horas_para_pagar'),
    'inicial_pct',      (select valor from configuracion where clave = 'apartado_inicial_pct'),
    'dias_credito',     r.dias_credito,
    'pago_movil_cedula',   r.pago_movil_cedula,
    'pago_movil_telefono', r.pago_movil_telefono,
    'pago_movil_banco',    r.pago_movil_banco,
    -- #74: su panel se viste con el tema de su catálogo, y dice cuándo
    -- vence lo primero que le debe a Lux.
    'tema',             r.tema,
    'vence_lux_en',     (select min(a.plazo_lux_en)
                           from apartados a
                          where a.revendedor_id = v_id and a.estado = 'abierto'
                            and rv_fase_de(a.id) = 'por_pagar_lux'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.rv_ver_apartado(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
declare
  a   apartados%rowtype;
  r   revendedores%rowtype;
  c   revendedor_clientes%rowtype;
  v_total numeric;
  v_pct   numeric;
begin
  select * into a from apartados where token = p_token;
  if not found then
    return null;
  end if;
  select * into r from revendedores where id = a.revendedor_id;
  select * into c from revendedor_clientes where id = a.cliente_id;
  select coalesce(sum(i.precio_clienta_usd * (i.cantidad-lux_interno.unidades_devueltas_rv(i.id))), 0) into v_total
    from apartado_items i where i.apartado_id = a.id;
  v_pct := case when r.dias_credito is null then 100 else config_requerida('apartado_inicial_pct') end;

  return jsonb_build_object(
    'usuario',         r.usuario,
    'catalogo_nombre', coalesce(r.catalogo_nombre, r.nombre),
    'revendedor',      split_part(btrim(r.nombre), ' ', 1),
    'telefono',        r.telefono,
    'paleta',          r.paleta,
    'logo_path',       r.logo_path,
    'estado',          case when a.estado = 'abierto' and a.expira_en <= now() then 'vencido' else a.estado end,
    'creado_en',       a.creado_en,
    'expira_en',       case when a.expira_en = 'infinity' then null else a.expira_en end,
    'clienta',         split_part(btrim(c.nombre), ' ', 1),
    'items',           (select jsonb_agg(jsonb_build_object(
                                 'nombre', m.nombre, 'variante', m.variante,
                                 'foto_thumb_path', m.foto_thumb_path,
                                 'cantidad', i.cantidad - lux_interno.unidades_devueltas_rv(i.id), 'precio_usd', i.precio_clienta_usd)
                               order by m.nombre)
                          from apartado_items i join modelos m on m.id = i.modelo_id
                         where i.apartado_id = a.id),
    'total_usd',       v_total,
    'falta_usd',       rv_falta_de(a.id),
    'pagado_neto_usd', greatest(coalesce((select sum(b.monto_bcv) from apartado_abonos b
       where b.apartado_id=a.id and b.anulado_en is null and b.confirmado_en is not null),0)
       -lux_interno.reembolsado_stock_rv(a.id),0),
    -- Nuevas.
    'fase',            rv_fase_de(a.id),
    'confirmado_en',   a.confirmado_en,
    'vence_clienta_en', a.vence_clienta_en,
    'pago_movil_cedula',   r.pago_movil_cedula,
    'pago_movil_telefono', r.pago_movil_telefono,
    'pago_movil_banco',    r.pago_movil_banco,
    'dias_credito',    r.dias_credito,
    'inicial_pct',     v_pct,
    'minimo_usd',      round(v_total * v_pct / 100, 4),
    'abonos',          coalesce((select jsonb_agg(jsonb_build_object(
                                   'fecha', b.fecha, 'metodo', b.metodo,
                                   'monto_bs', b.monto_bs, 'monto_usd', b.monto_usd,
                                   'monto_bcv', round(b.monto_bcv, 4),
                                   'referencia_final', right(b.referencia, 4),
                                   'estado', case when b.anulado_en is not null then 'no_llego'
                                                  when b.confirmado_en is not null then 'recibido'
                                                  else 'por_revisar' end,
                                   'falta_despues_bcv', s.falta_despues_bcv) order by b.fecha, b.id)
                                  from apartado_abonos b
                                  join apartado_abonos_saldo s on s.id = b.id
                                 where b.apartado_id = a.id), '[]'::jsonb));
end;
$function$;

commit;
