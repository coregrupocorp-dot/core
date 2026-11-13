// CORE · Función "sire": conexión con el SIRE de SUNAT (registros de ventas y compras).
// Las credenciales viven SOLO en los secretos de Supabase (Edge Functions → Secrets), una tanda por RUC:
//   SIRE_<RUC>_ID, SIRE_<RUC>_SECRET, SIRE_<RUC>_USUARIO, SIRE_<RUC>_CLAVE
// Nunca devuelve el token ni las credenciales. Solo responde al Administrador CORE.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const llave = (n: string, v: string) => { try { const k = JSON.parse(Deno.env.get(n) || '{}').default; if (k) return k as string; } catch (_) { /* clásica */ } return Deno.env.get(v)!; };
const HOSTS = ['https://api-sire.sunat.gob.pe', 'https://apisire.sunat.gob.pe'];
const LIBRO: Record<string, { cod: string; exp: (p: string) => string; per: string }> = {
  ventas: { cod: '140000', per: '/v1/contribuyente/migeigv/libros/rvierce/padron/web/omisos/140000/periodos',
    exp: (p) => `/v1/contribuyente/migeigv/libros/rvie/propuesta/web/propuesta/${p}/exportapropuesta?codTipoArchivo=0` },
  compras: { cod: '080000', per: '/v1/contribuyente/migeigv/libros/rvierce/padron/web/omisos/080000/periodos',
    exp: (p) => `/v1/contribuyente/migeigv/libros/rce/propuesta/web/propuesta/${p}/exportacioncomprobantepropuesta?codTipoArchivo=0&codOrigenEnvio=2` },
};

async function token(ruc: string) {
  const g = (k: string) => Deno.env.get(`SIRE_${ruc}_${k}`) || '';
  const id = g('ID'), sec = g('SECRET'), usr = g('USUARIO'), cla = g('CLAVE');
  const faltan = [['ID', id], ['SECRET', sec], ['USUARIO', usr], ['CLAVE', cla]].filter(([, v]) => !v).map(([k]) => `SIRE_${ruc}_${k}`);
  if (faltan.length) throw new Error('Faltan secretos en Supabase: ' + faltan.join(', '));
  const body = new URLSearchParams({ grant_type: 'password', scope: 'https://api-sire.sunat.gob.pe', client_id: id, client_secret: sec, username: `${ruc}${usr.toUpperCase()}`, password: cla });
  const r = await fetch(`https://api-seguridad.sunat.gob.pe/v1/clientessol/${id}/oauth2/token/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const t = await r.text(); let j: Record<string, unknown> = {}; try { j = JSON.parse(t); } catch (_) { /* texto */ }
  if (!r.ok || !j.access_token) throw new Error(`SUNAT rechazó las credenciales (HTTP ${r.status}): ${String(j.error_description || j.error || t).slice(0, 200)}`);
  return j.access_token as string;
}
async function sire(tk: string, ruta: string, binario = false) {
  let ult = '';
  for (const h of HOSTS) {
    try {
      const r = await fetch(h + ruta, { headers: { Authorization: `Bearer ${tk}`, Accept: binario ? '*/*' : 'application/json', 'Content-Type': 'application/json' } });
      if (r.status === 404 && h !== HOSTS[HOSTS.length - 1]) { ult = `HTTP 404 en ${h}`; continue; }
      if (!r.ok) throw new Error(`SIRE respondió HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
      return binario ? new Uint8Array(await r.arrayBuffer()) : await r.json();
    } catch (e) { ult = String((e as Error).message || e); if (h === HOSTS[HOSTS.length - 1]) throw new Error(ult); }
  }
  throw new Error(ult);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!, auth = req.headers.get('Authorization') || '';
    const yo = createClient(url, llave('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: esAdmin } = await yo.rpc('es_admin');
    if (esAdmin !== true) return json({ error: 'Solo el Administrador CORE puede usar la conexión con SUNAT.' }, 403);
    const b = await req.json(); const ruc = String(b.ruc || ''); const libro = LIBRO[String(b.libro || 'ventas')];
    if (!/^\d{11}$/.test(ruc)) return json({ error: 'RUC no válido.' }, 400);
    if (!libro) return json({ error: 'Libro no válido (ventas o compras).' }, 400);
    const tk = await token(ruc);
    if (b.accion === 'probar') {
      const p = await sire(tk, libro.per);
      const lista = (Array.isArray(p) ? p : []).flatMap((e: { lisPeriodos?: { perTributario: string; desEstado: string }[] }) => e.lisPeriodos || []).map((x) => ({ periodo: x.perTributario, estado: x.desEstado })).sort((a, b2) => b2.periodo.localeCompare(a.periodo)).slice(0, 12);
      return json({ ok: true, periodos: lista });
    }
    const per = String(b.periodo || ''); if (!/^\d{6}$/.test(per)) return json({ error: 'Periodo no válido (AAAAMM).' }, 400);
    if (b.accion === 'exportar') { const r = await sire(tk, libro.exp(per)); return json({ ok: true, ticket: r.numTicket || r.numticket || null, respuesta: r.numTicket ? undefined : r }); }
    if (b.accion === 'estado') {
      const r = await sire(tk, `/v1/contribuyente/migeigv/libros/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets?perIni=${per}&perFin=${per}&page=1&perPage=20&numTicket=${encodeURIComponent(String(b.ticket || ''))}`);
      const reg = (r.registros || [])[0] || {}; const arch = (reg.archivoReporte || [])[0] || null;
      return json({ ok: true, estado: reg.desEstadoProceso || reg.codEstadoProceso || 'sin datos', listo: !!arch, archivo: arch ? { nombre: arch.nomArchivoReporte, tipo: arch.codTipoAchivoReporte ?? arch.codTipoArchivoReporte ?? null } : null });
    }
    if (b.accion === 'descargar') {
      const bytes = await sire(tk, `/v1/contribuyente/migeigv/libros/rvierce/gestionprocesosmasivos/web/masivo/archivoreporte?nomArchivoReporte=${encodeURIComponent(String(b.nombre))}&codTipoArchivoReporte=${encodeURIComponent(String(b.tipo ?? 'null'))}&codLibro=${libro.cod}`, true) as Uint8Array;
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return json({ ok: true, nombre: String(b.nombre), base64: btoa(s) });
    }
    return json({ error: 'Acción no válida.' }, 400);
  } catch (e) { return json({ error: String((e as Error)?.message || e) }, 502); }
});
