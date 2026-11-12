"""Genera app/index.html a partir del prototipo de Core (erp.html):
- quita los datos de clientes incrustados (BASE),
- inserta la conexión con Supabase antes del script principal.
Uso: python3 tools/construir.py RUTA/erp.html
"""
import json, re, sys, pathlib
src = pathlib.Path(sys.argv[1]).read_text()
i = src.index('const BASE=') + len('const BASE=')
o, end = json.JSONDecoder().raw_decode(src[i:])
for f in o['fases']: f.update(av=0, gate='Pendiente', ini='', fin='')
for a in o['acts']: a.update(est='Pendiente', av=0, nota='', resp='', fin='')
for d in o['docs']: d.update(est='Por enviar', fecha=None)
for k in o['kpis']: k.update(vals={}, est='gris', meta='')
o['sol'] = []; o['fugas'] = []; o['snap'] = ''
s = src[:i] + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + src[i + end:]
# Sin modo simulación en producción: se quita el botón y su evento
s = s.replace('<button class="btn" id="simBtn" aria-pressed="false" title="Ver el sistema con datos ficticios completos">Simulación</button>', '')
s = s.replace("$('#simBtn').onclick=", "($('#simBtn')||{}).onclick=")
assert 'id="simBtn"' not in s, 'No se pudo quitar el botón de simulación'
TAGS = ('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js"></script>\n'
        '<script src="supa.js"></script>\n')
k = s.rindex('<script>')
s = s[:k] + TAGS + s[k:]
prohibido = re.findall(r'Graos|Cerro Hay|Jeni|Melissa|Pollitos|10466735600|10718655744|20605422609|82fbece2', s)
assert not prohibido, f'Quedan datos de clientes: {set(prohibido)}'
pathlib.Path('app/index.html').write_text(s)
print('app/index.html generado,', len(s), 'bytes')
