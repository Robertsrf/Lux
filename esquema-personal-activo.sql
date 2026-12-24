-- #85. Depende de esquema-descuento-solo-joyas.sql. Aplicar antes del frontend.
begin;
create schema if not exists lux_interno;
revoke all on schema lux_interno from public, anon, authenticated;
set local search_path = public, lux_interno;

create or replace function lux_interno.rol_personal_activo()
returns public.rol_usuario
language sql stable security definer
set search_path = ''
as $$
  select p.rol from public.perfiles p
  where p.id = auth.uid() and p.activo and p.rol in ('admin', 'vendedora');
$$;
revoke all on function lux_interno.rol_personal_activo() from public, anon, authenticated;

create or replace function public.es_personal()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select lux_interno.rol_personal_activo() is not null; $$;

create or replace function public.es_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce(lux_interno.rol_personal_activo() = 'admin', false); $$;

-- El perfil propio sigue disponible para que la interfaz explique una pausa.
-- Tasas vigentes, textos, tramos, frases de TV y fotos tienen uso público.
alter policy tasas_leer on public.tasas using (vigente or (select es_personal()));
alter policy frases_leer on public.frases using (
  activo and ('TV' = any(superficie) or (select es_personal())) or (select es_admin())
);
alter policy config_leer on public.configuracion using (
  es_admin() or ((select es_personal()) and clave in (
    'mayoreo_min_piezas', 'mayoreo_min_usd', 'meta_premium_dia', 'premium_min_usd',
    'reserva_minutos', 'meses_servicio', 'descuento_max_mostrador_pct',
    'apartado_inicial_pct', 'apartado_dias'
  ))
);

-- Las políticas restrictivas conservan los permisos más estrechos existentes
-- y también limitan cualquier política permisiva añadida en el Dashboard.
do $$
declare
  tabla text;
begin
  foreach tabla in array array[
    'clientes', 'reservas', 'reserva_items', 'existencias', 'conteos', 'conteo_detalle',
    'grupos_precio', 'ubicaciones', 'consejos', 'configuracion'
  ] loop
    execute format('drop policy if exists requiere_personal_activo on public.%I', tabla);
    execute format(
      'create policy requiere_personal_activo on public.%I as restrictive
       for all to authenticated using ((select es_personal())) with check ((select es_personal()))',
      tabla
    );
  end loop;
end $$;

-- Storage conserva lectura de fotos. La comprobación se hace en cada escritura.
alter policy "fotos escribe admin" on storage.objects
  with check (bucket_id = 'fotos' and (select es_admin()));
alter policy "fotos actualiza admin" on storage.objects
  using (bucket_id = 'fotos' and (select es_admin()))
  with check (bucket_id = 'fotos' and (select es_admin()));
alter policy "fotos borra admin" on storage.objects
  using (bucket_id = 'fotos' and (select es_admin()));

-- TRUNCATE no pasa por RLS. Las vistas del negocio son de lectura.
revoke truncate on all tables in schema public from public, anon, authenticated;
revoke all on public.kits, public.kit_items, public.v_kits_resumen from public, anon, authenticated;
revoke insert, update, delete on public.ventas, public.venta_items, public.abonos,
  public.reservas, public.reserva_items from public, anon, authenticated;
drop policy if exists ventas_crear on public.ventas;
drop policy if exists ventas_admin on public.ventas;
alter policy ventas_leer on public.ventas using (
  (select es_personal()) and (es_admin() or (usuario_id = auth.uid() and fecha::date = current_date))
);

-- Las relaciones públicas leen el catálogo base con sus propias proyecciones.
-- El detalle por token conserva los modelos visibles en el catálogo de venta.
create or replace view public.v_disponible_publico as
select id, sku, nombre, categoria, variantes_nota, foto_path, foto_thumb_path,
       precio_usd, precio_bs, disponible, ubicaciones_codigo, familia, variante, armado, para
from (
  select b.*, b.existencia_total - apartadas_de(b.id) as disponible
  from public.v_catalogo_base b
  where not b.proximamente and b.existencia_total > 0
) piezas
where disponible > 0;

do $$
declare
  vista text;
  definicion text;
  relacion record;
  columna record;
  detalle_token text := pg_get_functiondef('public.ver_reserva(uuid)'::regprocedure);
begin
  if detalle_token not like '%join v_catalogo_base c on c.id = ri.modelo_id and not c.proximamente%' then
    if detalle_token not like '%join v_catalogo_venta c on c.id = ri.modelo_id%' then
      raise exception 'Revisar la proyección de ver_reserva antes de aplicar #85';
    end if;
    execute replace(detalle_token, 'join v_catalogo_venta c on c.id = ri.modelo_id',
      'join v_catalogo_base c on c.id = ri.modelo_id and not c.proximamente');
  end if;

  foreach vista in array array[
    'v_abono_cambios', 'v_abonos', 'v_abonos_detalle', 'v_cliente_compras', 'v_clientes',
    'v_conteo_detalle', 'v_conteos', 'v_existencia_libre', 'v_pedido_cambios',
    'v_pedido_vendedora', 'v_tasas', 'v_venta_cambios', 'v_ventas_por_verificar'
  ] loop
    definicion := pg_get_viewdef(format('public.%I', vista)::regclass);
    if definicion not like '%es_personal()%' then
      if definicion not ilike '%auth.uid() is not null%' then
        raise exception 'Revisar la guarda de la vista % antes de aplicar #85', vista;
      end if;
      execute format('create or replace view public.%I as %s', vista,
        replace(definicion, 'auth.uid() IS NOT NULL', '(select es_personal())'));
    end if;
  end loop;

  foreach vista in array array[
    'v_catalogo_venta', 'v_cuadre_dia', 'v_tablero_dia', 'v_venta_items_venta', 'v_venta_ubicacion'
  ] loop
    definicion := pg_get_viewdef(format('public.%I', vista)::regclass);
    if definicion not like '%es_personal()%' then
      execute format('create or replace view public.%I as select datos.* from (%s) datos where (select es_personal())',
        vista, rtrim(definicion, ';'));
    end if;
  end loop;

  for relacion in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
  loop
    execute format('revoke insert, update, delete on public.%I from public, anon, authenticated', relacion.relname);
    if relacion.relname not in (
      'v_disponible_publico', 'v_landing', 'v_perfume_ficha',
      'v_producto_ficha', 'v_proximamente', 'v_tipos_producto'
    ) then
      execute format('revoke select on public.%I from public, anon', relacion.relname);
    end if;
  end loop;

  -- Un grant a columnas sobrevive a un REVOKE de tabla.
  for columna in
    select table_name, column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('ventas', 'venta_items', 'abonos', 'reservas', 'reserva_items')
  loop
    execute format('revoke insert (%1$I), update (%1$I) on public.%2$I from public, anon, authenticated',
      columna.column_name, columna.table_name);
  end loop;
end $$;

-- Auxiliares del negocio que también usa el catálogo o el pedido con token.
-- Las vistas mantienen su referencia por OID. Las llamadas internas buscan
-- estos auxiliares en el esquema privado, que no tiene USAGE para el cliente.
do $$
declare
  firma text;
  helper regprocedure;
  rutina record;
  nombres constant text := 'apartadas_de|factor_merma|falta_bcv_de|falta_pedido_bcv|fase_pedido|pedido_con_precio|piso_margen_de|precio_minimo_de|rv_descuento_de|rv_escalera|rv_fase_de|rv_tope|saldo_padre_bcv|total_padre_bcv|volumen_mensual_estimado|volumen_real';
begin
  -- rv_escalera() se conserva como RPC administrativa al final del bloque.
  if to_regprocedure('lux_interno.rv_escalera()') is not null then
    return;
  end if;
  foreach firma in array array[
    'apartadas_de(bigint)', 'factor_merma()', 'falta_bcv_de(bigint)', 'falta_pedido_bcv(bigint,boolean)',
    'fase_pedido(bigint)', 'pedido_con_precio(bigint)', 'piso_margen_de(bigint)', 'precio_minimo_de(bigint)',
    'rv_descuento_de(bigint)', 'rv_escalera()', 'rv_fase_de(bigint)', 'rv_tope(bigint)',
    'saldo_padre_bcv(bigint,bigint,bigint,bigint,boolean)', 'total_padre_bcv(bigint,bigint,bigint)',
    'volumen_mensual_estimado()', 'volumen_real()'
  ] loop
    helper := ('public.' || firma)::regprocedure;
    execute format('alter function %s set schema lux_interno', helper);
  end loop;

  for rutina in
    select p.oid::regprocedure as firma, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'lux_interno')
      and p.prosrc ~ ('\m(' || nombres || ')\s*\(')
  loop
    if not rutina.prosecdef or rutina.proconfig is distinct from array['search_path=public'] then
      raise exception 'Revisar el search_path de % antes de aplicar #85', rutina.firma;
    end if;
    execute format('alter function %s set search_path = lux_interno, public', rutina.firma);
  end loop;
end $$;

-- Firmas que llama la aplicación. Las rutas públicas usan el auxiliar privado.
create or replace function public.rv_escalera()
returns table(nivel integer, tope_usd numeric, desde_usd numeric)
language sql stable security definer
set search_path = ''
as $$ select e.* from lux_interno.rv_escalera() e where public.es_admin(); $$;
revoke all on function public.rv_escalera() from public, anon;
grant execute on function public.rv_escalera() to authenticated;

create or replace function public.meses_servicio()
returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select valor::int from public.configuracion where clave = 'meses_servicio'), 3)
  where public.es_personal();
$$;

do $$
declare
  firma text;
  definicion text;
begin
  foreach firma in array array[
    'cerrar_dia(bigint,integer,text)', 'meta_vendedora()'
  ] loop
    definicion := pg_get_functiondef(('public.' || firma)::regprocedure);
    execute replace(replace(definicion, 'if auth.uid() is null then', 'if not es_personal() then'),
      'where auth.uid() is not null;', 'where es_personal();');
  end loop;

  foreach firma in array array[
    'anular_venta_por_verificar(bigint,text)', 'cancelar_pedido(bigint)', 'cobrar_pedido(bigint,text,text)',
    'fijar_tasa(numeric,numeric)', 'guardar_cliente(bigint,text,text,text,text,text)',
    'mover_existencia(bigint,bigint,bigint,integer)', 'registrar_abono(bigint,text,numeric,text)',
    'registrar_conteo(bigint,jsonb,text)',
    'registrar_venta(text,text,jsonb,bigint,text,text,text,bigint,text,text,boolean,text,numeric,text,text[])',
    'verificar_venta(bigint)'
  ] loop
    definicion := pg_get_functiondef(('public.' || firma)::regprocedure);
    execute replace(replace(definicion,
      'auth.uid() is null or not exists (select 1 from perfiles where id = auth.uid() and activo)', 'not es_personal()'),
      'not exists (select 1 from perfiles where id = auth.uid() and activo)', 'not es_personal()');
  end loop;

  -- La autorización va antes de buscar o bloquear un abono.
  foreach firma in array array[
    'anular_abono(bigint,text)', 'editar_abono(bigint,text,numeric,text,text)', 'verificar_abono(bigint)'
  ] loop
    definicion := pg_get_functiondef(('public.' || firma)::regprocedure);
    if definicion not like '%if not es_personal() then%' then
      if definicion not like '%perform bloquear_padre_de(p_abono_id);%' then
        raise exception 'Revisar la guarda de % antes de aplicar #85', firma;
      end if;
      execute replace(definicion, 'perform bloquear_padre_de(p_abono_id);',
        'if not es_personal() then raise exception ''Hay que iniciar sesión con un perfil activo.''; end if;
  perform bloquear_padre_de(p_abono_id);');
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
