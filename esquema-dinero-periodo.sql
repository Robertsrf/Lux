-- #92. Cuentas por período en una sola instantánea de lectura.
-- La respuesta escalar JSON evita el límite de filas por RPC de PostgREST.
begin;
create or replace function public.admin_dinero_periodo(
  p_desde date, p_hasta date, p_excel boolean default false
) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_datos jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador ve las cuentas.'; end if;
  select jsonb_build_object(
    'contabilidad', admin_resumen_cuentas(p_desde, p_hasta),
    'libro', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from admin_libro(p_desde,p_hasta,false) l),
    'meses', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from admin_cuentas_meses(p_desde,p_hasta) m),
    'flujo', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from admin_flujo() f)
  ) into v_datos;
  if p_excel then
    v_datos := v_datos || jsonb_build_object(
      'local', (select coalesce(jsonb_agg(to_jsonb(k)), '[]')
                  from admin_libro(p_desde,p_hasta,true) k where k.tipo<>'saldo_anterior'),
      'lineas', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from admin_cuentas_lineas(p_desde,p_hasta) l),
      'reinvertido', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from admin_reinvertido_periodo(p_desde,p_hasta) r)
    );
  end if;
  return v_datos;
end;
$$;
revoke all on function public.admin_dinero_periodo(date,date,boolean) from public, anon, authenticated;
grant execute on function public.admin_dinero_periodo(date,date,boolean) to authenticated;

-- El borrador usa las mismas vistas que el presupuesto publicado. La
-- subtransacción del ensayo devuelve sus cálculos y revierte la escritura.
create or replace function public.admin_ajustar_plan(p_cambios jsonb, p_aplicar boolean default false)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_resultado jsonb;
  v_cambio record;
  v_actual numeric;
begin
  if not es_admin() then raise exception 'Solo un administrador puede cambiar el plan.'; end if;
  if jsonb_typeof(p_cambios) is distinct from 'object' or p_cambios='{}' then
    raise exception 'Indica los ajustes del plan.';
  end if;
  begin
    for v_cambio in select * from jsonb_each(p_cambios) order by key loop
      if v_cambio.key not in (
        'gasto_alquiler_mes_usd','gasto_sueldos_mes_usd','gasto_servicios_mes_usd','gasto_otros_mes_usd',
        'piezas_mes_meta','empaque_por_pieza_usd','dias_abiertos_mes','ganancia_mensual_objetivo_usd',
        'descuento_max_mostrador_pct','margen_minimo_pct','premium_min_usd','meta_premium_dia',
        'apartado_inicial_pct','apartado_dias','margen_objetivo_pct','margen_piso_pct','piezas_danadas_mes',
        'meses_servicio','piezas_inventario_objetivo','meses_rotacion_objetivo'
      ) or jsonb_typeof(v_cambio.value->'nuevo') is distinct from 'number' then
        raise exception 'Hay un ajuste del plan inválido.';
      end if;
      select valor into v_actual from configuracion where clave=v_cambio.key for update;
      if not found or v_actual is distinct from (v_cambio.value->>'anterior')::numeric then
        raise exception 'Otro cambio actualizó el plan. Recarga sus cifras antes de confirmar.';
      end if;
      update configuracion set valor=(v_cambio.value->>'nuevo')::numeric where clave=v_cambio.key;
    end loop;

    select jsonb_build_object('plan', (select to_jsonb(p) from v_plan_ventas p),
                              'diagnostico', (select to_jsonb(d) from v_diagnostico d))
      into v_resultado;
    if p_aplicar is not true then raise exception using errcode='LUX02', message='Previsualización terminada'; end if;
  exception when sqlstate 'LUX02' then
    null;
  end;
  return v_resultado;
end;
$$;
revoke all on function public.admin_ajustar_plan(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.admin_ajustar_plan(jsonb, boolean) to authenticated;

-- La misma reasignación que conserva el cliente anterior. La vista previa
-- enumera los cambios dentro de una subtransacción que se puede revertir.
create or replace function public.admin_revisar_grupos(p_esperado jsonb default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_antes jsonb;
  v_resultado jsonb;
  v_cambios jsonb;
begin
  if not es_admin() then raise exception 'Solo un administrador puede reasignar precios.'; end if;
  begin
    select coalesce(jsonb_object_agg(m.id, jsonb_build_object('grupo_id',m.grupo_precio_id,
      'precio',g.precio_usd,'grupo',g.nombre)), '{}') into v_antes
    from (select id, grupo_precio_id from modelos where activo and precio_override_usd is null order by id for update) m
    left join grupos_precio g on g.id=m.grupo_precio_id;

    v_resultado := admin_reasignar_grupos();
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',m.id,'sku',m.sku,'nombre',m.nombre,'anterior',v_antes->m.id::text,
      'nuevo',jsonb_build_object('grupo_id',g.id,'precio',g.precio_usd,'grupo',g.nombre)
    ) order by m.id),'[]') into v_cambios
    from modelos m join grupos_precio g on g.id=m.grupo_precio_id
    where v_antes ? m.id::text
      and (v_antes->m.id::text->>'grupo_id')::bigint is distinct from m.grupo_precio_id;
    v_resultado := v_resultado || jsonb_build_object('cambios',v_cambios);
    if p_esperado is null then
      raise exception using errcode='LUX02', message='Previsualización terminada';
    end if;
    if v_cambios is distinct from p_esperado then
      raise exception 'Los precios o grupos cambiaron. Vuelve a revisar la propuesta.';
    end if;
  exception when sqlstate 'LUX02' then
    null;
  end;
  return v_resultado;
end;
$$;
revoke all on function public.admin_revisar_grupos(jsonb) from public, anon, authenticated;
grant execute on function public.admin_revisar_grupos(jsonb) to authenticated;


notify pgrst, 'reload schema';
commit;
