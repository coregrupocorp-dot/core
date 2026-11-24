# 03 · Base de datos (Supabase)

Proyecto `core`, ref `goqbksyqxotvwvozweyi`, región sa-east-1. URL: `https://goqbksyqxotvwvozweyi.supabase.co`. La llave publicable (`sb_publishable_…`) está en `app/supa.js` y es pública por diseño. La llave **secreta** nunca sale de Supabase.

## Scripts (correr en orden en SQL Editor; todos se pueden repetir)
`001_base` → `002_autorizaciones` → `003_modulos_gerente` → `004_modulos_cliente` → `005_orden_operaciones` → `006_planes_empresa` → `007_metodologia_privada` → `008_diagnostico` (tablas de la landing del diagnóstico) → `009_seguridad_funciones` (las funciones internas solo se llaman con sesión).
Todos están aplicados en producción (verificado el 24/11/2026).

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

Las empresas de un grupo **no tienen tabla propia**: son los documentos de la colección `cfg` (id `A`, `B`, `C`…, con `ruc`, `razon`, `corto`, `regT`, `regL`). Los demás registros llevan `data.emp` con ese código.

## Funciones
- `mi_rol()`, `es_admin()`, `asignado(g)`: auxiliares.
- `mi_acceso()` → JSON con el perfil de acceso del usuario actual: `{admin, rol, g:{grupo:[empresas]|null}, ver:[colecciones]|null, edit:[colecciones]|null}`.
- `acceso_ok(acc, grupo, coleccion, id, data, modo)` → función pura que decide si una fila se puede ver/editar.
- Las políticas de `registros` usan `acceso_ok((select mi_acceso()), …)`: el `select` hace que `mi_acceso()` se calcule **una vez por consulta** (probado: 40 mil filas en ~0,3 s).
- Disparador `nuevo_usuario`: al crear un usuario en Auth crea su perfil con rol `pendiente`; el correo `core.grupocorp@gmail.com` nace como `admin_core`.

## Reglas (RLS) en una línea
- **Administrador CORE:** todo.
- **Resto:** solo grupos asignados; dentro del grupo solo filas de sus empresas (`data.emp`, o el `id` en `cfg`); filas sin `emp` (solicitudes, plan) las ven todos los del grupo.
- **Ver:** gerente = todo su grupo; equipo y colaborador = colecciones de los módulos con permiso ver/editar + `cfg`, `base`, `eventos`.
- **Editar/crear/borrar:** gerente = todo su grupo; equipo y colaborador = colecciones de módulos con permiso editar.
- **Storage:** por grupo (carpeta = id del grupo). Aún **no** filtra por empresa (ver 08).

## Pruebas hechas
Se validó en un Postgres 16 local con usuarios de prueba: aislamiento por empresa (Jeni no ve ni puede crear datos de Noe), colaborador de solo lectura bloqueado al crear, equipo limitado a su módulo, y rendimiento con 40 mil filas.
