// CORE · Función "usuarios": crea o invita usuarios desde la plataforma.
// Corre en el servidor de Supabase: la llave secreta nunca llega al navegador.
// Solo responde si quien la llama es Administrador CORE.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const llave = (nuevo: string, viejo: string) => {
  try { const k = JSON.parse(Deno.env.get(nuevo) || '{}').default; if (k) return k as string; } catch (_) { /* usa la clásica */ }
  return Deno.env.get(viejo)!;
};
const ROLES = ['equipo_core', 'gerente_cliente', 'colaborador_cliente'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const auth = req.headers.get('Authorization') || '';
    const yo = createClient(url, llave('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u } = await yo.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!u || !u.user) return json({ error: 'Tu sesión no es válida. Vuelve a ingresar.' }, 401);
    const { data: esAdmin } = await yo.rpc('es_admin');
    if (esAdmin !== true) return json({ error: 'Solo el Administrador CORE puede crear usuarios.' }, 403);

    const b = await req.json();
    const email = String(b.email || '').trim().toLowerCase();
    const nombre = String(b.nombre || '').trim().slice(0, 120);
    const rol = String(b.rol || '');
    const grupo = b.grupo ? String(b.grupo) : '';
    const empresas = Array.isArray(b.empresas) && b.empresas.length ? b.empresas.map(String) : null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'El correo no es válido.' }, 400);
    if (!ROLES.includes(rol)) return json({ error: 'Rol no permitido. (Los administradores CORE se crean solo desde Supabase.)' }, 400);

    const adm = createClient(url, llave('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
    let id = '';
    if (b.modo === 'clave') {
      const clave = String(b.clave || '');
      if (clave.length < 8) return json({ error: 'La contraseña temporal debe tener al menos 8 caracteres.' }, 400);
      const { data, error } = await adm.auth.admin.createUser({ email, password: clave, email_confirm: true, user_metadata: { nombre } });
      if (error) return json({ error: /already|registered|exists/i.test(error.message) ? 'Ese correo ya tiene usuario.' : error.message }, 400);
      id = data.user!.id;
    } else {
      const { data, error } = await adm.auth.admin.inviteUserByEmail(email, { data: { nombre }, redirectTo: String(b.redirectTo || '') || undefined });
      if (error) return json({ error: /already|registered|exists/i.test(error.message) ? 'Ese correo ya tiene usuario.' : /rate/i.test(error.message) ? 'Supabase limita los correos por hora en el plan gratuito. Intenta más tarde o crea el usuario con contraseña temporal.' : error.message }, 400);
      id = data.user!.id;
    }
    await adm.from('perfiles').upsert({ id, email, nombre, rol, activo: true });
    if (grupo) await adm.from('asignaciones').upsert({ usuario_id: id, grupo_id: grupo, empresas });
    return json({ ok: true, id });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
