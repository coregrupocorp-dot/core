-- 019 · Unir ENERGIX dentro del grupo ECREEA (mismo gerente, empresas vinculadas).
-- ECREEA = empresa A, ENERGIX = empresa B. El grupo 'energix' queda inactivo (no se borra).
-- Se puede volver a correr: si ya se aplicó, no cambia nada.
begin;

-- 1) ENERGIX pasa a ser la empresa B del grupo ecreea
insert into public.registros (grupo_id, coleccion, id, data)
select 'ecreea', 'cfg', 'B', jsonb_set(data, '{id}', '"B"')
from public.registros where grupo_id = 'energix' and coleccion = 'cfg' and id = 'A'
on conflict do nothing;
delete from public.registros where grupo_id = 'energix' and coleccion = 'cfg' and id = 'A'
  and exists (select 1 from public.registros where grupo_id = 'ecreea' and coleccion = 'cfg' and id = 'B');

-- 2) Cualquier otro dato que tuviera ENERGIX se mueve al grupo ecreea
do $$
declare t text;
begin
  foreach t in array array['asiento_lineas','asientos','asignaciones','bitacora','centros_costo','documentos',
    'movimientos_banco','observaciones','periodos','plan_cuentas','reglas_contables','sugerencias_ia','terceros']
  loop
    execute format('update public.%I set grupo_id = %L where grupo_id = %L', t, 'ecreea', 'energix');
  end loop;
end $$;

-- 3) Nombre del grupo y baja lógica del grupo antiguo
update public.grupos set nombre = 'Grupo ECREEA (ECREEA + ENERGIX)' where id = 'ecreea';
update public.grupos set activo = false where id = 'energix';

commit;

-- Para revertir: volver la empresa B a grupo 'energix' como A, activar 'energix'
-- y devolver el nombre 'ECREEA COMPANY' al grupo ecreea.
