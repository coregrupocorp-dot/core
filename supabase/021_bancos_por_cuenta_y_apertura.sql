-- 021 · Reclasificación de cuentas bancarias, relacionadas y apertura 2026 (Grupo Graos)
-- 1) Una subcuenta contable por cada cuenta bancaria (antes todas iban a 1061 a 4 dígitos).
-- 2) Los movimientos nuevos toman la subcuenta desde la ficha de la cuenta bancaria (campo cuenta_contable).
-- 3) Se pasan a su subcuenta los movimientos y asientos que estaban en 1061.
-- 4) Subcuentas de relacionadas por contraparte (17912 Jeni, 17913 Cerro, 17914 Noe) (cuenta corriente: se reclasifica a 17/47 según saldo al cierre).
-- 5) Se reclasifican los abonos identificables que no son cobros a clientes (titular, relacionadas, por identificar).
-- 6) Asiento de apertura de Noe Graos al 01/01/2026: DJ 2025 (orden 1160633842) + bancos según estado de cuenta.
-- 7) Control mensual "cobros vs ventas" (las cobranzas de Cerro Haylillas entran por las cuentas de Noe Graos).
-- Se puede volver a correr: cada paso comprueba si ya se hizo.
-- Para revertir:
--   update asiento_lineas l set cuenta = '1061' from asientos a, movimientos_banco m where a.id = l.asiento_id and m.id = a.movimiento_id and l.grupo_id = 'graos' and l.cuenta like '10611_';
--   update movimientos_banco set cuenta = '1061' where grupo_id = 'graos' and cuenta like '10611_';
--   update asiento_lineas set cuenta = '12121', glosa = null where grupo_id = 'graos' and glosa = 'reclasificado 021';
--   delete from asiento_lineas where asiento_id in (select id from asientos where grupo_id = 'graos' and cuo = 'AP-00001');
--   delete from asientos where grupo_id = 'graos' and cuo = 'AP-00001';
--   drop trigger movbanco_cuenta_contable on movimientos_banco; drop function control_cobros_ventas(text), movbanco_cuenta_contable();

begin;

-- 1) Plan de cuentas -----------------------------------------------------------------------------
insert into public.plan_cuentas (grupo_id, empresa, codigo, nombre, naturaleza, nivel, movimiento)
select 'graos', e, c, n, nat, length(c), mov from (values
  ('A','10611','Depósitos de ahorro – moneda nacional','deudora',false),
  ('A','106111','Ahorros BCP …55','deudora',true),
  ('A','106112','Ahorros BCP …61','deudora',true),
  ('A','106113','Ahorros BBVA (Independencia)','deudora',true),
  ('A','106114','Ahorros Interbank …1736','deudora',true),
  ('A','106115','Ahorros Financiera Confianza …4001','deudora',true),
  ('B','10611','Depósitos de ahorro – moneda nacional','deudora',false),
  ('B','106111','Ahorros BCP …95','deudora',true),
  ('B','106112','Ahorros BCP …20 (Yape)','deudora',true),
  ('B','106113','Ahorros BBVA (Independencia)','deudora',true),
  ('A','17912','Relacionada: Jeni Peña – cuenta corriente','deudora',true),
  ('A','17913','Relacionada: Cerro Haylillas – cuenta corriente','deudora',true),
  ('B','17914','Relacionada: Noe Graos – cuenta corriente','deudora',true),
  ('B','17913','Relacionada: Cerro Haylillas – cuenta corriente','deudora',true),
  ('C','17914','Relacionada: Noe Graos – cuenta corriente','deudora',true),
  ('C','17912','Relacionada: Jeni Peña – cuenta corriente','deudora',true),
  ('A','46993','Cuenta de la titular – por definir (aporte o devolución de retiros)','acreedora',true),
  ('A','46992','Ingresos por identificar','acreedora',true),
  ('B','46992','Ingresos por identificar','acreedora',true),
  ('A','20111','Mercaderías manufacturadas – costo','deudora',true),
  ('A','25111','Materiales auxiliares – costo (apertura: incluye suministros y repuestos)','deudora',true),
  ('A','33911','Propiedades, planta y equipo – saldo de apertura (por detallar por activo)','deudora',true),
  ('A','39191','Depreciación acumulada – saldo de apertura (por detallar por activo)','acreedora',true),
  ('A','37911','Activo diferido – saldo de apertura (por detallar)','deudora',true),
  ('A','40191','Tributos y aportes por pagar – saldo de apertura','acreedora',true),
  ('A','50111','Acciones o participaciones / capital','acreedora',true),
  ('A','59111','Utilidades acumuladas','acreedora',true),
  ('A','59112','Ajuste de apertura por conciliar – diferencia de efectivo con la DJ 2025','acreedora',true),
  ('B','20111','Mercaderías manufacturadas – costo','deudora',true),
  ('B','25111','Materiales auxiliares – costo (apertura: incluye suministros y repuestos)','deudora',true),
  ('B','33911','Propiedades, planta y equipo – saldo de apertura (por detallar por activo)','deudora',true),
  ('B','39191','Depreciación acumulada – saldo de apertura (por detallar por activo)','acreedora',true),
  ('B','37911','Activo diferido – saldo de apertura (por detallar)','deudora',true),
  ('B','40191','Tributos y aportes por pagar – saldo de apertura','acreedora',true),
  ('B','42121','Facturas, boletas y otros comprobantes por pagar – emitidas – moneda nacional','acreedora',true),
  ('B','45111','Préstamos de instituciones financieras – moneda nacional','acreedora',true),
  ('B','50111','Acciones o participaciones / capital','acreedora',true),
  ('B','59111','Utilidades acumuladas','acreedora',true),
  ('B','59112','Ajuste de apertura por conciliar – diferencia de efectivo con la DJ 2025','acreedora',true)
) v(e, c, n, nat, mov)
on conflict (grupo_id, empresa, codigo) do nothing;
update public.plan_cuentas set nombre = 'Préstamos de instituciones financieras – moneda nacional'
 where grupo_id = 'graos' and codigo = '45111' and nombre like 'Cuenta usada en el origen%';

-- 2) Ficha de cada cuenta bancaria con su subcuenta contable -------------------------------------
update public.registros r set data = r.data || jsonb_build_object('cuenta_contable', v.cta)
  from (values ('f-cta-bcp55','106111'),('f-cta-bcp61','106112'),('f-cta-bbva','106113'),('f-cta-ibk','106114'),
               ('f-cta-conf','106115'),('f-cta-b-bcp95','106111'),('f-cta-b-bcp20','106112'),('f-cta-b-bbva','106113')) v(id, cta)
 where r.grupo_id = 'graos' and r.coleccion = 'cuentas' and r.id = v.id
   and coalesce(r.data->>'cuenta_contable','') <> v.cta;

create or replace function public.movbanco_cuenta_contable() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  select nullif(data->>'cuenta_contable','') into c from registros
   where grupo_id = new.grupo_id and coleccion = 'cuentas' and id = new.cuenta_ref;
  if c ~ '^[0-9]{5,8}$' then new.cuenta := c;
  elsif new.cuenta = '1061' then new.cuenta := '10611';   -- ahorros sin subcuenta asignada: nunca a 4 dígitos
  elsif new.cuenta = '1041' then new.cuenta := '10411';
  end if;
  return new;
end $$;
revoke execute on function public.movbanco_cuenta_contable() from anon, public;
drop trigger if exists movbanco_cuenta_contable on public.movimientos_banco;
create trigger movbanco_cuenta_contable before insert on public.movimientos_banco
  for each row execute function public.movbanco_cuenta_contable();

-- 3) Movimientos y asientos que estaban en 1061 pasan a su subcuenta -----------------------------
update public.asiento_lineas l set cuenta = x.cta
  from public.asientos a
  join public.movimientos_banco m on m.id = a.movimiento_id
  join public.registros c on c.grupo_id = m.grupo_id and c.coleccion = 'cuentas' and c.id = m.cuenta_ref
  cross join lateral (select c.data->>'cuenta_contable' cta) x
 where a.id = l.asiento_id and l.grupo_id = 'graos' and l.cuenta = '1061' and x.cta is not null;
update public.movimientos_banco m set cuenta = c.data->>'cuenta_contable'
  from public.registros c
 where c.grupo_id = m.grupo_id and c.coleccion = 'cuentas' and c.id = m.cuenta_ref
   and m.grupo_id = 'graos' and m.cuenta = '1061' and c.data ? 'cuenta_contable';

-- La 1061 a 4 dígitos queda inactiva (ya no tiene movimientos) y el plan de referencia usa 10611
update public.plan_cuentas p set activa = false
 where p.grupo_id = 'graos' and p.codigo = '1061'
   and not exists (select 1 from public.asiento_lineas l where l.grupo_id = p.grupo_id and l.empresa = p.empresa and l.cuenta = '1061');
insert into public.plan_cuentas_base (codigo, nombre, naturaleza, nivel, movimiento)
values ('10611','Depósitos de ahorro – moneda nacional','deudora',5,true), ('10411','Cuentas corrientes operativas – moneda nacional','deudora',5,true)
on conflict (codigo) do nothing;

-- 5) Abonos identificables que no son cobros a clientes ------------------------------------------
create temp table _rc on commit drop as
select r.id rid, r.data->>'emp' emp,
       case when upper(r.data->>'concepto') ~ '(NOE CONCEPCION|GRAOS RAMIREZ|NOE GRAOS)' and r.data->>'emp' = 'A' then '46993'
            when upper(r.data->>'concepto') ~ '(JENI ADELIT|JENI PE[NÑ]A|PE[NÑ]A INFANTES)' and r.data->>'emp' = 'A' then '17912'
            when upper(r.data->>'concepto') ~ '(CERRO HAYLILLAS|HAYLILLAS)' and r.data->>'emp' in ('A','B') then '17913'
            when upper(r.data->>'concepto') ~ '(DE OTRA CUENTA|PARA PAGAR LETRA)' then '46992' end cta,
       case when upper(r.data->>'concepto') ~ '(NOE CONCEPCION|GRAOS RAMIREZ|NOE GRAOS)' then 'Abono de la titular'
            when upper(r.data->>'concepto') ~ '(JENI ADELIT|JENI PE[NÑ]A|PE[NÑ]A INFANTES|HAYLILLAS)' then 'Abono de empresa del grupo'
            else 'Abono por identificar' end clasif
  from public.registros r
 where r.grupo_id = 'graos' and r.coleccion = 'movs' and r.data->>'tipo' = 'Ingreso' and r.data->>'clasif' = 'Cobros a clientes';
delete from _rc where cta is null;

update public.asiento_lineas l set cuenta = rc.cta, glosa = 'reclasificado 021'
  from public.asientos a join public.movimientos_banco m on m.id = a.movimiento_id join _rc rc on rc.rid = m.origen_ref
 where a.id = l.asiento_id and l.grupo_id = 'graos' and l.cuenta = '12121';
update public.movimientos_banco m set clasif = rc.clasif from _rc rc where m.grupo_id = 'graos' and m.origen_ref = rc.rid;
update public.registros r set data = r.data || jsonb_build_object('cuentaC', rc.cta, 'clasif', rc.clasif, 'clasifAntes', 'Cobros a clientes')
  from _rc rc where r.grupo_id = 'graos' and r.coleccion = 'movs' and r.id = rc.rid;

-- 6) Apertura al 01/01/2026: Noe Graos (DJ orden 1160633842) y Jeni Peña (DJ orden 1160822107) ---------------------------------------------------------
insert into public.asientos (grupo_id, empresa, anio, mes, fecha, cuo, glosa, origen, estado)
select 'graos','A',2026,0,'2026-01-01','AP-00001',
       'Asiento de apertura 2026: DJ anual 2025 (orden 1160633842) y bancos según estado de cuenta','apertura','contabilizado'
 where not exists (select 1 from public.asientos where grupo_id = 'graos' and empresa = 'A' and cuo = 'AP-00001');
insert into public.asiento_lineas (asiento_id, grupo_id, empresa, orden, cuenta, debe, haber, glosa)
select a.id, 'graos', 'A', v.o, v.c, v.d, v.h, v.g
  from public.asientos a, (values
   (1,'106111',63120.43,0,'Saldo BCP …55 al 01/01/2026 (estado de cuenta)'),
   (2,'106112',11370.38,0,'Saldo BCP …61 al 01/01/2026 (estado de cuenta)'),
   (3,'106113',989.65,0,'Saldo BBVA al 01/01/2026 (estado de cuenta)'),
   (4,'20111',938547,0,'DJ 2025 casilla 368'),
   (5,'25111',131863,0,'DJ 2025 casilla 373'),
   (6,'33911',532824,0,'DJ 2025 casilla 382'),
   (7,'39191',0,183927,'DJ 2025 casilla 383'),
   (8,'37911',36269,0,'DJ 2025 casilla 388'),
   (9,'40191',0,11719,'DJ 2025 casilla 402'),
   (10,'42121',0,2127,'DJ 2025 cuentas por pagar comerciales'),
   (11,'45111',0,434970,'DJ 2025 casilla 409'),
   (12,'50111',0,152000,'DJ 2025 casilla 414'),
   (13,'59111',0,889714,'DJ 2025 casillas 421 + 423 (706,646 + 183,068)'),
   (14,'59112',0,40526.46,'Bancos S/ 75,480.46 vs efectivo DJ S/ 34,954: por conciliar')
  ) v(o, c, d, h, g)
 where a.grupo_id = 'graos' and a.empresa = 'A' and a.cuo = 'AP-00001'
   and not exists (select 1 from public.asiento_lineas l where l.asiento_id = a.id);

insert into public.observaciones (grupo_id, empresa, anio, mes, asiento_id, tipo, mensaje, gravedad)
select 'graos','A',2026,1,a.id,'Apertura por conciliar',
       'El efectivo de la DJ 2025 (S/ 34,954) es menor que los saldos bancarios al 01/01/2026 (S/ 75,480.46). Diferencia S/ 40,526.46 en 59112. Falta además: caja, Interbank enero-marzo y Financiera Confianza julio.','critico'
  from public.asientos a
 where a.grupo_id = 'graos' and a.empresa = 'A' and a.cuo = 'AP-00001'
   and not exists (select 1 from public.observaciones o where o.asiento_id = a.id);

insert into public.asientos (grupo_id, empresa, anio, mes, fecha, cuo, glosa, origen, estado)
select 'graos','B',2026,0,'2026-01-01','AP-00001',
       'Asiento de apertura 2026: DJ anual 2025 (orden 1160822107) y bancos según estado de cuenta','apertura','contabilizado'
 where not exists (select 1 from public.asientos where grupo_id = 'graos' and empresa = 'B' and cuo = 'AP-00001');
insert into public.asiento_lineas (asiento_id, grupo_id, empresa, orden, cuenta, debe, haber, glosa)
select a.id, 'graos', 'B', v.o, v.c, v.d, v.h, v.g
  from public.asientos a, (values
   (1,'106111',23860.20,0,'Saldo BCP …95 al 01/01/2026 (estado de cuenta)'),
   (2,'20111',83963,0,'DJ 2025 casilla 368'),
   (3,'25111',25579,0,'DJ 2025 casilla 373'),
   (4,'33911',163126,0,'DJ 2025 casilla 382'),
   (5,'39191',0,5437,'DJ 2025 casilla 383'),
   (6,'37911',34597,0,'DJ 2025 casilla 388'),
   (7,'40191',0,244,'DJ 2025 casilla 402'),
   (8,'42121',0,165345,'DJ 2025 casilla 404'),
   (9,'45111',0,74674,'DJ 2025 casilla 409'),
   (10,'50111',0,20000,'DJ 2025 casilla 414'),
   (11,'59111',0,46414,'DJ 2025 casillas 421 + 423 (39,273 + 7,141)'),
   (12,'59112',0,19011.20,'Bancos S/ 23,860.20 vs efectivo DJ S/ 4,849: por conciliar')
  ) v(o, c, d, h, g)
 where a.grupo_id = 'graos' and a.empresa = 'B' and a.cuo = 'AP-00001'
   and not exists (select 1 from public.asiento_lineas l where l.asiento_id = a.id);
insert into public.observaciones (grupo_id, empresa, anio, mes, asiento_id, tipo, mensaje, gravedad)
select 'graos','B',2026,1,a.id,'Apertura por conciliar',
       'El efectivo de la DJ 2025 (S/ 4,849) es menor que el saldo del BCP …95 al 01/01/2026 (S/ 23,860.20). Diferencia S/ 19,011.20 en 59112. Falta además: caja y BCP …20 (Yape) de enero a junio.','critico'
  from public.asientos a
 where a.grupo_id = 'graos' and a.empresa = 'B' and a.cuo = 'AP-00001'
   and not exists (select 1 from public.observaciones o where o.asiento_id = a.id);

-- 7) Control mensual cobros vs ventas ------------------------------------------------------------
create or replace function public.control_cobros_ventas(p_grupo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.es_admin() or public.es_core_finanzas(p_grupo)) then raise exception 'Solo CORE puede ver este control.'; end if;
  return coalesce((
    with v as (select empresa, to_char(fecha,'YYYY-MM') ym, sum(case when tipo_cp = '07' then -abs(total) else abs(total) end) ventas
                 from documentos where grupo_id = p_grupo and origen = 'sire_ventas' group by 1,2),
         c as (select empresa, to_char(fecha,'YYYY-MM') ym,
                      sum(monto) filter (where clasif = 'Cobros a clientes' and monto > 0) cobros,
                      sum(monto) filter (where clasif in ('Abono de empresa del grupo','Abono de la titular','Abono por identificar') and monto > 0) otros
                 from movimientos_banco where grupo_id = p_grupo group by 1,2)
    select jsonb_agg(jsonb_build_object('empresa', coalesce(v.empresa, c.empresa), 'ym', coalesce(v.ym, c.ym),
             'ventas', round(coalesce(v.ventas,0),2), 'cobros', round(coalesce(c.cobros,0),2), 'otros', round(coalesce(c.otros,0),2),
             'exceso', round(coalesce(c.cobros,0) - coalesce(v.ventas,0),2)) order by coalesce(v.ym, c.ym), coalesce(v.empresa, c.empresa))
      from v full join c on c.empresa = v.empresa and c.ym = v.ym
     where coalesce(v.ym, c.ym) >= '2026-01'), '[]'::jsonb);
end $$;
revoke execute on function public.control_cobros_ventas(text) from anon, public;
grant execute on function public.control_cobros_ventas(text) to authenticated;

insert into public.bitacora (grupo_id, accion, tabla, registro, despues)
select 'graos', 'script_021', 'asiento_lineas', 'bancos por cuenta y apertura',
       jsonb_build_object('reclasificados', (select count(*) from _rc))
 where not exists (select 1 from public.bitacora where grupo_id = 'graos' and accion = 'script_021');

commit;
