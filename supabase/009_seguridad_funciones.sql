-- =====================================================================
-- CORE · Base de datos v9 · Cierre de alertas de seguridad (24/11/2026)
--  1) Las funciones internas ya no se pueden llamar sin iniciar sesión (rol anon).
--     Los usuarios con sesión las siguen usando: las políticas RLS y la plataforma las necesitan.
--  2) Las funciones de disparadores (nuevo_usuario, rls_auto_enable) no se llaman desde la API:
--     se quita el permiso a anon y authenticated. Los disparadores siguen funcionando igual.
--  3) search_path fijo en marca_edicion (acceso_ok se deja igual por rendimiento, ver abajo).
-- Se puede volver a correr. Para revertir el punto 1: grant execute on function <función> to anon;
-- =====================================================================

-- 1) Funciones que usan las políticas y la plataforma: solo con sesión
do $$
declare f text;
begin
  foreach f in array array[
    'public.asignado(text)', 'public.es_admin()', 'public.mi_acceso()', 'public.mi_rol()',
    'public.puede_editar(text,text)', 'public.puede_ver(text,text)', 'public.base_plan(text)',
    'public.acceso_ok(jsonb,text,text,text,jsonb,text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- 2) Funciones de disparadores: nadie las llama por la API
do $$
declare f text;
begin
  foreach f in array array['public.nuevo_usuario()', 'public.rls_auto_enable()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
-- El servicio de Auth de Supabase es quien dispara nuevo_usuario al crear un usuario: se le deja el permiso explícito.
grant execute on function public.nuevo_usuario() to supabase_auth_admin;

-- 3) search_path fijo en el disparador de edición.
--    acceso_ok se deja SIN search_path a propósito: es SQL inmutable, no es security definer y solo usa
--    operadores del sistema. Fijarle search_path impediría que Postgres la "inserte" en las políticas y
--    haría más lenta la lectura de registros (se evalúa por cada fila). La alerta queda aceptada.
alter function public.marca_edicion() set search_path = public;
