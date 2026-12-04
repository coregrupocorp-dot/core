# 06 · Datos y migración

## Colecciones (`registros.coleccion`)
| Grupo | Colecciones |
| --- | --- |
| Configuración | `cfg` (empresas del grupo), `base` (plan de ruta del cliente, doc `plan`) |
| Comercial | `comp` (comprobantes de compra y venta; `lado` V/C), `resumen` (resumen mensual por empresa: ventas, compras, IGV, boletas, PDT), `terceros`, `ccs` (centros de costo), `vdoc` (cotizaciones/pedidos/guías) |
| Tesorería | `cuentas`, `movs` (movimientos bancarios con `clasif` y `cuentaC` contable), `tc`, `flujosnap` |
| Financiamiento | `prestamos` (con `cuotas[]`), `tasas`, `fracc` (fraccionamientos SUNAT) |
| SUNAT y legal | `fisca` (fiscalizaciones/avisos), `multas`, `exped` (expedientes), `legal` |
| Contabilidad | `asientos`, `pcge` (plan contable), `series` |
| Operaciones | `prod`, `invmov`, `alm`, `um`, `costokg`, `presup`, `activos`, `vehiculos`, `viajes` |
| Personas | `trab` |
| Gestión | `ruta`, `sol` (solicitudes), `docst`, `edu`, `eventos` |

Campo común: `emp` = código de empresa (`A`, `B`, `C`…) que define quién la ve.

## Formato de importación (`core-migracion-1`)
```json
{"formato":"core-migracion-1","grupo":"graos","creado":"2026-11-12","origen":"…",
 "registros":{"comp":[{"id":"…","emp":"B", …}], "movs":[…]}}
```
- Cada objeto necesita `id`. El importador hace `upsert` por (`grupo`, `colección`, `id`) en lotes de 500 con 3 reintentos; no borra nada.
- Lo usan: la migración inicial, el Sincronizador y el Vigía.

## Carga realizada (Grupo Graos)
- Migración inicial (12/11/2026): 35.540 registros (bancos ene–sep, SIRE ene–sep, resúmenes, préstamos, multas, expedientes, planilla, plan de ruta). Se quitaron 2 préstamos duplicados (BCP 1745 y 2716 de Jeni).
- Octubre (12/11/2026): 2.516 registros (SIRE de Jeni y Cerro, compras de Noe, PDT de Jeni). El archivo "ventas" de Noe traía compras: falta el de ventas.
- Actualización SUNAT de Jeni (Carta 007036-2026).

## Ingesta desde Drive (`ingesta/`)
`python3 -m ingesta.procesar --entrada CARPETA --config CONFIG.json --salida ACTUALIZACION.json --reporte REPORTE.md`
- `sire.py`: SIRE txt/xlsx; detecta compras vs ventas por columnas, RUC y periodo.
- `pdt.py`: casillas del PDT 621 (100, 101, 102, 107, 108, 145, 184, 188, 303, 304, 312, 324).
- `bancos.py`: BCP, BBVA, Interbank, Financiera Confianza; valida saldo inicial + movimientos = saldo final.
- `clasificar.py`: reglas generales + patrones del cliente (pagos por cuenta de empresas del grupo, transferencias entre cuentas propias).
- Ids estables (`mv-<cuenta>-<fecha>-<n>`): reprocesar no duplica. Los movimientos de la migración inicial usan ids antiguos (`f-mv-…`), por eso la config marca `cargado_hasta` para no reprocesar meses viejos.
- Probado contra agosto de Jeni ya validado: mismos 1.098 movimientos y saldos cuadrados.

## Cargas por aprobar (desde 04/12/2026)
- El agente sincronizador inserta cada actualización en `cargas_pendientes` (mismo bloque `registros` del formato core-migracion-1) además de dejar el .json en el Drive.
- El admin CORE la revisa en Contabilidad › Bandeja: nuevos, cambian, retroceden y sin cambios. “Aprobar y contabilizar” aplica a `registros`, copia a la contabilidad y corre el motor en un solo clic.
- Lo que retrocede de estado (por ejemplo, una multa de “Presentado a SUNAT” a “Notificada”) no se aplica salvo que se marque. Motivo: las cargas del 23/11 y 26/11 traían estados viejos.
- Admin › Importar datos sigue disponible para migraciones grandes o cargas preparadas a mano.
