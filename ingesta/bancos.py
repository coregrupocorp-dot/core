"""Estados de cuenta en PDF: BCP, BBVA, Interbank y Financiera Confianza."""
import re, subprocess
MES = {'ENE': 1, 'FEB': 2, 'MAR': 3, 'ABR': 4, 'MAY': 5, 'JUN': 6, 'JUL': 7, 'AGO': 8, 'SET': 9, 'SEP': 9, 'OCT': 10, 'NOV': 11, 'DIC': 12}
num = lambda s: float(s.replace(',', ''))
def texto(p): return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True).stdout

def detectar(ruta):
    if not ruta.lower().endswith('.pdf'): return None
    t = texto(ruta); u = t.upper()
    if 'CARGOS / DEBE' in u and 'ABONOS / HABER' in u: return 'BCP', t
    if 'BBVA' in u and 'SALDO ANTERIOR' in u: return 'BBVA', t
    if 'INTERBANK' in u and ('EMPEZASTE' in u or 'SALDO ANTERIOR' in u): return 'Interbank', t
    if 'CONFIANZA' in u and 'SALDO ANTERIOR' in u: return 'Financiera Confianza', t
    return None

def bcp(t):
    m = re.search(r'DEL\s+(\d\d)/(\d\d)/(\d\d)\s+AL\s+(\d\d)/(\d\d)/(\d\d)', t); y = 2000 + int(m.group(6)); mm = int(m.group(5))
    ccol = hcol = None; rows = []; ini = fin = tot = None; L = t.split('\n')
    for i, l in enumerate(L):
        if 'CARGOS / DEBE' in l: ccol = l.index('CARGOS / DEBE') + 13; hcol = l.index('ABONOS / HABER') + 14
        if 'SALDO ANTERIOR' in l and ini is None:
            v = re.findall(r'[\d,]+\.\d\d', l); ini = num(v[-1]) if v else 0.0
        if 'TOTAL MOVIMIENTO' in l:
            v = re.findall(r'[\d,]+\.\d\d', l)
            if len(v) >= 2: tot = (num(v[0]), num(v[1]))
            for k in range(i + 1, min(i + 6, len(L))):
                vv = re.findall(r'[\d,]+\.\d\d', L[k])
                if vv: fin = num(vv[-1]); break
        mo = re.match(r'^\s+(\d\d)([A-Z]{3})\s+(\d\d)([A-Z]{3})\s+(.*)$', l)
        if mo and ccol:
            am = list(re.finditer(r'[\d,]+\.\d\d', l))
            if not am: continue
            a = am[-1]; v = num(a.group())
            if v == 0: continue
            tipo = 'Egreso' if abs(a.end() - ccol) < abs(a.end() - hcol) else 'Ingreso'
            dm = MES[mo.group(2)]; yy = y if dm <= mm else y - 1
            desc = re.sub(r'\s+', ' ', l[mo.start(5):a.start()]).strip().rstrip('*1 ').strip()
            rows.append({'fecha': f'{yy}-{dm:02d}-{int(mo.group(1)):02d}', 'tipo': tipo, 'monto': v, 'concepto': desc})
    sc = sum(r['monto'] for r in rows if r['tipo'] == 'Egreso'); sa = sum(r['monto'] for r in rows if r['tipo'] == 'Ingreso')
    ok = bool(tot) and abs(sc - tot[0]) < .05 and abs(sa - tot[1]) < .05 and ini is not None and fin is not None and abs(ini + sa - sc - fin) < .05
    return rows, ini, fin, ok

def bbva(t, mes_fin):
    rows = []; ini = prev = None; bad = 0
    for l in t.split('\n'):
        if 'SALDO ANTERIOR' in l and ini is None:
            v = re.findall(r'[\d,]+\.\d\d', l); ini = num(v[-1]) if v else 0.0; prev = ini
        mo = re.match(r'^\s+(\d\d)-(\d\d)\s+(\d\d)-(\d\d)\s+(.*)$', l)
        if mo and prev is not None:
            am = list(re.finditer(r'([\d,]+\.\d\d)(-?)', l))
            if len(am) < 2: continue
            sal = num(am[-1].group(1)); amt = am[-2] if len(am) == 2 else am[-3]
            itf = num(am[-2].group(1)) if len(am) >= 3 else 0.0; v = num(amt.group(1)); neg = amt.group(2) == '-'
            desc = re.sub(r'\s+', ' ', l[mo.start(5):amt.start()]).strip()
            yy, mf = mes_fin; m = int(mo.group(2)); fe = f"{yy if m <= mf else yy - 1}-{mo.group(2)}-{mo.group(1)}"
            esperado = round(prev + (-v if neg else v) - itf, 2)
            if abs(esperado - sal) > .02: bad += 1
            rows.append({'fecha': fe, 'tipo': 'Egreso' if neg else 'Ingreso', 'monto': v, 'concepto': desc})
            if itf: rows.append({'fecha': fe, 'tipo': 'Egreso', 'monto': itf, 'concepto': 'IMPUESTO ITF'})
            prev = sal
    return rows, ini, prev, bad == 0 and bool(rows)

def generico(t, patron, anio_ok=None):
    rows = []; ini = fin = None
    for l in t.split('\n'):
        if ini is None and re.search(r'SALDO ANTERIOR|EMPEZASTE', l, re.I):
            v = re.findall(r'-?[\d,]*\.\d\d', l)
            if v: ini = num(v[-1])
        mo = re.match(patron, l)
        if mo:
            d = mo.groupdict(); v = num(d['monto']); y = d['y'] if len(d['y']) == 4 else '20' + d['y']
            rows.append({'fecha': f"{y}-{d['m']}-{d['d']}", 'tipo': 'Ingreso' if v > 0 else 'Egreso', 'monto': abs(v), 'concepto': re.sub(r'\s+', ' ', d['desc']).strip()}); fin = num(d['saldo'])
    ok = ini is not None and fin is not None and abs(ini + sum(r['monto'] * (1 if r['tipo'] == 'Ingreso' else -1) for r in rows) - fin) < .05
    return rows, ini, fin, ok

def leer(banco, t, mes_fin):
    if banco == 'BCP': return bcp(t)
    if banco == 'BBVA': return bbva(t, mes_fin)
    if banco == 'Interbank':
        rows, ini, fin, ok = generico(t, r'^\s*(?P<d>\d\d)/(?P<m>\d\d)/(?P<y>\d{4})\s+(?P<desc>.*?)\s+(?P<monto>[+-][\d,]+\.\d\d)\s+(?P<saldo>[-\d,]+\.\d\d)\s*$')
    else:
        rows, ini, fin, ok = generico(t, r'^\s*(?P<d>\d\d)/(?P<m>\d\d)/(?P<y>\d\d)\s+\d\d/\d\d/\d\d\s+\d+\s+(?P<desc>.*?)\s{2,}\S+\s+(?P<monto>-?[\d,]+\.\d\d)\s+(?P<saldo>-?[\d,]+\.\d\d)\s*$')
    return rows, ini, fin, ok
