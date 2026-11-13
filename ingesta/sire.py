"""Registros SIRE de compras y ventas (txt con '|' o Excel exportado de SUNAT)."""
import datetime, warnings
warnings.filterwarnings('ignore')

def _limpia(s):
    s = str(s or '')
    try: s = s.encode('latin-1').decode('utf-8')   # corrige "RazÃ³n" -> "Razón"
    except Exception: pass
    return ' '.join(s.split()).lower()

def filas(ruta):
    if ruta.lower().endswith('.txt'):
        L = [l.rstrip('\r\n').split('|') for l in open(ruta, encoding='utf-8-sig', errors='replace')]
        h = L[0]; return h, [dict(zip(h, r)) for r in L[1:] if len(r) > 5]
    import openpyxl
    ws = openpyxl.load_workbook(ruta, data_only=True, read_only=True).worksheets[0]
    it = list(ws.iter_rows(values_only=True))
    hi = next(i for i, r in enumerate(it[:8]) if r and any(_limpia(x) in ('ruc', 'periodo') for x in r if x))
    h = [str(x) if x is not None else '' for x in it[hi]]
    return h, [dict(zip(h, r)) for r in it[hi + 1:] if r and r[0]]

def _g(r, *ks):
    idx = {_limpia(k): k for k in r}
    for k in ks:
        kk = idx.get(_limpia(k))
        if kk is not None: return r[kk]
    return None

def _n(x):
    try: return float(str(x).replace(',', '')) if x not in (None, '') else 0.0
    except Exception: return 0.0

def _f(x):
    if isinstance(x, datetime.datetime): return x.strftime('%Y-%m-%d')
    s = str(x or '')
    if '/' in s: d, m, y = s.split('/')[:3]; return f'{y[:4]}-{m.zfill(2)}-{d.zfill(2)}'
    return s[:10]

def _i(x):
    try: return str(int(float(x)))
    except Exception: return str(x or '').strip()

def detectar(ruta):
    """Devuelve (lado 'V'|'C', ruc_del_archivo, periodo 'YYYY-MM') o None si no es SIRE."""
    try: h, rs = filas(ruta)
    except Exception: return None
    hs = {_limpia(x) for x in h}
    if 'car sunat' not in hs and 'periodo' not in hs: return None
    lado = 'C' if any(x.startswith('bi gravado dg') for x in hs) else 'V' if 'bi gravada' in hs else None
    if not lado or not rs: return None
    ruc = _i(_g(rs[0], 'RUC')); per = _i(_g(rs[0], 'Periodo'))
    return lado, ruc, (per[:4] + '-' + per[4:6]) if len(per) >= 6 else ''

TIPOS = {'01': '01 Factura', '03': '03 Boleta', '07': '07 Nota de crédito', '08': '08 Nota de débito',
         '02': '02 Recibo por honorarios', '12': '12 Ticket', '14': '14 Servicio público'}

def comprobantes(ruta, emp, prefijo):
    lado, _, _ = detectar(ruta)
    _, rs = filas(ruta); out = {}
    for r in rs:
        tipo = _i(_g(r, 'Tipo CP/Doc.')).zfill(2); serie = str(_g(r, 'Serie del CDP') or '').strip()
        num = _i(_g(r, 'Nro CP o Doc. Nro Inicial (Rango)')); ter = _i(_g(r, 'Nro Doc Identidad'))
        raz = str(_g(r, 'Apellidos Nombres/ Razón Social', 'Apellidos Nombres/ Razón  Social') or '').strip()
        if lado == 'V':
            base = _n(_g(r, 'BI Gravada')) + _n(_g(r, 'Dscto BI')); igv = _n(_g(r, 'IGV / IPM')) + _n(_g(r, 'Dscto IGV / IPM'))
            ng = _n(_g(r, 'Mto Exonerado')) + _n(_g(r, 'Mto Inafecto'))
        else:
            base = sum(_n(_g(r, k)) for k in ('BI Gravado DG', 'BI Gravado DGNG', 'BI Gravado DNG'))
            igv = sum(_n(_g(r, k)) for k in ('IGV / IPM DG', 'IGV / IPM DGNG', 'IGV / IPM DNG')); ng = _n(_g(r, 'Valor Adq. NG'))
        tot = _n(_g(r, 'Total CP'))
        if tipo == '07': base, igv, ng, tot = abs(base), abs(igv), abs(ng), abs(tot)
        fe = _f(_g(r, 'Fecha de emisión')); vc = _f(_g(r, 'Fecha Vcto/Pago')) or fe
        key = f"{lado}-{tipo}-{serie}-{num}-{ter if lado == 'C' else ''}"
        out[key] = {'id': prefijo + key, 'emp': emp, 'lado': lado, 'tipo': TIPOS.get(tipo, tipo + ' Otro'), 'fecha': fe, 'serie': serie,
                    'num': num, 'ruc': ter if ter not in ('0', '') else '', 'razon': raz or ('Cliente sin identificar' if lado == 'V' else 'Proveedor'),
                    'base': round(base, 2), 'igv': round(igv, 2), 'noGrav': round(ng, 2), 'total': round(tot, 2), 'venc': vc,
                    'pagado': round(tot, 2), 'cobroSupuesto': True, 'medioPago': '', 'moneda': str(_g(r, 'Moneda') or 'PEN'),
                    'origenDato': 'SIRE', 'adj': [], 'cc': 'Ventas' if lado == 'V' else ''}
    return list(out.values())
