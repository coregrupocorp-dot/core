// CORE · Función "usuarios": crea o invita usuarios desde la plataforma y administra usuarios existentes: contraseña (accion "clave"), correo ("correo") y eliminar ("eliminar").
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
    const adm = createClient(url, llave('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

    // Cambiar la contraseña de un usuario que la olvidó: el administrador define la nueva y se la entrega.
    if (b.accion === 'clave') {
      const uid = String(b.usuario_id || ''), clave = String(b.clave || '');
      if (!/^[0-9a-f-]{36}$/i.test(uid)) return json({ error: 'Usuario no válido.' }, 400);
      if (clave.length < 8) return json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
      const { data: actual, error: eU } = await adm.auth.admin.getUserById(uid);
      if (eU || !actual?.user) return json({ error: 'No se encontró ese usuario.' }, 404);
      const { error } = await adm.auth.admin.updateUserById(uid, { password: clave, email_confirm: true });
      if (error) return json({ error: /weak|short|password/i.test(error.message) ? 'Supabase rechazó la contraseña por débil: usa una más larga o genera otra.' : error.message }, 400);
      return json({ ok: true, email: actual.user.email });
    }

    // Cambiar el correo con el que entra un usuario (también se actualiza en su perfil).
    if (b.accion === 'correo') {
      const uid = String(b.usuario_id || ''), nuevo = String(b.email || '').trim().toLowerCase();
      if (!/^[0-9a-f-]{36}$/i.test(uid)) return json({ error: 'Usuario no válido.' }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevo)) return json({ error: 'El correo nuevo no es válido.' }, 400);
      const { data: otro } = await adm.from('perfiles').select('id').ilike('email', nuevo).neq('id', uid).limit(1);
      if (otro?.length) return json({ error: 'Ese correo ya lo usa otro usuario.' }, 400);
      const { error } = await adm.auth.admin.updateUserById(uid, { email: nuevo, email_confirm: true });
      if (error) return json({ error: /already|registered|exists/i.test(error.message) ? 'Ese correo ya lo usa otro usuario.' : error.message }, 400);
      const { error: eP } = await adm.from('perfiles').update({ email: nuevo }).eq('id', uid);
      if (eP) return json({ ok: true, aviso: 'El correo de acceso cambió, pero no se pudo actualizar en la lista: ' + eP.message });
      return json({ ok: true, email: nuevo });
    }

    // Eliminar un usuario: se borra su cuenta y, en cascada, su perfil, clientes y permisos. No se puede deshacer.
    if (b.accion === 'eliminar') {
      const uid = String(b.usuario_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(uid)) return json({ error: 'Usuario no válido.' }, 400);
      if (uid === u.user.id) return json({ error: 'No puedes eliminar tu propio usuario.' }, 400);
      const { data: pf } = await adm.from('perfiles').select('rol').eq('id', uid).maybeSingle();
      if (pf?.rol === 'admin_core') return json({ error: 'Los administradores CORE solo se eliminan desde Supabase.' }, 400);
      const { error } = await adm.auth.admin.deleteUser(uid);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    const email = String(b.email || '').trim().toLowerCase();
    const nombre = String(b.nombre || '').trim().slice(0, 120);
    const rol = String(b.rol || '');
    const grupo = b.grupo ? String(b.grupo) : '';
    const empresas = Array.isArray(b.empresas) && b.empresas.length ? b.empresas.map(String) : null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'El correo no es válido.' }, 400);
    if (!ROLES.includes(rol)) return json({ error: 'Rol no permitido. (Los administradores CORE se crean solo desde Supabase.)' }, 400);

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
    // El perfil ya existe: lo crea el disparador "nuevo_usuario" con rol "pendiente". Aquí se le pone rol y cliente.
    // Se escribe con la sesión del administrador que llama (las reglas de la base se lo permiten) y, si eso
    // no alcanza, con la llave secreta. Nunca se responde "ok" a secas si algo no quedó guardado.
    const fallos: string[] = [];
    const perfil = { nombre, rol, activo: true };
    const { data: pf, error: ePf } = await yo.from('perfiles').update(perfil).eq('id', id).select('id');
    if (ePf || !pf?.length) {
      const r = await adm.from('perfiles').upsert({ id, email, ...perfil }).select('id');
      if (r.error || !r.data?.length) fallos.push(`el rol (${r.error?.message || ePf?.message || 'no se encontró el perfil'})`);
    }
    if (grupo) {
      const asg = { usuario_id: id, grupo_id: grupo, empresas };
      const { error: eAs } = await yo.from('asignaciones').upsert(asg);
      if (eAs) {
        const r = await adm.from('asignaciones').upsert(asg);
        if (r.error) fallos.push(`el cliente y sus empresas (${r.error.message})`);
      }
    }
    if (fallos.length) return json({ ok: true, id, aviso: `El usuario ${email} se creó, pero no se pudo guardar ${fallos.join(' ni ')}. Complétalo en la tabla de usuarios y pulsa "Guardar cambios".` });
    return json({ ok: true, id });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
