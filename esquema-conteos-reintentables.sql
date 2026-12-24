-- #93. Confirmación de conteos con la misma solicitud ante una interrupción de red.
begin;

create or replace function public.guardar_conteo_una_vez(
  p_operacion text, p_solicitud uuid, p_datos jsonb
) returns jsonb
language plpgsql security definer
set search_path = public
as $fn$
declare
  v_ambito text;
  v_resultado jsonb;
  v_ubicacion bigint := (p_datos->>'p_ubicacion_id')::bigint;
begin
  if not es_personal() then raise exception 'Hace falta una sesión de personal activo.'; end if;
  if p_operacion is null or p_operacion not in ('cerrar_dia', 'registrar_conteo') then
    raise exception 'La operación no está disponible.';
  end if;

  v_ambito := 'conteo:' || auth.uid()::text;
  v_resultado := lux_interno.iniciar_operacion(v_ambito, p_solicitud, p_operacion, p_datos);
  if v_resultado is not null then return v_resultado; end if;

  if p_operacion = 'cerrar_dia' then
    if not exists (
      select 1 from ubicaciones u where u.id = v_ubicacion and u.activo and u.cuenta_en_cuadre
    ) then raise exception 'La ubicación no pertenece al cierre del día.'; end if;
    v_resultado := to_jsonb(public.cerrar_dia(
      v_ubicacion, (p_datos->>'p_contado')::integer, p_datos->>'p_notas'
    ));
  else
    v_resultado := to_jsonb(public.registrar_conteo(
      v_ubicacion, p_datos->'p_detalle', p_datos->>'p_notas'
    ));
  end if;

  update lux_interno.operaciones_de_venta set resultado = v_resultado
    where ambito = v_ambito and solicitud = p_solicitud;
  return v_resultado;
end;
$fn$;

revoke all on function public.guardar_conteo_una_vez(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guardar_conteo_una_vez(text, uuid, jsonb) to authenticated;

commit;
