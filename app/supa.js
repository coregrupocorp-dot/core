/* =====================================================================
   CORE · Conexión con Supabase
   Reemplaza el entorno de Claude (window.claude.use) por Supabase:
   inicio de sesión, roles, grupos (clientes), base de datos, archivos y descargas.
   La clave publicable es pública por diseño; la seguridad la da RLS en la base.
   ===================================================================== */
(function () {
  const SUPA_URL = 'https://goqbksyqxotvwvozweyi.supabase.co';
  const SUPA_KEY = 'sb_publishable_tFekJ6gYzGvDp1qDs6IH7Q_c9WJlJIR';
  const sb = window.supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
  window.CORE_SB = sb;

  const ROLES = { admin_core: 'Administrador CORE', equipo_core: 'Equipo CORE', gerente_cliente: 'Gerente', colaborador_cliente: 'Colaborador', pendiente: 'Sin acceso' };
  const AREAS = { finanzas: 'Contabilidad y Finanzas', legal: 'Legal', operaciones: 'Operaciones' };
  // Módulos visibles por rol (null = todos)
  const VISTAS = {
    colaborador_cliente: ['inicio', 'sol', 'documentos', 'ruta', 'calendario'],
    gerente_cliente: ['inicio', 'indicadores', 'calendario', 'ruta', 'sol', 'academia', 'ventas', 'compras', 'tesoreria', 'flujo', 'prestamos', 'tributos', 'sunat', 'costos', 'activos', 'planilla', 'legal', 'documentos', 'reportes']
  };
  const VISTA_AREA = { // equipo_core sin "todas las áreas": módulos por área (los generales siempre)
    general: ['inicio', 'indicadores', 'calendario', 'ruta', 'sol', 'academia', 'documentos', 'reportes'],
    finanzas: ['ventas', 'compras', 'tesoreria', 'flujo', 'prestamos', 'tributos', 'contabilidad', 'activos', 'planilla', 'maestros'],
    legal: ['sunat', 'legal', 'tributos', 'planilla'],
    operaciones: ['inventario', 'costos', 'flota', 'activos']
  };

  const S = { user: null, perfil: null, grupo: null, grupos: [] };
  window.CORE_SESION = S;
  let listo; const LISTO = new Promise(r => (listo = r));

  /* ---------- Estilos de las pantallas de acceso ---------- */
  const css = document.createElement('style');
  css.textContent = `
  #acc{position:fixed;inset:0;z-index:9999;background:#0b1020;display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit}
  #acc .bx{background:#fff;color:#0f172a;border-radius:16px;max-width:400px;width:100%;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
  #acc h1{font-size:22px;letter-spacing:6px;margin:0 0 4px}#acc p{color:#475569;font-size:14px;margin:6px 0 16px;line-height:1.45}
  #acc label{display:block;font-size:12px;color:#475569;margin:12px 0 4px}#acc input,#acc select{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px}
  #acc button{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:#1d4ed8;color:#fff;font-size:15px;cursor:pointer}
  #acc button.sec{background:#e2e8f0;color:#0f172a;margin-top:8px}#acc .err{color:#b91c1c;font-size:13px;min-height:18px;margin-top:8px}
  #acc .lk{background:none;color:#1d4ed8;width:auto;padding:0;margin-top:12px;font-size:13px}
  #ses{position:fixed;right:12px;bottom:12px;z-index:900;background:#0f172a;color:#e2e8f0;border-radius:999px;padding:6px 8px 6px 14px;font-size:12px;display:flex;gap:8px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:calc(100vw - 24px)}
  #ses b{color:#fff;font-weight:600}#ses button{background:#1e293b;color:#e2e8f0;border:0;border-radius:999px;padding:5px 10px;font-size:12px;cursor:pointer}
  #usr{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.55);display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto}
  #usr .bx{background:#fff;color:#0f172a;border-radius:14px;max-width:980px;width:100%;padding:20px}
  #usr table{width:100%;border-collapse:collapse;font-size:13px}#usr th,#usr td{padding:8px 6px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}
  #usr select{padding:4px}#usr .chk{display:flex;flex-wrap:wrap;gap:6px 10px}#usr .chk label{white-space:nowrap}
  #usr .hd{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}#usr h2{margin:0;font-size:18px}
  #usr button{padding:7px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;cursor:pointer}#usr button.pri{background:#1d4ed8;color:#fff;border-color:#1d4ed8}
  #usr .note{color:#64748b;font-size:12px}`;
  document.head.appendChild(css);

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function pantalla(html) { let el = document.getElementById('acc'); if (!el) { el = document.createElement('div'); el.id = 'acc'; document.body.appendChild(el); } el.innerHTML = `<div class="bx">${html}</div>`; return el; }
  function cerrarPantalla() { const el = document.getElementById('acc'); if (el) el.remove(); }

  /* ---------- Inicio de sesión ---------- */
  function login(msg) {
    const el = pantalla(`<h1>CORE</h1><p>Ingresa con el correo que te registró CORE.</p>
      <label for="a_em">Correo</label><input id="a_em" type="email" autocomplete="email">
      <label for="a_pw">Contraseña</label><input id="a_pw" type="password" autocomplete="current-password">
      <button id="a_go">Ingresar</button>
      <button class="lk" id="a_lnk">Prefiero recibir un enlace en mi correo</button>
      <div class="err" id="a_err">${esc(msg || '')}</div>`);
    const err = t => (el.querySelector('#a_err').textContent = t);
    el.querySelector('#a_go').onclick = async () => {
      const email = el.querySelector('#a_em').value.trim(), password = el.querySelector('#a_pw').value;
      if (!email || !password) return err('Escribe tu correo y contraseña.');
      err('Ingresando…');
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        const m = (error.message || '') + ' ' + (error.code || '');
        if (/not confirmed/i.test(m)) err('Tu correo no está confirmado. En Supabase → Authentication → Users, abre tu usuario y confírmalo (o créalo de nuevo con "Auto Confirm User").');
        else if (/invalid login credentials|invalid_credentials/i.test(m)) err('Correo o contraseña incorrectos. Si no recuerdas la contraseña, usa el enlace por correo.');
        else if (/fetch|network|Failed/i.test(m)) err('No hay conexión con el servidor de CORE. Intenta en unos minutos. (Detalle: ' + m.trim().slice(0, 120) + ')');
        else err('No se pudo ingresar: ' + m.trim());
        return;
      }
      err('Cargando tu perfil…');
      entrar();
    };
    el.querySelector('#a_pw').onkeydown = e => { if (e.key === 'Enter') el.querySelector('#a_go').click(); };
    el.querySelector('#a_lnk').onclick = async () => {
      const email = el.querySelector('#a_em').value.trim();
      if (!email) return err('Escribe tu correo primero.');
      err('Enviando…');
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
      err(error ? 'No se pudo enviar. ¿Tu correo está registrado en CORE?' : 'Listo: revisa tu correo y abre el enlace en este mismo navegador.');
    };
  }

  function nuevaClave() {
    const el = pantalla(`<h1>CORE</h1><p>Crea tu contraseña para entrar la próxima vez.</p>
      <label for="a_p1">Nueva contraseña (mínimo 8 caracteres)</label><input id="a_p1" type="password" autocomplete="new-password">
      <label for="a_p2">Repite la contraseña</label><input id="a_p2" type="password" autocomplete="new-password">
      <button id="a_ok">Guardar contraseña</button><div class="err" id="a_err"></div>`);
    el.querySelector('#a_ok').onclick = async () => {
      const a = el.querySelector('#a_p1').value, b = el.querySelector('#a_p2').value, err = t => (el.querySelector('#a_err').textContent = t);
      if (a.length < 8) return err('Usa al menos 8 caracteres.'); if (a !== b) return err('Las contraseñas no coinciden.');
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) return err('No se pudo guardar: ' + error.message);
      history.replaceState(null, '', location.pathname); entrar();
    };
  }

  /* ---------- Perfil, grupo y permisos ---------- */
  async function entrar() {
    try { return await entrar2(); }
    catch (e) { login('No se pudo cargar tu perfil: ' + ((e && e.message) || e)); }
  }
  async function entrar2() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return login();
    S.user = user;
    const { data: perfil, error: ePer } = await sb.from('perfiles').select('*').eq('id', user.id).maybeSingle();
    if (ePer) throw new Error('perfiles: ' + ePer.message);
    S.perfil = perfil;
    if (!perfil || perfil.rol === 'pendiente' || !perfil.activo) {
      return pantalla(`<h1>CORE</h1><p>Hola, <b>${esc(user.email)}</b>. Tu usuario existe pero todavía no tiene acceso.</p><p>Pide al administrador de CORE que te asigne un rol y un cliente.</p><button class="sec" id="a_out">Salir</button>`)
        .querySelector('#a_out').onclick = salir;
    }
    const { data: grupos, error: eGr } = await sb.from('grupos').select('*').eq('activo', true).order('nombre');
    if (eGr) throw new Error('grupos: ' + eGr.message);
    S.grupos = grupos || [];
    if (!S.grupos.length) {
      if (perfil.rol === 'admin_core') return crearGrupo();
      return pantalla(`<h1>CORE</h1><p>No tienes clientes asignados todavía. Pide al administrador de CORE que te asigne uno.</p><button class="sec" id="a_out">Salir</button>`).querySelector('#a_out').onclick = salir;
    }
    let g = null; try { g = localStorage.getItem('core.grupo'); } catch (_) {}
    if (!S.grupos.some(x => x.id === g)) g = S.grupos.length === 1 ? S.grupos[0].id : null;
    if (!g) return elegirGrupo();
    S.grupo = g; cerrarPantalla(); barra(); permisosUI(); listo();
  }

  function elegirGrupo() {
    const el = pantalla(`<h1>CORE</h1><p>¿Con qué cliente vas a trabajar?</p>
      <label for="a_g">Cliente</label><select id="a_g">${S.grupos.map(g => `<option value="${esc(g.id)}">${esc(g.nombre)}</option>`).join('')}</select>
      <button id="a_ok">Entrar</button>${S.perfil.rol === 'admin_core' ? '<button class="sec" id="a_new">+ Nuevo cliente</button>' : ''}`);
    el.querySelector('#a_ok').onclick = () => { try { localStorage.setItem('core.grupo', el.querySelector('#a_g').value); } catch (_) {} location.reload(); };
    const n = el.querySelector('#a_new'); if (n) n.onclick = crearGrupo;
  }

  function crearGrupo() {
    const el = pantalla(`<h1>CORE</h1><p>Crea un cliente (un grupo puede tener varias empresas o RUC).</p>
      <label for="a_n">Nombre del cliente</label><input id="a_n" placeholder="Ej. Grupo Graos">
      <label for="a_i">Código corto (sin espacios)</label><input id="a_i" placeholder="ej. graos">
      <button id="a_ok">Crear</button><div class="err" id="a_err"></div>`);
    el.querySelector('#a_ok').onclick = async () => {
      const nombre = el.querySelector('#a_n').value.trim(), id = el.querySelector('#a_i').value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (!nombre || !id) return (el.querySelector('#a_err').textContent = 'Completa los dos campos.');
      const { error } = await sb.from('grupos').insert({ id, nombre });
      if (error) return (el.querySelector('#a_err').textContent = 'No se pudo crear: ' + error.message);
      try { localStorage.setItem('core.grupo', id); } catch (_) {} location.reload();
    };
  }

  async function salir() { await sb.auth.signOut(); try { localStorage.removeItem('core.grupo'); } catch (_) {} location.reload(); }

  function barra() {
    const g = S.grupos.find(x => x.id === S.grupo) || {};
    const el = document.createElement('div'); el.id = 'ses';
    el.innerHTML = `<span><b>${esc(g.nombre || S.grupo)}</b> · ${esc(S.perfil.nombre || S.user.email)} · ${esc(ROLES[S.perfil.rol] || '')}</span>
      ${S.grupos.length > 1 || S.perfil.rol === 'admin_core' ? '<button id="s_g">Cambiar cliente</button>' : ''}
      ${S.perfil.rol === 'admin_core' ? '<button id="s_u">Usuarios</button><button id="s_i">Importar</button>' : ''}<button id="s_o">Salir</button>`;
    document.body.appendChild(el);
    const sg = el.querySelector('#s_g'); if (sg) sg.onclick = () => { try { localStorage.removeItem('core.grupo'); } catch (_) {} location.reload(); };
    const su = el.querySelector('#s_u'); if (su) su.onclick = usuarios;
    const si = el.querySelector('#s_i'); if (si) si.onclick = importar;
    el.querySelector('#s_o').onclick = salir;
  }

  function vistasPermitidas() {
    const p = S.perfil; if (!p) return [];
    if (p.rol === 'admin_core') return null;
    if (p.rol === 'equipo_core') {
      if (p.todas_areas) return null;
      const v = new Set(VISTA_AREA.general); (p.areas || []).forEach(a => (VISTA_AREA[a] || []).forEach(x => v.add(x))); return [...v];
    }
    return VISTAS[p.rol] || ['inicio'];
  }
  function permisosUI() {
    const ok = vistasPermitidas(); const ro = ['gerente_cliente', 'colaborador_cliente'].includes(S.perfil.rol);
    const aplicar = () => {
      if (ok) document.querySelectorAll('#side [data-go]').forEach(b => { if (!ok.includes(b.dataset.go)) b.remove(); });
      if (ro) { const nb = document.getElementById('newBtn'); if (nb) nb.style.display = 'none'; }
    };
    const side = document.getElementById('side'); if (side) new MutationObserver(aplicar).observe(side, { childList: true });
    aplicar();
    if (ok) { const v = (location.hash || '').slice(1); if (v && !ok.includes(v)) location.hash = ok[0]; }
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-go]'); if (ok && b && !ok.includes(b.dataset.go)) { e.stopPropagation(); e.preventDefault(); } }, true);
  }

  /* ---------- Administración de usuarios (solo administrador CORE) ---------- */
  async function usuarios() {
    const [{ data: perfiles }, { data: asig }, { data: grupos }] = await Promise.all([
      sb.from('perfiles').select('*').order('email'), sb.from('asignaciones').select('*'), sb.from('grupos').select('*').order('nombre')]);
    const tiene = (u, g) => (asig || []).some(a => a.usuario_id === u && a.grupo_id === g);
    const el = document.createElement('div'); el.id = 'usr';
    el.innerHTML = `<div class="bx"><div class="hd"><h2>Usuarios y permisos</h2><div><button id="u_x">Cerrar</button> <button class="pri" id="u_s">Guardar cambios</button></div></div>
      <p class="note">Para crear un usuario: en Supabase → Authentication → Users → "Add user" (correo y contraseña temporal) o "Invite user". Al entrar por primera vez aparece aquí como "Sin acceso"; asígnale rol, áreas y clientes.</p>
      <table><thead><tr><th>Usuario</th><th>Rol</th><th>Áreas (equipo CORE)</th><th>Clientes</th><th>Activo</th></tr></thead><tbody>
      ${(perfiles || []).map(p => `<tr data-u="${p.id}"><td><b>${esc(p.email)}</b><br><input data-f="nombre" value="${esc(p.nombre)}" placeholder="Nombre" style="margin-top:4px;padding:4px;width:150px"></td>
        <td><select data-f="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}"${p.rol === k ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
        <td><div class="chk">${Object.entries(AREAS).map(([k, t]) => `<label><input type="checkbox" data-a="${k}"${(p.areas || []).includes(k) ? ' checked' : ''}> ${t}</label>`).join('')}<label><input type="checkbox" data-f="todas"${p.todas_areas ? ' checked' : ''}> Todas (responsable de cuenta)</label></div></td>
        <td><div class="chk">${(grupos || []).map(g => `<label><input type="checkbox" data-g="${esc(g.id)}"${tiene(p.id, g.id) ? ' checked' : ''}> ${esc(g.nombre)}</label>`).join('')}</div></td>
        <td><input type="checkbox" data-f="activo"${p.activo ? ' checked' : ''}${p.id === S.user.id ? ' disabled' : ''}></td></tr>`).join('')}
      </tbody></table></div>`;
    document.body.appendChild(el);
    el.querySelector('#u_x').onclick = () => el.remove();
    el.querySelector('#u_s').onclick = async () => {
      const btn = el.querySelector('#u_s'); btn.disabled = true; btn.textContent = 'Guardando…'; let fallos = 0;
      for (const tr of el.querySelectorAll('tr[data-u]')) {
        const id = tr.dataset.u;
        const upd = { nombre: tr.querySelector('[data-f=nombre]').value.trim(), rol: tr.querySelector('[data-f=rol]').value,
          areas: [...tr.querySelectorAll('[data-a]:checked')].map(x => x.dataset.a), todas_areas: tr.querySelector('[data-f=todas]').checked,
          activo: id === S.user.id ? true : tr.querySelector('[data-f=activo]').checked };
        if (id === S.user.id) upd.rol = 'admin_core';
        const { error } = await sb.from('perfiles').update(upd).eq('id', id); if (error) fallos++;
        for (const c of tr.querySelectorAll('[data-g]')) {
          const g = c.dataset.g, ya = tiene(id, g);
          if (c.checked && !ya) { const { error: e } = await sb.from('asignaciones').insert({ usuario_id: id, grupo_id: g }); if (e) fallos++; }
          if (!c.checked && ya) { const { error: e } = await sb.from('asignaciones').delete().eq('usuario_id', id).eq('grupo_id', g); if (e) fallos++; }
        }
      }
      btn.disabled = false; btn.textContent = 'Guardar cambios';
      alert(fallos ? `Se guardó con ${fallos} error(es). Revisa los permisos.` : 'Cambios guardados.');
      if (!fallos) { el.remove(); usuarios(); }
    };
  }

  /* ---------- Importar datos de un cliente (solo administrador) ---------- */
  function importar() {
    const g = S.grupos.find(x => x.id === S.grupo) || {};
    const el = pantalla(`<h1>Importar datos</h1><p>Cliente actual: <b>${esc(g.nombre || S.grupo)}</b>. Elige el archivo de migración que te entregó CORE (.json).</p>
      <p>Los registros con el mismo identificador se actualizan; no se borra nada.</p>
      <input id="i_f" type="file" accept=".json,application/json">
      <button id="i_go">Importar</button><button class="sec" id="i_x">Cancelar</button>
      <div class="err" id="i_err" style="color:inherit"></div>`);
    const msg = t => (el.querySelector('#i_err').textContent = t);
    el.querySelector('#i_x').onclick = () => location.reload();
    el.querySelector('#i_go').onclick = async () => {
      const f = el.querySelector('#i_f').files[0]; if (!f) return msg('Elige el archivo primero.');
      let j; try { j = JSON.parse(await f.text()); } catch (_) { return msg('El archivo no es un JSON válido.'); }
      if (!j || j.formato !== 'core-migracion-1' || typeof j.registros !== 'object') return msg('Este archivo no es una migración de CORE.');
      if (j.grupo && j.grupo !== S.grupo && !confirm(`El archivo es del cliente "${j.grupo}" y estás en "${S.grupo}". ¿Importar igual en "${S.grupo}"?`)) return;
      const filas = [];
      for (const [col, arr] of Object.entries(j.registros)) {
        if (!/^[a-z0-9_]+$/.test(col) || !Array.isArray(arr)) return msg('Colección no válida en el archivo: ' + col);
        for (const d of arr) { const id = d && d.id != null ? String(d.id) : ''; if (!id) return msg('Hay un registro sin identificador en ' + col + '.'); filas.push({ grupo_id: S.grupo, coleccion: col, id, data: d }); }
      }
      if (!confirm(`Se van a cargar ${filas.length.toLocaleString('es-PE')} registros en "${g.nombre || S.grupo}". ¿Continuar?`)) return;
      el.querySelectorAll('button').forEach(b => (b.disabled = true)); IMPORTANDO = true;
      const LOTE = 500; let hechos = 0;
      for (let i = 0; i < filas.length; i += LOTE) {
        const lote = filas.slice(i, i + LOTE); let error = null;
        for (let intento = 0; intento < 3; intento++) { ({ error } = await sb.from('registros').upsert(lote)); if (!error) break; await new Promise(r => setTimeout(r, 1500 * (intento + 1))); }
        if (error) { IMPORTANDO = false; el.querySelectorAll('button').forEach(b => (b.disabled = false)); return msg(`Se detuvo en el registro ${i + 1}: ${error.message}. Lo ya cargado quedó guardado; puedes volver a importar el mismo archivo sin duplicar.`); }
        hechos += lote.length; msg(`Cargando… ${hechos.toLocaleString('es-PE')} de ${filas.length.toLocaleString('es-PE')} (${Math.round(hechos * 100 / filas.length)}%)`);
      }
      msg(`Listo: ${hechos.toLocaleString('es-PE')} registros cargados. Recargando…`); setTimeout(() => location.reload(), 1200);
    };
  }

  /* Plan de ruta, solicitudes y diagnóstico propios del cliente (colección "base") */
  async function aplicarBase() {
    try {
      const { data } = await sb.from('registros').select('data').eq('grupo_id', S.grupo).eq('coleccion', 'base').eq('id', 'plan').maybeSingle();
      // eslint-disable-next-line no-undef
      if (data && data.data && typeof BASE !== 'undefined') { const b = { ...data.data }; delete b.id; Object.assign(BASE, b); }
    } catch (_) {}
  }

  /* ---------- Base de datos: misma interfaz que usa Core ---------- */
  const DATA = {}; const SUBS = {}; let IMPORTANDO = false;
  let canal = null;
  async function cargar(col) {
    const out = []; let desde = 0; const PAG = 1000;
    for (;;) {
      const { data, error } = await sb.from('registros').select('id,data').eq('grupo_id', S.grupo).eq('coleccion', col).range(desde, desde + PAG - 1);
      if (error) throw error;
      out.push(...data); if (data.length < PAG) break; desde += PAG;
    }
    DATA[col] = new Map(out.map(r => [r.id, r.data]));
  }
  const snap = col => ({ docs: [...(DATA[col] || new Map()).entries()].map(([id, d]) => ({ id, data: () => d })) });
  const avisar = col => (SUBS[col] || []).forEach(cb => { try { cb(snap(col)); } catch (_) {} });
  function tiempoReal() {
    if (canal) return;
    canal = sb.channel('reg-' + S.grupo).on('postgres_changes', { event: '*', schema: 'public', table: 'registros', filter: 'grupo_id=eq.' + S.grupo }, p => {
      if (IMPORTANDO) return;
      const r = p.new && p.new.coleccion ? p.new : p.old; if (!r || !r.coleccion) return;
      const m = DATA[r.coleccion] || (DATA[r.coleccion] = new Map());
      if (p.eventType === 'DELETE') m.delete(r.id); else m.set(r.id, p.new.data);
      avisar(r.coleccion);
    }).subscribe();
  }
  function errorAmigable(e) { const x = new Error(e && e.message || 'error'); if (e && (e.code === '42501' || /row-level security|permission/i.test(e.message || ''))) x.code = 'invalid_argument'; return x; }
  const db = {
    collection: col => ({
      onSnapshot(cb, onErr) {
        (SUBS[col] || (SUBS[col] = [])).push(cb);
        cargar(col).then(() => { cb(snap(col)); tiempoReal(); }).catch(e => { if (onErr) onErr(e); });
        return () => { SUBS[col] = (SUBS[col] || []).filter(f => f !== cb); };
      }
    }),
    doc: path => {
      const k = path.indexOf('/'); const col = path.slice(0, k), id = path.slice(k + 1);
      return {
        async set(obj) {
          const { error } = await sb.from('registros').upsert({ grupo_id: S.grupo, coleccion: col, id, data: obj });
          if (error) throw errorAmigable(error);
          (DATA[col] || (DATA[col] = new Map())).set(id, obj); avisar(col);
        },
        async delete() {
          const { error } = await sb.from('registros').delete().eq('grupo_id', S.grupo).eq('coleccion', col).eq('id', id);
          if (error) throw errorAmigable(error);
          if (DATA[col]) DATA[col].delete(id); avisar(col);
        },
        async get() { const m = DATA[col]; const d = m && m.get(id); return { exists: !!d, id, data: () => d }; }
      };
    }
  };

  /* ---------- Archivos privados ---------- */
  const assets = {
    async upload(f) {
      const limpio = (f.name || 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const ruta = `${S.grupo}/${new Date().toISOString().slice(0, 10)}/${Date.now()}-${limpio}`;
      const { error } = await sb.storage.from('archivos').upload(ruta, f, { contentType: f.type || undefined, upsert: false });
      if (error) throw errorAmigable(error);
      return { id: ruta, url: 'supa:' + ruta, contentType: f.type || '' };
    }
  };
  document.addEventListener('click', async e => {
    const a = e.target.closest && e.target.closest('a[href^="supa:"]'); if (!a) return;
    e.preventDefault(); const ruta = a.getAttribute('href').slice(5);
    const w = window.open('', '_blank');
    const { data, error } = await sb.storage.from('archivos').createSignedUrl(ruta, 300);
    if (error || !data) { if (w) w.close(); alert('No tienes acceso a este archivo.'); return; }
    if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
  }, true);

  /* ---------- Descargas ---------- */
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(filename) ? 'text/csv;charset=utf-8' : /\.html?$/i.test(filename) ? 'text/html;charset=utf-8' : /\.ics$/i.test(filename) ? 'text/calendar;charset=utf-8' : 'application/octet-stream' });
      const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
    }
  };

  /* ---------- Entorno que espera Core ---------- */
  window.claude = {
    async use(nombre) {
      await LISTO;
      if (nombre === 'db') { await aplicarBase(); return db; }
      if (nombre === 'assets') return ['gerente_cliente'].includes(S.perfil.rol) ? null : assets;
      if (nombre === 'downloads') return downloads;
      return null; // 'sample' (IA): fase 2
    }
  };

  /* ---------- Arranque ---------- */
  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') nuevaClave(); });
  const h = location.hash || '';
  if (/type=(invite|recovery)/.test(h)) { sb.auth.getSession().then(() => nuevaClave()); }
  else if (/access_token=|type=magiclink/.test(h)) { sb.auth.getSession().then(() => { history.replaceState(null, '', location.pathname); entrar(); }); }
  else entrar();
})();
