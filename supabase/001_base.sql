-- =====================================================================
-- CORE · Base de datos v1 · usuarios, roles, grupos y registros
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr.
-- =====================================================================

-- ---------- Tipos ----------
do $$ begin
  create type rol_core as enum ('pendiente','admin_core','equipo_core','gerente_cliente','colaborador_cliente');
exception when duplicate_object then null; end $$;

-- ---------- Tablas ----------
create table if not exists public.grupos (
  id          text primary key,                -- ej. 'graos'
  nombre      text not null,                   -- ej. 'Grupo Graos'
  activo      boolean not null default true,
  creado      timestamptz not null default now()
);

create table if not exists public.perfiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  nombre       text not null default '',
  rol          rol_core not null default 'pendiente',
  areas        text[] not null default '{}',   -- equipo_core: 'finanzas' | 'legal' | 'operaciones'
  todas_areas  boolean not null default false, -- equipo_core responsable de cuenta: ve y edita todas las áreas
  activo       boolean not null default true,
  creado       timestamptz not null default now()
);

create table if not exists public.asignaciones (
  usuario_id  uuid not null references public.perfiles(id) on delete cascade,
  grupo_id    text not null references public.grupos(id) on delete cascade,
  primary key (usuario_id, grupo_id)
);

-- A qué área pertenece cada colección de Core ('general' = cualquier miembro del equipo asignado)
create table if not exists public.coleccion_area (
  coleccion text primary key,
  area      text not null check (area in ('general','finanzas','legal','operaciones'))
);
insert into public.coleccion_area(coleccion, area) values
  ('cfg','general'),('ruta','general'),('docst','general'),('sol','general'),('edu','general'),('eventos','general'),
  ('comp','finanzas'),('cuentas','finanzas'),('movs','finanzas'),('prestamos','finanzas'),('activos','finanzas'),
  ('asientos','finanzas'),('pcge','finanzas'),('resumen','finanzas'),('flujosnap','finanzas'),('terceros','finanzas'),
  ('ccs','finanzas'),('um','finanzas'),('tc','finanzas'),('tasas','finanzas'),('series','finanzas'),('vdoc','finanzas'),('trab','finanzas'),
  ('multas','legal'),('legal','legal'),('fracc','legal'),('fisca','legal'),('exped','legal'),
  ('prod','operaciones'),('invmov','operaciones'),('alm','operaciones'),('vehiculos','operaciones'),('viajes','operaciones'),
  ('presup','operaciones'),('costokg','operaciones')
on conflict (coleccion) do update set area = excluded.area;

-- Todos los datos de Core: un documento JSON por registro, separado por grupo (cliente) y colección
create table if not exists public.registros (
  grupo_id     text not null references public.grupos(id) on delete cascade,
  coleccion    text not null,
  id           text not null,
  data         jsonb not null default '{}'::jsonb,
  actualizado  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (grupo_id, coleccion, id)
);
create index if not exists registros_grupo_col on public.registros(grupo_id, coleccion);

-- ---------- Funciones de apoyo (seguras) ----------
create or replace function public.mi_rol() returns rol_core
language sql stable security definer set search_path = public as $$
  select coalesce((select rol from perfiles where id = auth.uid() and activo), 'pendiente'::rol_core)
$$;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() = 'admin_core'
$$;

create or replace function public.asignado(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from asignaciones a join perfiles p on p.id = a.usuario_id
                where a.usuario_id = auth.uid() and a.grupo_id = g and p.activo)
$$;

-- ¿Puede el usuario actual editar esta colección?
create or replace function public.puede_editar(g text, col text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r rol_core; a text; mis text[]; todas boolean;
begin
  r := public.mi_rol();
  if r = 'admin_core' then return true; end if;
  if not public.asignado(g) then return false; end if;
  if r = 'gerente_cliente' then return col = 'sol'; end if;
  if r = 'colaborador_cliente' then return col in ('sol','docst'); end if;
  if r <> 'equipo_core' then return false; end if;
  select coalesce((select area from coleccion_area where coleccion = col), 'general') into a;
  select coalesce(areas, '{}'::text[]), coalesce(todas_areas, false) into mis, todas from perfiles where id = auth.uid();
  return a = 'general' or todas or a = any(mis);
end $$;

-- ¿Puede el usuario actual ver esta colección?
create or replace function public.puede_ver(g text, col text) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.mi_rol()
    when 'admin_core' then true
    when 'equipo_core' then public.asignado(g)
    when 'gerente_cliente' then public.asignado(g)
    when 'colaborador_cliente' then public.asignado(g) and col in ('cfg','sol','docst','ruta','eventos')
    else false end
$$;

-- ---------- Perfil automático al crear un usuario ----------
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles(id, email, nombre, rol)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre',''),
          case when lower(new.email) = 'core.grupocorp@gmail.com' then 'admin_core'::rol_core else 'pendiente'::rol_core end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users for each row execute function public.nuevo_usuario();

-- Si el usuario de CORE ya existía antes de correr este script
insert into public.perfiles(id, email, rol)
select id, email, 'admin_core' from auth.users where lower(email) = 'core.grupocorp@gmail.com'
on conflict (id) do update set rol = 'admin_core';

-- ---------- Seguridad por fila (RLS) ----------
alter table public.grupos         enable row level security;
alter table public.perfiles       enable row level security;
alter table public.asignaciones   enable row level security;
alter table public.coleccion_area enable row level security;
alter table public.registros      enable row level security;

drop policy if exists grupos_ver on public.grupos;
create policy grupos_ver on public.grupos for select to authenticated using (public.es_admin() or public.asignado(id));
drop policy if exists grupos_admin on public.grupos;
create policy grupos_admin on public.grupos for all to authenticated using (public.es_admin()) with check (public.es_admin());

drop policy if exists perfiles_ver on public.perfiles;
create policy perfiles_ver on public.perfiles for select to authenticated using (id = auth.uid() or public.es_admin());
drop policy if exists perfiles_admin on public.perfiles;
create policy perfiles_admin on public.perfiles for update to authenticated using (public.es_admin()) with check (public.es_admin());

drop policy if exists asig_ver on public.asignaciones;
create policy asig_ver on public.asignaciones for select to authenticated using (usuario_id = auth.uid() or public.es_admin());
drop policy if exists asig_admin on public.asignaciones;
create policy asig_admin on public.asignaciones for all to authenticated using (public.es_admin()) with check (public.es_admin());

drop policy if exists colarea_ver on public.coleccion_area;
create policy colarea_ver on public.coleccion_area for select to authenticated using (true);

drop policy if exists reg_ver on public.registros;
create policy reg_ver on public.registros for select to authenticated using (public.puede_ver(grupo_id, coleccion));
drop policy if exists reg_crear on public.registros;
create policy reg_crear on public.registros for insert to authenticated with check (public.puede_editar(grupo_id, coleccion));
drop policy if exists reg_editar on public.registros;
create policy reg_editar on public.registros for update to authenticated using (public.puede_editar(grupo_id, coleccion)) with check (public.puede_editar(grupo_id, coleccion));
drop policy if exists reg_borrar on public.registros;
create policy reg_borrar on public.registros for delete to authenticated using (public.puede_editar(grupo_id, coleccion) and public.mi_rol() in ('admin_core','equipo_core'));

-- Marca de quién y cuándo editó
create or replace function public.marca_edicion() returns trigger language plpgsql as $$
begin new.actualizado := now(); new.actualizado_por := auth.uid(); return new; end $$;
drop trigger if exists registros_marca on public.registros;
create trigger registros_marca before insert or update on public.registros for each row execute function public.marca_edicion();

-- ---------- Permisos de acceso a la API (las tablas no se exponen solas) ----------
grant usage on schema public to authenticated;
grant select on public.grupos, public.coleccion_area to authenticated;
grant insert, update, delete on public.grupos to authenticated;
grant select, update on public.perfiles to authenticated;
grant select, insert, update, delete on public.asignaciones to authenticated;
grant select, insert, update, delete on public.registros to authenticated;
grant execute on function public.mi_rol(), public.es_admin(), public.asignado(text), public.puede_editar(text,text), public.puede_ver(text,text) to authenticated;
revoke all on all tables in schema public from anon;

-- ---------- Tiempo real (los cambios aparecen sin recargar) ----------
do $$ begin
  alter publication supabase_realtime add table public.registros;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- ---------- Archivos (PDF, XML, fotos) en un depósito privado ----------
insert into storage.buckets (id, name, public) values ('archivos','archivos', false) on conflict (id) do nothing;
drop policy if exists arch_ver on storage.objects;
create policy arch_ver on storage.objects for select to authenticated
  using (bucket_id = 'archivos' and (public.es_admin() or public.asignado(split_part(name,'/',1))));
drop policy if exists arch_subir on storage.objects;
create policy arch_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'archivos' and public.mi_rol() <> 'pendiente' and (public.es_admin() or public.asignado(split_part(name,'/',1))));

-- ---------- Primer cliente ----------
insert into public.grupos(id, nombre) values ('graos','Grupo Graos') on conflict (id) do nothing;
