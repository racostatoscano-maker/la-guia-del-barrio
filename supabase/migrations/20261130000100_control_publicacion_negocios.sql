-- Separa aprobación administrativa de visibilidad pública y permite retirar fichas.
-- No crea tablas ni modifica filas existentes. Los negocios aprobados anteriores
-- conservan visibilidad gracias al valor predeterminado TRUE de la columna nueva.
begin;

-- Preflight: exige que el vínculo y las políticas administrativas de las
-- migraciones anteriores estén presentes antes de cambiar el modelo.
do $$
begin
  if to_regclass('public.negocios') is null or to_regclass('public.inscripciones') is null then
    raise exception 'Faltan las tablas public.negocios o public.inscripciones; migración cancelada.';
  end if;
  if not exists (
    select 1 from pg_attribute
    where attrelid = 'public.negocios'::regclass and attname = 'estado_publicacion'
      and attnum > 0 and not attisdropped
  ) then
    raise exception 'Falta public.negocios.estado_publicacion; ejecute primero la migración de seguridad.';
  end if;
  if not exists (
    select 1 from pg_attribute
    where attrelid = 'public.inscripciones'::regclass and attname = 'negocio_id'
      and attnum > 0 and not attisdropped
  ) then
    raise exception 'Falta public.inscripciones.negocio_id; ejecute primero 20261119000100_vincular_inscripciones_negocios.sql.';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.inscripciones'::regclass
      and confrelid = 'public.negocios'::regclass and contype = 'f'
      and conname = 'inscripciones_negocio_id_fkey'
  ) then
    raise exception 'Falta la FK inscripciones_negocio_id_fkey; no se alterará el esquema.';
  end if;
  if exists (
    select 1 from pg_constraint
    where confrelid = 'public.negocios'::regclass and contype = 'f'
      and not (conrelid = 'public.inscripciones'::regclass and conname = 'inscripciones_negocio_id_fkey')
  ) then
    raise exception 'Hay otra tabla relacionada con public.negocios que requiere revisión antes de habilitar la eliminación.';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'negocios' and c.relrowsecurity
  ) then
    raise exception 'RLS no está habilitado en public.negocios; migración cancelada.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'negocios'
      and policyname = 'negocios_solo_administradora'
  ) then
    raise exception 'Falta la política administrativa de negocios; migración cancelada.';
  end if;
  if to_regprocedure('public.es_administradora()') is null then
    raise exception 'Falta public.es_administradora(); migración cancelada.';
  end if;
end;
$$;

alter table public.negocios
  add column if not exists visible_publicamente boolean not null default true;

alter table public.negocios
  alter column visible_publicamente set default true;

do $$
begin
  if exists (select 1 from public.negocios where visible_publicamente is null) then
    raise exception 'Hay valores nulos en visible_publicamente; se aborta sin completar el cambio.';
  end if;
end;
$$;

alter table public.negocios
  alter column visible_publicamente set not null;

alter table public.negocios
  drop constraint if exists negocios_estado_publicacion_valido;

alter table public.negocios
  add constraint negocios_estado_publicacion_valido
  check (estado_publicacion in ('pendiente', 'aprobado', 'rechazado', 'retirado'));

drop policy if exists negocios_publicos_aprobados on public.negocios;
create policy negocios_publicos_aprobados
  on public.negocios
  for select
  to anon, authenticated
  using (estado_publicacion = 'aprobado' and visible_publicamente = true);

create or replace function public.admin_aprobar_inscripcion(
  p_inscripcion_id uuid,
  p_datos_negocio jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  solicitud public.inscripciones%rowtype;
  columnas text;
  valores text;
  datos jsonb;
  negocio_aprobado jsonb;
begin
  if not public.es_administradora() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select * into solicitud
  from public.inscripciones
  where id = p_inscripcion_id and estado = 'pendiente'
  for update;
  if not found then
    raise exception 'La inscripción ya fue revisada o no existe';
  end if;

  if jsonb_typeof(p_datos_negocio) <> 'object'
     or length(coalesce(p_datos_negocio ->> 'responsable', '')) = 0 then
    raise exception 'Faltan datos obligatorios para aprobar';
  end if;

  -- Aprobar crea la ficha en privado. Publicar es una decisión administrativa posterior.
  datos := p_datos_negocio || jsonb_build_object(
    'estado_publicacion', 'aprobado',
    'visible_publicamente', false
  );

  select
    string_agg(format('%I', a.attname), ', ' order by a.attnum),
    string_agg(format('r.%I', a.attname), ', ' order by a.attnum)
  into columnas, valores
  from pg_attribute a
  where a.attrelid = 'public.negocios'::regclass
    and a.attnum > 0 and not a.attisdropped
    and a.attgenerated = '' and a.attidentity = ''
    and a.attname = any(array[
      'nombre_negocio', 'responsable', 'grupo', 'especialidades',
      'otro_especialidad', 'descripcion', 'barrio', 'tipo_atencion',
      'direccion', 'telefono', 'lunes_viernes', 'sabado', 'domingo',
      'festivos', 'horario_festivos', 'horario', 'festivos_data',
      'foto_url', 'estado_publicacion', 'visible_publicamente'
    ])
    and datos ? a.attname;

  if columnas is null then
    raise exception 'No se encontraron columnas compatibles en public.negocios';
  end if;

  execute format(
    'insert into public.negocios (%s) select %s from jsonb_populate_record(null::public.negocios, $1) as r returning to_jsonb(negocios)',
    columnas, valores
  ) into negocio_aprobado using datos;

  update public.inscripciones
  set estado = 'aprobado',
      revisado_en = now(),
      revisado_por = (select auth.uid()),
      negocio_id = (jsonb_populate_record(
        null::public.inscripciones,
        jsonb_build_object('negocio_id', negocio_aprobado -> 'id')
      )).negocio_id
  where id = p_inscripcion_id;

  return negocio_aprobado;
end;
$$;

revoke all on function public.admin_aprobar_inscripcion(uuid, jsonb) from public;
grant execute on function public.admin_aprobar_inscripcion(uuid, jsonb) to authenticated;

-- Permite recuperar una inscripción aprobada histórica que no quedó vinculada.
-- La ficha siempre nace pendiente y privada; no publica ni cambia los datos de la solicitud.
create or replace function public.admin_crear_ficha_desde_inscripcion_aprobada(
  p_inscripcion_id uuid,
  p_datos_negocio jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  solicitud public.inscripciones%rowtype;
  columnas text;
  valores text;
  datos jsonb;
  negocio_creado jsonb;
begin
  if not public.es_administradora() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select * into solicitud
  from public.inscripciones
  where id = p_inscripcion_id and estado = 'aprobado'
  for update;
  if not found then
    raise exception 'La inscripción aprobada no existe';
  end if;
  if solicitud.negocio_id is not null then
    raise exception 'La inscripción ya tiene una ficha vinculada';
  end if;
  if jsonb_typeof(p_datos_negocio) <> 'object' then
    raise exception 'Los datos de la ficha deben ser un objeto';
  end if;

  datos := p_datos_negocio || jsonb_build_object(
    'estado_publicacion', 'pendiente',
    'visible_publicamente', false
  );
  select
    string_agg(format('%I', a.attname), ', ' order by a.attnum),
    string_agg(format('r.%I', a.attname), ', ' order by a.attnum)
  into columnas, valores
  from pg_attribute a
  where a.attrelid = 'public.negocios'::regclass
    and a.attnum > 0 and not a.attisdropped
    and a.attgenerated = '' and a.attidentity = ''
    and a.attname = any(array[
      'nombre_negocio', 'responsable', 'grupo', 'especialidades',
      'otro_especialidad', 'descripcion', 'barrio', 'tipo_atencion',
      'direccion', 'telefono', 'lunes_viernes', 'sabado', 'domingo',
      'festivos', 'horario_festivos', 'horario', 'festivos_data',
      'foto_url', 'estado_publicacion', 'visible_publicamente'
    ])
    and datos ? a.attname;
  if columnas is null then
    raise exception 'No se encontraron columnas compatibles en public.negocios';
  end if;

  execute format(
    'insert into public.negocios (%s) select %s from jsonb_populate_record(null::public.negocios, $1) as r returning to_jsonb(negocios)',
    columnas, valores
  ) into negocio_creado using datos;

  update public.inscripciones
  set negocio_id = (jsonb_populate_record(
    null::public.inscripciones,
    jsonb_build_object('negocio_id', negocio_creado -> 'id')
  )).negocio_id
  where id = p_inscripcion_id and negocio_id is null;

  if not found then
    raise exception 'No se pudo guardar el vínculo de la ficha';
  end if;
  return negocio_creado;
end;
$$;
revoke all on function public.admin_crear_ficha_desde_inscripcion_aprobada(uuid, jsonb) from public;
grant execute on function public.admin_crear_ficha_desde_inscripcion_aprobada(uuid, jsonb) to authenticated;

-- Elimina por ID exacto en una transacción y borra las solicitudes vinculadas
-- primero. Así no quedan solicitudes aprobadas huérfanas y no se usa CASCADE.
create or replace function public.admin_eliminar_negocio(p_negocio_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  negocio public.negocios%rowtype;
  cantidad_inscripciones integer;
begin
  if not public.es_administradora() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if coalesce(p_negocio_id, '') = '' then
    raise exception 'Falta el identificador del negocio';
  end if;

  select * into negocio
  from public.negocios n
  where n.id::text = p_negocio_id
  for update;
  if not found then
    raise exception 'No se encontró el negocio';
  end if;

  delete from public.inscripciones i
  where i.negocio_id::text = p_negocio_id;
  get diagnostics cantidad_inscripciones = row_count;

  delete from public.negocios n
  where n.id::text = p_negocio_id;
  if not found then
    raise exception 'No se pudo eliminar el negocio';
  end if;

  return jsonb_build_object(
    'negocio_id', p_negocio_id,
    'inscripciones_vinculadas_eliminadas', cantidad_inscripciones
  );
end;
$$;
revoke all on function public.admin_eliminar_negocio(text) from public;
grant execute on function public.admin_eliminar_negocio(text) to authenticated;

notify pgrst, 'reload schema';
commit;
