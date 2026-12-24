-- #94. Selección de productos por fecha de alta y ventas de detal comprobadas.
begin;

create or replace function public.seleccion_publica_catalogo()
returns jsonb
language sql stable security definer
set search_path = public
as $fn$
  with disponibles as materialized (
    select id, familia from v_disponible_publico where disponible > 0
  ), novedades as (
    select d.familia, min(m.creado_en) as alta
    from disponibles d join modelos m on m.id = d.id
    group by d.familia
    having min(m.creado_en) >= now() - interval '30 days'
    order by alta desc, d.familia
    limit 8
  ), compras as (
    select d.familia, v.id,
      sum(i.cantidad + coalesce((
        select sum(r.cantidad) from venta_items r join ventas vr on vr.id = r.venta_id
        where r.devuelve_item_id = i.id and not vr.anulada
      ), 0)) as piezas
    from ventas v join venta_items i on i.venta_id = v.id
    join disponibles d on d.id = i.modelo_id
    where v.fecha >= now() - interval '30 days' and not v.anulada and not v.por_verificar
      and v.devolucion_de is null and v.tipo = 'detal'
      and v.inventario_de is null and v.revendedor_id is null and i.cantidad > 0
    group by d.familia, v.id
  ), preferidas as (
    select familia, sum(piezas) as piezas_netas
    from compras where piezas > 0
    group by familia having count(*) >= 2
    order by piezas_netas desc, familia
    limit 8
  )
  select jsonb_build_object(
    'novedades', coalesce((select jsonb_agg(familia order by alta desc, familia) from novedades), '[]'::jsonb),
    'preferidas', coalesce((select jsonb_agg(familia order by piezas_netas desc, familia) from preferidas), '[]'::jsonb)
  );
$fn$;

revoke all on function public.seleccion_publica_catalogo() from public, anon, authenticated;
grant execute on function public.seleccion_publica_catalogo() to anon, authenticated;

commit;
