-- =====================================================================
-- CORE · Base de datos v3 · Módulos por usuario también para el Gerente
--  - Gerente SIN filas en "permisos": todo dentro de su grupo y empresas (como hasta ahora).
--  - Gerente CON filas en "permisos": solo esos módulos y acciones, igual que un Colaborador.
--  La plataforma guarda las filas desde Administración CORE → Usuarios y permisos → Módulos y acciones.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr.
-- Requiere haber corrido antes 001_base.sql y 002_autorizaciones.sql.
-- =====================================================================

create or replace function public.mi_acceso() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rol_core; g jsonb; ver text[]; ed text[];
begin
  r := public.mi_rol();
  if r = 'admin_core' then return jsonb_build_object('admin', true, 'rol', r); end if;
  if r = 'pendiente' then return jsonb_build_object('admin', false, 'rol', r, 'g', '{}'::jsonb, 'ver', '[]'::jsonb, 'edit', '[]'::jsonb); end if;
  select coalesce(jsonb_object_agg(a.grupo_id, case when a.empresas is null or cardinality(a.empresas) = 0 then 'null'::jsonb else to_jsonb(a.empresas) end), '{}'::jsonb)
    into g from asignaciones a where a.usuario_id = auth.uid();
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

grant execute on function public.mi_acceso() to authenticated;
