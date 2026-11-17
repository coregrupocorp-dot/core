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
- **Clientes y empresas:** crear clientes y empresas (RUC validado con dígito verificador; el error dice qué falla). Por cada cliente:
  - **Plan de módulos por empresa (RUC):** columna "Plan de módulos" → Cambiar (`grupos.planes` = {empresa: [módulos]}; empresa ausente = todos). Se puede copiar el plan de otra empresa. Nadie de esa empresa ve ni usa lo que no esté en su plan, aunque su permiso personal lo diga; al Gerente le aparece con candado y "Contratar plan". El menú cambia según la empresa elegida arriba; en la vista consolidada vale la unión de sus empresas. Requiere `supabase/006_planes_empresa.sql` (reemplaza el plan por cliente de 004).
  - **Usuarios con acceso** a cada empresa y botón **+ Usuario** (abre "Nuevo usuario" con ese cliente y esa empresa ya marcados).
- **Nuevo usuario** permite crear varias personas a la vez (por ejemplo 3 para la misma empresa) con el mismo rol, empresas y módulos. Con "Contraseña temporal" se genera una distinta por persona; para varias personas conviene ese modo porque el plan gratuito de Supabase envía pocos correos por hora.
- **Cambiar contraseña** (en la ficha de cualquier usuario existente): el administrador escribe o genera la nueva contraseña, la guarda y se la entrega a la persona. La anterior deja de funcionar. Usa la función `usuarios` con `accion: "clave"`.
- **Cambiar correo** (campo Correo de la ficha + Guardar cambios): cambia el correo con el que entra y el de la lista (`accion: "correo"`).
- **Eliminar usuario** (al final de la ficha, pide confirmación): borra la cuenta y, en cascada, su perfil, clientes y permisos (`accion: "eliminar"`). No se puede eliminar a uno mismo ni a un Administrador CORE (esos solo desde Supabase). Para bloquear sin borrar: desmarcar "Usuario activo".
- **Importar datos** y **Conexión SUNAT** (ver 05 y 06).

Crear usuarios usa la Edge Function `usuarios` (no permite crear `admin_core`; esos solo desde SQL).

## Vistas
- Vista CORE: todos los módulos.
- Vista cliente: oculta los módulos con `modulos.cliente = false` (hoy `maestros` y `config`).
- El admin cambia de vista desde su menú de usuario (se guarda en `localStorage`).
- **Ver como** (menú de usuario del administrador): "Cliente · todo el plan de la empresa" (un Gerente con todo el plan) o cualquier persona que entra a ese cliente (sus permisos exactos).
- En la ficha, el **Gerente** puede tener "Todo el plan de sus empresas" (recomendado: sin filas en `permisos`, hereda los cambios del plan) o "Solo algunos módulos" (checklist dentro del plan). Colaborador y Equipo CORE siempre usan el checklist, también limitado al plan.
- **Ver como esta persona** (ficha del usuario): el menú, módulos y permisos exactos de ese usuario (`core.como` en `localStorage`), con una barra "Viendo como …" y el botón "Salir de esta vista". Es una vista previa de la interfaz: los datos se siguen leyendo con los permisos del administrador.

## Qué es seguridad real y qué es solo interfaz
| Control | Dónde se aplica |
| --- | --- |
| Grupo, empresa, ver y editar por módulo | **Servidor (RLS)** |
| Ocultar menú, botones "Nuevo"/guardar, vista cliente | Interfaz |
| Descargar | Interfaz (quien puede ver podría copiar el dato) |
| Archivos adjuntos | Servidor, por grupo; **no** por empresa (pendiente) |

El límite de módulos del Gerente se aplica en el servidor solo después de correr `supabase/003_modulos_gerente.sql`, y el de módulos del cliente después de `supabase/004_modulos_cliente.sql`; antes de eso solo se oculta el menú. Orden si se reinstala: 001 → 002 → 003 → 004.
El administrador en vista CORE ve todos los módulos; con "Ver como cliente" ve lo mismo que el Gerente.
Módulos no contratados: el Gerente (y el admin en "Ver como cliente") los ve en el menú con candado; si toda una sección está fuera del plan, junto al título aparece "Contratar plan". Ambos abren WhatsApp de CORE (`WSP_PLANES` en `app/supa.js`) con un mensaje que nombra el módulo y el cliente. Colaborador y Equipo CORE no ven los módulos no contratados.
El servidor filtra por colección de datos, no por pantalla: quien tiene Tributos o Contabilidad puede leer los comprobantes (`comp`) aunque no tenga Ventas ni Compras en el menú (ver `modulo_coleccion`).

## Estado de usuarios (13/11/2026)
- Administradora: `core.grupocorp@gmail.com`.
- Aún no hay usuarios de cliente activos. Para que entren: desplegar la función `usuarios` con ese nombre exacto y quitar la protección de Netlify (ver 08).
