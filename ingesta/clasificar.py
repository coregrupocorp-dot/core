"""Clasificación inicial de movimientos bancarios. Reglas generales + patrones del cliente (config)."""
import re

def clasificar(m, cfg):
    u = m['concepto'].upper()
    # Pago a proveedor con el RUC de otra empresa del grupo en el concepto (ej. TECN00 + RUC de 11 dígitos): pagado por cuenta de esa empresa
    mo = re.match(cfg.get('pago_con_ruc', r'^[A-Z]{4}0*(\d{11})'), u)
    if mo and m['tipo'] == 'Egreso':
        otra = cfg['empresas'].get(mo.group(1))
        if otra and otra['emp'] != m['emp']:
            m.update(clasif='Pagos por cuenta de empresas del grupo', cuentaC='17911', grupo=otra['emp']); return m
    for p in cfg.get('grupo_patrones', []):          # pagos o cobros por cuenta de empresas del grupo
        if re.search(p['patron'], u):
            m.update(clasif='Pagos por cuenta de empresas del grupo' if m['tipo'] == 'Egreso' else 'Cobros a clientes', cuentaC='17911' if m['tipo'] == 'Egreso' else '47911', grupo=p.get('empresa', ''))
            return m
    if m['tipo'] == 'Egreso':
        if re.search(r'PRESTAMO|CUOTA|AMORT|^MIBA|PAGO VISA|PAG\.T\.PROP\.VISA|DEUDA CREDITO', u): m.update(clasif='Cuotas de préstamos', cuentaC='45111')
        elif u.startswith('SUNA') or 'SUNAT' in u or 'DETRACC' in u: m.update(clasif='Tributos (SUNAT, EsSalud, AFP)', cuentaC='40111')
        elif 'ITF' in u: m.update(clasif='Tributos (SUNAT, EsSalud, AFP)', cuentaC='64121')
        elif 'AFP' in u or 'ESSALUD' in u: m.update(clasif='Tributos (SUNAT, EsSalud, AFP)', cuentaC='40711')
        elif any(re.search(p, u) for p in cfg.get('proveedores_patrones', [])): m.update(clasif='Pagos a proveedores', cuentaC='42121')
        elif 'RET. VENTANILLA' in u or u.startswith('RETIRO'): m.update(clasif='Otros gastos', retiro=True)
        else: m.update(clasif='Otros gastos')
    else:
        if 'ABONO PRESTAMO' in u or 'DESEMBOLSO' in u: m.update(clasif='Préstamos recibidos', cuentaC='45111')
        elif 'INTERES' in u: m.update(clasif='Otros ingresos', cuentaC='77211')
        else: m.update(clasif='Cobros a clientes', cuentaC='12121')
    return m

PISTA = re.compile(r'PROP|TRANSF\.BCO|DEPOS\. EN CTA|BBVA|BCP|PAG\.T\.PROP', re.I)
def internas(movs):
    """Empareja transferencias entre cuentas propias de la misma empresa (mismo monto, 0 a 2 días, con pista en el concepto)."""
    import datetime as dt
    D = dt.date.fromisoformat; usados = set()
    for e in sorted([m for m in movs if m['tipo'] == 'Egreso' and m['monto'] >= 50], key=lambda x: x['fecha']):
        for i in movs:
            if (i['tipo'] == 'Ingreso' and i['cuenta'] != e['cuenta'] and i['emp'] == e['emp'] and id(i) not in usados and abs(i['monto'] - e['monto']) < .005
                    and 0 <= (D(i['fecha']) - D(e['fecha'])).days <= 2 and (PISTA.search(e['concepto']) or PISTA.search(i['concepto']))):
                for x in (e, i): x.update(clasif='Transferencias entre cuentas propias', interna=True, cuentaC='10311')
                usados.add(id(i)); break
