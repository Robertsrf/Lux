-- =====================================================================
-- #81 · esquema-perfumes-claves.sql
-- Arreglo del #79 (reportado por el dueño el 15/12/2026: "no deja subir
-- fotos de las notas, dice que ya existe").
-- Depende del 80. Se puede correr varias veces.
--
-- QUÉ PASABA
-- Al cambiar la foto de una nota que ya existe, `admin_guardar_nota` manda
-- el nombre en null y hace `clave = coalesce(clave_perfume(null), clave)`.
-- `clave_perfume(null)` daba '' (no null), así que la nota quedaba con clave
-- vacía; la segunda nota con foto chocaba con la primera ("Ya hay una nota
-- con ese nombre"). Lo mismo al cambiar el color de un acorde.
--
-- QUÉ HACE
-- `clave_perfume` da null con un nombre vacío o null (con uno de verdad,
-- lo de siempre), y se reparan las claves vacías con su nombre.
--
-- DEBERÍA DAR
--     select clave_perfume(null), clave_perfume('  ');      -- null, null
--     select count(*) from perfume_notas where clave = '';  -- 0
--     select count(*) from perfume_acordes where clave = '';-- 0
-- =====================================================================

create or replace function clave_perfume(p text)
returns text
language sql
immutable
set search_path = public
as $fn$
  select case when btrim(coalesce(p, '')) = '' then null else
    regexp_replace(
      lower(translate(btrim(p),
        'ÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇáàäâãéèëêíìïîóòöôõúùüûñç',
        'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc')),
      '\s+', ' ', 'g') end;
$fn$;
revoke all on function clave_perfume(text) from public, anon, authenticated;

-- Las que ya quedaron vacías vuelven a la de su nombre. Si dos tienen el
-- mismo nombre (no debería), se queda vacía la segunda y la consulta de
-- abajo la nombra.
update perfume_notas n set clave = clave_perfume(n.nombre)
 where n.clave = '' and not exists (select 1 from perfume_notas o where o.clave = clave_perfume(n.nombre));
update perfume_acordes a set clave = clave_perfume(a.nombre)
 where a.clave = '' and not exists (select 1 from perfume_acordes o where o.clave = clave_perfume(a.nombre));

select 'nota' as que, id, nombre from perfume_notas where clave = ''
union all
select 'acorde', id, nombre from perfume_acordes where clave = '';
