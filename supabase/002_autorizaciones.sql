-- =====================================================================
-- CORE · Base de datos v2 · Maestro de autorizaciones
--  - Empresas visibles por usuario (asignaciones.empresas; vacío = todas las del grupo)
--  - Permisos por módulo: ver / descargar / editar (equipo CORE y colaboradores)
--  - Gerente del cliente: todo dentro de su grupo y empresas
--  - Reglas rápidas: el perfil de acceso se calcula una sola vez por consulta
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr.
-- Requiere haber corrido antes 001_base.sql.
-- Después de este archivo hay que correr 003_modulos_gerente.sql y 004_modulos_cliente.sql (redefinen mi_acceso y acceso_ok).
-- =====================================================================

-- ---------- Empresas por usuario ----------
alter table public.asignaciones add column if not exists empresas text[];   -- null = todas las empresas del grupo

-- ---------- Módulos de la plataforma ----------
create table if not exists public.modulos (
  id       text primary key,
  nombre   text not null,
  seccion  text not null default '',
  orden    int  not null default 0,
  cliente  boolean not null default true          -- false = solo vista CORE
);
insert into public.modulos(id, nombre, seccion, orden, cliente) values
  ('inicio','Inicio','General',1,true),('indicadores','Indicadores','General',2,true),('calendario','Calendario','General',3,true),
  ('ruta','Plan de ruta','Gestión CORE',10,true),('sol','Solicitudes','Gestión CORE',11,true),('academia','Academia CORE','Gestión CORE',12,true),
  ('ventas','Ventas y cobranzas','Comercial',20,true),('compras','Compras y gastos','Comercial',21,true),
  ('inventario','Inventario y mermas','Operaciones',30,true),('costos','Costos y presupuestos','Operaciones',31,true),
  ('activos','Activos fijos','Operaciones',32,true),('flota','Flota','Operaciones',33,true),
  ('tesoreria','Tesorería','Finanzas',40,true),('flujo','Flujo de caja','Finanzas',41,true),('prestamos','Préstamos','Finanzas',42,true),
  ('tributos','Tributos','Finanzas',43,true),('sunat','SUNAT y fiscalizaciones','Finanzas',44,true),('contabilidad','Contabilidad','Finanzas',45,true),
  ('planilla','Planilla','Personas',50,true),('legal','Legal y cumplimiento','Legal',60,true),
  ('documentos','Documentos','Archivo y ajustes',70,true),('reportes','Reportes','Archivo y ajustes',71,true),
  ('maestros','Maestros','Archivo y ajustes',72,false),('config','Configuración','Archivo y ajustes',73,false)
on conflict (id) do update set nombre = excluded.nombre, seccion = excluded.seccion, orden = excluded.orden, cliente = excluded.cliente;

-- Qué colecciones (datos) usa cada módulo. Ver un módulo da lectura de sus colecciones; editarlo da escritura.
create table if not exists public.modulo_coleccion (
  modulo    text not null references public.modulos(id) on delete cascade,
  coleccion text not null,
  primary key (modulo, coleccion)
);
insert into public.modulo_coleccion(modulo, coleccion) values
  ('ruta','ruta'),('ruta','docst'),('sol','sol'),('academia','edu'),('calendario','eventos'),
  ('ventas','comp'),('ventas','resumen'),('ventas','terceros'),('ventas','ccs'),
  ('compras','comp'),('compras','terceros'),('compras','ccs'),('compras','presup'),
  ('tesoreria','movs'),('tesoreria','cuentas'),('tesoreria','tc'),
  ('flujo','movs'),('flujo','cuentas'),('flujo','flujosnap'),
  ('prestamos','prestamos'),('prestamos','tasas'),
  ('tributos','resumen'),('tributos','comp'),('tributos','fracc'),('tributos','series'),
  ('sunat','fisca'),('sunat','multas'),('sunat','exped'),('sunat','fracc'),
  ('contabilidad','asientos'),('contabilidad','pcge'),('contabilidad','comp'),('contabilidad','movs'),
  ('inventario','prod'),('inventario','invmov'),('inventario','alm'),('inventario','um'),('inventario','costokg'),
  ('costos','costokg'),('costos','presup'),('costos','ccs'),
  ('activos','activos'),('flota','vehiculos'),('flota','viajes'),('planilla','trab'),
  ('legal','legal'),('legal','multas'),('legal','exped'),('legal','vdoc'),
  ('documentos','docst'),('documentos','vdoc'),
  ('maestros','terceros'),('maestros','ccs'),('maestros','um'),('maestros','tc'),('maestros','tasas'),('maestros','series'),('maestros','alm'),('maestros','pcge'),
  ('config','cfg')
on conflict do nothing;

-- ---------- Permisos por usuario y módulo ----------
create table if not exists public.permisos (
  usuario_id uuid not null references public.perfiles(id) on delete cascade,
  modulo     text not null references public.modulos(id) on delete cascade,
  ver        boolean not null default false,
  descargar  boolean not null default false,
  editar     boolean not null default false,
  primary key (usuario_id, modulo)
);

-- Pasa los permisos por área de la versión 1 al nuevo maestro (solo si el usuario aún no tiene permisos)
insert into public.permisos(usuario_id, modulo, ver, descargar, editar)
select p.id, m.id, true, true, true
from public.perfiles p cross join public.modulos m
where p.rol = 'equipo_core'
  and not exists (select 1 from public.permisos x where x.usuario_id = p.id)
  and (p.todas_areas
       or m.id in ('inicio','indicadores','calendario','ruta','sol','academia','documentos','reportes')
       or ('finanzas' = any(p.areas) and m.id in ('ventas','compras','tesoreria','flujo','prestamos','tributos','contabilidad','activos','planilla','maestros'))
       or ('legal' = any(p.areas) and m.id in ('sunat','legal','tributos','planilla'))
       or ('operaciones' = any(p.areas) and m.id in ('inventario','costos','flota','activos')))
on conflict do nothing;

-- ---------- Perfil de acceso del usuario actual (se calcula una vez por consulta) ----------
-- {admin, rol, g: {grupo: [empresas] | null}, ver: [colecciones] | null, edit: [colecciones] | null}
create or replace function public.mi_acceso() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rol_core; g jsonb; ver text[]; ed text[];
begin
  r := public.mi_rol();
  if r = 'admin_core' then return jsonb_build_object('admin', true, 'rol', r); end if;
  if r = 'pendiente' then return jsonb_build_object('admin', false, 'rol', r, 'g', '{}'::jsonb, 'ver', '[]'::jsonb, 'edit', '[]'::jsonb); end if;
  select coalesce(jsonb_object_agg(a.grupo_id, case when a.empresas is null or cardinality(a.empresas) = 0 then 'null'::jsonb else to_jsonb(a.empresas) end), '{}'::jsonb)
    into g from asignaciones a where a.usuario_id = auth.uid();
  -- Gerente sin filas en "permisos": todo. Con filas: solo esos módulos (ver 003_modulos_gerente.sql).
  if r = 'gerente_cliente' and not exists (select 1 from permisos p where p.usuario_id = auth.uid()) then
    return jsonb_build_object('admin', false, 'rol', r, 'g', g, 'ver', 'null'::jsonb, 'edit', 'null'::jsonb);
  end if;
  select coalesce(array_agg(distinct mc.coleccion) filter (where p.ver or p.editar), '{}'),
         coalesce(array_agg(distinct mc.coleccion) filter (where p.editar), '{}')
    into ver, ed
    from permisos p join modulo_coleccion mc on mc.modulo = p.modulo
   where p.usuario_id = auth.uid();
  ver := ver || array['cfg','base','eventos'];        -- datos generales del cliente: siempre visibles
  return jsonb_build_object('admin', false, 'rol', r, 'g', g, 'ver', to_jsonb(ver), 'edit', to_jsonb(ed));
end $$;

-- ¿El perfil de acceso permite este registro? (función pura: rápida en miles de filas)
create or replace function public.acceso_ok(acc jsonb, g text, col text, rid text, d jsonb, modo text) returns boolean
language sql immutable as $$
  select case
    when coalesce((acc->>'admin')::boolean, false) then true
    when not (coalesce(acc->'g', '{}'::jsonb) ? g) then false
    else
      ( jsonb_typeof(acc->'g'->g) is distinct from 'array'
        or coalesce(d->>'emp', case when col = 'cfg' then rid end) is null
        or (acc->'g'->g) ? coalesce(d->>'emp', case when col = 'cfg' then rid end) )
      and ( case when modo = 'ver'
                 then jsonb_typeof(acc->'ver') is distinct from 'array' or (acc->'ver') ? col
                 else jsonb_typeof(acc->'edit') is distinct from 'array' or (acc->'edit') ? col end )
  end
$$;

-- ---------- Reglas de la tabla de datos ----------
drop policy if exists reg_ver on public.registros;
create policy reg_ver on public.registros for select to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, coleccion, id, data, 'ver'));
drop policy if exists reg_crear on public.registros;
create policy reg_crear on public.registros for insert to authenticated
  with check (public.acceso_ok((select public.mi_acceso()), grupo_id, coleccion, id, data, 'edit'));
drop policy if exists reg_editar on public.registros;
create policy reg_editar on public.registros for update to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, coleccion, id, data, 'edit'))
  with check (public.acceso_ok((select public.mi_acceso()), grupo_id, coleccion, id, data, 'edit'));
drop policy if exists reg_borrar on public.registros;
create policy reg_borrar on public.registros for delete to authenticated
  using (public.acceso_ok((select public.mi_acceso()), grupo_id, coleccion, id, data, 'edit'));

-- ---------- Reglas de las tablas nuevas ----------
alter table public.modulos          enable row level security;
alter table public.modulo_coleccion enable row level security;
alter table public.permisos         enable row level security;

drop policy if exists mod_ver on public.modulos;
create policy mod_ver on public.modulos for select to authenticated using (true);
drop policy if exists modcol_ver on public.modulo_coleccion;
create policy modcol_ver on public.modulo_coleccion for select to authenticated using (true);
drop policy if exists perm_ver on public.permisos;
create policy perm_ver on public.permisos for select to authenticated using (usuario_id = auth.uid() or public.es_admin());
drop policy if exists perm_admin on public.permisos;
create policy perm_admin on public.permisos for all to authenticated using (public.es_admin()) with check (public.es_admin());

grant select on public.modulos, public.modulo_coleccion to authenticated;
grant select, insert, update, delete on public.permisos to authenticated;
grant execute on function public.mi_acceso(), public.acceso_ok(jsonb,text,text,text,jsonb,text) to authenticated;
revoke all on public.modulos, public.modulo_coleccion, public.permisos from anon;
