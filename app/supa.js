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
  const S = { user: null, perfil: null, grupo: null, grupos: [], modulos: [], perm: {}, empresas: null, vistaCliente: false };
  window.CORE_SESION = S;
  let listo; const LISTO = new Promise(r => (listo = r));

  /* ---------- Estilos de las pantallas de acceso ---------- */
  const css = document.createElement('style');
  css.textContent = `
  /* Los colores salen de las variables de tema de index.html (claro y oscuro); el valor tras la coma es el del tema claro. */
  #acc{position:fixed;inset:0;z-index:9999;background:var(--side,#0b1230);display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit}
  #acc .bx{background:var(--surface,#fff);color:var(--ink,#0e1433);border:1px solid var(--line,#dfe4ef);border-radius:16px;max-width:400px;width:100%;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
  #acc h1{font-size:22px;letter-spacing:6px;margin:0 0 4px}#acc p{color:var(--mut,#59617f);font-size:14px;margin:6px 0 16px;line-height:1.45}
  #acc label{display:block;font-size:12px;color:var(--mut,#59617f);margin:12px 0 4px}#acc input,#acc select{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--line,#dfe4ef);background:var(--field,#fff);color:var(--ink,#0e1433);border-radius:8px;font-size:15px}
  #acc button{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:var(--side-on,#1b4cf0);color:#fff;font-size:15px;cursor:pointer}
  #acc button.sec{background:var(--hover,#f5f7fc);color:var(--ink,#0e1433);border:1px solid var(--line,#dfe4ef);margin-top:8px}#acc .err{color:var(--bad,#b42318);font-size:13px;min-height:18px;margin-top:8px}
  #acc .lk{background:none;color:var(--acc,#1b4cf0);width:auto;padding:0;margin-top:12px;font-size:13px}
  #usr{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.55);display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto}
  #usr .bx{background:var(--surface,#fff);color:var(--ink,#0e1433);border-radius:14px;max-width:980px;width:100%;padding:20px}
  #usr table{width:100%;border-collapse:collapse;font-size:13px}#usr th,#usr td{padding:8px 6px;border-bottom:1px solid var(--line,#dfe4ef);text-align:left;vertical-align:top}
  #usr select{padding:4px}#usr .chk{display:flex;flex-wrap:wrap;gap:6px 10px}#usr .chk label{white-space:nowrap}
  #usr input:not([type=checkbox]):not([type=radio]):not([type=file]),#usr select{border:1px solid var(--line,#dfe4ef);background:var(--field,#fff);color:var(--ink,#0e1433);border-radius:8px}
  #usr input::placeholder,#acc input::placeholder{color:var(--mut,#59617f);opacity:.8}
  #usr input[type=checkbox],#usr input[type=radio]{accent-color:var(--side-on,#1b4cf0)}
  #usr .hd{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}#usr h2{margin:0;font-size:18px}
  #usr button{padding:7px 12px;border-radius:8px;border:1px solid var(--line,#dfe4ef);background:var(--surface,#fff);color:var(--ink,#0e1433);cursor:pointer}#usr button:hover{background:var(--hover,#f5f7fc)}
  #usr button.pri,#usr button.pri:hover{background:var(--side-on,#1b4cf0);color:#fff;border-color:var(--side-on,#1b4cf0)}#usr button:disabled{opacity:.5;cursor:not-allowed}
  #usr .note{color:var(--mut,#59617f);font-size:12px}
  #usr.pagina{position:fixed;top:0;right:0;bottom:0;left:var(--admL,236px);z-index:40;background:var(--bg,#f1f5f9);padding:28px 32px;align-items:flex-start;justify-content:flex-start}
  #usr.pagina .bx{max-width:1200px;box-shadow:0 1px 3px rgba(15,23,42,.06);border:1px solid var(--line,#e2e8f0)}
  @media (max-width:820px){#usr.pagina{left:0;padding:16px}}
  #umBtn{gap:8px;padding:4px 10px 4px 4px}#um .um-av{width:28px;height:28px;border-radius:50%;background:var(--side-on,#1B4CF0);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
  #um .um-tx{display:flex;flex-direction:column;line-height:1.15;text-align:left}#um .um-tx b{font-size:12.5px;max-width:170px;overflow:hidden;text-overflow:ellipsis}#um .um-tx small{font-size:11px;opacity:.65}
  @media (max-width:1100px){#um .um-tx{display:none}}
  #umMenu{min-width:260px}#umMenu .um-hd{padding:8px 10px 10px;border-bottom:1px solid var(--line,#e2e8f0);margin-bottom:4px;display:flex;flex-direction:column;gap:2px}#umMenu .um-hd small{opacity:.65;font-size:12px}
  #umMenu button{display:flex;justify-content:space-between;gap:8px;width:100%}#umMenu button small{opacity:.6}#umMenu .um-out{color:var(--bad,#b42318)}
  #usr .fila{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:flex-start;text-align:left}#usr .fila>*{flex:0 0 auto;margin:0;display:inline-flex;align-items:center;gap:4px}#usr .fila input[type=checkbox],#usr .fila input[type=radio]{width:auto}`;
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
    S.grupo = g; await cargarAcceso(); cerrarPantalla(); barra(); permisosUI(); listo();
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
      <label for="a_n">Nombre del cliente</label><input id="a_n" placeholder="Ej. Grupo Andino">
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
    const nom = S.perfil.nombre || S.user.email;
    const ini = (nom.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('') || 'U').toUpperCase();
    const top = document.querySelector('header.top'); if (!top) return;
    const w = document.createElement('div'); w.className = 'rel'; w.id = 'um';
    w.innerHTML = `<button class="btn" id="umBtn" aria-haspopup="true" title="${esc(nom)}"><span class="um-av">${esc(ini)}</span><span class="um-tx"><b>${esc(nom)}</b><small>${esc(g.nombre || S.grupo)} · ${esc(ROLES[S.perfil.rol] || '')}</small></span></button>
      <div class="menu" id="umMenu" hidden>
        <div class="um-hd"><b>${esc(nom)}</b><small>${esc(S.user.email)}</small><small>${esc(ROLES[S.perfil.rol] || '')}${S.perfil.rol === 'admin_core' ? ' · ' + (S.vistaCliente ? 'viendo como cliente' : 'vista CORE') : ''}</small></div>
        ${S.grupos.length > 1 || S.perfil.rol === 'admin_core' ? `<button data-um="cliente">Cambiar cliente <small>${esc(g.nombre || '')}</small></button>` : ''}
        ${S.perfil.rol === 'admin_core' ? `<button data-um="vista">${S.vistaCliente ? 'Volver a vista CORE' : 'Ver como cliente'}</button>` : ''}
        <button data-um="salir" class="um-out">Salir</button>
      </div>`;
    top.appendChild(w);
    const m = w.querySelector('#umMenu');
    w.querySelector('#umBtn').onclick = e => { e.stopPropagation(); m.hidden = !m.hidden; };
    document.addEventListener('click', e => { if (!w.contains(e.target)) m.hidden = true; });
    m.querySelectorAll('[data-um]').forEach(b => b.onclick = () => {
      const k = b.dataset.um;
      if (k === 'cliente') { try { localStorage.removeItem('core.grupo'); } catch (_) {} location.reload(); }
      if (k === 'vista') { try { localStorage.setItem('core.vista', S.vistaCliente ? 'core' : 'cliente'); } catch (_) {} location.reload(); }
      if (k === 'salir') salir();
    });
  }
  // Páginas del módulo "Administración CORE" (se muestran en el área principal)
  function abrirAdmin(p) {
    document.querySelectorAll('#side .nv').forEach(b => { const on = b.dataset.adm === p; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (p === 'imp') return importar();
    if (p === 'sire') return paginaSire();
    usuarios(p);
  }
  function cerrarAdmin() { const el = document.getElementById('usr'); if (el && el.classList.contains('pagina')) el.remove(); document.querySelectorAll('#side [data-adm]').forEach(b => { b.classList.remove('on'); b.removeAttribute('aria-current'); }); }


  /* ---------- Autorizaciones: qué módulos ve, descarga y edita cada usuario ---------- */
  async function cargarAcceso() {
    const [{ data: mods }, { data: perms }, { data: asg }] = await Promise.all([
      sb.from('modulos').select('*').order('orden'),
      sb.from('permisos').select('*').eq('usuario_id', S.user.id),
      sb.from('asignaciones').select('*').eq('usuario_id', S.user.id).eq('grupo_id', S.grupo)]);
    S.modulos = mods || [];
    S.perm = Object.fromEntries((perms || []).map(p => [p.modulo, p]));
    const a = (asg || [])[0]; S.empresas = a && a.empresas && a.empresas.length ? a.empresas : null;
    try { S.vistaCliente = S.perfil.rol === 'admin_core' && localStorage.getItem('core.vista') === 'cliente'; } catch (_) { S.vistaCliente = false; }
  }
  const esCliente = m => { const x = S.modulos.find(y => y.id === m); return !x || x.cliente; };
  function vistaDeCliente() { return S.vistaCliente || ['gerente_cliente', 'colaborador_cliente'].includes(S.perfil.rol); }
  function puede(m, que) { // que: 'ver' | 'descargar' | 'editar'
    const r = S.perfil.rol;
    if (vistaDeCliente() && !esCliente(m)) return false;
    if (r === 'admin_core' || r === 'gerente_cliente') return true;
    if (m === 'inicio' && que === 'ver') return true;
    const p = S.perm[m]; if (!p) return false;
    return que === 'ver' ? (p.ver || p.editar) : !!p[que];
  }
  const vistaActual = () => { try { return (typeof st !== 'undefined' && st.view) || (location.hash || '#inicio').slice(1).split(':')[0]; } catch (_) { return 'inicio'; } }; // eslint-disable-line no-undef

  function permisosUI() {
    const css2 = document.createElement('style');
    css2.textContent = `#simBtn{display:none!important}
      @media (min-width:821px){body.side-min .app{grid-template-columns:64px 1fr}body.side-min .side .sgl,body.side-min .side .nv span,body.side-min .side .brand span{display:none}
      body.side-min .side .nv{justify-content:center;padding:9px 0}body.side-min .side .brand b{font-size:12px;letter-spacing:.12em;text-align:center}}
      #sideFt{margin-top:auto;padding-top:10px;border-top:1px solid rgba(255,255,255,.1)}#sideFt .nv{opacity:.85}#sideFt .nv:hover{opacity:1}
      body.side-min #usr.pagina{left:64px}
      @media (max-width:820px){#sideTg{display:none}}
      body.solo-lectura #newBtn,body.solo-lectura #dwS,body.solo-lectura #dwDel{display:none!important}`;
    document.head.appendChild(css2);
    try { if (localStorage.getItem('core.menu') === 'min') document.body.classList.add('side-min'); } catch (_) {}
    let ocupado = false;
    const aplicar = () => {
      if (ocupado) return; ocupado = true;
      try {
        document.querySelectorAll('#side [data-go]').forEach(b => { if (!puede(b.dataset.go, 'ver')) b.remove(); });
        document.querySelectorAll('#side .sgl').forEach(g => { if (g.closest('#admG')) return; let n = g.nextElementSibling; let hay = false; while (n && !n.classList.contains('sgl')) { if (n.dataset && n.dataset.go) hay = true; n = n.nextElementSibling; } if (!hay) g.remove(); });
        const side = document.getElementById('side');
        if (side && !document.getElementById('sideFt')) {
          const ic = n => { try { return svg(n); } catch (_) { return ''; } }; // eslint-disable-line no-undef
          if (S.perfil.rol === 'admin_core') {
            const g = document.createElement('div'); g.id = 'admG';
            g.innerHTML = `<div class="sgl">Administración CORE</div>
              <button class="nv" data-adm="usr">${ic('ppl')}<span>Usuarios y permisos</span></button>
              <button class="nv" data-adm="emp">${ic('db')}<span>Clientes y empresas</span></button>
              <button class="nv" data-adm="imp">${ic('doc')}<span>Importar datos</span></button>
              <button class="nv" data-adm="sire">${ic('tax')}<span>Conexión SUNAT</span></button>`;
            g.querySelectorAll('[data-adm]').forEach(b => b.onclick = () => abrirAdmin(b.dataset.adm));
            side.appendChild(g);
            const ab = document.getElementById('usr'); if (ab && ab.classList.contains('pagina')) { const act = /Clientes y empresas/.test(ab.textContent.slice(0, 200)) ? 'emp' : 'usr'; const b = g.querySelector(`[data-adm="${act}"]`); if (b) b.classList.add('on'); }
          }
          const ft = document.createElement('div'); ft.id = 'sideFt';
          ft.innerHTML = `<button class="nv" id="sideOut" type="button"><b aria-hidden="true" style="width:18px;text-align:center">⏻</b><span>Salir</span></button>
            <button class="nv" id="sideTg" type="button"><b aria-hidden="true" style="width:18px;text-align:center">${document.body.classList.contains('side-min') ? '⇥' : '⇤'}</b><span>Contraer menú</span></button>`;
          ft.querySelector('#sideOut').onclick = salir;
          const t = ft.querySelector('#sideTg');
          t.onclick = () => { const min = document.body.classList.toggle('side-min'); try { localStorage.setItem('core.menu', min ? 'min' : ''); } catch (_) {} t.querySelector('b').textContent = min ? '⇥' : '⇤'; t.title = min ? 'Desplegar menú' : 'Contraer menú'; };
          side.appendChild(ft);
        }
        const v = vistaActual();
        if (!puede(v, 'ver')) { const primero = document.querySelector('#side [data-go]'); if (primero) primero.click(); }
        document.body.classList.toggle('solo-lectura', !puede(vistaActual(), 'editar'));
      } finally { ocupado = false; }
    };
    new MutationObserver(aplicar).observe(document.body, { childList: true, subtree: true });
    aplicar();
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-go]'); if (b && !puede(b.dataset.go, 'ver')) { e.stopPropagation(); e.preventDefault(); return; } if (b) cerrarAdmin(); }, true);
  }

  /* ---------- Maestro de autorizaciones (solo administrador CORE) ---------- */
  const RUC_OK = r => { if (!/^(10|15|17|20)\d{9}$/.test(r)) return false; const f = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += +r[i] * f[i]; const d = (11 - (s % 11)) % 10; return d === +r[10]; };
  async function usuarios(pest) {
    pest = pest || 'usr';
    const [{ data: perfiles }, { data: asig }, { data: grupos }, { data: mods }, { data: perms }, { data: emps }] = await Promise.all([
      sb.from('perfiles').select('*').order('email'), sb.from('asignaciones').select('*'), sb.from('grupos').select('*').order('nombre'),
      sb.from('modulos').select('*').order('orden'), sb.from('permisos').select('*'),
      sb.from('registros').select('grupo_id,id,data').eq('coleccion', 'cfg')]);
    const EMP = {}; (emps || []).forEach(e => (EMP[e.grupo_id] || (EMP[e.grupo_id] = [])).push(e)); Object.values(EMP).forEach(l => l.sort((a, b) => a.id.localeCompare(b.id)));
    const nomEmp = e => (e.data && (e.data.corto || e.data.razon)) || e.id;
    const asigDe = (u, g) => (asig || []).find(a => a.usuario_id === u && a.grupo_id === g);
    let el = document.getElementById('usr'); if (!el || !el.classList.contains('pagina')) { el = document.createElement('div'); el.id = 'usr'; el.className = 'pagina'; document.body.appendChild(el); }
    const cab = `<div class="hd"><div><div class="note" style="text-transform:uppercase;letter-spacing:.08em">Administración CORE</div><h2>${pest === 'emp' ? 'Clientes y empresas' : 'Usuarios y permisos'}</h2></div><div><button id="u_x">← Volver</button></div></div>`;
    if (pest === 'emp') {
      el.innerHTML = `<div class="bx">${cab}
        <p class="note">Un <b>cliente</b> agrupa una o varias empresas (RUC). Los usuarios se vinculan al cliente y, si quieres, solo a algunas de sus empresas.</p>
        ${(grupos || []).map(g => `<h3 style="margin:16px 0 6px">${esc(g.nombre)} <span class="note">(${esc(g.id)})</span></h3>
          <table><thead><tr><th>Código</th><th>RUC</th><th>Razón social</th><th>Nombre corto</th><th>Régimen</th></tr></thead><tbody>
          ${(EMP[g.id] || []).map(e => `<tr><td>${esc(e.id)}</td><td>${esc(e.data.ruc || '')}</td><td>${esc(e.data.razon || '')}</td><td>${esc(e.data.corto || '')}</td><td>${esc(e.data.regT || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="note">Sin empresas todavía.</td></tr>'}
          </tbody></table>
          <div class="fila" style="margin-top:8px;align-items:center"><input data-ne="${esc(g.id)}" data-f="ruc" placeholder="RUC (11 dígitos)" maxlength="11" style="padding:6px;width:130px">
          <input data-ne="${esc(g.id)}" data-f="razon" placeholder="Razón social" style="padding:6px;width:240px"><input data-ne="${esc(g.id)}" data-f="corto" placeholder="Nombre corto" style="padding:6px;width:140px">
          <select data-ne="${esc(g.id)}" data-f="regT" style="padding:6px"><option>RMT</option><option>RG</option><option>RER</option><option>NRUS</option></select>
          <button class="pri" data-addemp="${esc(g.id)}">+ Agregar empresa</button></div>`).join('')}
        <h3 style="margin:22px 0 6px">Nuevo cliente</h3>
        <div class="fila" style="align-items:center"><input id="ng_n" placeholder="Nombre (ej. Grupo Andino)" style="padding:6px;width:220px"><input id="ng_i" placeholder="código (ej. graos)" style="padding:6px;width:140px"><button class="pri" id="ng_ok">+ Crear cliente</button></div></div>`;
      el.querySelectorAll('[data-addemp]').forEach(b => b.onclick = async () => {
        const g = b.dataset.addemp, v = f => (el.querySelector(`[data-ne="${g}"][data-f="${f}"]`).value || '').trim();
        const ruc = v('ruc'), razon = v('razon'); if (!RUC_OK(ruc)) return alert('El RUC no es válido (revisa los 11 dígitos).'); if (!razon) return alert('Escribe la razón social.');
        const usados = (EMP[g] || []).map(e => e.id); if ((emps || []).some(e => e.data && e.data.ruc === ruc)) return alert('Ese RUC ya está registrado.');
        let cod = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !usados.includes(c)) || ('E' + Date.now().toString(36));
        const data = { id: cod, ruc, razon, corto: v('corto') || razon, regT: v('regT') || 'RMT', regL: 'GEN', giro: '', destino: true };
        const { error } = await sb.from('registros').insert({ grupo_id: g, coleccion: 'cfg', id: cod, data });
        if (error) return alert('No se pudo crear: ' + error.message); abrirAdmin('emp');
      });
      el.querySelector('#ng_ok').onclick = async () => {
        const nombre = el.querySelector('#ng_n').value.trim(), id = el.querySelector('#ng_i').value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
        if (!nombre || !id) return alert('Completa nombre y código.');
        const { error } = await sb.from('grupos').insert({ id, nombre }); if (error) return alert('No se pudo crear: ' + error.message); abrirAdmin('emp');
      };
    } else {
      const fila = p => `<tr data-u="${p.id}"><td><b>${esc(p.email)}</b><br><input data-f="nombre" value="${esc(p.nombre)}" placeholder="Nombre" style="margin-top:4px;padding:4px;width:150px"></td>
        <td><select data-f="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}"${p.rol === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
          <div style="margin-top:6px"><label class="note"><input type="checkbox" data-f="activo"${p.activo ? ' checked' : ''}${p.id === S.user.id ? ' disabled' : ''}> Activo</label></div></td>
        <td>${(grupos || []).map(g => { const a = asigDe(p.id, g.id); const todas = !a || !a.empresas || !a.empresas.length; return `<div style="margin-bottom:6px"><label><input type="checkbox" data-g="${esc(g.id)}"${a ? ' checked' : ''}> <b>${esc(g.nombre)}</b></label>
          <div class="chk" style="margin:2px 0 0 20px">${(EMP[g.id] || []).map(e => `<label><input type="checkbox" data-ge="${esc(g.id)}" data-e="${esc(e.id)}"${a && (todas || a.empresas.includes(e.id)) ? ' checked' : ''}> ${esc(nomEmp(e))}</label>`).join('')}</div></div>`; }).join('')}</td>
        <td><button data-mat="${p.id}">Permisos por módulo</button><div class="note" style="margin-top:4px">${p.rol === 'admin_core' ? 'Acceso total.' : p.rol === 'gerente_cliente' ? 'Acceso total a la vista cliente de sus empresas.' : (perms || []).filter(x => x.usuario_id === p.id && (x.ver || x.editar)).length + ' módulos habilitados'}</div></td></tr>`;
      el.innerHTML = `<div class="bx">${cab}
        <p class="note">
        <b>Administrador CORE</b>: todo. <b>Equipo CORE</b>: vista CORE, solo los módulos que marques. <b>Gerente</b>: vista cliente completa de sus empresas (crear, editar, eliminar, descargar). <b>Colaborador</b>: vista cliente, solo los módulos y acciones que marques.</p>
        <div style="border:1px solid var(--line,#dfe4ef);border-radius:10px;padding:12px;margin:8px 0 14px"><b>Nuevo usuario</b>
          <div class="fila" style="align-items:center;margin-top:8px"><input id="nu_e" type="email" placeholder="correo@empresa.com" style="padding:6px;width:220px"><input id="nu_n" placeholder="Nombre" style="padding:6px;width:160px">
          <select id="nu_r" style="padding:6px"><option value="gerente_cliente">Gerente (cliente)</option><option value="colaborador_cliente">Colaborador (cliente)</option><option value="equipo_core">Equipo CORE</option></select>
          <select id="nu_g" style="padding:6px">${(grupos || []).map(g => `<option value="${esc(g.id)}"${g.id === S.grupo ? ' selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select></div>
          <div class="fila" id="nu_emps" style="margin-top:6px"></div>
          <div class="fila" style="align-items:center;margin-top:8px"><label><input type="radio" name="nu_m" value="invitar" checked> Enviar invitación por correo (la persona crea su contraseña)</label>
          <label><input type="radio" name="nu_m" value="clave"> Crear con contraseña temporal (para pruebas o si el correo no llega)</label>
          <input id="nu_c" type="text" placeholder="Contraseña temporal (mín. 8)" style="padding:6px;width:200px;display:none"></div>
          <div style="margin-top:8px"><button class="pri" id="nu_ok">Crear usuario</button> <span class="note" id="nu_msg"></span></div></div>
        <div style="overflow:auto"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Clientes y empresas visibles</th><th>Módulos</th></tr></thead><tbody>${(perfiles || []).map(fila).join('')}</tbody></table></div>
        <div style="text-align:right;margin-top:12px"><button class="pri" id="u_s">Guardar cambios</button></div></div>`;
      const pintarEmps = () => { const g = el.querySelector('#nu_g').value; el.querySelector('#nu_emps').innerHTML = '<span class="note">Empresas:</span> ' + ((EMP[g] || []).map(e => `<label><input type="checkbox" data-nue="${esc(e.id)}" checked> ${esc(nomEmp(e))}</label>`).join('') || '<span class="note">este cliente aún no tiene empresas</span>'); };
      pintarEmps(); el.querySelector('#nu_g').onchange = pintarEmps;
      el.querySelectorAll('[name=nu_m]').forEach(r => r.onchange = () => { el.querySelector('#nu_c').style.display = el.querySelector('[name=nu_m]:checked').value === 'clave' ? '' : 'none'; });
      el.querySelector('#nu_ok').onclick = async () => {
        const msg = t => (el.querySelector('#nu_msg').textContent = t), g = el.querySelector('#nu_g').value;
        const marcadas = [...el.querySelectorAll('[data-nue]:checked')].map(x => x.dataset.nue), total = (EMP[g] || []).length;
        const body = { email: el.querySelector('#nu_e').value.trim(), nombre: el.querySelector('#nu_n').value.trim(), rol: el.querySelector('#nu_r').value, grupo: g,
          empresas: !marcadas.length || marcadas.length === total ? null : marcadas, modo: el.querySelector('[name=nu_m]:checked').value, clave: el.querySelector('#nu_c').value, redirectTo: location.origin + '/' };
        if (!body.email) return msg('Escribe el correo.');
        const b = el.querySelector('#nu_ok'); b.disabled = true; msg('Creando…');
        const { data, error } = await sb.functions.invoke('usuarios', { body });
        b.disabled = false;
        if (error) { let t = error.message || ''; try { const j = await error.context.json(); if (j && j.error) t = j.error; } catch (_) {} const det = (error.name || '') + ': ' + (error.message || '') + (error.context && error.context.status ? ' (HTTP ' + error.context.status + ')' : '');
          if (/Failed to send|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(t + det)) t = 'No responde la función "usuarios" en Supabase (Edge Functions). Detalle: ' + det; return msg('No se pudo: ' + t); }
        if (data && data.error) return msg('No se pudo: ' + data.error);
        if (data && data.aviso) { alert(data.aviso); return abrirAdmin('usr'); }
        alert(body.modo === 'clave' ? `Usuario creado. Ya puede entrar con ${body.email} y la contraseña temporal.` : `Invitación enviada a ${body.email}. Revisa también la carpeta de spam.`);
        abrirAdmin('usr');
      };
      el.querySelectorAll('[data-mat]').forEach(b => b.onclick = () => matriz((perfiles || []).find(p => p.id === b.dataset.mat), mods || [], perms || []));
      el.querySelector('#u_s').onclick = async () => {
        const btn = el.querySelector('#u_s'); btn.disabled = true; btn.textContent = 'Guardando…'; let fallos = 0;
        for (const tr of el.querySelectorAll('tr[data-u]')) {
          const id = tr.dataset.u;
          const upd = { nombre: tr.querySelector('[data-f=nombre]').value.trim(), rol: tr.querySelector('[data-f=rol]').value, activo: id === S.user.id ? true : tr.querySelector('[data-f=activo]').checked };
          if (id === S.user.id) upd.rol = 'admin_core';
          const { error } = await sb.from('perfiles').update(upd).eq('id', id); if (error) fallos++;
          for (const c of tr.querySelectorAll('[data-g]')) {
            const g = c.dataset.g, ya = asigDe(id, g);
            const marcadas = [...tr.querySelectorAll(`[data-ge="${g}"]:checked`)].map(x => x.dataset.e), total = (EMP[g] || []).length;
            const empresas = !marcadas.length || marcadas.length === total ? null : marcadas;
            if (c.checked) { const { error: e } = await sb.from('asignaciones').upsert({ usuario_id: id, grupo_id: g, empresas }); if (e) fallos++; }
            else if (ya) { const { error: e } = await sb.from('asignaciones').delete().eq('usuario_id', id).eq('grupo_id', g); if (e) fallos++; }
          }
        }
        btn.disabled = false; btn.textContent = 'Guardar cambios';
        alert(fallos ? `Se guardó con ${fallos} error(es). Revisa los permisos.` : 'Cambios guardados.'); if (!fallos) abrirAdmin('usr');
      };
    }
    el.querySelector('#u_x').onclick = cerrarAdmin;
  }

  function matriz(p, mods, perms) {
    const mio = Object.fromEntries(perms.filter(x => x.usuario_id === p.id).map(x => [x.modulo, x]));
    const total = ['admin_core', 'gerente_cliente'].includes(p.rol);
    const lista = mods.filter(m => p.rol !== 'colaborador_cliente' || m.cliente);
    const w = document.createElement('div'); w.id = 'usr'; w.style.zIndex = 9999;
    w.innerHTML = `<div class="bx" style="max-width:640px"><div class="hd"><h2>Permisos · ${esc(p.nombre || p.email)}</h2><div><button id="m_x">Cerrar</button> <button class="pri" id="m_s"${total ? ' disabled' : ''}>Guardar</button></div></div>
      ${total ? `<p class="note">Este rol tiene acceso total (${p.rol === 'admin_core' ? 'todo CORE' : 'vista cliente completa de sus empresas'}). Los permisos por módulo aplican a Equipo CORE y Colaborador.</p>` : '<p class="note">"Editar" incluye crear y eliminar. Inicio siempre es visible.</p>'}
      <table><thead><tr><th>Módulo</th><th>Ver</th><th>Descargar</th><th>Editar</th></tr></thead><tbody>
      ${lista.map(m => { const x = mio[m.id] || {}; const d = total ? ' checked disabled' : ''; return `<tr data-m="${m.id}"><td>${esc(m.nombre)} <span class="note">${esc(m.seccion)}${m.cliente ? '' : ' · solo CORE'}</span></td>
        ${['ver', 'descargar', 'editar'].map(k => `<td><input type="checkbox" data-k="${k}"${total ? d : x[k] ? ' checked' : ''}></td>`).join('')}</tr>`; }).join('')}
      </tbody></table><p class="note"><button id="m_all">Marcar todo</button> <button id="m_none">Quitar todo</button></p></div>`;
    document.body.appendChild(w);
    w.querySelector('#m_x').onclick = () => w.remove();
    w.querySelector('#m_all').onclick = () => w.querySelectorAll('input:not([disabled])').forEach(i => (i.checked = true));
    w.querySelector('#m_none').onclick = () => w.querySelectorAll('input:not([disabled])').forEach(i => (i.checked = false));
    w.querySelectorAll('[data-k=editar],[data-k=descargar]').forEach(i => i.addEventListener('change', () => { if (i.checked) i.closest('tr').querySelector('[data-k=ver]').checked = true; }));
    w.querySelector('#m_s').onclick = async () => {
      const filas = [...w.querySelectorAll('tr[data-m]')].map(tr => ({ usuario_id: p.id, modulo: tr.dataset.m, ver: tr.querySelector('[data-k=ver]').checked, descargar: tr.querySelector('[data-k=descargar]').checked, editar: tr.querySelector('[data-k=editar]').checked }));
      const { error: e1 } = await sb.from('permisos').delete().eq('usuario_id', p.id);
      const activos = filas.filter(f => f.ver || f.descargar || f.editar);
      const { error: e2 } = activos.length ? await sb.from('permisos').insert(activos) : { error: null };
      if (e1 || e2) return alert('No se pudo guardar: ' + (e1 || e2).message);
      w.remove(); abrirAdmin('usr');
    };
  }

  /* ---------- Conexión SUNAT · SIRE (solo administrador) ---------- */
  async function paginaSire() {
    let el = document.getElementById('usr'); if (!el || !el.classList.contains('pagina')) { el = document.createElement('div'); el.id = 'usr'; el.className = 'pagina'; document.body.appendChild(el); }
    const { data: emps } = await sb.from('registros').select('id,data').eq('grupo_id', S.grupo).eq('coleccion', 'cfg');
    const lista = (emps || []).filter(e => e.data && /^\d{11}$/.test(e.data.ruc || '')).sort((a, b) => a.id.localeCompare(b.id));
    const hoy = new Date(); const per = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); const perDef = `${per.getFullYear()}${String(per.getMonth() + 1).padStart(2, '0')}`;
    el.innerHTML = `<div class="bx" style="max-width:860px"><div class="hd"><div><div class="note" style="text-transform:uppercase;letter-spacing:.08em">Administración CORE</div><h2>Conexión SUNAT · SIRE</h2></div><div><button id="u_x">← Volver</button></div></div>
      <p class="note">Las credenciales (client_id, client_secret, usuario secundario y su clave SOL) se guardan solo en Supabase → Edge Functions → Secrets. Esta pantalla nunca las muestra.</p>
      <div class="fila" style="margin:12px 0"><select id="sr_r">${lista.map(e => `<option value="${esc(e.data.ruc)}">${esc(e.data.corto || e.data.razon)} · ${esc(e.data.ruc)}</option>`).join('')}</select>
        <select id="sr_l"><option value="ventas">Registro de ventas</option><option value="compras">Registro de compras</option></select>
        <button class="pri" id="sr_p">Probar conexión</button></div>
      <div class="fila" style="margin:12px 0"><span class="note">Periodo (AAAAMM)</span><input id="sr_per" value="${perDef}" maxlength="6" style="padding:6px;width:90px"><button id="sr_d">Descargar propuesta del SIRE</button></div>
      <div id="sr_o" style="margin-top:12px;font-size:14px"></div></div>`;
    el.querySelector('#u_x').onclick = cerrarAdmin;
    const out = el.querySelector('#sr_o'); const say = h => (out.innerHTML = h);
    const llamar = async body => {
      const { data, error } = await sb.functions.invoke('sire', { body: { ruc: el.querySelector('#sr_r').value, libro: el.querySelector('#sr_l').value, ...body } });
      if (error) { let t = error.message || ''; try { const j = await error.context.json(); if (j && j.error) t = j.error; } catch (_) {} if (/Failed to send|FunctionsFetchError|404/i.test(t + (error.name || ''))) t = 'No responde la función "sire" en Supabase (Edge Functions). ' + t; throw new Error(t); }
      if (data && data.error) throw new Error(data.error); return data;
    };
    el.querySelector('#sr_p').onclick = async () => {
      say('Conectando con SUNAT…');
      try { const r = await llamar({ accion: 'probar' }); say(`<b style="color:var(--ok,#0f7a55)">✓ Conexión correcta.</b> SUNAT aceptó las credenciales.<table style="margin-top:8px"><thead><tr><th>Periodo</th><th>Estado en SUNAT</th></tr></thead><tbody>${(r.periodos || []).map(p => `<tr><td>${esc(p.periodo)}</td><td>${esc(p.estado)}</td></tr>`).join('') || '<tr><td colspan="2" class="note">Sin periodos devueltos</td></tr>'}</tbody></table>`); }
      catch (e) { say(`<b style="color:var(--bad,#b42318)">No se pudo conectar.</b> ${esc(e.message)}`); }
    };
    el.querySelector('#sr_d').onclick = async () => {
      const periodo = el.querySelector('#sr_per').value.trim(); if (!/^\d{6}$/.test(periodo)) return say('Escribe el periodo como AAAAMM, por ejemplo 202610.');
      try {
        say('Pidiendo la propuesta a SUNAT…'); const t = await llamar({ accion: 'exportar', periodo });
        if (!t.ticket) return say('SUNAT no devolvió ticket. Respuesta: ' + esc(JSON.stringify(t.respuesta || {}).slice(0, 300)));
        for (let i = 0; i < 30; i++) {
          await new Promise(r => setTimeout(r, 6000));
          const e = await llamar({ accion: 'estado', periodo, ticket: t.ticket }); say(`Ticket ${esc(t.ticket)} · ${esc(e.estado)}… (${(i + 1) * 6} s)`);
          if (e.listo) {
            const d = await llamar({ accion: 'descargar', periodo, nombre: e.archivo.nombre, tipo: e.archivo.tipo });
            const bin = Uint8Array.from(atob(d.base64), c => c.charCodeAt(0)); const u = URL.createObjectURL(new Blob([bin]));
            const a = document.createElement('a'); a.href = u; a.download = d.nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
            return say(`<b style="color:var(--ok,#0f7a55)">✓ Descargado:</b> ${esc(d.nombre)}. Súbelo a la carpeta del RUC en el Drive (2. CONTABILIDAD) y el agente lo cargará en la próxima revisión.`);
          }
        }
        say('SUNAT sigue procesando. Vuelve a intentarlo en unos minutos (el ticket ' + esc(t.ticket) + ' no se pierde).');
      } catch (e) { say(`<b style="color:var(--bad,#b42318)">No se pudo descargar.</b> ${esc(e.message)}`); }
    };
  }

  /* ---------- Importar datos de un cliente (solo administrador) ---------- */
  function importar() {
    const g = S.grupos.find(x => x.id === S.grupo) || {};
    let el = document.getElementById('usr'); if (!el || !el.classList.contains('pagina')) { el = document.createElement('div'); el.id = 'usr'; el.className = 'pagina'; document.body.appendChild(el); }
    el.innerHTML = `<div class="bx" style="max-width:720px"><div class="hd"><div><div class="note" style="text-transform:uppercase;letter-spacing:.08em">Administración CORE</div><h2>Importar datos</h2></div><div><button id="i_x">← Volver</button></div></div>
      <p>Cliente actual: <b>${esc(g.nombre || S.grupo)}</b>. Elige el archivo de migración o de actualización que preparó CORE (.json).</p>
      <p class="note">Los registros con el mismo identificador se actualizan; no se borra nada. Si se corta, vuelve a importar el mismo archivo: no se duplica.</p>
      <div class="fila" style="margin-top:12px"><input id="i_f" type="file" accept=".json,application/json"><button class="pri" id="i_go">Importar</button></div>
      <p class="note" id="i_err" style="font-size:14px;color:var(--ink,#0e1433);margin-top:12px"></p></div>`;
    const msg = t => (el.querySelector('#i_err').textContent = t);
    el.querySelector('#i_x').onclick = cerrarAdmin;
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
      if (!puede(vistaActual(), 'descargar')) { alert('No tienes permiso para descargar en este módulo. Pídelo al administrador.'); return; }
      const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(filename) ? 'text/csv;charset=utf-8' : /\.html?$/i.test(filename) ? 'text/html;charset=utf-8' : /\.ics$/i.test(filename) ? 'text/calendar;charset=utf-8' : 'application/octet-stream' });
      const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
    }
  };

  /* ---------- Entorno que espera Core ---------- */
  window.claude = {
    async use(nombre) {
      await LISTO;
      if (nombre === 'db') { await aplicarBase(); return db; }
      if (nombre === 'assets') return assets;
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
