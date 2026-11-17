-- =====================================================================
-- CORE · Base de datos v5 · Orden del menú: Operaciones antes que Finanzas
-- Solo cambia el orden en que aparecen los módulos en los checklists de permisos.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr.
-- =====================================================================
update public.modulos set orden = case id
  when 'inventario' then 30 when 'costos' then 31 when 'activos' then 32 when 'flota' then 33
  when 'tesoreria' then 40 when 'flujo' then 41 when 'prestamos' then 42
  when 'tributos' then 43 when 'sunat' then 44 when 'contabilidad' then 45 end
where id in ('inventario','costos','activos','flota','tesoreria','flujo','prestamos','tributos','sunat','contabilidad');
