"""PDT 621 (detalle de la declaración IGV-Renta mensual en PDF)."""
import re, subprocess

def texto(ruta): return subprocess.run(['pdftotext', '-layout', ruta, '-'], capture_output=True, text=True).stdout

def _cas(t, c):
    m = re.search(r'\s%s[ \t]+(-?\d[\d,]*(?:\.\d+)?)(?=\s|$)' % c, t)
    if not m: return 0.0
    v = float(m.group(1).replace(',', ''))
    # Casilla vacía: pdftotext deja pegado el número de la casilla siguiente (p. ej. "102   103"); eso no es un monto.
    return 0.0 if '.' not in m.group(1) and ',' not in m.group(1) and v in (c + 1, c + 2) else v

def detectar(ruta):
    if not ruta.lower().endswith('.pdf'): return None
    t = texto(ruta)
    if 'IGV RENTA MENSUAL' not in t.upper() and '621' not in t: return None
    per = re.search(r'Per[ií]odo\s+(\d{6})', t); ruc = re.search(r'\b((?:10|15|17|20)\d{9})\b', t)
    if not per or _cas(t, 100) == 0 and _cas(t, 107) == 0 and _cas(t, 301) == 0: return None
    return ruc.group(1) if ruc else '', per.group(1)[:4] + '-' + per.group(1)[4:]

def leer(ruta):
    t = texto(ruta); f = re.search(r'Fecha de(?:\s+[Pp]resentaci[oó]n)?\s*:?\s*(\d\d/\d\d/\d{4})', t)
    c = lambda n: round(_cas(t, n))
    return {'v100': c(100), 'igv101': c(101), 'v102': c(102), 'c107': c(107), 'cf108': c(108), 'f184': -abs(c(145)) if c(184) == 0 and c(145) else c(184),
            'a145': c(145), 'pi188': c(188), 'ra303': c(303), 'rf304': c(304), 'pr324': c(324), 'rr312': c(312), 'fecha': f.group(1) if f else ''}
