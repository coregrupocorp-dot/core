# 04 · Usuarios y permisos

## Roles
| Rol (`rol_core`) | Vista | Qué puede |
| --- | --- | --- |
| `admin_core` | CORE (y "Ver como cliente") | Todo: todos los clientes, Administración CORE, importar, SUNAT |
| `equipo_core` | CORE | Solo los grupos asignados y los módulos marcados (ver / descargar / editar) |
| `gerente_cliente` | Cliente | Parte con todo lo de sus empresas (crear, editar, eliminar, descargar) y se le pueden quitar módulos o acciones. No ve Maestros ni Configuración |
| `colaborador_cliente` | Cliente | Solo los módulos y acciones marcados |
| `pendiente` | — | Sin acceso (usuario recién creado) |

## Dónde se administra
Plataforma → menú **Administración CORE**:
- **Usuarios y permisos:** crear usuario (invitación por correo o contraseña temporal), rol, activo, clientes y empresas visibles y el checklist **Módulos y acciones** (ver / descargar / editar por módulo, agrupado por sección del menú) para los tres roles asignables.
  - Colaborador y Equipo CORE: solo lo marcado. Sin nada marcado no se puede guardar.
  - Gerente: aparece con todo marcado. Si se guarda con todo marcado no se escriben filas en `permisos` (acceso total, incluye módulos futuros); si se le quita algo, se guardan sus filas y queda limitado a ellas.
  - La lista de usuarios muestra el resumen: "Todos los módulos" o "12 de 22 módulos".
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

El límite de módulos del Gerente se aplica en el servidor solo después de correr `supabase/003_modulos_gerente.sql`; antes de eso solo se le oculta el menú.
El servidor filtra por colección de datos, no por pantalla: quien tiene Tributos o Contabilidad puede leer los comprobantes (`comp`) aunque no tenga Ventas ni Compras en el menú (ver `modulo_coleccion`).

## Estado de usuarios (13/11/2026)
- Administradora: `core.grupocorp@gmail.com`.
- Aún no hay usuarios de cliente activos. Para que entren: desplegar la función `usuarios` con ese nombre exacto y quitar la protección de Netlify (ver 08).
