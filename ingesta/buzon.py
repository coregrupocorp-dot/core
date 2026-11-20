"""Documentos del Buzón SOL que contabilidad sube al Drive (PDF): resoluciones de multa, órdenes de pago,
resoluciones de ejecución coactiva, reportes de valores pendientes, esquelas, cartas, resoluciones coactivas
y constancias de pago de valores (Formulario 1662).

leer(ruta) -> dict con 'clase' y los datos del documento, o None si no es un documento de SUNAT reconocido.
consolidar(docs, empresas) -> (multas, fisca, avisos): registros listos para importar en CORE.
La empresa se toma del RUC escrito en el documento (no de la carpeta): un papel mal archivado no se cruza de empresa.
"""
import datetime, os, re, subprocess

MESES = {m: i + 1 for i, m in enumerate(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                                         'setiembre', 'octubre', 'noviembre', 'diciembre'])}
MESES['septiembre'] = 9

def texto(ruta): return subprocess.run(['pdftotext', '-layout', ruta, '-'], capture_output=True, text=True).stdout

def _num(s): return re.sub(r'\D', '', s or '')
def _fmt(n):  # 0630020216533 -> 063-002-0216533
    return f'{n[:3]}-{n[3:6]}-{n[6:]}' if len(n) == 13 else n
def _monto(s):
    try: return round(float(s.replace(',', '').rstrip('.')), 2)
    except Exception: return None
def _fecha(t):
    """Primera fecha del encabezado: 'TRUJILLO, 17/07/2026' o 'Trujillo, 22 de octubre de 2026'."""
    cab = t[:2500]
    m = re.search(r'(?:TRUJILLO|Trujillo|Lima|LIMA)[^\n]{0,15}?,?\s*(\d{1,2})\s+de\s+([A-Za-zé]+)\s+del?\s+(\d{4})', cab)
    if m and m.group(2).lower() in MESES: return f'{m.group(3)}-{MESES[m.group(2).lower()]:02d}-{int(m.group(1)):02d}'
    m = re.search(r'(?:TRUJILLO|Trujillo|Lima|LIMA)[^\n]{0,15}?,?\s*(\d\d)/(\d\d)/(\d{4})', cab) or re.search(r'(\d\d)/(\d\d)/(\d{4})', cab)
    return f'{m.group(3)}-{m.group(2)}-{m.group(1)}' if m else ''
def _ruc(t):
    m = re.search(r'R\.?\s*U\.?\s*C\.?[^\d\n]{0,40}((?:10|15|17|20)\d{9})', t) or re.search(r'\b((?:10|15|17|20)\d{9})\b', t)
    return m.group(1) if m else ''

def habiles(desde, n):
    """Suma n días hábiles (lunes a viernes) a la fecha ISO 'desde'. No descuenta feriados: es una fecha de alerta."""
    if not desde: return ''
    d = datetime.date.fromisoformat(desde); k = 0
    while k < n:
        d += datetime.timedelta(days=1)
        if d.weekday() < 5: k += 1
    return d.isoformat()

def _reporte(t):
    """Reporte de Valores Pendientes: una fila por valor, con la etapa (Notificado / Cobranza Coactiva)."""
    f = re.search(r'Fecha de actualizaci[oó]n:\s*(\d\d)/(\d\d)/(\d{4})', t)
    fecha = f'{f.group(3)}-{f.group(2)}-{f.group(1)}' if f else _fecha(t)
    vals, etapa = [], ''
    lineas = t.splitlines()
    for i, l in enumerate(lineas):
        e = re.search(r'Etapa:\s*\d\s*-\s*(.+)', l)
        if e: etapa = e.group(1).strip(); continue
        m = re.match(r'\s*\d+\s+(\d{13})\s+(.*?)\s(\d{6})\s+(.*?)\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*$', l)
        if not m: continue
        ctx = ' '.join(lineas[max(0, i - 3):i + 4]).upper()
        n = m.group(1); clase = {'001': 'OP', '002': 'RM', '003': 'RD'}.get(n[3:6])
        if not clase: clase = 'OP' if 'ORDEN DE PAGO' in ctx else 'RM' if 'MULTA' in ctx else 'RF' if 'FRACCIONAMIENT' in ctx else 'OP'
        especial = 'ESPECIAL' in ctx and clase == 'OP'
        vals.append({'numero': n, 'clase': clase, 'periodo': m.group(3)[:4] + '-' + m.group(3)[4:], 'tributo': re.sub(r'\D', '', m.group(2))[:4],
                     'importe': _monto(m.group(5)), 'interes': _monto(m.group(7)), 'saldo': _monto(m.group(8)),
                     'coactiva': 'COACTIVA' in etapa.upper() or 'COBRANZA' in m.group(4).upper(), 'especial': especial,
                     'perdida': 'PÉRDIDA' in ctx or 'PERDIDA' in ctx})
    return {'clase': 'reporte', 'fecha': fecha, 'valores': vals}

def leer(ruta):
    t = texto(ruta)
    if not t.strip(): return None
    T = t.upper(); ruc = _ruc(t); fecha = _fecha(t)
    real = os.path.realpath(ruta).upper()
    base = {'ruc': ruc, 'fecha': fecha, 'archivo': ruta.rsplit('/', 1)[-1],
            'pagada': 'PAGAD' in real,                       # carpeta o archivo marcado "PAGADA" por contabilidad
            'escrito': bool(re.search(r'SUMILLA|PETITORIO', T[:2000]))}   # escrito del cliente/CORE con anexos de SUNAT
    if 'REPORTE DE VALORES PENDIENTES' in T:
        return {**base, **_reporte(t)}
    m = re.search(r'N[ÚU]MERO DE DOCUMENTO:\s*(\d{13})', T)
    if m and ('FORMULARIO' in T and '1662' in T):
        imp = re.search(r'IMPORTE PAGADO:\s*S/\.?\s*([\d,.]+)', T); fp = re.search(r'FECHA DE PAGO:\s*(\d\d)/(\d\d)/(\d{4})', T)
        return {**base, 'clase': 'pago', 'numero': m.group(1), 'monto': _monto(imp.group(1)) if imp else None,
                'fecha': f'{fp.group(3)}-{fp.group(2)}-{fp.group(1)}' if fp else fecha}
    m = re.search(r'RESOLUCI[ÓO]N DE MULTA\s+NO\.?\s*([\d-]{13,17})', T)
    if m:
        tot = re.search(r'MONTO TOTAL\s*:\s*S/\s*([\d,.]+)', T) or re.search(r'MONTO TOTAL\s*\n\s*S/\s*[\d,.]+\s+S/\s*[\d,.]+\s+S/\s*([\d,.]+)', T)
        pl = re.search(r'PLAZO DE (?:[A-Z]+ )?\(?(\d+)\)? D[ÍI]AS H[ÁA]BILES', T)
        inf = re.search(r'INFRACCI[ÓO]N:\s*(.+?)(?:\.|\n\s*\n|,\s*DURANTE)', T, re.S)
        per = re.search(r'PER[IÍ]ODO(?: TRIBUTARIO)?\s*:\s*(\d{4})\s*-\s*(\d\d)', T)
        trib = re.search(r'TRIBUTO ASOCIADO\s*:\s*(\d{4})\s+([A-Z][A-Z .]{1,30}?)\s*(?:\n|$)', T)
        frm = re.search(r'FORMULARIO\s*:\s*(\d{3,4})\s+([^\n]{3,60})', T)
        return {**base, 'clase': 'RM', 'numero': _num(m.group(1)), 'monto': _monto(tot.group(1)) if tot else None,
                'plazo': int(pl.group(1)) if pl else 20, 'periodo': f'{per.group(1)}-{per.group(2)}' if per else '',
                'causa': ((f"{trib.group(2).strip()} (tributo {trib.group(1)}"
                           + (f", formulario {frm.group(1)} {' '.join(frm.group(2).split()).title()}" if frm else '') + '). ') if trib else '')
                         + (' '.join(inf.group(1).split())[:160].capitalize() if inf else '')}
    m = re.search(r'RESOLUCI[ÓO]N DE EJECUCI[ÓO]N COACTIVA\s+N[°º]?\s*([\d-]{13,17})', T)
    if m:
        tot = re.search(r'TOTAL DEUDA EXIGIBLE:\s*S/\s*([\d,.]+)', T)
        vs = re.findall(r'\n\s*\d+\s+(\d{3}-\d{3}-\d{7})\s+(\d{4})\s+(\S+)\s+(\d{4}-\d\d)', t)
        if base['escrito']:   # la fecha es la de la resolución anexada, no la del escrito
            sub = t[t.upper().find('RESOLUCIÓN DE EJECUCIÓN COACTIVA N°'):] if 'RESOLUCIÓN DE EJECUCIÓN COACTIVA N°' in t.upper() else t
            base['fecha'] = _fecha(sub) or base['fecha']
        return {**base, 'clase': 'DC', 'numero': _num(m.group(1)), 'monto': _monto(tot.group(1)) if tot else None, 'plazo': 7,
                'valores': [_num(v[0]) for v in vs],
                'periodo': ', '.join(v[3] for v in vs), 'causa': 'Inicio de cobranza coactiva por ' + (', '.join(f'{_fmt(_num(v[0]))} ({v[2]} {v[3]})' for v in vs) or 'deuda notificada')}
    m = re.search(r'ORDEN DE PAGO\s+N[°º.]*\s*([\d-]{13,17})', T)
    if m:
        tot = re.search(r'(?:TOTAL|IMPORTE)[^\n]{0,40}S/\s*([\d,.]+)', T)
        return {**base, 'clase': 'OP', 'numero': _num(m.group(1)), 'monto': _monto(tot.group(1)) if tot else None, 'plazo': 7, 'periodo': '', 'causa': 'Orden de pago'}
    m = re.search(r'CIERRE DE ESQUELA N[°º.]*\s*(\d{6,})', T)
    if m:
        return {**base, 'clase': 'esquela', 'numero': m.group(1), 'cierre': True,
                'estado': 'Con observación / multa' if re.search(r'NO PRESENT[ÓO]|NO PROPORCION', T) else 'Cerrado sin observación'}
    m = re.search(r'ESQUELA DE CITACI[ÓO]N\s+N[°º.]*\s*(\d{6,})', T)
    if m:
        inc = re.search(r'(?:SIGUIENTE INCONSISTENCIA|INCONSISTENCIA):\s*(.+?)(?:TRIBUTO:|\n\s*\n)', t, re.S | re.I)
        per = re.search(r'Periodo:\s*([\d-]+)', t)
        return {**base, 'clase': 'esquela', 'numero': m.group(1), 'cierre': False, 'periodo': per.group(1) if per else '',
                'pide': ' '.join(inc.group(1).split())[:220] if inc else 'Esquela de citación'}
    m = re.search(r'CARTA\s+(INDUCTIVA\s+)?N[.°º ]*\s*([\d][\w\-/]*)', T)
    if m and 'SUNAT' in T:
        asu = re.search(r'Asunto\s*:\s*(.+)', t)
        return {**base, 'clase': 'carta', 'numero': m.group(2), 'inductiva': bool(m.group(1)), 'pide': asu.group(1).strip() if asu else 'Carta de SUNAT'}
    m = re.search(r'RESOLUCI[ÓO]N COACTIVA\s+N[°º]?\s*(\d{13})', T)
    if m:
        exp = re.search(r'EXPEDIENTE (?:COACTIVO|N[ÚU]MERO)\s*:\s*(\d{13})', T)
        que = 'Acumulación de expedientes coactivos' if 'ACUM' in T else 'Levantamiento de embargo' if 'LEV' in T and 'EMBARGO' in T else 'Embargo' if 'EMBARGO' in T else 'Resolución coactiva'
        acu = sorted({x for x in re.findall(r'\b(063006\d{7})\b', t) if not exp or x != exp.group(1)}) if 'ACUM' in T else []
        return {**base, 'clase': 'rcoactiva', 'numero': m.group(1), 'pide': que + (f' · expediente {_fmt(exp.group(1))}' if exp else '')
                + (f" · acumula {', '.join(_fmt(x) for x in acu)}" if acu else ''), 'expediente': exp.group(1) if exp else '', 'acumula': acu,
                'cerrado': que == 'Levantamiento de embargo'}
    return None

ETQ = {'RM': 'Resolución de multa', 'OP': 'Orden de pago', 'RD': 'Resolución de determinación', 'DC': 'Cobranza coactiva', 'RF': 'Pérdida de fraccionamiento'}

def consolidar(docs, empresas):
    """docs: lista de dicts de leer(); empresas: {RUC: 'A'}. Devuelve (multas, fisca, avisos)."""
    avisos, multas, fisca, pagos = [], {}, {}, {}
    def emp_de(d):
        e = empresas.get(d.get('ruc', ''))
        if not e: avisos.append(f"⚠️ {d['archivo']}: RUC {d.get('ruc') or 'no encontrado'} no es de este cliente. No se cargó.")
        return e
    for d in docs:
        if d['clase'] == 'pago':
            pagos[d['numero']] = d
    # Último reporte de valores por empresa: es la foto más reciente de la deuda en SUNAT.
    ultimo = {}
    for d in docs:
        if d['clase'] == 'reporte':
            e = emp_de(d)
            if e and d['fecha'] >= ultimo.get(e, {}).get('fecha', ''): ultimo[e] = d
    rec_de = {}   # valor (OP/RM) -> expediente coactivo que lo cobra
    for d in sorted(docs, key=lambda d: d.get('escrito', False)):   # resoluciones y órdenes de pago leídas del documento
        if d['clase'] not in ('RM', 'OP', 'DC'): continue
        e = emp_de(d)
        if not e: continue
        n = d['numero']
        for v in d.get('valores', []): rec_de[v] = n
        if n in multas:   # mismo valor en otro archivo (copia, anexo de un escrito)
            r = multas[n]
            if d.get('escrito'): r['etapa'] = 'Presentado a SUNAT'; r['accion'] = f"Se presentó escrito a SUNAT ({d['archivo']}). " + r['accion']
            if d.get('pagada'): r['pagada'] = True
            continue
        mx = habiles(d['fecha'], d.get('plazo') or 0)
        multas[n] = {'id': 'sunat-' + n, 'emp': e, 'fecha': d['fecha'], 'tipo': d['clase'], 'numero': _fmt(n),
                     'monto': d.get('monto') or 0, 'fechaMax': mx, 'etapa': 'Presentado a SUNAT' if d.get('escrito') else 'Notificada', 'resp': 'CORE',
                     'causa': d.get('causa', ''), 'valores': d.get('valores', []), 'pagada': d.get('pagada', False),
                     'accion': (f"Se presentó escrito a SUNAT ({d['archivo']}). " if d.get('escrito') else '')
                               + ({'RM': f"Reclamar o pagar. Plazo de reclamación: {d.get('plazo')} días hábiles desde la notificación",
                                   'DC': 'Cobranza coactiva: pagar o acordar fraccionamiento en 7 días hábiles para evitar embargo',
                                   'OP': 'Pagar u obtener fraccionamiento'}[d['clase']])
                               + f" (fecha límite estimada desde la fecha del documento; confirmar fecha de depósito en el buzón). Archivo: {d['archivo']}",
                     'origenDato': 'Drive · buzón SUNAT'}
    for e, rep in ultimo.items():   # valores del reporte: monto actualizado y etapa
        en_rec = {}
        for v in rep['valores']:
            n = v['numero']; r = multas.get(n)
            txt = f"Según Reporte de Valores Pendientes al {rep['fecha']}: saldo S/ {v['saldo']:,.2f}" + (' · EN COBRANZA COACTIVA' if v['coactiva'] else '') \
                  + (' · fraccionamiento especial' if v['especial'] else '') + (' · por pérdida de fraccionamiento' if v['perdida'] else '')
            if n in rec_de and rec_de[n] in multas:   # el valor ya está dentro de una cobranza coactiva: se suma ahí, no se duplica
                en_rec.setdefault(rec_de[n], []).append((n, v)); continue
            tipo = v['clase'] if v['clase'] in ('RM', 'OP', 'RD') else 'DC' if v['coactiva'] else 'OP'
            if r:
                r['monto'] = v['saldo']; r['accion'] = txt + '. ' + r['accion']
            else:
                multas[n] = {'id': 'sunat-' + n, 'emp': e, 'fecha': '', 'tipo': tipo, 'numero': _fmt(n), 'monto': v['saldo'], 'fechaMax': '',
                             'etapa': 'Notificada', 'resp': 'CORE', 'causa': f"{ETQ.get(v['clase'], 'Valor')} · tributo {v['tributo']} · periodo {v['periodo']}",
                             'accion': txt + f". Archivo: {rep['archivo']}", 'origenDato': 'Drive · buzón SUNAT'}
            if v['coactiva']: multas[n]['tipo'] = 'DC'
        for rn, vs in en_rec.items():
            r = multas[rn]; r['monto'] = round(sum(v['saldo'] for _, v in vs), 2)
            r['accion'] = f"Según Reporte de Valores Pendientes al {rep['fecha']}: saldo S/ {r['monto']:,.2f} (" + ', '.join(f"{_fmt(n)} S/ {v['saldo']:,.2f}" for n, v in vs) + '). ' + r['accion']
        hay = {v['numero'] for v in rep['valores']}
        for n, r in multas.items():   # valor anterior al reporte que ya no figura en él: probablemente pagado
            if r['emp'] != e or not r['fecha'] or r['fecha'] > rep['fecha'] or n in pagos or r['etapa'] == 'Cerrada': continue
            fuera = (r['tipo'] in ('RM', 'OP') and n not in hay) or (r['tipo'] == 'DC' and r.get('valores') and not set(r['valores']) & hay)
            if fuera:
                r['etapa'] = 'Cerrada' if r.get('pagada') else 'En evaluación'
                r['accion'] = (f"Marcada como PAGADA en el Drive y ya no figura en el Reporte de Valores al {rep['fecha']}. " if r.get('pagada') else
                               f"No figura en el Reporte de Valores al {rep['fecha']}: confirmar si se pagó y subir la constancia. ") + r['accion']
    for d in docs:   # acumulación de expedientes coactivos
        if d['clase'] == 'rcoactiva' and d.get('acumula') and d.get('expediente'):
            for x in d['acumula']:
                if x in multas:
                    multas[x]['accion'] = f"Acumulado al expediente coactivo {_fmt(d['expediente'])} el {d['fecha']} (resolución {_fmt(d['numero'])}). " + multas[x]['accion']
            if d['expediente'] in multas:
                multas[d['expediente']]['accion'] = f"Expediente principal: acumula {', '.join(_fmt(x) for x in d['acumula'])} desde el {d['fecha']}. " + multas[d['expediente']]['accion']
    for n, p in pagos.items():
        if n in multas:
            multas[n]['etapa'] = 'Cerrada'
            multas[n]['accion'] = f"Pagado S/ {p['monto'] or 0:,.2f} el {p['fecha']} (constancia: {p['archivo']})."
    for d in docs:   # esquelas, cartas y resoluciones coactivas → fiscalizaciones y requerimientos
        if d['clase'] not in ('esquela', 'carta', 'rcoactiva'): continue
        e = emp_de(d)
        if not e: continue
        k = 'sunat-' + _num(d['numero']) if d['clase'] != 'carta' else 'sunat-carta-' + re.sub(r'\W', '', d['numero'])
        r = fisca.get(k) or {'id': k, 'emp': e, 'entidad': 'SUNAT', 'numero': d['numero'], 'fecha': d['fecha'], 'plazo': 3, 'periodo': d.get('periodo', ''),
                             'pide': '', 'resp': '', 'estado': 'Recibido', 'nota': '', 'origenDato': 'Drive · buzón SUNAT'}
        if d['clase'] == 'esquela':
            r['tipo'] = 'Esquela de citación'
            if d.get('cierre'): r['estado'] = d['estado']; r['nota'] = (r['nota'] + f" Cierre de esquela del {d['fecha']}: {d['estado']}.").strip()
            else: r['pide'] = d.get('pide', ''); r['fecha'] = d['fecha']
        elif d['clase'] == 'carta':
            r['tipo'] = 'Carta inductiva' if d.get('inductiva') else 'Otro'; r['pide'] = d.get('pide', '')
        else:
            r['tipo'] = 'Otro'; r['pide'] = d.get('pide', ''); r['estado'] = 'Cerrado sin observación' if d.get('cerrado') else 'Recibido'
        r['nota'] = (r['nota'] + f" Archivo: {d['archivo']}.").strip()
        fisca[k] = r
    for r in multas.values(): r.pop('valores', None); r.pop('pagada', None)
    return list(multas.values()), list(fisca.values()), avisos
