# CORE · Plataforma de gestión

**Documentación completa para desarrolladores: [`docs/00_LEEME.md`](docs/00_LEEME.md).**


ERP con indicadores, cumplimiento tributario, legal y operaciones para los clientes de CORE (Perú).

## Estado
- **Fase 0 (actual):** código base de Core Version 1 (prototipo validado en Claude) en `app/index.html`. Funciona sin datos y en modo simulación.
- **Fase 1:** usuarios y roles con Supabase (login, base de datos, archivos), despliegue en Netlify.
- **Fase 2:** IA (lectura de comprobantes, agentes) con la API de Claude desde funciones de Netlify; conexión con SIRE, Gmail y Drive.

## Roles
| Rol | Alcance |
|---|---|
| Administrador CORE | Todo: clientes, usuarios, configuración |
| Equipo CORE (por área) | Clientes asignados; edita solo su área (Contabilidad y Finanzas, Legal, Operaciones) |
| Gerente cliente | Sus empresas: cabina de indicadores, alertas y expedientes (solo lectura, aprueba y comenta) |
| Colaborador cliente | Sus empresas: carga de documentos y sus pendientes |

## Reglas
- Los datos de clientes **nunca** se suben a este repositorio (ver `.gitignore`). Viven en Supabase con permisos por fila.
- Las claves secretas van solo en las variables de entorno de Netlify. Ver `.env.example`.
- Datos personales: Ley 29733. No se guardan claves SOL.

## Publicación
Cada cambio que entra a `main` se publica solo en Netlify (`.github/workflows/deploy.yml`). Las llaves viven como secretos del repositorio: `NETLIFY_AUTH_TOKEN` (vence cada 90 días; renovar en Netlify → User settings → Applications) y `NETLIFY_SITE_ID`.

## Ingesta desde el Drive (`ingesta/`)
Convierte lo que el cliente sube al Drive (SIRE de compras y ventas, PDT 621, estados de cuenta BCP/BBVA/Interbank/Confianza)
en un archivo de actualización que se carga en **Administración CORE → Importar datos**.

```
python3 -m ingesta.procesar --entrada CARPETA --config CONFIG.json --salida ACTUALIZACION.json --reporte REPORTE.md
```
- `CARPETA`: una subcarpeta por RUC con los archivos descargados.
- `CONFIG.json`: vive en el Drive del cliente (carpeta `00_CORE_SYNC`), **nunca en este repositorio**.
- Detecta archivos en la carpeta de otro RUC, archivos con nombre de ventas que contienen compras, y estados de cuenta cuyos saldos no cuadran.
- Los identificadores son estables: volver a procesar el mismo archivo no duplica registros.
