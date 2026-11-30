-- Separa aprobación administrativa de visibilidad pública y permite retirar fichas.
-- No crea tablas ni modifica filas existentes. Los negocios aprobados anteriores
-- conservan visibilidad gracias al valor predeterminado TRUE de la columna nueva.
begin;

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

notify pgrst, 'reload schema';
commit;
