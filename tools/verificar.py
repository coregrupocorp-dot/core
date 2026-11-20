"""Control antes de publicar: el código no debe contener datos de clientes ni secretos.
- Ningún RUC válido (11 dígitos con dígito verificador correcto) en app/, ingesta/ ni supabase/.
- Ninguna llave secreta (sb_secret_, service_role, tokens JWT).
Uso: python3 tools/verificar.py   (sale con error si encuentra algo)"""
import pathlib, re, sys
def ruc_ok(r):
    f = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; s = sum(int(r[i]) * f[i] for i in range(10)); return (11 - s % 11) % 10 == int(r[10])
malo = []
for p in [x for d in ('app', 'ingesta', 'supabase', 'tools') for x in pathlib.Path(d).rglob('*') if x.is_file() and x.suffix in ('.html', '.js', '.py', '.ts', '.sql', '.json')]:
    t = p.read_text(errors='ignore')
    for r in set(re.findall(r'\b(?:10|15|17|20)\d{9}\b', t)):
        if ruc_ok(r): malo.append(f'{p}: RUC {r[:4]}…')
    for pat in (r'sb_secret_[A-Za-z0-9_-]{10,}', r'service_role["\']?\s*[:=]\s*["\']ey', r'eyJhbGciOi[A-Za-z0-9_-]{20,}'):
        if re.search(pat, t): malo.append(f'{p}: posible secreto ({pat[:12]}…)')
# La metodología CORE (plan de ruta) vive en Supabase, nunca en el código público.
idx = pathlib.Path('app/index.html').read_text(errors='ignore')
if re.search(r'"(acts|docs|fases|kpis)"\s*:\s*\[\s*\{', idx): malo.append('app/index.html: la metodología CORE está escrita en la página (debe venir de Supabase)')
if malo:
    print('No se publica. Revisar:'); print('\n'.join(malo)); sys.exit(1)
print('Sin datos de clientes ni secretos en el código.')
