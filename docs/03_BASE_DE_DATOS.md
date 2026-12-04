# 03 · Base de datos (Supabase)

Proyecto `core`, ref `goqbksyqxotvwvozweyi`, región sa-east-1. URL: `https://goqbksyqxotvwvozweyi.supabase.co`. La llave publicable (`sb_publishable_…`) está en `app/supa.js` y es pública por diseño. La llave **secreta** nunca sale de Supabase.

## Scripts (correr en orden en SQL Editor; todos se pueden repetir)
`001_base` → `002_autorizaciones` → `003_modulos_gerente` → `004_modulos_cliente` → `005_orden_operaciones` → `006_planes_empresa` → `007_metodologia_privada` → `008_diagnostico` (tablas de la landing del diagnóstico) → `009_seguridad_funciones` (las funciones internas solo se llaman con sesión) → `010_contabilidad` (tablas propias de la contabilidad automática) → `011_finanzas_core_y_plan_base` (Finanzas CORE por permiso, plan de cuentas de referencia) → `012_plan_y_reglas_base` (110 cuentas y 26 reglas base, sin datos de clientes) → `013_importar_registros` (copia de `registros` a las tablas contables, cuadre y candados contra duplicados) → `014_motor_contable` (función `contabilizar(grupo, empresa, desde, hasta)`: genera los asientos con las reglas, deja lo dudoso como observación y no repite nada al correrla de nuevo) → `015_motor_redondeo` (redondeo hasta S/ 0.10 a 6599/7599 y corrección del "no gravado" duplicado del origen) → `016_bandeja_contable` (`bandeja_contable(grupo)` de solo lectura y `asignar_cuenta_proveedor(tercero, cuenta)`, que guarda la cuenta y contabiliza) → `017_libros_y_estados` (`saldos_cuentas`, `libro_diario`, `libro_mayor`, de solo lectura y solo para CORE; módulo `estados` con cliente = false) → `018_motor_cuentas_y_relacionadas` (cuentas por cobrar y por pagar a 5 dígitos 12121/42121, relacionadas en 17911 con R-19, ITF en 64121 como gasto) → `019_unir_ecreea_energix` (ENERGIX pasa a ser la empresa B del grupo `ecreea`; el grupo `energix` queda inactivo) → `020_cargas_por_aprobar` (tabla `cargas_pendientes` y funciones `cargas_lista`, `carga_detalle`, `aprobar_carga`, `rechazar_carga`: el agente deja cargas por aprobar y lo que retrocede de estado no se aplica salvo que se marque) → `021_bancos_por_cuenta_y_apertura` (subcuenta por banco 1061x→106111…, ficha de cuenta con `cuenta_contable` y disparador en `movimientos_banco`, relacionadas 17912 Jeni / 17913 Cerro / 17914 Noe, titular 46993, ingresos por identificar 46992, aperturas al 01/01/2026 de Noe y Jeni con DJ 2025 + bancos, función `control_cobros_ventas`).
Todos están aplicados en producción (009 verificado el 24/11/2026; 010 a 018 aplicados el 25/11/2026; 019, 020 y 021 el 04/12/2026).

Cambios futuros: crear `003_…sql`, `004_…sql` (nunca editar uno ya aplicado) y guardar la query con ese nombre en el SQL Editor.

## Tablas
| Tabla | Para qué | Claves |
| --- | --- | --- |
| `grupos` | Clientes (un grupo puede tener varias empresas) | `id` texto (ej. `graos`), `nombre`, `activo` |
| `perfiles` | Un registro por usuario de Auth | `id` = `auth.users.id`, `email`, `nombre`, `rol` (enum `rol_core`), `activo`, `areas[]`/`todas_areas` (v1, en desuso) |
| `asignaciones` | Usuario ↔ grupo, y qué empresas ve | (`usuario_id`, `grupo_id`), `empresas text[]` (null = todas) |
| `registros` | **Todos los datos de negocio** | (`grupo_id`, `coleccion`, `id`), `data jsonb`, `actualizado`, `actualizado_por` |
| `modulos` | Catálogo de módulos del menú | `id`, `nombre`, `seccion`, `orden`, `cliente` (false = solo vista CORE) |
| `modulo_coleccion` | Qué colecciones usa cada módulo | (`modulo`, `coleccion`) |
| `permisos` | Matriz por usuario y módulo | (`usuario_id`, `modulo`), `ver`, `descargar`, `editar` |
| `coleccion_area` | Mapeo v1 colección → área | En desuso desde 002 |

### Contabilidad (desde 010, aún sin pantallas que las usen)
| Tabla | Para qué |
| --- | --- |
| `terceros` | Clientes y proveedores en un solo registro por RUC/DNI y empresa, con estado SUNAT y cuentas |
| `centros_costo`, `plan_cuentas` | Maestros contables por empresa (PCGE) |
| `documentos` | Todo comprobante o documento de entrada (SIRE ventas/compras, planilla, liquidaciones, activos, almacén). Sin duplicados en SIRE |
| `movimientos_banco` | Líneas de extractos bancarios (monto + abono, − cargo) |
| `reglas_contables` | Reglas del motor: base (sin cliente) o aprendidas |
| `sugerencias_ia` | Propuestas de la IA; nunca son asientos hasta que CORE las confirma |
| `observaciones` | Lo que el motor no resuelve; bloquean el cierre |
| `asientos`, `asiento_lineas` | Libro diario: cabecera con origen (regla, IA confirmada, manual) y líneas S/ y US$ |
| `plan_cuentas_base` | Plan de referencia común (011); `copiar_plan_base(grupo, empresa)` lo copia a una empresa sin pisar cuentas existentes |
| `periodos` | Mes abierto/cerrado por empresa, con huella SHA-256 encadenada |
| `bitacora` | Quién hizo qué y cuándo (asientos, reglas, observaciones, cierres) |

Los datos actuales siguen en `registros` y la plataforma los sigue leyendo de ahí. Desde 013 hay una **copia** en las tablas contables: `importar_registros(grupo, empresa, desde, hasta)` (repetible, guarda `origen_ref`) y `cuadre_importacion(...)` (origen vs copia por mes).

**Candados contra duplicados (013):** venta única por empresa + tipo + serie + número; compra única por empresa + proveedor + tipo + serie + número (ignoran ceros a la izquierda y mayúsculas); un documento o movimiento se contabiliza una sola vez por regla. Un repetido en el origen se copia una vez y queda como observación crítica "Comprobante duplicado", que bloquea el cierre.

Las empresas de un grupo **no tienen tabla propia**: son los documentos de la colección `cfg` (id `A`, `B`, `C`…, con `ruc`, `razon`, `corto`, `regT`, `regL`). Los demás registros llevan `data.emp` con ese código.

## Funciones
- `mi_rol()`, `es_admin()`, `asignado(g)`: auxiliares.
- `mi_acceso()` → JSON con el perfil de acceso del usuario actual: `{admin, rol, g:{grupo:[empresas]|null}, ver:[colecciones]|null, edit:[colecciones]|null}`.
- `acceso_ok(acc, grupo, coleccion, id, data, modo)` → función pura que decide si una fila se puede ver/editar.
- Las políticas de `registros` usan `acceso_ok((select mi_acceso()), …)`: el `select` hace que `mi_acceso()` se calcule **una vez por consulta** (probado: 40 mil filas en ~0,3 s).
- Contabilidad (010): `grupos_core_finanzas()` (clientes donde el usuario es Admin o Equipo CORE de Finanzas, se calcula una vez por consulta), `es_core_finanzas(g)` (desde 011: Admin, o Equipo CORE asignado con permiso **editar** en el módulo `contabilidad`), `puede_cerrar(g)` (Admin o Finanzas con `perfiles.aprueba_cierre`), `cerrar_periodo(g, emp, año, mes)` y `reabrir_periodo(g, emp, año, mes, motivo)`. Disparadores: cuadre obligatorio de asientos contabilizados, bloqueo de meses cerrados y bitácora.
- Disparador `nuevo_usuario`: al crear un usuario en Auth crea su perfil con rol `pendiente`; el correo `core.grupocorp@gmail.com` nace como `admin_core`.

## Reglas (RLS) en una línea
- **Administrador CORE:** todo.
- **Resto:** solo grupos asignados; dentro del grupo solo filas de sus empresas (`data.emp`, o el `id` en `cfg`); filas sin `emp` (solicitudes, plan) las ven todos los del grupo.
- **Ver:** gerente = todo su grupo; equipo y colaborador = colecciones de los módulos con permiso ver/editar + `cfg`, `base`, `eventos`.
- **Editar/crear/borrar:** gerente = todo su grupo; equipo y colaborador = colecciones de módulos con permiso editar.
- **Contabilidad (010):** ver = mismas reglas que `registros` (colecciones `asientos`, `pcge`, `comp`, `movs`, `terceros`, `ccs`) o ser CORE de Finanzas del cliente. Escribir = solo Admin y Equipo CORE de Finanzas; el motor escribe con service_role. Reglas, sugerencias, observaciones y bitácora solo las ve CORE. Periodos y bitácora cambian solo por funciones y disparadores.
- **Storage:** por grupo (carpeta = id del grupo). Aún **no** filtra por empresa (ver 08).

## Pruebas hechas
Se validó en un Postgres 16 local con usuarios de prueba: aislamiento por empresa (Jeni no ve ni puede crear datos de Noe), colaborador de solo lectura bloqueado al crear, equipo limitado a su módulo, y rendimiento con 40 mil filas.

010 se probó en un Postgres 16 local (25/11/2026) con 001–009 previos y dos corridas seguidas: asiento descuadrado rechazado, gerente sin escritura ni acceso a observaciones/bitácora, cierre bloqueado por pendientes y sin permiso, mes cerrado sin cambios, reapertura con motivo, aislamiento entre clientes y anon sin acceso. En producción: 12 tablas con RLS y políticas; los registros de los clientes quedaron intactos.
