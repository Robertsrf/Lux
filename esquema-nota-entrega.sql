-- #97. Datos de la nota de entrega para el personal activo.
begin;

create or replace function public.nota_de_entrega(p_tipo text, p_id bigint)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_nota jsonb;
begin
  if not public.es_personal() then
    raise exception 'Se requiere un perfil activo de la tienda.' using errcode = '42501';
  end if;

  with documento as (
    select v.id, (v.fecha at time zone 'America/Caracas')::date as fecha, 'Venta #' || v.id as referencia,
           coalesce(rv.nombre, nullif(v.cliente_nombre, ''), c.nombre_completo) as destinatario,
           null::numeric as subtotal_lista_bcv,
           round(v.total_bs / nullif(v.tasa_bcv_usada, 0), 4) as total_bcv,
           v.total_bs, coalesce(v.extra_bs, 0) as extra_bs,
           round(coalesce(v.extra_bs, 0) / nullif(v.tasa_bcv_usada, 0), 4) as extra_bcv
    from public.ventas v
    left join public.clientes c on c.id = v.cliente_id
    left join public.revendedores rv on rv.id = v.revendedor_id
    where p_tipo = 'venta' and v.id = p_id and not v.anulada and v.devolucion_de is null
      and (v.por_verificar or v.cliente_id is not null or public.es_admin()
           or (v.usuario_id = auth.uid() and v.fecha::date = current_date))

    union all

    select r.id, (r.creado_en at time zone 'America/Caracas')::date,
           case when r.origen = 'tienda' then 'Apartado #' || r.id
                else 'Pedido LX-' || upper(left(r.token::text, 6)) end,
           nullif(btrim(concat_ws(' ', r.cliente_nombre, r.cliente_apellido)), ''),
           r.subtotal_usd, r.total_usd, null, 0, 0
    from public.reservas r
    where p_tipo = 'pedido' and r.id = p_id and r.cerrada_en is null and r.venta_id is null
      and lux_interno.fase_pedido(r.id) in ('esperando_pago', 'reportado', 'apartado', 'pagado', 'vencido')

    union all

    select a.id, (a.creado_en at time zone 'America/Caracas')::date, 'Pedido de revendedor #' || a.id, rv.nombre,
           null, null, null, 0, 0
    from public.apartados a
    join public.revendedores rv on rv.id = a.revendedor_id
    where p_tipo = 'revendedor' and a.id = p_id and a.confirmado_en is not null
      and ((a.estado = 'abierto' and a.cerrado_en is null) or (a.estado = 'retirado' and a.venta_id is not null))
  ), lineas as (
    select i.id, i.modelo_id, i.cantidad, i.precio_lista_usd as lista_bcv, i.precio_unitario_usd as unitario_bcv
    from documento d join public.venta_items i on i.venta_id = d.id
    where p_tipo = 'venta' and i.cantidad > 0

    union all

    select i.id, i.modelo_id, i.cantidad, i.precio_lista_usd, i.precio_usd
    from documento d join public.reserva_items i on i.reserva_id = d.id
    where p_tipo = 'pedido' and i.cantidad > 0

    union all

    select i.id, i.modelo_id, i.cantidad, i.precio_lista_usd, i.precio_lux_usd
    from documento d join public.apartado_items i on i.apartado_id = d.id
    where p_tipo = 'revendedor' and i.cantidad > 0 and not i.de_su_inventario
  )
  select jsonb_build_object(
    'referencia', d.referencia, 'fecha', d.fecha, 'destinatario', d.destinatario,
    'subtotal_lista_bcv', coalesce(d.subtotal_lista_bcv, x.subtotal_lista_bcv),
    'total_bcv', case when p_tipo = 'revendedor' then x.neto_bcv else d.total_bcv end,
    'total_bs', d.total_bs, 'extra_bs', d.extra_bs, 'extra_bcv', d.extra_bcv,
    'lineas', x.lineas
  ) into v_nota
  from documento d
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
             'nombre', m.nombre, 'variante', m.variante, 'sku', m.sku,
             'foto', coalesce(m.foto_thumb_path, m.foto_path), 'cantidad', i.cantidad,
             'lista_bcv', i.lista_bcv, 'unitario_bcv', i.unitario_bcv
           ) order by i.id) as lineas,
           case when count(i.lista_bcv) = count(*) then sum(i.lista_bcv * i.cantidad) end as subtotal_lista_bcv,
           sum(i.unitario_bcv * i.cantidad) as neto_bcv
    from lineas i join public.modelos m on m.id = i.modelo_id
  ) x
  where x.lineas is not null;

  if v_nota is null then
    raise exception 'El pedido o la venta ya no está disponible para descargar.';
  end if;
  return v_nota;
end;
$fn$;

revoke all on function public.nota_de_entrega(text, bigint) from public, anon;
grant execute on function public.nota_de_entrega(text, bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
