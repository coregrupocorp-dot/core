# 04 · Usuarios y permisos

## Roles
| Rol (`rol_core`) | Vista | Qué puede |
| --- | --- | --- |
| `admin_core` | CORE (y "Ver como cliente") | Todo: todos los clientes, Administración CORE, importar, SUNAT |
| `equipo_core` | CORE | Solo los grupos asignados y los módulos marcados (ver / descargar / editar) |
| `gerente_cliente` | Cliente | Todo lo de sus empresas: crear, editar, eliminar, descargar. No ve Maestros ni Configuración |
| `colaborador_cliente` | Cliente | Solo los módulos y acciones marcados |
| `pendiente` | — | Sin acceso (usuario recién creado) |

## Dónde se administra
Plataforma → menú **Administración CORE**:
- **Usuarios y permisos:** crear usuario (invitación por correo o contraseña temporal), rol, activo, clientes y empresas visibles, botón **Permisos por módulo** (matriz).
- **Clientes y empresas:** crear grupos y empresas (RUC validado con dígito verificador).
- **Importar datos** y **Conexión SUNAT** (ver 05 y 06).

Crear usuarios usa la Edge Function `usuarios` (no permite crear `admin_core`; esos solo desde SQL).

## Vistas
- Vista CORE: todos los módulos.
- Vista cliente: oculta los módulos con `modulos.cliente = false` (hoy `maestros` y `config`).
- El admin cambia de vista desde su menú de usuario (se guarda en `localStorage`).

## Qué es seguridad real y qué es solo interfaz
| Control | Dónde se aplica |
| --- | --- |
| Grupo, empresa, ver y editar por módulo | **Servidor (RLS)** |
| Ocultar menú, botones "Nuevo"/guardar, vista cliente | Interfaz |
| Descargar | Interfaz (quien puede ver podría copiar el dato) |
| Archivos adjuntos | Servidor, por grupo; **no** por empresa (pendiente) |

## Estado de usuarios (13/11/2026)
- Administradora: `core.grupocorp@gmail.com`.
- Aún no hay usuarios de cliente activos. Para que entren: desplegar la función `usuarios` con ese nombre exacto y quitar la protección de Netlify (ver 08).
