-- =====================================================================
-- CORE · Base de datos v11 · Finanzas CORE por permiso y plan de cuentas base (aplicado el 25/11/2026)
--  1) "Finanzas CORE" deja de depender de perfiles.areas (v1, en desuso). Ahora es:
--     Administrador CORE, o Equipo CORE asignado al cliente con permiso EDITAR en el módulo
--     Contabilidad (la misma matriz de permisos que ya se administra desde la plataforma).
--     Aprobar y reabrir cierres sigue exigiendo además perfiles.aprueba_cierre.
--  2) terceros.cuenta_gasto: cuenta donde se registran las compras de ese proveedor (la usa el motor).
--  3) plan_cuentas_base: plan contable de referencia, común a todos (sin datos de clientes).
--     copiar_plan_base(grupo, empresa) lo copia al plan de una empresa sin pisar cuentas ya creadas.
--  4) Reglas: un código no se repite dentro del mismo cliente/empresa (o entre las reglas base).
--
-- Cómo se revierte:
--   drop function if exists public.copiar_plan_base(text,text);
--   drop table if exists public.plan_cuentas_base;
--   drop index if exists public.reglas_codigo_unico;
--   alter table public.terceros drop column if exists cuenta_gasto;
--   y volver a correr las funciones es_core_finanzas y grupos_core_finanzas de 010.
--
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr. Requiere 001 a 010.
-- =====================================================================

-- 1) Finanzas CORE según la matriz de permisos
create or replace function public.es_core_finanzas(g text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() = 'admin_core'
      or (public.mi_rol() = 'equipo_core' and public.asignado(g)
          and exists (select 1 from permisos x where x.usuario_id = auth.uid() and x.modulo = 'contabilidad' and x.editar))
$$;

create or replace function public.grupos_core_finanzas() returns text[]
language sql stable security definer set search_path = public as $$
  select case
    when public.mi_rol() = 'admin_core' then (select coalesce(array_agg(id), '{}') from grupos)
    when public.mi_rol() = 'equipo_core'
         and exists (select 1 from permisos x where x.usuario_id = auth.uid() and x.modulo = 'contabilidad' and x.editar)
      then (select coalesce(array_agg(a.grupo_id), '{}') from asignaciones a
              join perfiles p on p.id = a.usuario_id and p.activo
             where a.usuario_id = auth.uid())
    else '{}'::text[] end
$$;

-- 2) Cuenta de compras por proveedor
alter table public.terceros add column if not exists cuenta_gasto text;

-- 3) Plan de cuentas de referencia
create table if not exists public.plan_cuentas_base (
  codigo        text primary key check (codigo ~ '^[0-9]{2,8}$'),
  nombre        text not null,
  naturaleza    text not null check (naturaleza in ('deudora','acreedora')),
  nivel         smallint not null,
  movimiento    boolean not null default true,
  destino_debe  text,
  destino_haber text
);
alter table public.plan_cuentas_base enable row level security;
drop policy if exists plan_base_ver on public.plan_cuentas_base;
create policy plan_base_ver on public.plan_cuentas_base for select to authenticated
  using ((select public.mi_rol()) in ('admin_core','equipo_core'));
drop policy if exists plan_base_admin on public.plan_cuentas_base;
create policy plan_base_admin on public.plan_cuentas_base for all to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

create or replace function public.copiar_plan_base(p_grupo text, p_emp text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.es_core_finanzas(p_grupo) then raise exception 'Solo Finanzas CORE o el Administrador CORE cargan el plan de cuentas.'; end if;
  if not exists (select 1 from registros r where r.grupo_id = p_grupo and r.coleccion = 'cfg' and r.id = p_emp) then
    raise exception 'La empresa % no existe en el cliente %.', p_emp, p_grupo;
  end if;
  insert into plan_cuentas(grupo_id, empresa, codigo, nombre, naturaleza, nivel, movimiento, destino_debe, destino_haber)
  select p_grupo, p_emp, b.codigo, b.nombre, b.naturaleza, b.nivel, b.movimiento, b.destino_debe, b.destino_haber
    from plan_cuentas_base b
  on conflict (grupo_id, empresa, codigo) do nothing;
  get diagnostics n = row_count;
  insert into bitacora(grupo_id, empresa, accion, tabla, registro, despues)
  values (p_grupo, p_emp, 'copiar_plan_base', 'plan_cuentas', null, jsonb_build_object('cuentas_nuevas', n));
  return n;
end $$;

-- 4) Códigos de regla únicos por ámbito
create unique index if not exists reglas_codigo_unico
  on public.reglas_contables (coalesce(grupo_id, ''), coalesce(empresa, ''), codigo);

-- Permisos de funciones (regla 009: nada para anon)
revoke execute on function public.copiar_plan_base(text,text) from public, anon;
grant execute on function public.copiar_plan_base(text,text) to authenticated, service_role;
revoke execute on function public.es_core_finanzas(text), public.grupos_core_finanzas() from public, anon;
grant execute on function public.es_core_finanzas(text), public.grupos_core_finanzas() to authenticated, service_role;
