-- #87. Inventario FIFO por variante y ubicación. Depende de #85 y #86.
begin;

lock table public.existencias in share row exclusive mode;

alter table public.por_llegar
  add column if not exists costo_compra_usd numeric(12,4) check (costo_compra_usd >= 0 and costo_compra_usd <> 'NaN'::numeric),
  add column if not exists comprobante_compra text;

alter table public.venta_items
  add column if not exists costo_fifo_usd_snap numeric,
  add column if not exists cantidad_sin_costo_snap integer check (cantidad_sin_costo_snap >= 0);

create table if not exists lux_interno.capas_stock (
  id bigint generated always as identity primary key,
  modelo_id bigint not null,
  lote_id bigint references public.lotes(id),
  recepcion_id bigint references public.por_llegar(id),
  fecha_fifo date not null,
  unidades integer not null check (unidades > 0),
  mercancia_usd numeric(12,4) check (mercancia_usd >= 0),
  flete_usd numeric(12,4) check (flete_usd >= 0),
  tasa_binance numeric(12,4),
  evidencia text,
  valor_legado_usd numeric(12,4),
  apertura_id bigint unique,
  creada_en timestamptz not null default now(),
  check (apertura_id is null or recepcion_id is null)
);
create index if not exists capas_stock_modelo_idx on lux_interno.capas_stock(modelo_id, fecha_fifo, lote_id, id);

create table if not exists lux_interno.saldos_stock (
  capa_id bigint references lux_interno.capas_stock(id),
  ubicacion_id bigint references public.ubicaciones(id),
  cantidad integer not null check (cantidad >= 0),
  primary key (capa_id, ubicacion_id)
);

create table if not exists lux_interno.movimientos_stock (
  id bigint generated always as identity primary key,
  capa_id bigint not null references lux_interno.capas_stock(id),
  desde_id bigint references public.ubicaciones(id),
  hacia_id bigint references public.ubicaciones(id),
  cantidad integer not null check (cantidad > 0),
  tipo text not null check (tipo in ('apertura','recepcion','traslado','venta','devolucion','conteo','reversion_conteo','ajuste')),
  venta_item_id bigint references public.venta_items(id) deferrable initially deferred,
  conteo_detalle_id bigint references public.conteo_detalle(id),
  revierte_id bigint references lux_interno.movimientos_stock(id),
  creado_en timestamptz not null default now(),
  usuario_id uuid default auth.uid(),
  check (desde_id is distinct from hacia_id)
);
create index if not exists movimientos_stock_venta_idx on lux_interno.movimientos_stock (venta_item_id)
  where venta_item_id is not null;
create index if not exists movimientos_stock_reversion_idx on lux_interno.movimientos_stock (revierte_id)
  where revierte_id is not null;
create index if not exists movimientos_stock_conteo_idx on lux_interno.movimientos_stock (conteo_detalle_id)
  where conteo_detalle_id is not null;

-- La apertura conserva la referencia del modelo sin atribuir su stock a un
-- lote de compra. Los registros previos no distinguen unidades repuestas.
with nuevas as (
  insert into lux_interno.capas_stock
    (modelo_id, fecha_fifo, unidades, valor_legado_usd, apertura_id)
  select e.modelo_id, date '2000-01-01', e.cantidad, m.costo_puesto_usd, e.id
    from public.existencias e join public.modelos m on m.id = e.modelo_id
   where e.cantidad > 0
     and not exists (select 1 from lux_interno.capas_stock c where c.modelo_id = e.modelo_id)
  on conflict (apertura_id) do nothing
  returning id, apertura_id, unidades
), saldo as (
  insert into lux_interno.saldos_stock(capa_id, ubicacion_id, cantidad)
  select n.id, e.ubicacion_id, n.unidades from nuevas n join public.existencias e on e.id = n.apertura_id
  returning *
)
insert into lux_interno.movimientos_stock(capa_id, hacia_id, cantidad, tipo)
select capa_id, ubicacion_id, cantidad, 'apertura' from saldo;

create or replace function lux_interno.mover_capa(
  p_capa bigint, p_desde bigint, p_hacia bigint, p_cantidad integer, p_tipo text,
  p_item bigint default null, p_conteo bigint default null, p_revierte bigint default null
) returns void language plpgsql set search_path = public, lux_interno as $$
begin
  if p_desde is not null then
    update saldos_stock set cantidad = cantidad - p_cantidad
     where capa_id = p_capa and ubicacion_id = p_desde and cantidad >= p_cantidad;
    if not found then raise exception 'Cambió el saldo del origen. Revisa las piezas y vuelve a intentar.'; end if;
  end if;
  if p_hacia is not null then
    insert into saldos_stock(capa_id, ubicacion_id, cantidad) values (p_capa, p_hacia, p_cantidad)
    on conflict (capa_id, ubicacion_id) do update set cantidad = saldos_stock.cantidad + excluded.cantidad;
  end if;
  insert into movimientos_stock(capa_id, desde_id, hacia_id, cantidad, tipo, venta_item_id, conteo_detalle_id, revierte_id)
  values (p_capa, p_desde, p_hacia, p_cantidad, p_tipo, p_item, p_conteo, p_revierte);
end;
$$;

create or replace function lux_interno.sacar_fifo(
  p_modelo bigint, p_desde bigint, p_hacia bigint, p_cantidad integer, p_tipo text,
  p_item bigint default null, p_conteo bigint default null
) returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_falta integer := p_cantidad;
  v_toma integer;
  v_capa record;
begin
  for v_capa in
    select c.id, s.cantidad
      from saldos_stock s join capas_stock c on c.id = s.capa_id
     where c.modelo_id = p_modelo and s.ubicacion_id = p_desde and s.cantidad > 0
     order by c.fecha_fifo, c.lote_id nulls first, c.id
     for update of s
  loop
    exit when v_falta = 0;
    v_toma := least(v_capa.cantidad, v_falta);
    perform mover_capa(v_capa.id, p_desde, p_hacia, v_toma, p_tipo, p_item, p_conteo);
    v_falta := v_falta - v_toma;
  end loop;
  if v_falta > 0 then
    raise exception 'Las capas de inventario de la pieza % no cubren % unidades en esta ubicación.', p_modelo, p_cantidad;
  end if;
end;
$$;

create or replace function lux_interno.entrada_sin_respaldo(
  p_modelo bigint, p_ubicacion bigint, p_cantidad integer, p_tipo text,
  p_item bigint default null, p_conteo bigint default null
) returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_capa bigint;
begin
  insert into capas_stock(modelo_id, fecha_fifo, unidades)
  values (p_modelo, hoy_ve(), p_cantidad) returning id into v_capa;
  perform mover_capa(v_capa, null, p_ubicacion, p_cantidad, p_tipo, p_item, p_conteo);
end;
$$;

create or replace function lux_interno.proyectar_stock(p_modelo bigint, p_ubicacion bigint)
returns void language sql set search_path = public, lux_interno as $$
  insert into existencias(modelo_id, ubicacion_id, cantidad)
  select p_modelo, p_ubicacion, coalesce(sum(s.cantidad), 0)
    from saldos_stock s join capas_stock c on c.id = s.capa_id
   where c.modelo_id = p_modelo and s.ubicacion_id = p_ubicacion
  on conflict (modelo_id, ubicacion_id)
  do update set cantidad = excluded.cantidad, actualizado_en = now()
  where existencias.cantidad is distinct from excluded.cantidad;
$$;

-- Red de consistencia para ajustes administrativos y altas de clientes
-- instalados. Las RPC que conocen el origen escriben sus capas primero.
create or replace function lux_interno.encajar_existencia()
returns trigger language plpgsql set search_path = public, lux_interno as $$
declare
  v_modelo bigint := coalesce(new.modelo_id, old.modelo_id);
  v_ubicacion bigint := coalesce(new.ubicacion_id, old.ubicacion_id);
  v_delta integer;
begin
  if tg_op = 'UPDATE' and (old.modelo_id, old.ubicacion_id) <> (new.modelo_id, new.ubicacion_id) then
    raise exception 'Usa el traslado para cambiar la ubicación de las piezas.';
  end if;
  select coalesce(new.cantidad, 0) - coalesce(sum(s.cantidad), 0) into v_delta
    from saldos_stock s join capas_stock c on c.id = s.capa_id
   where c.modelo_id = v_modelo and s.ubicacion_id = v_ubicacion;
  if v_delta > 0 then
    perform entrada_sin_respaldo(v_modelo, v_ubicacion, v_delta, 'ajuste');
  elsif v_delta < 0 then
    if exists (select 1 from ubicaciones where id = v_ubicacion and activo)
       and (select coalesce(sum(e.cantidad), 0) from existencias e join ubicaciones u on u.id=e.ubicacion_id
             where e.modelo_id=v_modelo and u.activo) < lux_interno.apartadas_de(v_modelo) then
      raise exception 'El ajuste dejaría piezas reservadas sin existencia.';
    end if;
    perform sacar_fifo(v_modelo, v_ubicacion, null, -v_delta, 'ajuste');
  end if;
  return null;
end;
$$;

drop trigger if exists encajar_existencia on public.existencias;
create trigger encajar_existencia after insert or update or delete on public.existencias
for each row execute function lux_interno.encajar_existencia();

revoke insert, update, delete on public.existencias from public, anon, authenticated;
revoke insert, update, delete on public.venta_items from public, anon, authenticated;

create or replace function lux_interno.reponer_venta(
  p_original bigint, p_destino bigint, p_cantidad integer, p_nota bigint default null
) returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_modelo bigint;
  v_falta integer := p_cantidad;
  v_toma integer;
  v_mov record;
  v_trazada boolean := false;
begin
  select modelo_id into strict v_modelo from venta_items where id = p_original;
  perform pg_advisory_xact_lock(v_modelo);
  for v_mov in
    select m.id, m.capa_id,
           m.cantidad - coalesce((select sum(r.cantidad) from movimientos_stock r where r.revierte_id = m.id), 0) as disponible
      from movimientos_stock m
     where m.venta_item_id = p_original and m.tipo = 'venta'
     order by m.id desc
     for update of m
  loop
    v_trazada := true;
    exit when v_falta = 0;
    continue when v_mov.disponible <= 0;
    v_toma := least(v_falta, v_mov.disponible);
    perform mover_capa(v_mov.capa_id, null, p_destino, v_toma, 'devolucion', p_nota, null, v_mov.id);
    v_falta := v_falta - v_toma;
  end loop;
  if v_falta > 0 then
    if v_trazada then raise exception 'La devolución supera las unidades vendidas por capa.'; end if;
    perform entrada_sin_respaldo(v_modelo, p_destino, v_falta, 'devolucion', p_nota);
  end if;
  perform proyectar_stock(v_modelo, p_destino);
end;
$$;

create or replace function lux_interno.costo_fifo_venta_item()
returns trigger language plpgsql set search_path = public, lux_interno as $$
begin
  if new.cantidad > 0 then
    perform pg_advisory_xact_lock(new.modelo_id);
    perform sacar_fifo(new.modelo_id, new.ubicacion_id, null, new.cantidad, 'venta', new.id);
    perform proyectar_stock(new.modelo_id, new.ubicacion_id);
  elsif new.cantidad < 0 and new.devuelve_item_id is not null then
    perform reponer_venta(new.devuelve_item_id, new.ubicacion_id, -new.cantidad, new.id);
  else
    return new;
  end if;

  select sum(m.cantidad * (c.mercancia_usd + c.flete_usd)),
         coalesce(sum(m.cantidad) filter (where c.mercancia_usd is null or c.flete_usd is null), 0)
    into new.costo_fifo_usd_snap, new.cantidad_sin_costo_snap
    from movimientos_stock m join capas_stock c on c.id = m.capa_id
   where m.venta_item_id = new.id;
  if new.cantidad_sin_costo_snap = 0 then
    new.costo_puesto_usd_snap := round(new.costo_fifo_usd_snap / abs(new.cantidad), 4);
  end if;
  return new;
end;
$$;

drop trigger if exists costo_fifo_venta_item on public.venta_items;
create trigger costo_fifo_venta_item before insert on public.venta_items
for each row execute function lux_interno.costo_fifo_venta_item();

create or replace function lux_interno.ajustar_conteo_stock(
  p_conteo bigint, p_modelo bigint, p_ubicacion bigint, p_delta integer, p_revertir boolean
) returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_mov record;
begin
  if p_delta < 0 and (
    select coalesce(sum(e.cantidad) filter (where u.activo), 0)
      + case when exists (select 1 from ubicaciones where id=p_ubicacion and activo) then p_delta else 0 end
      < case when m.activo then lux_interno.apartadas_de(p_modelo) else 0 end
      from modelos m left join existencias e on e.modelo_id = m.id
      left join ubicaciones u on u.id=e.ubicacion_id
     where m.id = p_modelo group by m.activo
  ) then raise exception 'El ajuste dejaría piezas reservadas sin existencia.'; end if;

  if p_revertir and exists (select 1 from movimientos_stock where conteo_detalle_id = p_conteo and tipo = 'conteo') then
    for v_mov in select * from movimientos_stock where conteo_detalle_id = p_conteo and tipo = 'conteo' order by id desc
    loop
      perform mover_capa(v_mov.capa_id, v_mov.hacia_id, v_mov.desde_id, v_mov.cantidad, 'reversion_conteo', null, p_conteo, v_mov.id);
    end loop;
  elsif p_delta > 0 then
    perform entrada_sin_respaldo(p_modelo, p_ubicacion, p_delta, 'conteo', null, p_conteo);
  elsif p_delta < 0 then
    perform sacar_fifo(p_modelo, p_ubicacion, null, -p_delta, 'conteo', null, p_conteo);
  end if;
  perform proyectar_stock(p_modelo, p_ubicacion);
end;
$$;

create or replace function lux_interno.registrar_recepcion(p_lote bigint)
returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_lote lotes%rowtype;
  v_bultos bigint;
  v_flete bigint;
  v_base bigint;
  v_extra bigint;
  v_linea record;
  v_capa bigint;
  v_cantidad integer;
  v_flete_unitario numeric;
  v_mercancia_unitaria numeric;
  v_con_costo integer;
begin
  select * into strict v_lote from lotes where id = p_lote;
  -- Diezmilésimas enteras: el remanente va por ID de línea y luego a exhibidores.
  select greatest(coalesce(sum(greatest(p.cantidad,p.recibida)),0), v_lote.piezas_mercancia)
           + v_lote.unidades_exhibidores into v_bultos
    from por_llegar p where p.lote_id = p_lote and p.recibida is not null;
  if coalesce(v_bultos, 0) = 0 then return; end if;
  v_flete := round(v_lote.costo_flete_usd * 10000);
  v_base := v_flete / v_bultos;
  v_extra := v_flete % v_bultos;
  for v_linea in
    select p.*, coalesce(sum(greatest(p.cantidad,p.recibida))
      over (order by p.id rows between unbounded preceding and 1 preceding), 0) as previas
      from por_llegar p where p.lote_id = p_lote and p.recibida is not null
     order by p.id
  loop
    continue when v_linea.recibida=0;
    v_con_costo := least(v_linea.recibida,v_linea.cantidad);
    for v_cantidad, v_flete_unitario, v_mercancia_unitaria in
      with tramo as (
        select least(greatest(v_extra-v_linea.previas,0),v_linea.recibida)::integer as extra
      )
      select n, flete, mercancia from tramo
      cross join lateral (values
        (least(v_con_costo,extra), (v_base+1)/10000.0, v_linea.costo_compra_usd),
        (greatest(v_con_costo-extra,0), v_base/10000.0, v_linea.costo_compra_usd),
        (greatest(extra-v_con_costo,0), (v_base+1)/10000.0, null::numeric),
        (v_linea.recibida-greatest(extra,v_con_costo), v_base/10000.0, null::numeric)
      ) x(n,flete,mercancia)
      where n>0
    loop
      insert into capas_stock
        (modelo_id, lote_id, recepcion_id, fecha_fifo, unidades, mercancia_usd, flete_usd, tasa_binance, evidencia)
      values (v_linea.modelo_id, p_lote, v_linea.id, v_lote.fecha_llegada, v_cantidad, v_mercancia_unitaria, v_flete_unitario,
        v_lote.tasa_binance_compra, case when v_mercancia_unitaria is not null then v_linea.comprobante_compra end)
      returning id into v_capa;
      perform mover_capa(v_capa, null, v_linea.ubicacion_id, v_cantidad, 'recepcion');
    end loop;
    perform proyectar_stock(v_linea.modelo_id, v_linea.ubicacion_id);
  end loop;
end;
$$;

create or replace view lux_interno.stock_fifo as
select c.modelo_id,
       sum(s.cantidad)::integer as fisico,
       coalesce(sum(s.cantidad) filter (where m.activo and u.activo and not coalesce(l.en_camino, false)), 0)::integer as activo,
       coalesce(sum(s.cantidad) filter (where c.mercancia_usd is null or c.flete_usd is null), 0)::integer as fisico_sin_costo,
       coalesce(sum(s.cantidad) filter (where m.activo and u.activo and not coalesce(l.en_camino, false)
          and (c.mercancia_usd is null or c.flete_usd is null)), 0)::integer as activo_sin_costo,
       coalesce(sum(s.cantidad * (c.mercancia_usd + c.flete_usd)), 0) as costo_fisico_binance,
       coalesce(sum(s.cantidad * (c.mercancia_usd + c.flete_usd))
          filter (where m.activo and u.activo and not coalesce(l.en_camino, false)), 0) as costo_activo_binance,
       coalesce(sum(s.cantidad * c.valor_legado_usd), 0) as valor_legado_binance
  from lux_interno.capas_stock c join lux_interno.saldos_stock s on s.capa_id = c.id
  join modelos m on m.id = c.modelo_id join ubicaciones u on u.id = s.ubicacion_id
  left join lotes l on l.id = m.lote_id
 where s.cantidad > 0
 group by c.modelo_id;

create or replace view public.v_stock_fifo_admin with (security_invoker = off) as
select m.id as modelo_id, m.sku, m.nombre,
       coalesce(s.fisico, 0) as fisico, coalesce(s.activo, 0) as activo,
       r.reservado, greatest(coalesce(s.activo, 0) - r.reservado, 0) as libre,
       greatest(r.reservado - coalesce(s.activo, 0), 0) as reserva_sin_respaldo,
       coalesce(s.fisico_sin_costo, 0) as fisico_sin_costo, coalesce(s.activo_sin_costo, 0) as activo_sin_costo,
       coalesce(s.costo_fisico_binance, 0) as costo_fisico_binance,
       coalesce(s.costo_activo_binance, 0) as costo_activo_binance,
       coalesce(s.valor_legado_binance, 0) as valor_legado_binance,
       coalesce(p.en_camino, 0) as en_camino, coalesce(p.recepcion_por_conciliar, 0) as recepcion_por_conciliar,
       case when m.activo then 0 else coalesce(s.fisico, 0) end as retirado
  from modelos m left join lux_interno.stock_fifo s on s.modelo_id = m.id
  cross join lateral (select lux_interno.apartadas_de(m.id) as reservado) r
  left join lateral (
    select sum(p.cantidad) filter (where l.en_camino) as en_camino,
           sum(p.cantidad - coalesce(p.recibida, 0)) filter (where not l.en_camino) as recepcion_por_conciliar
      from por_llegar p join lotes l on l.id = p.lote_id where p.modelo_id = m.id
  ) p on true
 where es_admin();

revoke all on public.v_stock_fifo_admin from public, anon, authenticated;
grant select on public.v_stock_fifo_admin to authenticated;
revoke all on all tables in schema lux_interno from public, anon, authenticated;
revoke all on function lux_interno.mover_capa(bigint,bigint,bigint,integer,text,bigint,bigint,bigint),
  lux_interno.sacar_fifo(bigint,bigint,bigint,integer,text,bigint,bigint),
  lux_interno.entrada_sin_respaldo(bigint,bigint,integer,text,bigint,bigint),
  lux_interno.proyectar_stock(bigint,bigint), lux_interno.encajar_existencia(),
  lux_interno.reponer_venta(bigint,bigint,integer,bigint), lux_interno.costo_fifo_venta_item(),
  lux_interno.ajustar_conteo_stock(bigint,bigint,bigint,integer,boolean),
  lux_interno.registrar_recepcion(bigint) from public, anon, authenticated;

create or replace function lux_interno.guardar_stock_ficha(
  p_modelo bigint, p_cantidades jsonb, p_lote_anterior bigint, p_nuevo boolean
) returns void language plpgsql set search_path = public, lux_interno as $$
declare
  v_lote bigint;
  v_en_camino boolean;
  v_fila jsonb;
  v_ubicacion bigint;
  v_actual integer;
  v_objetivo integer;
  v_costo numeric;
begin
  select m.lote_id, coalesce(l.en_camino, false), m.costo_unitario_usd
    into v_lote, v_en_camino, v_costo
    from modelos m left join lotes l on l.id = m.lote_id where m.id = p_modelo;
  if v_en_camino or p_nuevo then
    perform guardar_cantidades_de(p_modelo, p_cantidades, p_lote_anterior);
    if v_en_camino and p_nuevo then
      update por_llegar set costo_compra_usd = v_costo where lote_id = v_lote and modelo_id = p_modelo;
    end if;
    return;
  end if;
  if p_lote_anterior is not null and p_lote_anterior is distinct from v_lote
     and exists (select 1 from lotes where id = p_lote_anterior and en_camino) then
    raise exception 'Para cambiar de lote, revisa primero las piezas por llegar.';
  end if;
  for v_fila in select * from jsonb_array_elements(coalesce(p_cantidades, '[]'::jsonb))
    where value ? 'cantidad_anterior'
  loop
    v_ubicacion := (v_fila->>'ubicacion_id')::bigint;
    v_objetivo := (v_fila->>'cantidad')::integer;
    select cantidad into v_actual from existencias
      where modelo_id = p_modelo and ubicacion_id = v_ubicacion for update;
    if coalesce(v_actual, 0) is distinct from (v_fila->>'cantidad_anterior')::integer then
      raise exception 'Las existencias cambiaron desde que abriste la ficha. Recárgala antes de ajustar cantidades.';
    end if;
    insert into existencias(modelo_id, ubicacion_id, cantidad) values (p_modelo, v_ubicacion, v_objetivo)
    on conflict (modelo_id, ubicacion_id)
    do update set cantidad = excluded.cantidad, actualizado_en = now()
      where existencias.cantidad is distinct from excluded.cantidad;
  end loop;
end;
$$;
revoke all on function lux_interno.guardar_stock_ficha(bigint,jsonb,bigint,boolean) from public, anon, authenticated;

-- Las firmas vigentes se conservan. Las ventas consumen las capas al insertar su línea.

CREATE OR REPLACE FUNCTION public.registrar_venta(p_tipo text, p_metodo text, p_items jsonb, p_kit_id bigint DEFAULT NULL::bigint, p_cliente_nombre text DEFAULT NULL::text, p_cliente_telefono text DEFAULT NULL::text, p_notas text DEFAULT NULL::text, p_cliente_id bigint DEFAULT NULL::bigint, p_cliente_cedula text DEFAULT NULL::text, p_cliente_apellido text DEFAULT NULL::text, p_por_verificar boolean DEFAULT false, p_pago_referencia text DEFAULT NULL::text, p_extra_bs numeric DEFAULT NULL::numeric, p_extra_nota text DEFAULT NULL::text, p_codigos text[] DEFAULT NULL::text[])
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_venta_id     bigint;
  v_cliente_id   bigint;
  v_cliente_nom  text;
  v_cliente_tel  text;
  v_tasa         tasas%rowtype;
  v_item         jsonb;
  v_modelo_id    bigint;
  v_ubicacion_id bigint;
  v_cantidad     int;
  v_disponible   int;
  v_libre        int;
  v_apartadas    int;
  v_pedido       numeric(12,4);
  v_precio_bs    numeric(14,2);
  v_operativo    numeric(12,4);
  v_ubi_nombre   text;
  v_nombre       text;
  v_piezas       int := 0;
  v_desc         numeric(5,2) := 0;
  v_clienta      numeric(5,2) := 0;
  v_tramo        jsonb;
  v_oferta       jsonb;
  v_cubiertas    jsonb := '{}'::jsonb;
  v_partes       jsonb;
  v_parte        jsonb;
  v_total_bs     numeric(14,2) := 0;
  v_extra_bs     numeric(14,2);
  v_extra_nota   text;
begin
  if auth.uid() is null then
    raise exception 'Hay que iniciar sesion para registrar una venta.';
  end if;
  if not es_personal() then
    raise exception 'Tu usuario no tiene un perfil activo.';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene piezas.';
  end if;

  -- Lo de fuera del catálogo, a céntimos, como todo bolívar de `ventas`.
  v_extra_bs   := round(coalesce(p_extra_bs, 0), 2);
  v_extra_nota := nullif(btrim(coalesce(p_extra_nota, '')), '');
  if v_extra_bs < 0 then
    raise exception 'Lo que sumas fuera del catálogo no puede ser negativo. Para rebajar, cambia el precio de la pieza.';
  end if;
  if v_extra_bs > 0 and v_extra_nota is null then
    raise exception 'Di qué es lo que sumas fuera del catálogo, por ejemplo "dije para la cadena".';
  end if;
  if length(v_extra_nota) > 120 then
    raise exception 'Lo que escribiste de lo que sumas es muy largo: con unas palabras basta.';
  end if;
  if v_extra_bs = 0 then
    v_extra_nota := null;
  end if;

  select * into v_tasa from tasas where vigente limit 1;
  if not found then
    raise exception 'No hay tasa vigente. Fijala en la pantalla de Tasas antes de cobrar.';
  end if;

  v_cliente_id := resolver_cliente(p_cliente_id, p_cliente_cedula,
                                   p_cliente_nombre, p_cliente_apellido, p_cliente_telefono);

  v_cliente_nom := nullif(btrim(coalesce(p_cliente_nombre, '')), '');
  v_cliente_tel := nullif(btrim(coalesce(p_cliente_telefono, '')), '');
  if v_cliente_id is not null then
    select coalesce(v_cliente_nom, c.nombre_completo), coalesce(v_cliente_tel, c.telefono)
      into v_cliente_nom, v_cliente_tel
      from clientes c where c.id = v_cliente_id;
  end if;

  -- El descuento fijo de la clienta, solo si se eligió SU ficha: es lo que
  -- el carrito ve. Escrita como ficha nueva, va sin descuento.
  if p_cliente_id is not null and v_cliente_id = p_cliente_id then
    v_clienta := descuento_de_clienta(v_cliente_id);
  end if;

  v_operativo := coalesce(costo_operativo_por_pieza(), 0);

  -- El tramo sale de las piezas del catálogo, línea por línea: lo de fuera
  -- no es una pieza, los dijes no cuentan y solo lo reciben los que van
  -- con una base (`tramo_de_carrito`, la misma de los pedidos).
  v_tramo  := tramo_de_carrito(p_items);
  v_piezas := (v_tramo->>'piezas')::int;

  -- El candado de cada modelo, en orden: el mismo que toman los pedidos.
  for v_modelo_id in
    select distinct (x->>'modelo_id')::bigint from jsonb_array_elements(p_items) x order by 1
  loop
    perform pg_advisory_xact_lock(v_modelo_id);
  end loop;

  -- Los códigos, bloqueados y mirados antes de tocar la existencia: una
  -- pieza del código tiene que estar libre, y esta venta todavía no la
  -- ha tomado.
  v_oferta := tomar_codigos(p_items, p_codigos);

  insert into ventas (usuario_id, tipo, metodo, tasa_venta_usada, tasa_bcv_usada,
                      kit_id, cliente_id, cliente_nombre, cliente_telefono, notas,
                      por_verificar, pago_referencia, extra_bs, extra_nota)
  values (auth.uid(), p_tipo::tipo_venta, p_metodo::metodo_pago,
          v_tasa.tasa_venta, v_tasa.tasa_bcv,
          p_kit_id, v_cliente_id, v_cliente_nom, v_cliente_tel, p_notas,
          coalesce(p_por_verificar, false), nullif(btrim(coalesce(p_pago_referencia, '')), ''),
          v_extra_bs, v_extra_nota)
  returning id into v_venta_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_modelo_id    := (v_item->>'modelo_id')::bigint;
    v_ubicacion_id := (v_item->>'ubicacion_id')::bigint;
    v_cantidad     := (v_item->>'cantidad')::int;
    v_pedido       := nullif(v_item->>'precio_unitario_usd', '')::numeric;

    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad de cada pieza tiene que ser mayor que cero.';
    end if;

    -- Se bloquea la fila, y despues se mira cuanto de ella esta libre.
    select e.cantidad into v_disponible
      from existencias e
     where e.modelo_id = v_modelo_id and e.ubicacion_id = v_ubicacion_id
     for update;

    select l.libre, l.apartadas into v_libre, v_apartadas
      from v_existencia_libre l
     where l.modelo_id = v_modelo_id and l.ubicacion_id = v_ubicacion_id;
    v_libre     := coalesce(v_libre, 0);
    v_apartadas := coalesce(v_apartadas, 0);

    -- El precio, el nombre y el costo: la regla de siempre, en su sitio,
    -- con el código si cubre esta pieza (`partes_de_linea`). El % que
    -- recibe es el mayor entre el tramo de la línea y el de la clienta.
    v_desc := coalesce((v_tramo->'por_modelo'->>v_modelo_id::text)::numeric, 0);
    select coalesce(jsonb_agg(to_jsonb(x) order by x.orden), '[]'::jsonb)
      into v_partes
      from partes_de_linea(v_modelo_id, v_cantidad, v_pedido, greatest(v_desc, v_clienta),
                           v_oferta->'por_modelo'->(v_modelo_id::text),
                           coalesce((v_cubiertas->>v_modelo_id::text)::int, 0), v_tasa.tasa_bcv) x;
    v_nombre := v_partes->0->>'nombre';

    select nombre into v_ubi_nombre from ubicaciones where id = v_ubicacion_id;

    if v_disponible is null or v_libre < v_cantidad then
      if v_apartadas > 0 then
        raise exception 'De "%" en % quedan % libres: % están apartadas para un pedido. Pides %.',
          v_nombre, coalesce(v_ubi_nombre, 'esa ubicacion'), v_libre, v_apartadas, v_cantidad;
      end if;
      raise exception 'No hay suficiente "%" en %. Quedan %, y pides %.',
        v_nombre, coalesce(v_ubi_nombre, 'esa ubicacion'), coalesce(v_disponible, 0), v_cantidad;
    end if;

    for v_parte in select e from jsonb_array_elements(v_partes) e
    loop
      v_precio_bs := round((v_parte->>'precio_usd')::numeric * v_tasa.tasa_bcv, 2);

      insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                               precio_unitario_usd, precio_unitario_bs,
                               precio_lista_usd, costo_puesto_usd_snap,
                               costo_operativo_usd_snap, motivo_rebaja,
                               oferta_codigo_id, precio_sin_oferta_usd, precio_sin_oferta_bs, motivo_sin_oferta)
      values (v_venta_id, v_modelo_id, v_ubicacion_id, (v_parte->>'cantidad')::int,
              (v_parte->>'precio_usd')::numeric, v_precio_bs, (v_parte->>'precio_lista')::numeric,
              (v_parte->>'costo')::numeric, v_operativo,
              motivo_con_clienta(v_parte->>'motivo', v_desc, v_clienta),
              (v_parte->>'oferta_codigo_id')::bigint, (v_parte->>'precio_sin_oferta_usd')::numeric,
              round((v_parte->>'precio_sin_oferta_usd')::numeric * v_tasa.tasa_bcv, 2),
              motivo_con_clienta(v_parte->>'motivo_sin_oferta', v_desc, v_clienta));

      v_total_bs := v_total_bs + (v_precio_bs * (v_parte->>'cantidad')::int);
      if v_parte->>'oferta_codigo_id' is not null then
        v_cubiertas := v_cubiertas || jsonb_build_object(v_modelo_id::text,
          coalesce((v_cubiertas->>v_modelo_id::text)::int, 0) + (v_parte->>'cantidad')::int);
      end if;
    end loop;
  end loop;

  -- Las piezas y, encima, lo de fuera del catálogo: es lo que se cobró.
  v_total_bs := v_total_bs + v_extra_bs;

  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v_tasa.tasa_venta, 4)
   where id = v_venta_id;

  -- Los códigos que valieron quedan usados por esta venta.
  perform gastar_codigos(v_oferta, null, v_venta_id);

  return v_venta_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vender_congelado(p_tipo text, p_metodo metodo_pago, p_lineas jsonb, p_cliente_id bigint, p_cliente_nombre text, p_cliente_telefono text, p_notas text, p_usuario uuid, p_revendedor_id bigint, p_pago_referencia text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tasa      tasas%rowtype;
  v_venta     bigint;
  v_operativo numeric(12,4);
  v_linea     jsonb;
  v_ex        record;
  v_modelo    bigint;
  v_falta     int;
  v_toma      int;
  v_precio    numeric(12,4);
  v_bs        numeric(14,2);
  v_sin       numeric(12,4);
  v_costo     numeric(12,4);
  v_nombre    text;
  v_total_bs  numeric(14,2) := 0;
begin
  select * into v_tasa from tasas where vigente limit 1;
  if not found then
    raise exception 'No hay tasa vigente. Fíjala en la pantalla de Tasas antes de cobrar.';
  end if;

  v_operativo := coalesce(costo_operativo_por_pieza(), 0);

  -- Nace como una venta cobrada, no "por verificar": lo que se verificó fue
  -- cada abono. (`verificada_en` es de las ventas que QUEDARON por verificar:
  -- la ficha de la clienta lo lee como "se comprobó N días después".)
  insert into ventas (usuario_id, tipo, metodo, tasa_venta_usada, tasa_bcv_usada,
                      cliente_id, cliente_nombre, cliente_telefono, notas,
                      por_verificar, pago_referencia, pago_parcial, revendedor_id)
  values (p_usuario, p_tipo::tipo_venta, p_metodo, v_tasa.tasa_venta, v_tasa.tasa_bcv,
          p_cliente_id, p_cliente_nombre, p_cliente_telefono, p_notas,
          false, nullif(btrim(coalesce(p_pago_referencia, '')), ''), true, p_revendedor_id)
  returning id into v_venta;

  for v_modelo in select distinct (x->>'modelo_id')::bigint from jsonb_array_elements(p_lineas) x order by 1
  loop
    perform pg_advisory_xact_lock(v_modelo);
  end loop;

  for v_linea in select * from jsonb_array_elements(p_lineas)
  loop
    v_modelo := (v_linea->>'modelo_id')::bigint;
    v_falta  := (v_linea->>'cantidad')::int;
    v_precio := (v_linea->>'precio_usd')::numeric;
    v_bs     := round(v_precio * v_tasa.tasa_bcv, 2);
    v_sin    := nullif(v_linea->>'precio_sin_oferta_usd', '')::numeric;

    select m.costo_puesto_usd, m.nombre || coalesce(' · ' || m.variante, '')
      into v_costo, v_nombre
      from modelos m where m.id = v_modelo;

    perform 1 from existencias where modelo_id = v_modelo for update;

    for v_ex in
      select l.ubicacion_id, l.libre
        from v_existencia_libre l
        join ubicaciones u on u.id = l.ubicacion_id
       where l.modelo_id = v_modelo and l.libre > 0
       order by l.cantidad desc, u.orden, u.id
    loop
      exit when v_falta = 0;
      v_toma := least(v_falta, v_ex.libre);

      insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                               precio_unitario_usd, precio_unitario_bs,
                               precio_lista_usd, costo_puesto_usd_snap,
                               costo_operativo_usd_snap, motivo_rebaja,
                               oferta_codigo_id, precio_sin_oferta_usd, precio_sin_oferta_bs, motivo_sin_oferta)
      values (v_venta, v_modelo, v_ex.ubicacion_id, v_toma,
              v_precio, v_bs, (v_linea->>'precio_lista_usd')::numeric, v_costo, v_operativo,
              nullif(v_linea->>'motivo', ''),
              nullif(v_linea->>'oferta_codigo_id', '')::bigint, v_sin, round(v_sin * v_tasa.tasa_bcv, 2),
              nullif(v_linea->>'motivo_sin_oferta', ''));

      v_total_bs := v_total_bs + v_bs * v_toma;
      v_falta    := v_falta - v_toma;
    end loop;

    if v_falta > 0 then
      raise exception 'De "%" faltan % en la tienda para completar la entrega.', v_nombre, v_falta;
    end if;
  end loop;

  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v_tasa.tasa_venta, 4)
   where id = v_venta;

  return v_venta;
end;
$function$;

CREATE OR REPLACE FUNCTION public.agregar_a_venta_dentro(p_venta_id bigint, p_modelo_id bigint, p_ubicacion_id bigint, p_cantidad integer, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
declare
  v          ventas%rowtype;
  v_motivo   text;
  v_hay      int;
  v_libre    int;
  v_tiene    int;
  v_clienta  numeric := 0;
  p          record;
  v_bs       numeric(14,2);
  v_total_bs numeric(14,2);
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  v_motivo := motivo_de_cambio(p_motivo);
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas se agregan.';
  end if;

  select * into v from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v.devolucion_de is not null then raise exception 'Eso es una nota de crédito, no una venta.'; end if;
  if v.anulada then raise exception 'Esa venta está anulada.'; end if;
  if not v.por_verificar then
    raise exception 'Esa venta ya se verificó: lo que se lleve ahora es una venta nueva.';
  end if;
  if exists (select 1 from reservas where venta_id = v.id)
     or exists (select 1 from apartados where venta_id = v.id) then
    raise exception 'Esa venta salió de un pedido: lo que se le cambia lo decide el administrador.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);

  select e.cantidad into v_hay
    from existencias e
   where e.modelo_id = p_modelo_id and e.ubicacion_id = p_ubicacion_id
   for update;
  select l.libre into v_libre
    from v_existencia_libre l
   where l.modelo_id = p_modelo_id and l.ubicacion_id = p_ubicacion_id;
  if v_hay is null or coalesce(v_libre, 0) < p_cantidad then
    raise exception 'De esa pieza quedan % libres en esa ubicación y quieres agregar %.', coalesce(v_libre, 0), p_cantidad;
  end if;

  if v.cliente_id is not null then
    v_clienta := descuento_de_clienta(v.cliente_id);
  end if;
  select * into p from precio_de_linea(p_modelo_id, null, v_clienta, v.tasa_bcv_usada);
  v_bs := round(p.precio_usd * v.tasa_bcv_usada, 2);

  select coalesce(sum(cantidad), 0) into v_tiene
    from venta_items where venta_id = v.id and modelo_id = p_modelo_id;

  insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                           precio_unitario_usd, precio_unitario_bs, precio_lista_usd,
                           costo_puesto_usd_snap, costo_operativo_usd_snap, motivo_rebaja)
  values (v.id, p_modelo_id, p_ubicacion_id, p_cantidad,
          p.precio_usd, v_bs, p.precio_lista, p.costo, coalesce(costo_operativo_por_pieza(), 0),
          case when p.motivo = 'tramo' then 'cliente' else p.motivo end);

  -- El total como lo calcula registrar_venta: cada línea a sus bolívares
  -- congelados, más lo de fuera del catálogo.
  select coalesce(sum(precio_unitario_bs * cantidad), 0) + coalesce(v.extra_bs, 0)
    into v_total_bs
    from venta_items where venta_id = v.id;
  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v.tasa_venta_usada, 4)
   where id = v.id;

  insert into venta_cambios (venta_id, modelo_id, antes, despues, total_antes_bs, total_despues_bs, motivo, cambiado_por)
  values (v.id, p_modelo_id, v_tiene, v_tiene + p_cantidad, v.total_bs, v_total_bs, v_motivo, auth.uid());

  return jsonb_build_object(
    'total_bs', v_total_bs,
    'total_bcv', round(v_total_bs / nullif(v.tasa_bcv_usada, 0), 4),
    'falta_bcv', falta_bcv_de(v.id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.quitar_de_venta(p_venta_id bigint, p_modelo_id bigint, p_cantidad integer, p_motivo text, p_devolver boolean DEFAULT NULL::boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
declare
  v           ventas%rowtype;
  v_debia     numeric;
  v_tiene     int;
  v_quedan    int;
  v_falta     int;
  v_toma      int;
  v_linea     record;
  v_total_bs  numeric(14,2);
  v_total_bcv numeric;
  v_pagado    numeric;
  v_verif     numeric;
  v_sobra     numeric := 0;
  v_caja       bigint;
  v_nombre    text;
  v_dinero    text;
  v_dev_bs     numeric(14,2);
  v_metodo     metodo_pago;
  v_codigo    bigint;
  v_codigo_txt text;
  v_revertidas int := 0;
  v_codigo_roto jsonb;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe por qué se quita: queda en la historia de la venta.';
  end if;
  -- La pantalla corta en 200; la base no se fía de la pantalla.
  if length(btrim(p_motivo)) > 300 then
    raise exception 'El motivo es muy largo: dilo en menos de 300 letras.';
  end if;
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas se quitan.';
  end if;

  v_debia := deuda_para_tope(p_venta_id);
  select * into v from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v.devolucion_de is not null then raise exception 'Eso es una nota de crédito, no una venta.'; end if;
  if v.anulada then raise exception 'Esa venta está anulada: sus piezas ya volvieron.'; end if;
  if not v.por_verificar then
    raise exception 'Esa venta ya se verificó: la pieza se devuelve desde la ficha de la clienta.';
  end if;
  if exists (select 1 from reservas where venta_id = v.id)
     or exists (select 1 from apartados where venta_id = v.id) then
    raise exception 'Esa venta salió de un pedido: lo que se le quita lo decide el administrador.';
  end if;

  -- El mismo candado por pieza que la venta y el conteo.
  perform pg_advisory_xact_lock(p_modelo_id);

  select coalesce(sum(cantidad), 0) into v_tiene
    from venta_items where venta_id = v.id and modelo_id = p_modelo_id;
  if v_tiene < p_cantidad then
    raise exception 'La venta tiene % de esa pieza y quieres quitar %.', v_tiene, p_cantidad;
  end if;
  select coalesce(sum(cantidad), 0) - p_cantidad into v_quedan from venta_items where venta_id = v.id;
  if v_quedan <= 0 then
    raise exception 'Esa es la última pieza de la venta: para quitarlas todas, anula la venta.';
  end if;

  select m2.nombre || coalesce(' · ' || m2.variante, '') into v_nombre from modelos m2 where m2.id = p_modelo_id;

  -- Se bajan las líneas (la última primero) y cada pieza vuelve a su sitio.
  v_falta := p_cantidad;
  for v_linea in
    select id, ubicacion_id, cantidad, oferta_codigo_id from venta_items
     where venta_id = v.id and modelo_id = p_modelo_id and cantidad > 0
     order by id desc
  loop
    exit when v_falta = 0;
    v_toma := least(v_falta, v_linea.cantidad);
    update venta_items set cantidad = cantidad - v_toma where id = v_linea.id;
    v_codigo := coalesce(v_codigo, v_linea.oferta_codigo_id);
    perform lux_interno.reponer_venta(v_linea.id, v_linea.ubicacion_id, v_toma);
    v_falta := v_falta - v_toma;
  end loop;

  -- Si la pieza era de un código de oferta, el código se rompe: las demás
  -- piezas de ese código vuelven a lo que costarían sin él (sus bolívares
  -- y sus dólares sin el código, congelados en cada línea) y el código no
  -- vuelve a servir. Uno que ya estaba roto no se toca.
  if v_codigo is not null then
    select c.codigo into v_codigo_txt from ofertas_codigos c
     where c.id = v_codigo and c.roto_en is null;
    if found then
      select coalesce(sum(cantidad), 0) into v_revertidas
        from venta_items
       where venta_id = v.id and oferta_codigo_id = v_codigo and cantidad > 0
         and precio_sin_oferta_bs is not null;
      update venta_items
         set precio_unitario_usd = precio_sin_oferta_usd,
             precio_unitario_bs  = precio_sin_oferta_bs,
             motivo_rebaja       = motivo_sin_oferta
       where venta_id = v.id and oferta_codigo_id = v_codigo and cantidad > 0
         and precio_sin_oferta_bs is not null;
      update ofertas_codigos set roto_en = now() where id = v_codigo;
    end if;
  end if;

  -- El total con lo que queda, como lo calcula registrar_venta: cada línea a
  -- sus bolívares congelados, más lo de fuera del catálogo.
  select coalesce(sum(precio_unitario_bs * cantidad), 0) + coalesce(v.extra_bs, 0)
    into v_total_bs
    from venta_items where venta_id = v.id;
  update ventas
     set total_bs  = v_total_bs,
         total_usd = round(v_total_bs / v.tasa_venta_usada, 4)
   where id = v.id;
  v_total_bcv := v_total_bs / nullif(v.tasa_bcv_usada, 0);

  -- Lo pagado contra el total nuevo (solo una venta por partes tiene abonos).
  v_pagado := lux_interno.pagado_neto_bcv(v.id, null, null, null, false);
  v_verif := lux_interno.pagado_neto_bcv(v.id, null, null, null, true);

  if v_pagado > v_total_bcv + 0.005 and v_pagado > v_verif + 0.005 then
    raise exception 'Hay pagos sin revisar y con ellos pasa del total nuevo: márcalos como que llegaron o que no llegaron antes de quitar la pieza.';
  end if;

  v_sobra := v_verif - v_total_bcv;
  if v_sobra > 0.005 then
    if not es_admin() then
      raise exception 'Con esa pieza fuera, lo pagado pasa del total en $% BCV. Lo hace el administrador, que decide si se le devuelve.',
        to_char(v_sobra, 'FM999G990D00');
    end if;
    if p_devolver is null then
      raise exception 'Sobran $% BCV de lo pagado: di si se le devuelven o se quedan.', to_char(v_sobra, 'FM999G990D00');
    end if;
    if p_devolver then
      v_caja := lux_interno.anotar_devolucion(v.id, null, null, null,
        'Devolución de la venta #' || v.id || ' · quitó ' || v_nombre, p_metodo, p_monto, v_sobra);
      select monto_bs, metodo into v_dev_bs, v_metodo from caja_movimientos where id = v_caja;
      v_dinero := 'devuelto';
    else
      v_dinero := 'se_queda';
    end if;
  elsif p_devolver then
    raise exception 'Ya no hay un excedente para devolver en esta operación.';
  end if;

  insert into venta_cambios (venta_id, modelo_id, antes, despues, total_antes_bs, total_despues_bs,
                             dinero, devuelto_bs, devuelto_metodo, motivo, cambiado_por, devolucion_caja_id)
  values (v.id, p_modelo_id, v_tiene, v_tiene - p_cantidad, v.total_bs, v_total_bs,
          v_dinero, v_dev_bs,
          case when v_dinero = 'devuelto' then v_metodo end,
          btrim(p_motivo), auth.uid(), v_caja);

  perform mirar_tope_de_venta(v.id, v_debia);

  if v_codigo_txt is not null then
    v_codigo_roto := jsonb_build_object('codigo', v_codigo_txt, 'piezas', v_revertidas,
                                        'total_antes', v.total_bs, 'total_despues', v_total_bs,
                                        'moneda', 'bs');
  end if;

  return jsonb_build_object(
    'total_bs', v_total_bs,
    'total_bcv', round(v_total_bcv, 4),
    'falta_bcv', falta_bcv_de(v.id),
    'sobraba_bcv', round(greatest(v_sobra, 0), 4),
    'dinero', v_dinero,
    'codigo_roto', v_codigo_roto);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_anular_venta(p_venta_id bigint, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_venta ventas%rowtype;
  v_item venta_items%rowtype;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede anular una venta.';
  end if;
  select * into v_venta from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v_venta.anulada then return; end if;
  if v_venta.devolucion_de is not null then
    raise exception 'Eso es una nota de crédito: no se anula.';
  end if;
  if exists (select 1 from ventas where devolucion_de = p_venta_id and not anulada) then
    raise exception 'Esa venta tiene piezas devueltas: no se puede anular entera.';
  end if;
  -- #75: sus abonos saldrían de la caja de su día. admin_anular_credito
  -- deja dicho qué pasó con el dinero (credito_cierre) y después llama aquí.
  if (v_venta.pago_parcial and v_venta.credito_cierre is null)
     and exists (select 1 from abonos where venta_id = p_venta_id and anulado_en is null) then
    raise exception 'Esa venta tiene pagos: anúlala diciendo si el dinero se devuelve o se queda.';
  end if;

  for v_item in select * from venta_items where venta_id = p_venta_id and cantidad > 0 order by modelo_id, ubicacion_id, id
  loop
    perform lux_interno.reponer_venta(v_item.id, v_item.ubicacion_id, v_item.cantidad);
  end loop;

  update ventas
     set anulada = true,
         notas = coalesce(notas || ' | ', '') || 'Anulada: ' || coalesce(p_motivo, 'sin motivo')
   where id = p_venta_id;

  perform soltar_codigos_de_venta(p_venta_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.anular_venta_por_verificar(p_venta_id bigint, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_item venta_items%rowtype;
begin
  if not es_personal() then
    raise exception 'Hay que iniciar sesion.';
  end if;
  perform 1 from ventas where id = p_venta_id and por_verificar and not anulada for update;
  if not found then
    raise exception 'Esa venta ya no está por verificar: pídele al administrador que la anule.';
  end if;
  if exists (select 1 from reservas where venta_id = p_venta_id)
     or exists (select 1 from apartados where venta_id = p_venta_id) then
    raise exception 'Esa venta salió de un pedido pagado por abonos: la anula solo el administrador.';
  end if;
  -- #75: un pago que ya llegó no se borra de la caja. Lo decide el
  -- administrador (admin_anular_credito: se devuelve o se queda).
  if exists (select 1 from abonos
              where venta_id = p_venta_id and anulado_en is null and verificado_en is not null) then
    raise exception 'Esa venta tiene pagos que ya llegaron: la anula el administrador, diciendo si el dinero se devuelve o se queda.';
  end if;

  for v_item in select * from venta_items where venta_id = p_venta_id and cantidad > 0 order by modelo_id, ubicacion_id, id
  loop
    perform lux_interno.reponer_venta(v_item.id, v_item.ubicacion_id, v_item.cantidad);
  end loop;

  update ventas
     set anulada = true, por_verificar = false,
         verificada_por = auth.uid(), verificada_en = now(),
         notas = coalesce(notas || ' | ', '') || 'Anulada sin pago: ' || coalesce(nullif(btrim(p_motivo), ''), 'el pago no llegó')
   where id = p_venta_id;

  update abonos
     set anulado_en = now(), anulado_por = auth.uid(), anulado_motivo = 'venta anulada'
   where venta_id = p_venta_id and anulado_en is null;

  perform soltar_codigos_de_venta(p_venta_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_devolver_pieza(p_venta_id bigint, p_modelo_id bigint, p_cantidad integer, p_ubicacion_id bigint, p_devolver boolean, p_metodo text DEFAULT NULL::text, p_monto numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v          ventas%rowtype;
  v_linea    record;
  v_puede    int;
  v_falta    int;
  v_toma     int;
  v_destino  bigint;
  v_nota     bigint;
  v_total_bs numeric(14,2) := 0;
  v_nombre   text;
  v_codigo   bigint;
  v_codigo_txt text;
  v_extra_bs numeric(14,2) := 0;
  v_extra_nota text;
begin
  if not es_admin() then
    raise exception 'Solo el administrador devuelve piezas de una venta.';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe por qué la devuelve: queda en la nota de crédito.';
  end if;
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'Di cuántas piezas devuelve.';
  end if;
  if p_devolver is null then
    raise exception 'Di si se le devuelve el dinero o no.';
  end if;

  select * into v from ventas where id = p_venta_id for update;
  if not found then raise exception 'Esa venta no existe.'; end if;
  if v.anulada then raise exception 'Esa venta está anulada: sus piezas ya volvieron.'; end if;
  if v.devolucion_de is not null then raise exception 'Eso es una nota de crédito, no una venta.'; end if;
  if v.por_verificar then
    raise exception 'Esa venta está por verificar: verifícala o anúlala en Pedidos antes de devolver una pieza.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);

  -- Cuántas de esa pieza se pueden devolver todavía.
  select coalesce(sum(i.cantidad - coalesce(d.devueltas, 0)), 0) into v_puede
    from venta_items i
    left join lateral (
      select -sum(r.cantidad) as devueltas
        from venta_items r join ventas rv on rv.id = r.venta_id and not rv.anulada
       where r.devuelve_item_id = i.id
    ) d on true
   where i.venta_id = v.id and i.modelo_id = p_modelo_id and i.cantidad > 0;
  if v_puede < p_cantidad then
    raise exception 'De esa pieza se pueden devolver % y pides %.', v_puede, p_cantidad;
  end if;

  select m2.nombre || coalesce(' · ' || m2.variante, '') into v_nombre from modelos m2 where m2.id = p_modelo_id;

  -- A dónde vuelve: la que él diga, o de donde salió.
  if p_ubicacion_id is not null then
    if not exists (select 1 from ubicaciones where id = p_ubicacion_id and activo) then
      raise exception 'Esa ubicación no existe o está desactivada.';
    end if;
    v_destino := p_ubicacion_id;
  else
    select ubicacion_id into v_destino from venta_items
     where venta_id = v.id and modelo_id = p_modelo_id order by id limit 1;
  end if;

  -- La nota de crédito: con las tasas de la venta original, para que lo
  -- que reste sea exactamente lo que esa pieza sumó.
  insert into ventas (usuario_id, tipo, metodo, tasa_venta_usada, tasa_bcv_usada,
                      cliente_id, cliente_nombre, cliente_telefono, notas,
                      por_verificar, pago_parcial, revendedor_id, devolucion_de)
  values (auth.uid(), v.tipo,
          coalesce(nullif(btrim(coalesce(p_metodo, '')), '')::metodo_pago, v.metodo),
          v.tasa_venta_usada, v.tasa_bcv_usada,
          v.cliente_id, v.cliente_nombre, v.cliente_telefono,
          'Devolución de la venta #' || v.id || ': ' || btrim(p_motivo),
          false, false, v.revendedor_id, v.id)
  returning id into v_nota;

  v_falta := p_cantidad;
  for v_linea in
    select i.*, i.cantidad - coalesce(d.devueltas, 0) as libre
      from venta_items i
      left join lateral (
        select -sum(r.cantidad) as devueltas
          from venta_items r join ventas rv on rv.id = r.venta_id and not rv.anulada
         where r.devuelve_item_id = i.id
      ) d on true
     where i.venta_id = v.id and i.modelo_id = p_modelo_id and i.cantidad > 0
     order by i.id
  loop
    exit when v_falta = 0;
    continue when v_linea.libre <= 0;
    v_toma := least(v_falta, v_linea.libre);
    insert into venta_items (venta_id, modelo_id, ubicacion_id, cantidad,
                             precio_unitario_usd, precio_unitario_bs, precio_lista_usd,
                             costo_puesto_usd_snap, costo_operativo_usd_snap, motivo_rebaja,
                             devuelve_item_id,
                             oferta_codigo_id, precio_sin_oferta_usd, precio_sin_oferta_bs, motivo_sin_oferta)
    values (v_nota, p_modelo_id, v_destino, -v_toma,
            v_linea.precio_unitario_usd, v_linea.precio_unitario_bs, v_linea.precio_lista_usd,
            v_linea.costo_puesto_usd_snap, v_linea.costo_operativo_usd_snap, v_linea.motivo_rebaja,
            v_linea.id,
            v_linea.oferta_codigo_id, v_linea.precio_sin_oferta_usd, v_linea.precio_sin_oferta_bs,
            v_linea.motivo_sin_oferta);
    v_codigo := coalesce(v_codigo, v_linea.oferta_codigo_id);
    v_total_bs := v_total_bs - v_linea.precio_unitario_bs * v_toma;
      v_falta    := v_falta - v_toma;
  end loop;

  -- Si la pieza era de un código de oferta, las demás de ese código ya
  -- no lo tienen: la nota de crédito cobra, en "fuera del catálogo", lo
  -- que esas piezas se ahorraron (la etiqueta sin el código menos lo que
  -- pagaron, de lo que les queda sin devolver), nunca más de lo que vale
  -- la pieza devuelta. El código se rompe y no vuelve a servir; uno que
  -- ya estaba roto (otra devolución antes) no cobra otra vez.
  if v_codigo is not null then
    select c.codigo into v_codigo_txt from ofertas_codigos c
     where c.id = v_codigo and c.roto_en is null;
    if found then
      select coalesce(sum(greatest(i.precio_sin_oferta_bs - i.precio_unitario_bs, 0)
                          * (i.cantidad - coalesce(d.devueltas, 0))), 0)
        into v_extra_bs
        from venta_items i
        left join lateral (
          select -sum(r.cantidad) as devueltas
            from venta_items r join ventas rv on rv.id = r.venta_id and not rv.anulada
           where r.devuelve_item_id = i.id
        ) d on true
       where i.venta_id = v.id and i.oferta_codigo_id = v_codigo and i.cantidad > 0
         and i.precio_sin_oferta_bs is not null;
      v_extra_bs := greatest(least(round(v_extra_bs, 2), -v_total_bs), 0);
      if v_extra_bs > 0 then
        v_extra_nota := 'Descuento del código ' || v_codigo_txt || ' que pierden las otras piezas';
      end if;
      update ofertas_codigos set roto_en = now() where id = v_codigo;
      v_total_bs := v_total_bs + v_extra_bs;
    end if;
  end if;

  update ventas
     set total_bs   = v_total_bs,
         total_usd  = round(v_total_bs / v.tasa_venta_usada, 4),
         extra_bs   = v_extra_bs,
         extra_nota = v_extra_nota
   where id = v_nota;

  -- El dinero, por la caja. Nunca más de lo que valía la pieza.
  if p_devolver then
    perform lux_interno.anotar_devolucion(v.id, null, null, v_nota,
      'Devolución de la venta #' || v.id || ' · ' || v_nombre, p_metodo, p_monto,
      least(-v_total_bs / nullif(v.tasa_bcv_usada, 0), lux_interno.pagado_neto_bcv(v.id, null, null, null, true)));
  end if;

  return v_nota;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_liberar_lote(p_lote_id bigint, p_llegaron jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_lote      lotes%rowtype;
  v_modelo_id bigint;
  v_linea     record;
  v_dicho     jsonb;
  v_texto     text;
  v_cant      int;
  v_lineas    int := 0;
  v_esperadas int := 0;
  v_llegaron  int := 0;
  v_faltaron  int := 0;
  v_sobraron  int := 0;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede liberar un lote.';
  end if;

  select * into v_lote from lotes where id = p_lote_id for update;
  if not found then
    raise exception 'Ese lote no existe.';
  end if;
  if not v_lote.en_camino then
    if v_lote.liberado_en is not null and
       coalesce(p_llegaron, '[]'::jsonb) @> coalesce((
         select jsonb_agg(jsonb_build_object('modelo_id', p.modelo_id, 'ubicacion_id', p.ubicacion_id, 'cantidad', p.recibida))
           from por_llegar p where p.lote_id = p_lote_id and p.recibida is not null
       ), '[]'::jsonb) and jsonb_array_length(coalesce(p_llegaron, '[]'::jsonb)) =
         (select count(*) from por_llegar where lote_id = p_lote_id and recibida is not null)
    then
      return (select jsonb_build_object('lote', v_lote.codigo, 'lineas', count(*),
        'esperadas', coalesce(sum(p.cantidad), 0), 'llegaron', coalesce(sum(p.recibida), 0),
        'faltaron', coalesce(sum(greatest(p.cantidad-p.recibida,0)), 0),
        'sobraron', coalesce(sum(greatest(p.recibida-p.cantidad,0)), 0))
        from por_llegar p where p.lote_id = p_lote_id and p.recibida is not null);
    end if;
    raise exception 'El lote % ya se liberó con otra recepción.', v_lote.codigo;
  end if;
  if jsonb_typeof(coalesce(p_llegaron, '[]'::jsonb)) <> 'array' then
    raise exception 'Lo que llegó tiene que venir como una lista.';
  end if;

  for v_modelo_id in select distinct modelo_id from por_llegar where lote_id = p_lote_id order by 1
  loop
    perform pg_advisory_xact_lock(v_modelo_id);
  end loop;

  for v_linea in
    select p.id, p.modelo_id, p.ubicacion_id, p.cantidad,
           m.nombre || coalesce(' · ' || m.variante, '') as nombre
      from por_llegar p
      join modelos m on m.id = p.modelo_id
     where p.lote_id = p_lote_id and m.activo and p.cantidad > 0
     order by p.id
       for update of p
  loop
    v_lineas := v_lineas + 1;
    select x into v_dicho
      from jsonb_array_elements(p_llegaron) x
     where (x->>'modelo_id')::bigint = v_linea.modelo_id
       and (x->>'ubicacion_id')::bigint = v_linea.ubicacion_id
     limit 1;
    if v_dicho is null then
      raise exception 'El lote cambió mientras lo revisabas: alguien cargó o quitó una pieza. Recarga la pantalla y revísalo otra vez.';
    end if;
    v_texto := v_dicho->>'cantidad';
    if v_texto is null or v_texto !~ '^[0-9]{1,6}$' then
      raise exception 'Lo que llegó de "%" no es un número entero.', v_linea.nombre;
    end if;
    v_cant := v_texto::int;

    update por_llegar set recibida = v_cant, actualizado_en = now() where id = v_linea.id;

    v_esperadas := v_esperadas + v_linea.cantidad;
    v_llegaron  := v_llegaron + v_cant;
    v_faltaron  := v_faltaron + greatest(v_linea.cantidad - v_cant, 0);
    v_sobraron  := v_sobraron + greatest(v_cant - v_linea.cantidad, 0);
  end loop;

  if jsonb_array_length(p_llegaron) <> v_lineas then
    raise exception 'El lote cambió mientras lo revisabas: alguien cargó o quitó una pieza. Recarga la pantalla y revísalo otra vez.';
  end if;

  -- Primero el lote deja de estar en camino: solo entonces la existencia
  -- de sus piezas nuevas se puede escribir (lo vigila el disparador).
  update lotes set
    en_camino     = false,
    liberado_en   = now(),
    liberado_por  = auth.uid(),
    fecha_llegada = (now() at time zone 'America/Caracas')::date
  where id = p_lote_id;

  perform lux_interno.registrar_recepcion(p_lote_id);

  return jsonb_build_object(
    'lote',      v_lote.codigo,
    'lineas',    v_lineas,
    'esperadas', v_esperadas,
    'llegaron',  v_llegaron,
    'faltaron',  v_faltaron,
    'sobraron',  v_sobraron
  );
end;
$function$;

create or replace function admin_guardar_por_llegar(
  p_lote_id    bigint,
  p_modelo_id  bigint,
  p_cantidades jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_lote   lotes%rowtype;
  v_m      modelos%rowtype;
  v_suyo   lotes%rowtype;
  v_fila   jsonb;
  v_texto  text;
  v_ubic   bigint;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede anotar lo que viene en un lote.';
  end if;

  select * into v_lote from lotes where id = p_lote_id for update;
  if not found then
    raise exception 'Ese lote no existe.';
  end if;
  if not v_lote.en_camino then
    raise exception 'El lote % ya llegó: lo que trajo ya está en el inventario.', v_lote.codigo;
  end if;

  select * into v_m from modelos where id = p_modelo_id;
  if not found or not v_m.activo then
    raise exception 'Esa pieza no existe o está retirada.';
  end if;
  select * into v_suyo from lotes where id = v_m.lote_id;
  if found and v_suyo.en_camino and v_suyo.id <> p_lote_id then
    raise exception '"%" es nueva del lote %: lo que viene de ella se anota en ese lote.',
      v_m.nombre || coalesce(' · ' || v_m.variante, ''), v_suyo.codigo;
  end if;

  for v_fila in select * from jsonb_array_elements(coalesce(p_cantidades, '[]'::jsonb))
  loop
    v_ubic  := nullif(v_fila->>'ubicacion_id', '')::bigint;
    v_texto := v_fila->>'cantidad';
    if v_ubic is null or not exists (select 1 from ubicaciones where id = v_ubic and activo) then
      raise exception 'Una de las ubicaciones ya no existe. Recarga la pantalla.';
    end if;
    if v_texto is null or v_texto !~ '^[0-9]{1,6}$' then
      raise exception 'Cada cantidad es un número entero: 0, 1, 2...';
    end if;
    perform anotar_por_llegar(p_lote_id, p_modelo_id, v_ubic, v_texto::int);
    if v_texto::int > 0 and v_fila ? 'costo_compra_usd' then
      update por_llegar
         set costo_compra_usd = nullif(v_fila->>'costo_compra_usd', '')::numeric,
             comprobante_compra = nullif(btrim(v_fila->>'comprobante'), '')
       where lote_id = p_lote_id and modelo_id = p_modelo_id and ubicacion_id = v_ubic;
    end if;
  end loop;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.mover_existencia(p_modelo_id bigint, p_desde_id bigint, p_hacia_id bigint, p_cantidad integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_hay    int;
  v_nombre text;
  v_desde  text;
  v_hacia  text;
begin
  if auth.uid() is null then
    raise exception 'Hay que iniciar sesion para mover piezas.';
  end if;
  if not es_personal() then
    raise exception 'Tu usuario no tiene un perfil activo.';
  end if;
  if p_desde_id is null or p_hacia_id is null or p_desde_id = p_hacia_id then
    raise exception 'Elige a qué otra ubicación la llevas.';
  end if;
  if coalesce(p_cantidad, 0) <= 0 then
    raise exception 'La cantidad a mover tiene que ser mayor que cero.';
  end if;

  select m.nombre || coalesce(' · ' || m.variante, '') into v_nombre
    from modelos m where m.id = p_modelo_id and m.activo;
  if v_nombre is null then
    raise exception 'Esa pieza no existe o está retirada.';
  end if;
  select nombre into v_desde from ubicaciones where id = p_desde_id;
  select nombre into v_hacia from ubicaciones where id = p_hacia_id and activo;
  if v_hacia is null then
    raise exception 'La ubicación de destino no existe.';
  end if;

  perform pg_advisory_xact_lock(p_modelo_id);
  select cantidad into v_hay
    from existencias
   where modelo_id = p_modelo_id and ubicacion_id = p_desde_id
   for update;
  if coalesce(v_hay, 0) < p_cantidad then
    raise exception 'En % hay % de "%", y quieres mover %.', coalesce(v_desde, 'esa ubicación'), coalesce(v_hay, 0), v_nombre, p_cantidad;
  end if;

  perform lux_interno.sacar_fifo(p_modelo_id, p_desde_id, p_hacia_id, p_cantidad, 'traslado');
  perform lux_interno.proyectar_stock(p_modelo_id, p_desde_id);
  perform lux_interno.proyectar_stock(p_modelo_id, p_hacia_id);

  insert into movimientos (modelo_id, desde_id, hacia_id, cantidad, usuario_id)
  values (p_modelo_id, p_desde_id, p_hacia_id, p_cantidad, auth.uid());
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_resolver_conteo(p_conteo_id bigint, p_lineas bigint[] DEFAULT NULL::bigint[], p_aplicar boolean DEFAULT true, p_nota text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'lux_interno', 'public'
AS $function$
declare
  v_conteo     conteos%rowtype;
  v_linea      record;
  v_delta      int;
  v_ahora      int;
  v_total      int;
  v_apartadas  int;
  v_aplicadas  int := 0;
  v_dejadas    int := 0;
  v_rechazadas jsonb := '[]'::jsonb;
  v_nota       text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede ajustar el inventario.';
  end if;

  select * into v_conteo from conteos where id = p_conteo_id for update;
  if not found then
    raise exception 'Ese conteo no existe.';
  end if;

  for v_linea in
    select d.id, d.modelo_id, d.cantidad_esperada, d.cantidad_contada,
           m.nombre || coalesce(' · ' || m.variante, '') as nombre
      from conteo_detalle d
      join modelos m on m.id = d.modelo_id
     where d.conteo_id = p_conteo_id
       and d.ajuste = 'pendiente'
       and (p_lineas is null or d.id = any(p_lineas))
     order by d.modelo_id
  loop
    if not p_aplicar then
      update conteo_detalle
         set ajuste = 'descartado', ajuste_por = auth.uid(), ajuste_en = now(), ajuste_nota = v_nota
       where id = v_linea.id;
      v_dejadas := v_dejadas + 1;
      continue;
    end if;

    -- El mismo candado que la venta: no se cruzan.
    perform pg_advisory_xact_lock(v_linea.modelo_id);
    v_delta := v_linea.cantidad_contada - v_linea.cantidad_esperada;

    select e.cantidad into v_ahora
      from existencias e
     where e.modelo_id = v_linea.modelo_id and e.ubicacion_id = v_conteo.ubicacion_id
     for update;
    v_ahora := coalesce(v_ahora, 0);

    select coalesce(sum(e.cantidad), 0) into v_total
      from existencias e where e.modelo_id = v_linea.modelo_id;
    v_apartadas := coalesce(apartadas_de(v_linea.modelo_id), 0);

    if v_ahora + v_delta < 0 then
      v_rechazadas := v_rechazadas || jsonb_build_array(jsonb_build_object(
        'id', v_linea.id, 'nombre', v_linea.nombre,
        'motivo', format('Hoy hay %s y faltaron %s: se vendió o se movió después del conteo. Cuéntala otra vez.', v_ahora, -v_delta)));
      continue;
    end if;
    if v_delta < 0 and v_total + v_delta < v_apartadas then
      v_rechazadas := v_rechazadas || jsonb_build_array(jsonb_build_object(
        'id', v_linea.id, 'nombre', v_linea.nombre,
        'motivo', format('%s están apartadas por pedidos: búscalas antes de ajustar, o entrega o cancela el pedido.', v_apartadas)));
      continue;
    end if;

    begin
      perform lux_interno.ajustar_conteo_stock(v_linea.id, v_linea.modelo_id, v_conteo.ubicacion_id, v_delta, false);
    exception when others then
      -- Por ejemplo, una pieza que pasó a un lote en camino: no lleva existencia.
      v_rechazadas := v_rechazadas || jsonb_build_array(jsonb_build_object(
        'id', v_linea.id, 'nombre', v_linea.nombre, 'motivo', sqlerrm));
      continue;
    end;

    update conteo_detalle
       set ajuste = 'aplicado', ajuste_por = auth.uid(), ajuste_en = now(), ajuste_nota = v_nota
     where id = v_linea.id;
    v_aplicadas := v_aplicadas + 1;
  end loop;

  return jsonb_build_object(
    'aplicadas',  v_aplicadas,
    'dejadas',    v_dejadas,
    'rechazadas', v_rechazadas);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_deshacer_conteo(p_conteo_id bigint, p_nota text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_conteo     conteos%rowtype;
  v_linea      record;
  v_delta      int;
  v_ahora      int;
  v_devueltas  int := 0;
  v_piezas     int := 0;
  v_rechazadas jsonb := '[]'::jsonb;
  v_nota       text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede deshacer un conteo.';
  end if;

  select * into v_conteo from conteos where id = p_conteo_id for update;
  if not found then
    raise exception 'Ese conteo no existe.';
  end if;

  for v_linea in
    select d.id, d.modelo_id, d.cantidad_esperada, d.cantidad_contada,
           m.nombre || coalesce(' · ' || m.variante, '') as nombre
      from conteo_detalle d
      join modelos m on m.id = d.modelo_id
     where d.conteo_id = p_conteo_id
       and d.ajuste = 'aplicado'
     order by d.modelo_id
  loop
    perform pg_advisory_xact_lock(v_linea.modelo_id);
    -- Lo contrario de lo que se ajustó.
    v_delta := v_linea.cantidad_esperada - v_linea.cantidad_contada;

    select e.cantidad into v_ahora
      from existencias e
     where e.modelo_id = v_linea.modelo_id and e.ubicacion_id = v_conteo.ubicacion_id
     for update;
    v_ahora := coalesce(v_ahora, 0);

    if v_ahora + v_delta < 0 then
      v_rechazadas := v_rechazadas || jsonb_build_array(jsonb_build_object(
        'id', v_linea.id, 'nombre', v_linea.nombre,
        'motivo', format('El conteo sumó %s y hoy hay %s: ya se vendieron. Esa no se deshace.', -v_delta, v_ahora)));
      continue;
    end if;

    begin
      perform lux_interno.ajustar_conteo_stock(v_linea.id, v_linea.modelo_id, v_conteo.ubicacion_id, v_delta, true);
    exception when others then
      v_rechazadas := v_rechazadas || jsonb_build_array(jsonb_build_object(
        'id', v_linea.id, 'nombre', v_linea.nombre, 'motivo', sqlerrm));
      continue;
    end;

    update conteo_detalle
       set ajuste = 'revertido', ajuste_por = auth.uid(), ajuste_en = now(), ajuste_nota = v_nota
     where id = v_linea.id;
    v_devueltas := v_devueltas + 1;
    v_piezas := v_piezas + v_delta;
  end loop;

  return jsonb_build_object(
    'deshechas',  v_devueltas,
    'piezas',     v_piezas,
    'rechazadas', v_rechazadas);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_guardar_modelo(p_id bigint, p_nombre text, p_categoria text, p_grupo_precio_id bigint, p_lote_id bigint DEFAULT NULL::bigint, p_costo_unitario_usd numeric DEFAULT 0, p_descripcion text DEFAULT NULL::text, p_variantes_nota text DEFAULT NULL::text, p_precio_override_usd numeric DEFAULT NULL::numeric, p_foto_path text DEFAULT NULL::text, p_foto_thumb_path text DEFAULT NULL::text, p_sku text DEFAULT NULL::text, p_existencias jsonb DEFAULT '[]'::jsonb, p_variante text DEFAULT NULL::text, p_variante_de bigint DEFAULT NULL::bigint, p_variantes jsonb DEFAULT NULL::jsonb, p_armado text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id         bigint;
  v_sku        text;
  v_flete      numeric;
  v_familia    bigint;
  v_mia        bigint;
  v_foto_vieja text;
  v_lote_viejo bigint;
  v_armado     text;
  v_bloqueo    bigint;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede cargar modelos.';
  end if;
  if nullif(trim(coalesce(p_nombre, '')), '') is null then
    raise exception 'El modelo necesita un nombre.';
  end if;
  if p_armado is not null and p_armado not in ('pieza', 'dije', 'base') then
    raise exception 'El tipo de pieza tiene que ser pieza, dije o base.';
  end if;
  v_armado := nullif(p_armado, 'pieza');

  v_flete := calcular_flete_unitario(p_lote_id);
  v_sku   := nullif(trim(coalesce(p_sku, '')), '');

  -- Siguen el orden de recepción: lote antes que variante.
  perform 1 from lotes
   where id in (p_lote_id, (select lote_id from modelos where id = p_id))
   order by id for update;
  for v_bloqueo in
    select id from modelos where p_id is not null and
      coalesce(familia_id, id) = (select coalesce(familia_id, id) from modelos where id = p_id)
    order by id
  loop
    perform pg_advisory_xact_lock(v_bloqueo);
  end loop;

  if p_id is null then
    v_sku := coalesce(v_sku, generar_sku(p_categoria, p_grupo_precio_id));
    insert into modelos (
      sku, nombre, categoria, descripcion, variantes_nota,
      lote_id, costo_unitario_usd, flete_unitario_usd,
      grupo_precio_id, precio_override_usd, foto_path, foto_thumb_path,
      variante, armado
    ) values (
      v_sku, trim(p_nombre), lower(trim(p_categoria)), p_descripcion, p_variantes_nota,
      p_lote_id, coalesce(p_costo_unitario_usd, 0), v_flete,
      p_grupo_precio_id, p_precio_override_usd, p_foto_path, p_foto_thumb_path,
      nullif(trim(coalesce(p_variante, '')), ''), v_armado
    ) returning id into v_id;
  else
    v_id := p_id;
    -- La foto de antes: las variantes que la compartian se llevan la nueva.
    -- Y el lote de antes: si no habia llegado y cambia, lo que esperaba de
    -- el se escribe donde toca ahora.
    select foto_path, lote_id into v_foto_vieja, v_lote_viejo from modelos where id = v_id;

    update modelos set
      sku                 = coalesce(v_sku, sku),
      nombre              = trim(p_nombre),
      categoria           = lower(trim(p_categoria)),
      descripcion         = p_descripcion,
      variantes_nota      = p_variantes_nota,
      lote_id             = p_lote_id,
      costo_unitario_usd  = coalesce(p_costo_unitario_usd, 0),
      flete_unitario_usd  = v_flete,
      grupo_precio_id     = p_grupo_precio_id,
      precio_override_usd = p_precio_override_usd,
      foto_path           = coalesce(p_foto_path, foto_path),
      foto_thumb_path     = coalesce(p_foto_thumb_path, foto_thumb_path),
      variante            = case when p_variante is null then variante
                                 else nullif(trim(p_variante), '') end,
      armado              = case when p_armado is null then armado else v_armado end,
      actualizado_en      = now()
    where id = v_id;
    if not found then
      raise exception 'El modelo % no existe.', p_id;
    end if;
  end if;

  perform lux_interno.guardar_stock_ficha(v_id, p_existencias, v_lote_viejo, p_id is null);

  -- El camino viejo de "agregar otra variante", para el navegador que
  -- todavia lo mande mientras se publica.
  if p_variante_de is not null and p_variante_de <> v_id then
    select coalesce(familia_id, id) into v_familia from modelos where id = p_variante_de;
    if v_familia is null then
      raise exception 'La pieza de la que sale esta variante ya no existe.';
    end if;
    select coalesce(familia_id, id) into v_mia from modelos where id = v_id;
    if v_mia is distinct from v_familia then
      perform soltar_de_familia(v_id);
      update modelos set familia_id = v_familia where id in (v_id, v_familia);
    end if;
  end if;

  -- Las variantes, en la misma transaccion: si una falla, no queda nada a medias.
  if p_variantes is not null then
    perform guardar_variantes_de(v_id, p_variantes, v_foto_vieja);
  end if;

  -- El tipo es del producto: lo llevan todas sus medidas, también las que
  -- no vinieron en la tabla. Después de las variantes, para que una con
  -- costo propio que cambia de tipo busque su grupo de nuevo.
  if p_armado is not null then
    update modelos set armado = v_armado, actualizado_en = now()
     where coalesce(familia_id, id) = (select coalesce(familia_id, id) from modelos where id = v_id)
       and armado is distinct from v_armado;
  end if;

  return v_id;
end;
$function$;

create or replace function guardar_variantes_de(
  p_modelo_id bigint,
  p_variantes jsonb,
  p_foto_vieja text
) returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  m          modelos%rowtype;
  v_familia  bigint;
  v_fila     jsonb;
  v_id       bigint;
  v_etiqueta text;
  v_costo    numeric(12,4);
  v_antes    modelos%rowtype;
  v_grupo    bigint;
  v_override numeric(12,4);
  v_sug      jsonb;
  v_vivas    int;
  v_nombres  text[] := '{}';
begin
  select * into m from modelos where id = p_modelo_id;
  if not found then
    raise exception 'El modelo % no existe.', p_modelo_id;
  end if;

  select count(*) into v_vivas
    from jsonb_array_elements(coalesce(p_variantes, '[]'::jsonb)) x
   where not coalesce((x->>'quitar')::boolean, false);

  v_familia := coalesce(m.familia_id, m.id);

  if v_vivas > 0 then
    -- Con hermanas, la principal tambien necesita su nombre de variante:
    -- dos opciones sin nombre en la hoja de elegir son dos botones iguales.
    if nullif(btrim(coalesce(m.variante, '')), '') is null then
      raise exception 'Ponle nombre de variante a esta también: por ejemplo 45 cm.';
    end if;
    v_nombres := array[lower(btrim(m.variante))];
    if m.familia_id is null then
      update modelos set familia_id = m.id where id = m.id;
    end if;
  end if;

  for v_fila in select * from jsonb_array_elements(coalesce(p_variantes, '[]'::jsonb))
  loop
    v_id := nullif(v_fila->>'id', '')::bigint;

    -- Quitar: fuera del catalogo, con sus ventas intactas.
    if coalesce((v_fila->>'quitar')::boolean, false) then
      if v_id is not null then
        update modelos
           set activo = false, actualizado_en = now()
         where id = v_id and id <> m.id and coalesce(familia_id, id) = v_familia;
      end if;
      continue;
    end if;

    v_etiqueta := nullif(btrim(coalesce(v_fila->>'variante', '')), '');
    if v_etiqueta is null then
      raise exception 'Cada variante necesita su nombre: 45 cm, talla 7, dorada.';
    end if;
    if lower(v_etiqueta) = any(v_nombres) then
      raise exception 'Hay dos variantes que se llaman "%". Cámbiale el nombre a una.', v_etiqueta;
    end if;
    v_nombres := v_nombres || lower(v_etiqueta);

    v_costo := nullif(v_fila->>'costo_unitario_usd', '')::numeric;
    if v_costo is not null and v_costo < 0 then
      raise exception 'El costo de "%" no puede ser negativo.', v_etiqueta;
    end if;

    v_antes := null;
    if v_id is not null then
      select * into v_antes from modelos
       where id = v_id and id <> m.id and coalesce(familia_id, id) = v_familia;
      if not found then
        raise exception 'La variante "%" ya no pertenece a este producto. Recarga la pantalla.', v_etiqueta;
      end if;
    end if;

    if v_costo is null or v_costo = m.costo_unitario_usd then
      -- Cuesta lo mismo que el producto: vale lo mismo.
      v_costo    := m.costo_unitario_usd;
      v_grupo    := m.grupo_precio_id;
      v_override := m.precio_override_usd;
    elsif v_antes.id is not null and v_costo = v_antes.costo_unitario_usd
          and v_antes.armado is not distinct from m.armado then
      -- Su costo propio no cambio: se respeta su precio como estaba.
      v_grupo    := v_antes.grupo_precio_id;
      v_override := v_antes.precio_override_usd;
    else
      -- Costo nuevo: el grupo con la misma cuenta que el formulario.
      v_sug      := admin_sugerir_precio(m.lote_id, v_costo, null, coalesce(m.armado = 'dije', false));
      v_grupo    := nullif(v_sug->>'grupo_id', '')::bigint;
      v_override := null;
    end if;

    if v_id is null then
      insert into modelos (
        sku, nombre, categoria, descripcion, variantes_nota,
        lote_id, costo_unitario_usd, flete_unitario_usd,
        grupo_precio_id, precio_override_usd, foto_path, foto_thumb_path,
        variante, familia_id, armado
      ) values (
        generar_sku(m.categoria, v_grupo), m.nombre, m.categoria, m.descripcion, m.variantes_nota,
        m.lote_id, v_costo, m.flete_unitario_usd,
        v_grupo, v_override, m.foto_path, m.foto_thumb_path,
        v_etiqueta, v_familia, m.armado
      ) returning id into v_id;
    else
      update modelos set
        nombre              = m.nombre,
        categoria           = m.categoria,
        descripcion         = m.descripcion,
        variantes_nota      = m.variantes_nota,
        lote_id             = m.lote_id,
        flete_unitario_usd  = m.flete_unitario_usd,
        costo_unitario_usd  = v_costo,
        grupo_precio_id     = v_grupo,
        precio_override_usd = v_override,
        variante            = v_etiqueta,
        armado              = m.armado,
        -- La foto del producto, salvo que la variante tenga una propia.
        foto_path           = case when foto_path is null or foto_path is not distinct from p_foto_vieja
                                   then m.foto_path else foto_path end,
        foto_thumb_path     = case when foto_path is null or foto_path is not distinct from p_foto_vieja
                                   then m.foto_thumb_path else foto_thumb_path end,
        actualizado_en      = now()
      where id = v_id;
    end if;

    -- Lo nuevo: a `por_llegar` si el lote no ha llegado, a `existencias` si
    -- ya está aquí. El lote de antes es el de la variante antes de guardar.
    perform lux_interno.guardar_stock_ficha(v_id, v_fila->'existencias', v_antes.lote_id, v_antes.id is null);
  end loop;
end;
$fn$;

create or replace view public.v_por_llegar with (security_invoker=off) as
 SELECT p.id,
    p.lote_id,
    l.codigo AS lote_codigo,
    l.en_camino,
    p.modelo_id,
    m.sku,
    m.nombre,
    m.variante,
    m.categoria,
    COALESCE(m.familia_id, m.id) AS familia,
    m.foto_path,
    m.foto_thumb_path,
    m.activo,
    COALESCE((m.lote_id = p.lote_id), false) AS es_nueva,
    p.ubicacion_id,
    u.nombre AS ubicacion,
    p.cantidad,
    p.recibida,
    COALESCE(( SELECT e.cantidad
           FROM existencias e
          WHERE ((e.modelo_id = p.modelo_id) AND (e.ubicacion_id = p.ubicacion_id))), 0) AS hay,
    p.costo_compra_usd,
    p.comprobante_compra
   FROM (((por_llegar p
     JOIN lotes l ON ((l.id = p.lote_id)))
     JOIN modelos m ON ((m.id = p.modelo_id)))
     JOIN ubicaciones u ON ((u.id = p.ubicacion_id)))
  WHERE es_admin();


-- El importe de adquisición del revendedor es su precio en la venta Lux.
-- Cada pata conserva el enlace con la capa que se entregó o se devolvió.
create or replace view public.v_traspasos_fifo_revendedor with (security_invoker=off) as
select coalesce(v.inventario_de,o.inventario_de) as revendedor_id,
       v.id as venta_id, i.id as venta_item_id, s.id as asignacion_id,
       s.revierte_id, c.lote_id, i.modelo_id, s.capa_id,
       case when s.tipo='venta' then s.cantidad - coalesce((
         select sum(r.cantidad) from lux_interno.movimientos_stock r
          where r.revierte_id=s.id and r.venta_item_id is null),0)
         else -s.cantidad end as cantidad,
       i.precio_unitario_bs/v.tasa_bcv_usada as adquisicion_unitaria_bcv,
       c.mercancia_usd+c.flete_usd as costo_lux_unitario_binance
  from venta_items i join ventas v on v.id=i.venta_id and not v.anulada
  left join ventas o on o.id=v.devolucion_de
  join lux_interno.movimientos_stock s on s.venta_item_id=i.id
  join lux_interno.capas_stock c on c.id=s.capa_id
 where coalesce(v.inventario_de,o.inventario_de) is not null and es_admin()
   and s.tipo in ('venta','devolucion')
   and (s.tipo='devolucion' or s.cantidad > coalesce((
     select sum(r.cantidad) from lux_interno.movimientos_stock r
      where r.revierte_id=s.id and r.venta_item_id is null),0));
revoke all on public.v_traspasos_fifo_revendedor from public, anon, authenticated;
grant select on public.v_traspasos_fifo_revendedor to authenticated;

commit;
