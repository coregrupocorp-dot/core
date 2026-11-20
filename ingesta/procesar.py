"""Uso: python3 -m ingesta.procesar --entrada CARPETA --config CONFIG.json --salida ACTUALIZACION.json --reporte REPORTE.md

CARPETA contiene una subcarpeta por RUC (11 dígitos) con los archivos descargados del Drive.
CONFIG (vive en el Drive del cliente, nunca en el repositorio):
  {"grupo": "...", "empresas": {"<RUC>": {"emp": "A", "prefijo": "f-"}},
   "cuentas": [{"id": "...", "emp": "A", "banco": "BCP", "marca": "<dígitos que aparecen en el estado>"}],
   "cargado_hasta": {"<id cuenta>": "YYYY-MM", "comp:<emp>": "YYYY-MM"},
   "grupo_patrones": [{"patron": "REGEX", "empresa": "C"}], "proveedores_patrones": ["REGEX"]}
"""
import argparse, collections, datetime, json, os, re, sys
from . import sire, pdt, bancos, buzon
from .clasificar import clasificar, internas

def main():
    a = argparse.ArgumentParser(); a.add_argument('--entrada'); a.add_argument('--config'); a.add_argument('--salida'); a.add_argument('--reporte')
    o = a.parse_args(); cfg = json.load(open(o.config, encoding='utf-8'))
    EMP = cfg['empresas']; G = set(EMP); hasta = cfg.get('cargado_hasta', {})
    comps, movs, pdts, avisos, hechos = {}, [], {}, [], []
    sunat = []   # documentos del buzón SUNAT subidos al Drive
    for ruc in sorted(os.listdir(o.entrada)):
        d = os.path.join(o.entrada, ruc)
        if not os.path.isdir(d): continue
        if ruc not in EMP: avisos.append(f'Carpeta {ruc}: RUC no configurado, se omite.'); continue
        emp, pref = EMP[ruc]['emp'], EMP[ruc].get('prefijo', 'f-' + EMP[ruc]['emp'].lower() + '-')
        for nombre in sorted(os.listdir(d)):
            ruta = os.path.join(d, nombre); low = nombre.lower()
            ps = sire.partes(ruta) if low.endswith(('.txt', '.xlsx')) else []
            if ps:   # un Excel puede traer COMPRAS y VENTAS en hojas distintas: se procesa cada una
                lados = {p[0] for p in ps}
                for lado, rf, per, _ in ps:
                    tipo = 'ventas' if lado == 'V' else 'compras'
                    if rf and rf != ruc: avisos.append(f'⚠️ {nombre} ({tipo}): es del RUC {rf} pero está en la carpeta de {ruc}. No se cargó.'); continue
                    if per and per <= hasta.get('comp:' + emp, ''): avisos.append(f'{nombre} ({tipo}): periodo {per} ya cargado, se omite.'); continue
                    if len(lados) == 1 and (('venta' in low and lado == 'C') or ('compra' in low and lado == 'V')):
                        avisos.append(f'⚠️ {nombre}: el nombre dice {"VENTAS" if lado == "C" else "COMPRAS"} pero el contenido es de {tipo.upper()}. Se cargó como {tipo}; falta el archivo correcto.')
                    cs = sire.comprobantes(ruta, emp, pref, lado)
                    for c in cs: comps[c['id']] = c
                    hechos.append(f'{nombre} → {len(cs)} comprobantes de {tipo} {per} ({emp})')
                continue
            if low.endswith('.pdf'):
                p = pdt.detectar(ruta)
                if p:
                    rf, per = p
                    if rf and rf != ruc: avisos.append(f'⚠️ {nombre}: PDT del RUC {rf} en la carpeta de {ruc}. No se cargó.'); continue
                    if 'constancia' in low and (emp, per) in pdts: continue
                    pdts[(emp, per)] = pdt.leer(ruta); hechos.append(f'{nombre} → PDT 621 {per} ({emp})'); continue
                doc = buzon.leer(ruta)
                if doc:
                    sunat.append(doc); hechos.append(f"{nombre} → documento SUNAT ({doc['clase']}{' ' + str(doc.get('numero')) if doc.get('numero') else ''})"); continue
                b = bancos.detectar(ruta)
                if b:
                    banco, t = b; dig = re.sub(r'\D', '', t)
                    cand = [c for c in cfg.get('cuentas', []) if c['emp'] == emp and c['banco'] == banco]
                    cta = next((c for c in cand if c.get('marca') and re.sub(r'\D', '', c['marca']) in dig), cand[0] if len(cand) == 1 else None)
                    if not cta: avisos.append(f'⚠️ {nombre}: estado {banco} sin cuenta configurada para {emp}. No se cargó.'); continue
                    fm = re.findall(r'(\d\d)/(\d\d)/(\d{2,4})', t); y, m = (int(fm[-1][2][-2:]) + 2000, int(fm[-1][1])) if fm else (datetime.date.today().year, 12)
                    rows, ini, fin, ok = bancos.leer(banco, t, (y, m))
                    if not rows: avisos.append(f'⚠️ {nombre}: no se reconocieron movimientos.'); continue
                    per = max(r['fecha'] for r in rows)[:7]
                    if per <= hasta.get(cta['id'], ''): avisos.append(f'{nombre}: {per} ya cargado en {cta["id"]}, se omite.'); continue
                    n = collections.Counter()
                    for r in rows:
                        n[r['fecha']] += 1
                        movs.append(clasificar({'id': f"mv-{cta['id']}-{r['fecha']}-{n[r['fecha']]:03d}", 'cuenta': cta['id'], 'emp': emp, **r}, cfg))
                    hechos.append(f'{nombre} → {len(rows)} movimientos {banco} {per} · saldo inicial {ini} final {fin} · {"cuadra ✅" if ok else "NO CUADRA ⚠️ revisar"}')
                    if not ok: avisos.append(f'⚠️ {nombre}: los saldos no cuadran; revisar antes de importar.')
                    continue
            avisos.append(f'{nombre}: no es SIRE, PDT 621 ni estado de cuenta reconocido (se deja para revisión manual).')
    internas(movs)
    # Resumen mensual por empresa (para tableros e IGV)
    res = {}
    grupos = collections.defaultdict(list)
    for c in comps.values(): grupos[(c['emp'], c['fecha'][:7])].append(c)
    for (emp, ym) in set(grupos) | set(pdts):
        cs = grupos.get((emp, ym), []); V = [c for c in cs if c['lado'] == 'V']; C = [c for c in cs if c['lado'] == 'C']
        if not V: avisos.append(f'{emp} {ym}: sin registro de ventas; el resumen del mes se generará cuando llegue.'); continue
        sg = lambda c: -1 if c['tipo'].startswith('07') else 1; bol = [c for c in V if c['tipo'].startswith('03')]
        top = collections.defaultdict(float)
        for c in V:
            if not c['tipo'].startswith('03'): top[c['razon'][:40]] += sg(c) * c['base']
        r = {'id': f'{emp}-{ym}', 'emp': emp, 'ym': ym, 'docs': len(V), 'bol': len(bol),
             'ventas': round(sum(sg(c) * c['base'] for c in V), 2) if V else None, 'igvV': round(sum(sg(c) * c['igv'] for c in V), 2) if V else None,
             'compras': round(sum(sg(c) * c['base'] for c in C), 2) if C else None, 'igvC': round(sum(sg(c) * c['igv'] for c in C), 2) if C else None,
             'anonV': round(sum(c['base'] for c in bol), 2), 'near': sum(1 for c in bol if 650 <= c['total'] < 700),
             'nearM': round(sum(c['total'] for c in bol if 650 <= c['total'] < 700), 2), 'over': sum(1 for c in bol if c['total'] >= 700 and not c['ruc']),
             'intra': round(sum(sg(c) * c['base'] for c in V if c['ruc'] in G), 2),
             'top': [[k, round(v, 2)] for k, v in sorted(top.items(), key=lambda x: -x[1])[:5]], 'pdt': pdts.get((emp, ym))}
        res[r['id']] = r
        # Casilla 102 = descuentos concedidos y devoluciones: el SIRE ya los trae restados (notas de crédito).
        if r['pdt'] and V and min(abs((r['ventas'] or 0) - r['pdt']['v100']), abs((r['ventas'] or 0) - (r['pdt']['v100'] - abs(r['pdt'].get('v102') or 0)))) > 5:
            avisos.append(f'⚠️ {emp} {ym}: ventas del SIRE S/ {r["ventas"]:,.2f} ≠ casilla 100 del PDT S/ {r["pdt"]["v100"]:,.0f} (menos casilla 102: S/ {r["pdt"]["v100"] - abs(r["pdt"].get("v102") or 0):,.0f}).')
    mul, fis, av = buzon.consolidar(sunat, {r: v['emp'] for r, v in EMP.items()})
    avisos += av
    reg = {}
    if mul: reg['multas'] = mul
    if fis: reg['fisca'] = fis
    if comps: reg['comp'] = list(comps.values())
    if movs: reg['movs'] = movs
    if res: reg['resumen'] = list(res.values())
    total = sum(len(v) for v in reg.values())
    json.dump({'formato': 'core-migracion-1', 'grupo': cfg['grupo'], 'creado': datetime.date.today().isoformat(), 'origen': 'Drive · ingesta automática', 'registros': reg},
              open(o.salida, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    rep = [f'# Actualización CORE · {cfg["grupo"]} · {datetime.date.today():%d/%m/%Y}', '', f'**{total} registros** listos para importar.', '', '## Procesado']
    rep += [f'- {h}' for h in hechos] or ['- Nada nuevo.']
    for r in sorted(res.values(), key=lambda x: x['id']):
        rep.append(f"- Resumen {r['id']}: ventas {r['ventas'] if r['ventas'] is not None else '—'} · compras {r['compras'] if r['compras'] is not None else '—'} · boletas {r['bol']}{' · con PDT' if r['pdt'] else ''}")
    rep += ['', '## Revisar'] + ([f'- {x}' for x in avisos] or ['- Sin observaciones.'])
    open(o.reporte, 'w', encoding='utf-8').write('\n'.join(rep) + '\n'); print('\n'.join(rep))

if __name__ == '__main__': main()
