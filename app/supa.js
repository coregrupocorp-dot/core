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
  const S = { user: null, perfil: null, grupo: null, grupos: [], modulos: [], perm: {}, empresas: null, vistaCliente: false, planes: {}, empsGrupo: [], empNom: {}, como: null };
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
  #umMenu .um-tip{font-size:11.5px;opacity:.7;padding:2px 10px 8px;max-width:240px;line-height:1.35}
  #umMenu .um-sec{font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;opacity:.6;padding:8px 10px 2px;border-top:1px solid var(--line,#e2e8f0);margin-top:4px}
  #umMenu button.um-on{font-weight:700}#umMenu button.um-on::after{content:'✓';margin-left:6px}
  #umMenu #umComo{max-height:240px;overflow:auto}
  #comoBn{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9000;display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:center;background:#9a5b00;color:#fff;border-radius:999px;padding:8px 10px 8px 18px;font-size:13.5px;box-shadow:0 8px 24px rgba(0,0,0,.3);max-width:calc(100vw - 32px)}
  #comoBn button{border:0;border-radius:999px;background:#fff;color:#9a5b00;font-weight:600;padding:6px 12px;cursor:pointer}
  #umMenu button{display:flex;justify-content:space-between;gap:8px;width:100%}#umMenu button small{opacity:.6}#umMenu .um-out{color:var(--bad,#b42318)}
  #usr .fila{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:flex-start;text-align:left}#usr .fila>*{flex:0 0 auto;margin:0;display:inline-flex;align-items:center;gap:4px}#usr .fila input[type=checkbox],#usr .fila input[type=radio]{width:auto}
  /* ----- Usuarios y permisos: lista y ficha lateral ----- */
  #usr .ua-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:16px}
  #usr .ua-top h2{font-size:21px;margin:2px 0 4px}#usr .ua-top p{margin:0;font-size:13px}
  #usr .ua-kick{text-transform:uppercase;letter-spacing:.08em;font-size:11px}
  #usr .ua-topb{display:flex;gap:8px;flex-wrap:wrap}
  #usr .ua-bar{display:flex;gap:10px 14px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
  #usr .ua-bar input{flex:1 1 240px;max-width:360px;padding:9px 12px;font-size:14px}
  #usr .ua-tabs{display:flex;gap:6px;flex-wrap:wrap}
  #usr .ua-tab{border-radius:999px;padding:5px 12px;font-size:12.5px;color:var(--mut,#59617f)}
  #usr .ua-tab span{opacity:.7;margin-left:2px}
  #usr .ua-tab.on,#usr .ua-tab.on:hover{background:var(--acc-soft,#e9eeff);color:var(--acc,#1b4cf0);border-color:transparent;font-weight:600}
  #usr .ua-list{border:1px solid var(--line,#dfe4ef);border-radius:12px;overflow:hidden}
  #usr .ua-row{display:grid;grid-template-columns:minmax(210px,1.3fr) 150px minmax(200px,1.7fr) 86px 64px;gap:14px;align-items:center;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line,#dfe4ef);border-radius:0;padding:12px 16px;background:var(--surface,#fff);color:var(--ink,#0e1433);font-size:13.5px;transition:background .12s}
  #usr .ua-row:last-child{border-bottom:0}
  #usr button.ua-row:hover{background:var(--hover,#f5f7fc)}
  #usr .ua-row.ua-hd{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--mut,#59617f);padding:9px 16px;background:var(--hover,#f5f7fc)}
  #usr .ua-u{display:flex;gap:11px;align-items:center;min-width:0}
  #usr .ua-av{width:36px;height:36px;border-radius:50%;flex:none;display:inline-flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:700}
  #usr .ua-who{display:flex;flex-direction:column;min-width:0;line-height:1.3}
  #usr .ua-who b,#usr .ua-who small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #usr .ua-who small{color:var(--mut,#59617f);font-size:12px}#usr .ua-who em{font-style:normal;font-weight:400;color:var(--mut,#59617f)}
  #usr .ua-chip{display:inline-flex;align-items:center;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600;white-space:nowrap}
  #usr .r-adm{background:var(--acc-soft,#e9eeff);color:var(--acc,#1b4cf0)}
  #usr .r-ger{background:var(--ok-soft,#e2f4ec);color:var(--ok,#0f7a55)}
  #usr .r-col{background:var(--warn-soft,#fff1d6);color:var(--warn,#9a5b00)}
  #usr .r-eq{background:var(--hover,#f5f7fc);color:var(--ink,#0e1433);box-shadow:inset 0 0 0 1px var(--line,#dfe4ef)}
  #usr .r-pen{background:var(--bad-soft,#fde8e6);color:var(--bad,#b42318)}
  #usr .ua-acc{display:flex;flex-direction:column;gap:2px;font-size:12.5px;min-width:0}
  #usr .ua-acc small{color:var(--mut,#59617f)}
  #usr .ua-warn{color:var(--warn,#9a5b00);font-weight:600}
  #usr .ua-est{font-size:12.5px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
  #usr .ua-est i{width:8px;height:8px;border-radius:50%;background:var(--ok,#0f7a55)}
  #usr .ua-est.off{color:var(--mut,#59617f)}#usr .ua-est.off i{background:var(--mut,#59617f)}
  #usr .ua-go{color:var(--acc,#1b4cf0);font-size:12.5px;text-align:right;white-space:nowrap}
  #usr .ua-empty{border:1px dashed var(--line,#dfe4ef);border-radius:12px;padding:28px;text-align:center;color:var(--mut,#59617f)}
  @media (max-width:900px){#usr .ua-row.ua-hd{display:none}#usr .ua-row{grid-template-columns:1fr auto;gap:8px 12px}#usr .ua-acc{grid-column:1/-1}#usr .ua-go{display:none}}
  #usr .ua-scrim{position:fixed;inset:0;background:rgba(8,12,30,.5);z-index:60}
  #usr .ua-dw{position:fixed;top:0;right:0;bottom:0;width:min(580px,100vw);background:var(--surface,#fff);color:var(--ink,#0e1433);z-index:61;display:flex;flex-direction:column;box-shadow:-12px 0 40px rgba(8,12,30,.25);animation:uaIn .18s ease-out}
  @keyframes uaIn{from{transform:translateX(28px);opacity:0}to{transform:none;opacity:1}}
  @media (prefers-reduced-motion:reduce){#usr .ua-dw{animation:none}}
  #usr .ua-dw>header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line,#dfe4ef)}
  #usr .ua-dw>header h2{font-size:18px;margin:0}
  #usr .ua-x{border:0;background:none;font-size:24px;line-height:1;padding:2px 8px;color:var(--mut,#59617f)}
  #usr .ua-body{flex:1;overflow:auto;padding:18px 20px;display:flex;flex-direction:column;gap:22px}
  /* Los botones van a la izquierda: abajo a la derecha Netlify pone su insignia y los taparía. */
  #usr .ua-dw>footer{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-start;align-items:center;padding:12px 20px;border-top:1px solid var(--line,#dfe4ef)}
  #usr .ua-err{color:var(--bad,#b42318);font-size:13px;flex:1 0 100%}#usr .ua-err:empty{display:none}
  #usr .ua-sec h3{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--mut,#59617f);margin:0 0 10px}
  #usr .ua-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media (max-width:560px){#usr .ua-grid{grid-template-columns:1fr}}
  #usr .ua-l{display:block;font-size:12px;color:var(--mut,#59617f);margin:0 0 4px}
  #usr .ua-body input[type=text],#usr .ua-body input[type=email]{width:100%;box-sizing:border-box;padding:9px 11px;font-size:14px}
  #usr .ua-chk{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:center;font-size:13.5px;cursor:pointer}
  #usr .ua-chk input{width:auto;flex:none}
  #usr .ua-sec>.ua-chk{margin-top:12px}
  #usr .ua-roles{display:grid;gap:8px}
  #usr .ua-role{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line,#dfe4ef);border-radius:10px;padding:10px 12px;cursor:pointer;transition:border-color .12s,background .12s}
  #usr .ua-role:hover{border-color:var(--acc,#1b4cf0)}
  #usr .ua-role.sel{border-color:var(--acc,#1b4cf0);background:var(--acc-soft,#e9eeff)}
  #usr .ua-role input{margin-top:3px;flex:none}
  #usr .ua-role b{display:block;font-size:13.5px}#usr .ua-role small{color:var(--mut,#59617f);font-size:12.5px;line-height:1.35}
  #usr .ua-cli{border:1px solid var(--line,#dfe4ef);border-radius:10px;padding:10px 12px;transition:border-color .12s}
  #usr .ua-cli+.ua-cli{margin-top:8px}
  #usr .ua-cli.on{border-color:var(--acc,#1b4cf0)}
  #usr .ua-sub{display:none;flex-direction:column;gap:7px;margin:10px 0 2px 25px}
  #usr .ua-cli.on .ua-sub{display:flex}
  #usr .ua-emps{display:none;flex-wrap:wrap;gap:7px 16px;margin-left:24px}
  #usr .ua-cli.alg .ua-emps{display:flex}
  #usr .ua-info{border-radius:10px;padding:10px 12px;font-size:13px;background:var(--acc-soft,#e9eeff);color:var(--ink,#0e1433);margin-bottom:10px}
  #usr .ua-info.warn{background:var(--warn-soft,#fff1d6)}
  #usr .ua-quick{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}#usr .ua-quick button{padding:4px 10px;font-size:12.5px}
  #usr .ua-mt td:not(:first-child),#usr .ua-mt th:not(:first-child){text-align:center;width:78px}
  #usr .ua-mt.solo-cli tr[data-cliente="0"]{display:none}
  #usr .ua-mt tr.ua-sh th{background:var(--hover,#f5f7fc);font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--mut,#59617f);padding-top:9px;padding-bottom:9px}
  #usr .ua-mt tr[data-m] td:first-child{padding-left:16px}
  #usr .ua-mt thead th{position:sticky;top:0;background:var(--surface,#fff);z-index:1}
  #usr #ua_mc{text-transform:none;letter-spacing:0;font-weight:400}
  #usr #ua_modsec.sin-rol>:not(h3):not(#ua_mrol),#usr #ua_modsec.sin-rol #ua_mc,#usr #ua_modsec:not(.sin-rol) #ua_mrol{display:none}
  #usr .ua-pw{display:flex;gap:8px;margin-top:10px}#usr .ua-pw[hidden]{display:none}#usr .ua-pw input{font-family:var(--f-num,monospace)}
  #usr .ua-done{text-align:center;padding:18px 4px;display:flex;flex-direction:column;gap:10px;align-items:center}
  #usr .ua-done h3{font-size:18px;text-transform:none;letter-spacing:0;color:var(--ink,#0e1433);margin:0}#usr .ua-done p{margin:0}
  #usr .ua-tick{width:52px;height:52px;border-radius:50%;background:var(--ok-soft,#e2f4ec);color:var(--ok,#0f7a55);display:flex;align-items:center;justify-content:center;font-size:26px}
  #usr .ua-cred{width:100%;border:1px solid var(--line,#dfe4ef);border-radius:10px;text-align:left}
  #usr .ua-cred div{display:flex;justify-content:space-between;gap:12px;padding:9px 12px;border-bottom:1px solid var(--line,#dfe4ef);font-size:13.5px}
  #usr .ua-cred div:last-child{border-bottom:0}#usr .ua-cred span{color:var(--mut,#59617f)}#usr .ua-cred b{font-family:var(--f-num,monospace);font-weight:500;word-break:break-all;text-align:right}
  #usr .ua-p{display:grid;grid-template-columns:1.2fr 1fr 32px;gap:8px;align-items:center}#usr .ua-p+.ua-p{margin-top:8px}
  #usr .ua-p [data-pe=clave]{display:none;font-family:var(--f-num,monospace)}
  #usr #ua_ps.con-clave .ua-p{grid-template-columns:1.2fr 1fr .9fr 32px}#usr #ua_ps.con-clave .ua-p [data-pe=clave]{display:block}
  #usr .ua-p input{width:100%;box-sizing:border-box;padding:9px 11px;font-size:14px}
  #usr .ua-prm{padding:4px 0;font-size:18px;line-height:1;color:var(--mut,#59617f)}#usr #ua_ps.una .ua-prm{visibility:hidden}
  @media (max-width:560px){#usr .ua-p,#usr #ua_ps.con-clave .ua-p{grid-template-columns:1fr 32px}#usr .ua-p input{grid-column:1}}
  #usr .ua-mt tr.nc{display:none}
  #usr #ua_modsec:not(.es-ger) #ua_alc,#usr #ua_modsec.alc-plan .ua-chkl,#usr #ua_modsec.sin-rol #ua_plan{display:none}
  #usr #ua_alc{margin-bottom:10px}#usr #ua_plan a{color:var(--acc,#1b4cf0)}
  #usr .ua-del{border-top:1px solid var(--line,#dfe4ef);padding-top:16px}
  #usr button.ua-peligro,#usr button.ua-peligro:hover{background:var(--bad,#b42318);border-color:var(--bad,#b42318);color:#fff}
  #usr #ua_del{color:var(--bad,#b42318);border-color:var(--bad,#b42318)}#usr #ua_del[hidden]{display:none}
  /* ----- Clientes y empresas ----- */
  #usr .ce{border:1px solid var(--line,#dfe4ef);border-radius:12px;padding:14px 16px;margin-top:14px}
  #usr .ce h3{font-size:16px;margin:0 0 3px}
  #usr .ce-hd{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px}
  #usr .ce-b,#usr .ce-acc{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  #usr .ce-lim{color:var(--warn,#9a5b00)}
  #usr .ce-mods{border-radius:10px;background:var(--hover,#f5f7fc);padding:12px;margin-bottom:12px}
  #usr .ce-mods[hidden]{display:none}
  #usr .ce-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 16px;margin-bottom:12px}
  #usr .ce-grid>div{display:flex;flex-direction:column;gap:4px}
  #usr .ce-sec{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--mut,#59617f)}
  #usr .ce-t{margin-bottom:10px}
  #usr .ce-us{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
  #usr .ce-u{border-radius:999px;padding:1px 9px;font-size:12px;background:var(--acc-soft,#e9eeff);color:var(--acc,#1b4cf0);white-space:nowrap}
  #usr .ce-u.off{opacity:.55;text-decoration:line-through}
  #usr .ce-add{padding:4px 10px;font-size:12.5px;white-space:nowrap}
  #usr .ce-planb.lim{color:var(--warn,#9a5b00);border-color:var(--warn,#9a5b00)}#usr .ce-planrow>td{padding:0 0 10px;border-bottom:0}#usr .ce-planrow[hidden]{display:none}
  #usr .ce-mods select{padding:4px 8px;font-size:12.5px}
  #usr .ce-new{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  #usr .ce-new input,#usr .ce-new select{padding:7px 9px;font-size:13.5px}
  #usr .ce-new input[data-f=ruc]{width:140px}#usr .ce-new input[data-f=razon],#usr #ng_n{width:230px}#usr .ce-new input[data-f=corto],#usr #ng_i{width:170px}
  #usr .ce-err{color:var(--bad,#b42318);font-size:13px;flex:1 0 100%}#usr .ce-err:empty{display:none}
  @media (max-width:900px){#usr .ce-t{display:block;overflow-x:auto}}`;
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

  // Siempre hay una salida: "Volver" al cliente con el que se estaba trabajando (si se llegó desde "Cambiar cliente") o "Salir".
  function elegirGrupo() {
    let previo = null; try { previo = S.grupos.find(x => x.id === sessionStorage.getItem('core.grupoPrevio')) || null; } catch (_) {}
    const el = pantalla(`<h1>CORE</h1><p>¿Con qué cliente vas a trabajar?</p>
      <label for="a_g">Cliente</label><select id="a_g">${S.grupos.map(g => `<option value="${esc(g.id)}">${esc(g.nombre)}</option>`).join('')}</select>
      <button id="a_ok">Entrar</button>${S.perfil.rol === 'admin_core' ? '<button class="sec" id="a_new">+ Nuevo cliente</button>' : ''}
      ${previo ? `<button class="sec" id="a_back">← Volver a ${esc(previo.nombre)}</button>` : '<button class="sec" id="a_out">Salir</button>'}`);
    el.querySelector('#a_ok').onclick = () => { try { localStorage.setItem('core.grupo', el.querySelector('#a_g').value); sessionStorage.removeItem('core.grupoPrevio'); } catch (_) {} location.reload(); };
    const n = el.querySelector('#a_new'); if (n) n.onclick = crearGrupo;
    const b = el.querySelector('#a_back'); if (b) b.onclick = () => { try { localStorage.setItem('core.grupo', previo.id); sessionStorage.removeItem('core.grupoPrevio'); } catch (_) {} location.reload(); };
    const o = el.querySelector('#a_out'); if (o) o.onclick = salir;
  }

  function crearGrupo() {
    const el = pantalla(`<h1>CORE</h1><p>Crea un cliente (un grupo puede tener varias empresas o RUC).</p>
      <label for="a_n">Nombre del cliente</label><input id="a_n" placeholder="Ej. Grupo Andino">
      <label for="a_i">Código corto (sin espacios)</label><input id="a_i" placeholder="ej. graos">
      <button id="a_ok">Crear</button>${S.grupos.length ? '<button class="sec" id="a_back">← Volver</button>' : '<button class="sec" id="a_out">Salir</button>'}<div class="err" id="a_err"></div>`);
    const b = el.querySelector('#a_back'); if (b) b.onclick = elegirGrupo;
    const o = el.querySelector('#a_out'); if (o) o.onclick = salir;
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
        <div class="um-hd"><b>${esc(nom)}</b><small>${esc(S.user.email)}</small><small>${esc(ROLES[S.perfil.rol] || '')}${S.perfil.rol === 'admin_core' ? ' · ' + (S.como ? 'viendo como ' + esc(S.como.nombre || S.como.email) : S.vistaCliente ? 'viendo como cliente (todo su plan)' : 'vista CORE') : ''}</small></div>
        ${S.grupos.length > 1 || S.perfil.rol === 'admin_core' ? `<button data-um="cliente">Cambiar cliente <small>${esc(g.nombre || '')}</small></button>` : ''}
        ${S.perfil.rol === 'admin_core' ? `${S.vistaCliente || S.como ? '<button data-um="core">Volver a vista CORE</button>' : ''}
          <div class="um-sec">Ver como</div>
          <button data-um="plan"${S.vistaCliente && !S.como ? ' class="um-on"' : ''}>Cliente <small>todo el plan de la empresa</small></button>
          <div id="umComo"><div class="um-tip">Cargando usuarios…</div></div>` : ''}
        <button data-um="salir" class="um-out">Salir</button>
      </div>`;
    top.appendChild(w);
    if (S.como) {
      const bn = document.createElement('div'); bn.id = 'comoBn';
      bn.innerHTML = `<span>Viendo como <b>${esc(S.como.nombre || S.como.email)}</b> · ${esc(ROLES[S.como.rol] || '')}${S.como.enCliente ? '' : ` · <b>sin acceso a ${esc(g.nombre || S.grupo)}</b>`}</span><button type="button">Salir de esta vista</button>`;
      bn.querySelector('button').onclick = () => { try { localStorage.removeItem('core.como'); localStorage.setItem('core.vista', 'core'); } catch (_) {} location.reload(); };
      document.body.prepend(bn);
    }
    const m = w.querySelector('#umMenu');
    w.querySelector('#umBtn').onclick = e => { e.stopPropagation(); m.hidden = !m.hidden; };
    document.addEventListener('click', e => { if (!w.contains(e.target)) m.hidden = true; });
    const vista = (v, como) => { try { localStorage.setItem('core.vista', v); if (como) localStorage.setItem('core.como', como); else localStorage.removeItem('core.como'); } catch (_) {} location.reload(); };
    m.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-um]'); if (!b) return; const k = b.dataset.um;
      if (k === 'cliente') { try { sessionStorage.setItem('core.grupoPrevio', S.grupo); localStorage.removeItem('core.grupo'); } catch (_) {} location.reload(); }
      if (k === 'core') vista('core');
      if (k === 'plan') vista('cliente');
      if (k === 'como') vista('cliente', b.dataset.id);
      if (k === 'salir') salir();
    });
    // "Ver como": las personas que entran a este cliente (solo administrador)
    if (S.perfil.rol === 'admin_core') (async () => {
      const [{ data: as }, { data: ps }] = await Promise.all([sb.from('asignaciones').select('usuario_id').eq('grupo_id', S.grupo), sb.from('perfiles').select('id,nombre,email,rol')]);
      const ids = (as || []).map(a => a.usuario_id), gente = (ps || []).filter(x => ids.includes(x.id) && ['gerente_cliente', 'colaborador_cliente', 'equipo_core'].includes(x.rol));
      const c = w.querySelector('#umComo'); if (!c) return;
      c.innerHTML = gente.map(x => `<button data-um="como" data-id="${esc(x.id)}"${S.como && S.como.id === x.id ? ' class="um-on"' : ''}>${esc(x.nombre || x.email)} <small>${esc(ROLES[x.rol] || '')}</small></button>`).join('')
        || `<div class="um-tip">Nadie más entra a ${esc(g.nombre || S.grupo)} todavía.</div>`;
    })();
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
    // Plan de módulos de cada empresa del cliente ({empresa: [módulos]}; empresa ausente = todos) y la lista de empresas.
    const pl = (S.grupos.find(x => x.id === S.grupo) || {}).planes; S.planes = pl && typeof pl === 'object' ? pl : {};
    const { data: cfg } = await sb.from('registros').select('id,data').eq('grupo_id', S.grupo).eq('coleccion', 'cfg');
    const es = (cfg || []).filter(r => r.data && r.data.ruc); S.empsGrupo = es.map(r => r.id); S.empNom = Object.fromEntries(es.map(r => [r.id, r.data.corto || r.data.razon || r.id]));
    // "Ver como esta persona" (solo administrador): el menú y los permisos pasan a ser los de ese usuario.
    let comoId = null; try { comoId = S.perfil.rol === 'admin_core' ? localStorage.getItem('core.como') : null; } catch (_) {}
    if (comoId) {
      const [{ data: pf }, { data: pp }, { data: pa }] = await Promise.all([
        sb.from('perfiles').select('*').eq('id', comoId).maybeSingle(),
        sb.from('permisos').select('*').eq('usuario_id', comoId),
        sb.from('asignaciones').select('*').eq('usuario_id', comoId).eq('grupo_id', S.grupo)]);
      if (pf && ['gerente_cliente', 'colaborador_cliente', 'equipo_core'].includes(pf.rol)) {
        S.como = { ...pf, enCliente: !!(pa && pa.length) };
        S.perm = Object.fromEntries((pp || []).map(x => [x.modulo, x]));
        const b = (pa || [])[0]; S.empresas = b && b.empresas && b.empresas.length ? b.empresas : null;
        S.vistaCliente = pf.rol !== 'equipo_core';
      } else { try { localStorage.removeItem('core.como'); } catch (_) {} }
    }
  }
  const planDe = e => { const x = S.planes[e]; return Array.isArray(x) ? x : null; };
  const empActual = () => { try { return typeof st !== 'undefined' && st.emp ? st.emp : null; } catch (_) { return null; } }; // eslint-disable-line no-undef
  function planActual() {   // null = sin límite
    const e = empActual(), lista = e && e !== 'G' ? [e] : (S.empresas || S.empsGrupo);
    if (!lista.length) return null;
    const ps = lista.map(planDe); if (ps.some(x => !x)) return null;
    return [...new Set([].concat(...ps))];
  }
  const rolEf = () => (S.como ? S.como.rol : S.perfil.rol);   // rol con el que se arma el menú (el de la persona previsualizada, si hay)
  const esCliente = m => { const x = S.modulos.find(y => y.id === m); return !x || x.cliente; };
  function vistaDeCliente() { return S.vistaCliente || ['gerente_cliente', 'colaborador_cliente'].includes(rolEf()); }
  function puede(m, que) { // que: 'ver' | 'descargar' | 'editar'
    const r = rolEf();
    if (S.como && !S.como.enCliente) return false;   // la persona no tiene acceso a este cliente
    if (vistaDeCliente() && !esCliente(m)) return false;
    // Módulos que el cliente no tiene contratados: nadie los ve, salvo el administrador en vista CORE.
    const plan = planActual();
    if (plan && m !== 'inicio' && !plan.includes(m) && (r !== 'admin_core' || S.vistaCliente)) return false;
    if (r === 'admin_core') return true;
    if (r === 'gerente_cliente' && !Object.keys(S.perm).length) return true;   // gerente sin módulos limitados: todo
    if (m === 'inicio' && que === 'ver') return true;
    const p = S.perm[m]; if (!p) return false;
    return que === 'ver' ? (p.ver || p.editar) : !!p[que];
  }
  // Módulos que el cliente no tiene en su plan: al Gerente (y al administrador en "Ver como cliente") se le muestran con candado
  // (si toda la sección está fuera del plan, solo se ve el título con candado; al tocarlo se explica cómo activarla por WhatsApp).
  // A los demás roles simplemente no les aparecen.
  const WSP_PLANES = '51974402511';
  function bloqueado(m) {
    const r = rolEf();
    if (S.como && !S.como.enCliente) return false;
    if (!(r === 'gerente_cliente' || (r === 'admin_core' && S.vistaCliente))) return false;
    const plan = planActual();
    return !!plan && m !== 'inicio' && !plan.includes(m) && esCliente(m);
  }
  const linkPlan = que => { const e = empActual(), g = e && e !== 'G' && S.empNom[e] ? S.empNom[e] : (S.grupos.find(x => x.id === S.grupo) || {}).nombre || S.grupo;
    return `https://wa.me/${WSP_PLANES}?text=${encodeURIComponent(`Hola, quiero contratar ${que} en CORE para ${g}.`)}`; };
  // Plan de ruta: ¿el área (Finanzas, Legal, Operaciones) está contratada para la empresa que se mira?
  // El equipo CORE (fuera de "Ver como cliente") siempre ve el detalle.
  const MODS_AREA = { Finanzas: ['tesoreria', 'flujo', 'prestamos', 'tributos', 'sunat', 'contabilidad'], Legal: ['legal'], Operaciones: ['inventario', 'costos', 'activos', 'flota'] };
  window.coreAreaContratada = area => {
    try {
      const r = rolEf();
      if ((r === 'admin_core' || r === 'equipo_core') && !S.vistaCliente) return true;
      const plan = planActual(); if (!plan) return true;
      return (MODS_AREA[area] || []).some(m => plan.includes(m));
    } catch (_) { return true; }
  };
  const LOCK = '<svg class="lk" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
  const WA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
  function avisoPlan(nombre, seccion) {
    const que = seccion ? `el módulo de ${seccion}` : `el módulo ${nombre}`;
    const linea = seccion === 'Ventas' ? 'El módulo de Ventas está bloqueado por Operaciones.' : `El módulo de ${seccion || nombre} está bloqueado.`;
    let m = document.getElementById('planM'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'planM';
    m.innerHTML = `<div class="pm-bx" role="dialog" aria-modal="true" aria-labelledby="pm_t"><button type="button" class="pm-x" aria-label="Cerrar">×</button><div class="pm-ic">${LOCK}</div>
      <h2 id="pm_t">OPTIMIZA TU PLAN</h2><p>${esc(linea)}</p>
      <a class="pm-go" href="${linkPlan(que)}" target="_blank" rel="noopener">${WA_SVG}Obtener más información</a></div>`;
    document.body.appendChild(m);
    const cerrar = () => m.remove();
    m.onclick = e => { if (e.target === m || e.target.closest('.pm-x')) cerrar(); };
    m.addEventListener('keydown', e => { if (e.key === 'Escape') cerrar(); });
    m.querySelector('.pm-go').focus();
  }
  window.coreAvisoPlan = avisoPlan; window.coreLinkPlan = linkPlan; window.coreWaSvg = WA_SVG;
  const vistaActual = () => { try { return (typeof st !== 'undefined' && st.view) || (location.hash || '#inicio').slice(1).split(':')[0]; } catch (_) { return 'inicio'; } }; // eslint-disable-line no-undef

  function permisosUI() {
    const css2 = document.createElement('style');
    css2.textContent = `#simBtn{display:none!important}
      @media (min-width:821px){body.side-min .app{grid-template-columns:64px 1fr}body.side-min .side .sgl,body.side-min .side .nv span,body.side-min .side .brand span{display:none}
      body.side-min .side .nv{justify-content:center;padding:9px 0}body.side-min .side .brand b{font-size:12px;letter-spacing:.12em;text-align:center}}
      #sideFt{margin-top:auto;padding-top:10px;border-top:1px solid rgba(255,255,255,.1)}#sideFt .nv{opacity:.85}#sideFt .nv:hover{opacity:1}
      body.side-min #usr.pagina{left:64px}
      @media (max-width:820px){#sideTg{display:none}}
      body.solo-lectura #newBtn,body.solo-lectura #dwS,body.solo-lectura #dwDel{display:none!important}
      #side .nv.bloq{opacity:.55}#side .nv.bloq:hover{opacity:.8}
      #side .nv .lk{width:14px;height:14px;margin-left:auto;flex:none;stroke:currentColor;fill:none;stroke-width:2}
      #side .sgl.sgl-bloq{opacity:1;display:flex;align-items:center;justify-content:space-between;gap:6px;cursor:pointer;border-radius:8px}#side .sgl-bloq>span{opacity:.6;letter-spacing:.04em;min-width:0;white-space:nowrap}
      #side .sgl-bloq:hover>span,#side .sgl-bloq:focus-visible>span{opacity:.9}#side .sgl-tag{display:inline-flex;align-items:center;gap:4px;margin-left:auto;padding:2px 7px 2px 5px;border-radius:999px;background:#7dd3fc;color:#082f49;font-size:10px;flex:none;font-weight:700;letter-spacing:0;text-transform:none;white-space:nowrap}
      #side .sgl-bloq:hover .sgl-tag,#side .sgl-bloq:focus-visible .sgl-tag{background:#bae6fd}#side .sgl-tag .lk{width:11px;height:11px;flex:none;stroke:currentColor;fill:none;stroke-width:2.4}
      #side .nv.oculto{display:none!important}
      #side .sgl-plan{display:inline-flex;align-items:center;gap:5px;text-transform:none;letter-spacing:0;font-size:11px;font-weight:600;color:#fff;background:#16a34a;border-radius:999px;padding:2px 9px 2px 7px;text-decoration:none;white-space:nowrap}
      #side .sgl-plan:hover{background:#15803d}#side .sgl-plan i{width:7px;height:7px;border-radius:50%;background:#fde047;box-shadow:0 0 0 0 rgba(253,224,71,.7);animation:planPulso 1.8s infinite}
      @keyframes planPulso{70%{box-shadow:0 0 0 6px rgba(253,224,71,0)}100%{box-shadow:0 0 0 0 rgba(253,224,71,0)}}
      @media (prefers-reduced-motion:reduce){#side .sgl-plan i{animation:none}}
      body.side-min #side .nv .lk{display:none}
      #planM{position:fixed;inset:0;z-index:9990;background:rgba(8,12,30,.55);display:flex;align-items:center;justify-content:center;padding:16px}
      #planM .pm-bx{background:var(--surface,#fff);color:var(--ink,#0e1433);border-radius:16px;max-width:420px;width:100%;padding:26px 24px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.35)}
      #planM .pm-ic{width:52px;height:52px;margin:0 auto 12px;border-radius:50%;background:var(--warn-soft,#fff1d6);color:var(--warn,#9a5b00);display:flex;align-items:center;justify-content:center}
      #planM .pm-ic svg{width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:2}
      #planM .pm-bx{position:relative;max-width:360px}
      #planM h2{font-size:18px;letter-spacing:.05em;margin:0 0 6px}#planM p{font-size:14px;line-height:1.5;color:var(--mut,#59617f);margin:0 0 18px}
      #planM .pm-go{display:flex;align-items:center;justify-content:center;gap:8px;background:#25D366;color:#fff;border-radius:10px;padding:11px;font-weight:600;text-decoration:none}#planM .pm-go:hover{background:#1ebe5b}
      #planM .pm-go svg{width:18px;height:18px;fill:currentColor}
      #planM .pm-x{position:absolute;top:8px;right:10px;width:32px;height:32px;border:0;background:none;color:var(--mut,#59617f);font-size:22px;line-height:1;cursor:pointer;border-radius:8px}#planM .pm-x:hover{background:var(--line,#eef1f6)}`;
    document.head.appendChild(css2);
    try { if (localStorage.getItem('core.menu') === 'min') document.body.classList.add('side-min'); } catch (_) {}
    let ocupado = false;
    const aplicar = () => {
      if (ocupado) return; ocupado = true;
      try {
        document.querySelectorAll('#side [data-go]').forEach(b => {
          if (bloqueado(b.dataset.go)) { if (!b.classList.contains('bloq')) { b.classList.add('bloq'); b.classList.remove('on'); b.removeAttribute('aria-current'); b.setAttribute('aria-disabled', 'true'); b.title = 'No incluido en tu plan'; b.insertAdjacentHTML('beforeend', LOCK); } }
          else if (!puede(b.dataset.go, 'ver')) b.remove(); });
        document.querySelectorAll('#side .sgl').forEach(g => { if (g.closest('#admG') || g.classList.contains('sgl-bloq')) return;
          const its = []; let n = g.nextElementSibling; while (n && !n.classList.contains('sgl')) { if (n.dataset && n.dataset.go) its.push(n); n = n.nextElementSibling; }
          if (its.length && its.every(b => b.classList.contains('bloq'))) { const s = g.textContent.trim(); g.classList.add('sgl-bloq'); g.dataset.sec = s;
            g.setAttribute('role', 'button'); g.tabIndex = 0; g.title = `${s}: no incluido en tu plan`; g.setAttribute('aria-label', `${s}, no incluido en tu plan`);
            g.innerHTML = `<span>${esc(s)}</span><b class="sgl-tag">${LOCK}Optimiza tu plan</b>`; its.forEach(b => b.classList.add('oculto')); } });
        document.querySelectorAll('#side .sgl').forEach(g => { if (g.closest('#admG')) return; let n = g.nextElementSibling; let hay = false; while (n && !n.classList.contains('sgl')) { if (n.dataset && n.dataset.go) hay = true; n = n.nextElementSibling; } if (!hay) g.remove(); });
        const side = document.getElementById('side');
        if (side && !document.getElementById('sideFt')) {
          const ic = n => { try { return svg(n); } catch (_) { return ''; } }; // eslint-disable-line no-undef
          if (S.perfil.rol === 'admin_core' && !S.como) {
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
        if (!puede(v, 'ver')) { const primero = document.querySelector('#side [data-go]:not(.bloq)'); if (primero) primero.click(); }
        document.body.classList.toggle('solo-lectura', !puede(vistaActual(), 'editar'));
      } finally { ocupado = false; }
    };
    new MutationObserver(aplicar).observe(document.body, { childList: true, subtree: true });
    aplicar();
    const abrirSec = g => avisoPlan(g.dataset.sec, g.dataset.sec);
    document.addEventListener('keydown', e => { const g = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('#side .sgl-bloq'); if (g) { e.preventDefault(); abrirSec(g); } });
    document.addEventListener('click', e => { const g = e.target.closest && e.target.closest('#side .sgl-bloq'); if (g) { e.preventDefault(); return abrirSec(g); } }, true);
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-go]');
      if (b && bloqueado(b.dataset.go)) { e.stopPropagation(); e.preventDefault(); let h = b.previousElementSibling; while (h && !h.classList.contains('sgl')) h = h.previousElementSibling;
        return avisoPlan(b.textContent.trim(), h && h.classList.contains('sgl-bloq') ? h.dataset.sec : ''); }
      if (b && !puede(b.dataset.go, 'ver')) { e.stopPropagation(); e.preventDefault(); return; } if (b) cerrarAdmin(); }, true);
  }

  /* ---------- Maestro de autorizaciones (solo administrador CORE) ---------- */
  const RUC_OK = r => { if (!/^(10|15|17|20)\d{9}$/.test(r)) return false; const f = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += +r[i] * f[i]; const d = (11 - (s % 11)) % 10; return d === +r[10]; };
  async function usuarios(pest) {
    pest = pest || 'usr';
    const [{ data: perfiles }, { data: asig }, { data: grupos }, { data: mods }, { data: perms }, { data: emps }] = await Promise.all([
      sb.from('perfiles').select('*').order('email'), sb.from('asignaciones').select('*'), sb.from('grupos').select('*').order('nombre'),
      sb.from('modulos').select('*').order('orden'), sb.from('permisos').select('*'),
      sb.from('registros').select('grupo_id,id,data').eq('coleccion', 'cfg')]);
    // Las empresas de un cliente son los documentos "cfg" que tienen RUC (el documento "parametros" no es una empresa).
    const EMP = {}; (emps || []).filter(e => e.data && e.data.ruc).forEach(e => (EMP[e.grupo_id] || (EMP[e.grupo_id] = [])).push(e)); Object.values(EMP).forEach(l => l.sort((a, b) => a.id.localeCompare(b.id)));
    const nomEmp = e => (e.data && (e.data.corto || e.data.razon)) || e.id;
    let el = document.getElementById('usr'); if (!el || !el.classList.contains('pagina')) { el = document.createElement('div'); el.id = 'usr'; el.className = 'pagina'; document.body.appendChild(el); }
    if (pest !== 'emp') return pintarUsuarios(el, { perfiles: perfiles || [], asig: asig || [], grupos: grupos || [], mods: mods || [], perms: perms || [], EMP, nomEmp });
    pintarEmpresas(el, { perfiles: perfiles || [], asig: asig || [], grupos: grupos || [], mods: mods || [], emps: emps || [], EMP, nomEmp });
  }

  /* ---------- Clientes y empresas: módulos del cliente, empresas y quién entra a cada una ---------- */
  let PRESET = null;   // al pulsar "+ Usuario" en una empresa: abre "Nuevo usuario" con ese cliente y esa empresa ya marcados
  const nuevoUsuarioPara = (grupo, empresa) => { PRESET = { grupo, empresa }; abrirAdmin('usr'); };
  const limpiaRuc = s => String(s || '').replace(/[\s.\-]/g, '');
  const rucMsg = r => !r ? 'Escribe el RUC.' : /\D/.test(r) ? 'El RUC solo lleva números.' : r.length !== 11 ? `El RUC tiene ${r.length} dígitos; debe tener 11.`
    : !/^(10|15|17|20)/.test(r) ? 'El RUC debe empezar con 10, 15, 17 o 20.' : !RUC_OK(r) ? 'El último dígito del RUC (verificador) no coincide: revisa que esté bien copiado.' : '';

  function pintarEmpresas(el, X) {
    const { perfiles, asig, grupos, mods, emps, EMP } = X;
    const perfil = id => perfiles.find(p => p.id === id);
    const usuariosDe = (g, e) => asig.filter(a => a.grupo_id === g && (!e || !a.empresas || !a.empresas.length || a.empresas.includes(e)))
      .map(a => perfil(a.usuario_id)).filter(p => p && p.rol !== 'admin_core');
    const chips = l => l.length ? l.slice(0, 3).map(p => `<span class="ce-u${p.activo ? '' : ' off'}" title="${esc(p.email)} · ${esc((ROL_INFO[p.rol] || ROL_INFO.pendiente).t)}">${esc(p.nombre || p.email.replace(/@.*/, ''))}</span>`).join('') + (l.length > 3 ? `<span class="note">y ${l.length - 3} más</span>` : '') : '<span class="note">Nadie todavía</span>';
    const secciones = [...new Set(mods.map(m => m.seccion))];
    const planDeE = (g, e) => { const x = (g.planes || {})[e]; return Array.isArray(x) ? x : null; };
    const resumenE = (g, e) => { const x = planDeE(g, e); return x ? `${x.length} de ${mods.length}` : 'Todos'; };
    const tarjeta = g => {
      const es = EMP[g.id] || [], us = usuariosDe(g.id), nLim = es.filter(e => planDeE(g, e.id)).length;
      return `<section class="ce" data-ce="${esc(g.id)}">
        <div class="ce-hd"><div><h3>${esc(g.nombre)} <span class="note">(${esc(g.id)})</span></h3>
          <div class="note">${es.length} empresa${es.length === 1 ? '' : 's'} · ${us.length} usuario${us.length === 1 ? '' : 's'}${nLim ? ` · <b class="ce-lim">${nLim} con módulos limitados</b>` : ' · todas con todos los módulos'}</div></div>
          <div class="ce-b"><button class="pri" data-nu="${esc(g.id)}">+ Usuario del cliente</button></div></div>
        <table class="ce-t"><thead><tr><th>Código</th><th>RUC</th><th>Razón social</th><th>Nombre corto</th><th>Régimen</th><th>Plan de módulos</th><th>Usuarios con acceso</th><th></th></tr></thead><tbody>
          ${es.map(e => `<tr><td>${esc(e.id)}</td><td>${esc(e.data.ruc || '')}</td><td>${esc(e.data.razon || '')}</td><td>${esc(e.data.corto || '')}</td><td>${esc(e.data.regT || '')}</td>
            <td><button class="ce-add ce-planb${planDeE(g, e.id) ? ' lim' : ''}" data-pm="${esc(g.id)}" data-e="${esc(e.id)}" title="Elegir los módulos de esta empresa">${resumenE(g, e.id)} · Cambiar</button></td>
            <td><div class="ce-us">${chips(usuariosDe(g.id, e.id))}</div></td><td><button class="ce-add" data-nue="${esc(g.id)}" data-e="${esc(e.id)}">+ Usuario</button></td></tr>
            <tr class="ce-planrow" data-pr="${esc(g.id)}:${esc(e.id)}" hidden><td colspan="8"><div class="ce-mods">
              <p class="note" style="margin:0 0 8px">Módulos que tiene <b>${esc(e.data.corto || e.data.razon || e.id)}</b>. Lo que no marques aparece con candado y "Contratar plan" para sus usuarios, y nadie de esta empresa puede verlo ni usarlo. Con todo marcado, también recibe los módulos que se agreguen después.</p>
              <div class="ua-quick"><button type="button" data-mq="todo">Marcar todo</button><button type="button" data-mq="nada">Quitar todo</button>
                ${es.length > 1 ? `<select data-copia aria-label="Copiar el plan de otra empresa"><option value="">Copiar de otra empresa…</option>${es.filter(o => o.id !== e.id).map(o => `<option value="${esc(o.id)}">${esc(o.data.corto || o.data.razon || o.id)} (${resumenE(g, o.id)})</option>`).join('')}</select>` : ''}</div>
              <div class="ce-grid">${secciones.map(s => `<div><b class="ce-sec">${esc(s || 'Otros')}</b>${mods.filter(m => m.seccion === s).map(m => `<label class="ua-chk"><input type="checkbox" data-mm="${esc(m.id)}"${m.id === 'inicio' ? ' checked disabled' : !planDeE(g, e.id) || planDeE(g, e.id).includes(m.id) ? ' checked' : ''}> ${esc(m.nombre)}${m.cliente ? '' : ' <span class="note">solo CORE</span>'}</label>`).join('')}</div>`).join('')}</div>
              <div class="ce-acc"><button class="pri" data-msave="${esc(g.id)}" data-e="${esc(e.id)}">Guardar plan de ${esc(e.data.corto || e.id)}</button><button data-mcancel>Cancelar</button><span class="ce-err" data-merr></span></div>
            </div></td></tr>`).join('') || '<tr><td colspan="8" class="note">Sin empresas todavía. Agrégala abajo.</td></tr>'}
        </tbody></table>
        <div class="ce-new"><span class="note">Agregar empresa a <b>${esc(g.nombre)}</b>:</span>
          <input data-ne="${esc(g.id)}" data-f="ruc" placeholder="RUC (11 dígitos)" inputmode="numeric" aria-label="RUC de la nueva empresa de ${esc(g.nombre)}">
          <input data-ne="${esc(g.id)}" data-f="razon" placeholder="Razón social" aria-label="Razón social">
          <input data-ne="${esc(g.id)}" data-f="corto" placeholder="Nombre corto (opcional)" aria-label="Nombre corto">
          <select data-ne="${esc(g.id)}" data-f="regT" aria-label="Régimen"><option>RMT</option><option>RG</option><option>RER</option><option>NRUS</option></select>
          <button class="pri" data-addemp="${esc(g.id)}">+ Agregar empresa</button><span class="ce-err" data-err="${esc(g.id)}"></span></div>
      </section>`;
    };
    el.innerHTML = `<div class="bx">
      <div class="ua-top"><div><div class="note ua-kick">Administración CORE</div><h2>Clientes y empresas</h2><p class="note">Un <b>cliente</b> agrupa una o varias empresas (RUC). Cada empresa tiene su <b>plan de módulos</b>; sus usuarios heredan ese plan y lo que no está incluido les aparece con candado.</p></div>
        <div class="ua-topb"><button id="u_x">← Volver</button></div></div>
      ${grupos.map(tarjeta).join('') || '<div class="ua-empty">Todavía no hay clientes. Crea el primero abajo.</div>'}
      <section class="ce"><h3>Nuevo cliente</h3>
        <div class="ce-new"><input id="ng_n" placeholder="Nombre (ej. Grupo Andino)" aria-label="Nombre del cliente"><input id="ng_i" placeholder="Código corto (ej. graos)" aria-label="Código corto"><button class="pri" id="ng_ok">+ Crear cliente</button><span class="ce-err" id="ng_err"></span></div></section></div>`;
    el.querySelector('#u_x').onclick = cerrarAdmin;
    el.querySelectorAll('[data-nu]').forEach(b => b.onclick = () => nuevoUsuarioPara(b.dataset.nu, null));
    el.querySelectorAll('[data-nue]').forEach(b => b.onclick = () => nuevoUsuarioPara(b.dataset.nue, b.dataset.e));
    const fila = (g, e) => el.querySelector(`[data-pr="${g}:${e}"]`);
    el.querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { const r = fila(b.dataset.pm, b.dataset.e); r.hidden = !r.hidden; });
    el.querySelectorAll('[data-mcancel]').forEach(b => b.onclick = () => abrirAdmin('emp'));
    el.querySelectorAll('[data-mq]').forEach(b => b.onclick = () => b.closest('.ce-mods').querySelectorAll('[data-mm]:not([disabled])').forEach(i => (i.checked = b.dataset.mq === 'todo')));
    el.querySelectorAll('[data-copia]').forEach(s => s.onchange = () => {
      if (!s.value) return; const [g] = s.closest('tr').dataset.pr.split(':'), x = planDeE(grupos.find(y => y.id === g), s.value);
      s.closest('.ce-mods').querySelectorAll('[data-mm]:not([disabled])').forEach(i => (i.checked = !x || x.includes(i.dataset.mm)));
    });
    el.querySelectorAll('[data-msave]').forEach(b => b.onclick = async () => {
      const gid = b.dataset.msave, e = b.dataset.e, cont = b.closest('.ce-mods'), cajas = [...cont.querySelectorAll('[data-mm]')], err = t => (cont.querySelector('[data-merr]').textContent = t);
      const marcados = cajas.filter(i => i.checked).map(i => i.dataset.mm);
      if (marcados.length <= 1) return err('Marca al menos un módulo además de Inicio.');
      const g = grupos.find(y => y.id === gid), planes = { ...(g.planes || {}) };
      if (marcados.length === cajas.length) delete planes[e]; else planes[e] = marcados;
      b.disabled = true; err('Guardando…');
      const { data: hecho, error } = await sb.from('grupos').update({ planes }).eq('id', gid).select('id');
      if (error) { b.disabled = false; return err(/planes/.test(error.message) ? 'Falta preparar la base: corre supabase/006_planes_empresa.sql en Supabase → SQL Editor.' : 'No se pudo guardar: ' + error.message); }
      if (!(hecho && hecho.length)) { b.disabled = false; return err('No se guardó: la base no permitió el cambio. Revisa que tu usuario sea Administrador CORE en Supabase.'); }
      aviso('Plan de la empresa guardado.'); abrirAdmin('emp');
    });
    el.querySelectorAll('[data-addemp]').forEach(b => b.onclick = async () => {
      const g = b.dataset.addemp, v = f => (el.querySelector(`[data-ne="${g}"][data-f="${f}"]`).value || '').trim(), err = t => (el.querySelector(`[data-err="${g}"]`).textContent = t);
      const ruc = limpiaRuc(v('ruc')), razon = v('razon'), m = rucMsg(ruc);
      if (m) return err(m); if (!razon) return err('Escribe la razón social.');
      const otro = emps.find(e => e.data && e.data.ruc === ruc);
      if (otro) return err(`Ese RUC ya está registrado en ${(grupos.find(x => x.id === otro.grupo_id) || {}).nombre || otro.grupo_id}.`);
      const usados = (EMP[g] || []).map(e => e.id);
      const cod = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !usados.includes(c)) || ('E' + Date.now().toString(36));
      const data = { id: cod, ruc, razon, corto: v('corto') || razon, regT: v('regT') || 'RMT', regL: 'GEN', giro: '', destino: true };
      b.disabled = true; err('');
      const { error } = await sb.from('registros').insert({ grupo_id: g, coleccion: 'cfg', id: cod, data });
      if (error) { b.disabled = false; return err('No se pudo crear: ' + error.message); }
      aviso('Empresa agregada.'); abrirAdmin('emp');
    });
    el.querySelector('#ng_ok').onclick = async () => {
      const nombre = el.querySelector('#ng_n').value.trim(), id = el.querySelector('#ng_i').value.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''), err = t => (el.querySelector('#ng_err').textContent = t);
      if (!nombre || !id) return err('Completa el nombre y el código.');
      if (grupos.some(x => x.id === id)) return err('Ya existe un cliente con ese código.');
      const { error } = await sb.from('grupos').insert({ id, nombre }); if (error) return err('No se pudo crear: ' + error.message);
      aviso('Cliente creado.'); abrirAdmin('emp');
    };
  }

  /* ---------- Usuarios y permisos: lista con buscador y ficha lateral para crear o editar ---------- */
  const ROL_INFO = {
    gerente_cliente: { t: 'Gerente', cls: 'r-ger', d: 'Cliente. Parte con todos los módulos y acciones de sus empresas; abajo puedes quitarle los que no deba ver.' },
    colaborador_cliente: { t: 'Colaborador', cls: 'r-col', d: 'Cliente. Solo los módulos y acciones que marques.' },
    equipo_core: { t: 'Equipo CORE', cls: 'r-eq', d: 'Personal de CORE. Vista CORE de los clientes asignados, solo los módulos que marques.' },
    admin_core: { t: 'Administrador CORE', cls: 'r-adm', d: 'Acceso total a todos los clientes.' },
    pendiente: { t: 'Sin acceso', cls: 'r-pen', d: 'Existe pero no puede entrar.' } };
  const ROLES_ASIG = ['gerente_cliente', 'colaborador_cliente', 'equipo_core'];   // los únicos que se asignan desde la plataforma
  const CON_MODULOS = ['colaborador_cliente', 'equipo_core'];   // sin módulos marcados no ven nada; el gerente sin filas en "permisos" lo ve todo
  const VISTA_CLIENTE = ['gerente_cliente', 'colaborador_cliente'];   // no ven los módulos "solo CORE"
  const FILTRO = { q: '', rol: '' };
  const iniciales = s => ((s || '').replace(/@.*/, '').split(/[\s._+-]+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('') || 'U').toUpperCase();
  const aviso = t => { try { toast(t); } catch (_) { alert(t); } }; // eslint-disable-line no-undef

  function pintarUsuarios(el, X) {
    const { perfiles, asig, grupos, mods, perms, EMP, nomEmp } = X;
    const asigDe = u => asig.filter(a => a.usuario_id === u);
    const permDe = u => perms.filter(x => x.usuario_id === u && (x.ver || x.editar));
    const gNom = id => (grupos.find(g => g.id === id) || {}).nombre || id;
    const accesoDe = p => p.rol === 'admin_core' ? ['Todos los clientes'] : asigDe(p.id).map(a => {
      const es = a.empresas && a.empresas.length ? a.empresas.map(c => { const e = (EMP[a.grupo_id] || []).find(x => x.id === c); return e ? nomEmp(e) : c; }).join(', ') : 'todas las empresas';
      return `${gNom(a.grupo_id)} · ${es}`; });
    const problema = p => !p.activo || p.rol === 'admin_core' ? '' : p.rol === 'pendiente' ? 'Falta asignarle un rol' : !asigDe(p.id).length ? 'Sin cliente asignado: no podrá entrar'
      : CON_MODULOS.includes(p.rol) && !permDe(p.id).length ? 'Sin módulos habilitados' : '';
    const cuenta = r => perfiles.filter(p => !r || p.rol === r).length;
    const modsDe = rol => mods.filter(m => m.cliente || !VISTA_CLIENTE.includes(rol));
    const resumenMods = p => { const n = permDe(p.id).length, t = modsDe(p.rol).length;
      return p.rol === 'gerente_cliente' ? (n ? `${n} de ${t} módulos` : 'Todo el plan de su empresa') : CON_MODULOS.includes(p.rol) && n ? `${n} de ${t} módulos` : ''; };

    el.innerHTML = `<div class="bx">
      <div class="ua-top"><div><div class="note ua-kick">Administración CORE</div><h2>Usuarios y permisos</h2><p class="note">Quién entra a la plataforma, con qué rol y a qué clientes y empresas.</p></div>
        <div class="ua-topb"><button id="u_x">← Volver</button><button class="pri" id="ua_new">+ Nuevo usuario</button></div></div>
      <div class="ua-bar"><input id="ua_q" type="search" placeholder="Buscar por nombre o correo" value="${esc(FILTRO.q)}" aria-label="Buscar usuario"><div class="ua-tabs" id="ua_tabs"></div></div>
      <div id="ua_list"></div></div>`;

    const fila = p => {
      const R = ROL_INFO[p.rol] || ROL_INFO.pendiente, pr = problema(p), rm = resumenMods(p);
      return `<button class="ua-row" data-ed="${esc(p.id)}" title="Editar ${esc(p.email)}">
        <span class="ua-u"><span class="ua-av ${R.cls}">${esc(iniciales(p.nombre || p.email))}</span><span class="ua-who"><b>${esc(p.nombre || p.email.replace(/@.*/, ''))}${p.id === S.user.id ? ' <em>(tú)</em>' : ''}</b><small>${esc(p.email)}</small></span></span>
        <span><span class="ua-chip ${R.cls}">${R.t}</span></span>
        <span class="ua-acc">${accesoDe(p).map(a => `<span>${esc(a)}</span>`).join('')}${rm ? `<small>${rm}</small>` : ''}${pr ? `<span class="ua-warn">⚠ ${pr}</span>` : ''}</span>
        <span class="ua-est${p.activo ? '' : ' off'}"><i></i>${p.activo ? 'Activo' : 'Inactivo'}</span>
        <span class="ua-go">Editar ›</span></button>`;
    };
    const pintarLista = () => {
      const q = FILTRO.q.trim().toLowerCase();
      const vis = perfiles.filter(p => (!FILTRO.rol || p.rol === FILTRO.rol) && (!q || (p.email + ' ' + (p.nombre || '')).toLowerCase().includes(q)));
      el.querySelector('#ua_list').innerHTML = vis.length
        ? `<div class="ua-list"><div class="ua-row ua-hd"><span>Usuario</span><span>Rol</span><span>Clientes y empresas</span><span>Estado</span><span></span></div>${vis.map(fila).join('')}</div>`
        : `<div class="ua-empty">${perfiles.length ? 'Ningún usuario coincide con la búsqueda.' : 'Todavía no hay usuarios. Crea el primero con "+ Nuevo usuario".'}</div>`;
      el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => ficha(perfiles.find(p => p.id === b.dataset.ed)));
    };
    const pintarTabs = () => {
      el.querySelector('#ua_tabs').innerHTML = [['', 'Todos']].concat(Object.keys(ROL_INFO).filter(cuenta).map(r => [r, ROL_INFO[r].t]))
        .map(([r, t]) => `<button class="ua-tab${FILTRO.rol === r ? ' on' : ''}" data-rol="${r}">${t} <span>${cuenta(r)}</span></button>`).join('');
      el.querySelectorAll('[data-rol]').forEach(b => b.onclick = () => { FILTRO.rol = b.dataset.rol; pintarTabs(); pintarLista(); });
    };
    if (FILTRO.rol && !cuenta(FILTRO.rol)) FILTRO.rol = '';
    pintarTabs(); pintarLista();
    el.querySelector('#ua_q').oninput = e => { FILTRO.q = e.target.value; pintarLista(); };
    el.querySelector('#u_x').onclick = cerrarAdmin;
    el.querySelector('#ua_new').onclick = () => ficha(null);
    if (PRESET) { const pr = PRESET; PRESET = null; ficha(null, pr); }

    /* Ficha lateral: p = usuario a editar, o null para crear uno o varios nuevos (preset = {grupo, empresa} ya marcados). */
    function ficha(p, preset) {
      const nuevo = !p, yo = !nuevo && p.id === S.user.id, esAdm = !nuevo && p.rol === 'admin_core';
      const mis = !nuevo ? asigDe(p.id) : preset && grupos.some(g => g.id === preset.grupo)
        ? [{ grupo_id: preset.grupo, empresas: preset.empresa && (EMP[preset.grupo] || []).length > 1 ? [preset.empresa] : null }] : [];
      const miPerm = nuevo ? {} : Object.fromEntries(permDe(p.id).map(x => [x.modulo, x]));
      const ACC = ['ver', 'descargar', 'editar'];
      const rolIni = !nuevo && ROLES_ASIG.includes(p.rol) ? p.rol : '';
      const tarjeta = (name, val, on, t, d) => `<label class="ua-role${on ? ' sel' : ''}"><input type="radio" name="${name}" value="${val}"${on ? ' checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`;
      const cliente = g => {
        const a = mis.find(x => x.grupo_id === g.id), alg = !!(a && a.empresas && a.empresas.length), es = EMP[g.id] || [], rn = 'ua_al_' + g.id;
        return `<div class="ua-cli${a ? ' on' : ''}${alg ? ' alg' : ''}" data-cli="${esc(g.id)}">
          <label class="ua-chk"><input type="checkbox" data-g${a ? ' checked' : ''}> <b>${esc(g.nombre)}</b> <span class="note">${es.length} empresa${es.length === 1 ? '' : 's'}</span></label>
          <div class="ua-sub">
            <label class="ua-chk"><input type="radio" name="${esc(rn)}" value="todas"${alg ? '' : ' checked'}> Todas sus empresas <span class="note">(incluye las que se agreguen después)</span></label>
            <label class="ua-chk"><input type="radio" name="${esc(rn)}" value="alg"${alg ? ' checked' : ''}> Solo algunas</label>
            <div class="ua-emps">${es.map(e => `<label class="ua-chk"><input type="checkbox" data-e="${esc(e.id)}"${alg && a.empresas.includes(e.id) ? ' checked' : ''}> ${esc(nomEmp(e))}</label>`).join('') || '<span class="note">Este cliente aún no tiene empresas.</span>'}</div>
          </div></div>`;
      };
      // Checklist de módulos agrupado como el menú: la fila de cada sección marca o quita la sección completa.
      const modulo = m => `<tr data-m="${esc(m.id)}" data-sec="${esc(m.seccion)}" data-cliente="${m.cliente ? 1 : 0}"><td>${esc(m.nombre)}${m.cliente ? '' : ' <span class="note">solo CORE</span>'}</td>${ACC.map(k => `<td><input type="checkbox" data-k="${k}" aria-label="${k} ${esc(m.nombre)}"></td>`).join('')}</tr>`;
      const checklist = [...new Set(mods.map(m => m.seccion))].map(s => `<tr class="ua-sh" data-sec-h="${esc(s)}"><th scope="row">${esc(s || 'Otros')}</th>${ACC.map(k => `<th><input type="checkbox" data-sk="${k}" aria-label="${k} toda la sección ${esc(s)}"></th>`).join('')}</tr>${mods.filter(m => m.seccion === s).map(modulo).join('')}`).join('');

      const genClave = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; return [...crypto.getRandomValues(new Uint32Array(12))].map(x => A[x % A.length]).join(''); };
      const persona = () => `<div class="ua-p"><input data-pe="email" type="email" placeholder="persona@empresa.com" autocomplete="off" aria-label="Correo">
        <input data-pe="nombre" type="text" placeholder="Nombre y apellido" autocomplete="off" aria-label="Nombre">
        <input data-pe="clave" type="text" value="${genClave()}" autocomplete="off" aria-label="Contraseña temporal" title="Contraseña temporal (mínimo 8 caracteres)">
        <button type="button" class="ua-prm" aria-label="Quitar esta persona" title="Quitar">×</button></div>`;
      const w = document.createElement('div'); w.id = 'ua_f';
      w.innerHTML = `<div class="ua-scrim"></div><aside class="ua-dw" role="dialog" aria-modal="true" aria-labelledby="ua_t">
        <header><div><h2 id="ua_t">${nuevo ? 'Nuevo usuario' : 'Editar usuario'}</h2><div class="note" id="ua_sub">${nuevo ? 'Completa los datos, elige el rol, a qué empresas entrará y qué módulos verá.' : esc(p.email)}</div></div><button class="ua-x" id="ua_x" aria-label="Cerrar">×</button></header>
        <div class="ua-body">
          ${nuevo ? `<section class="ua-sec"><h3>Personas <span class="note" id="ua_pc"></span></h3>
            <p class="note" style="margin:0 0 8px">Puedes crear varias a la vez, por ejemplo 3 usuarios para la misma empresa. Todas tendrán el rol, las empresas y los módulos que elijas abajo.</p>
            <div id="ua_ps">${persona()}</div>
            <button type="button" id="ua_padd" style="margin-top:8px">+ Agregar otra persona</button>
          </section>` : `<section class="ua-sec"><h3>Datos de la persona</h3>
            <div class="ua-grid"><div><label class="ua-l" for="ua_em">Correo (con el que entra)</label><input id="ua_em" type="email" value="${esc(p.email)}" autocomplete="off"></div>
              <div><label class="ua-l" for="ua_n">Nombre</label><input id="ua_n" type="text" value="${esc(p.nombre)}" placeholder="Nombre y apellido" autocomplete="off"></div></div>
            <label class="ua-chk"><input type="checkbox" id="ua_act"${p.activo ? ' checked' : ''}${yo ? ' disabled' : ''}> Usuario activo <span class="note">${yo ? '(no puedes desactivar tu propio usuario)' : '(si lo desmarcas, no podrá entrar)'}</span></label>
          </section>
          ${ROLES_ASIG.includes(p.rol) && asigDe(p.id).length ? `<section class="ua-sec"><h3>Ver como esta persona</h3>
            <p class="note" style="margin:0 0 8px">Abre la plataforma con el menú, los módulos y los permisos exactos de ${esc(p.nombre || p.email)}, sin necesitar su contraseña. Guarda antes los cambios que hayas hecho aquí.</p>
            <button type="button" id="ua_como">Ver como ${esc(p.nombre || p.email)}</button></section>` : ''}
          <section class="ua-sec"><h3>Contraseña</h3>
            <p class="note" style="margin:0 0 8px">Si la persona olvidó su contraseña, escribe una nueva (o genera una), guárdala y entrégasela. La anterior deja de funcionar.</p>
            <div class="ua-pw"><input id="ua_rcl" type="text" placeholder="Nueva contraseña (mínimo 8 caracteres)" autocomplete="off" aria-label="Nueva contraseña"><button type="button" id="ua_rgen">Generar</button><button type="button" class="pri" id="ua_rok">Cambiar contraseña</button></div>
            <div id="ua_rmsg" role="status"></div>
          </section>`}
          ${esAdm ? '<section class="ua-sec"><div class="ua-info">Administrador CORE: tiene acceso total a todos los clientes. Este rol se asigna y se retira solo desde Supabase.</div></section>' : `
          <section class="ua-sec"><h3>Rol</h3>
            ${!nuevo && p.rol === 'pendiente' ? '<div class="ua-info warn">Este usuario todavía no tiene rol; por eso no puede entrar. Elige uno.</div>' : ''}
            <div class="ua-roles">${ROLES_ASIG.map(r => tarjeta('ua_rol', r, rolIni === r, ROL_INFO[r].t, ROL_INFO[r].d)).join('')}</div>
          </section>
          <section class="ua-sec"><h3>Clientes y empresas que verá</h3>
            ${grupos.length ? grupos.map(cliente).join('') : '<div class="ua-info warn">Aún no hay clientes. Créalos primero en "Clientes y empresas".</div>'}
          </section>
          <section class="ua-sec" id="ua_modsec"><h3>Módulos y acciones <span id="ua_mc"></span></h3>
            <div class="ua-info" id="ua_mrol">Elige un rol arriba y aquí podrás marcar qué módulos ve esta persona y qué puede hacer en cada uno.</div>
            <div class="ua-info" id="ua_plan"></div>
            <div class="ua-roles ua-alc" id="ua_alc">${tarjeta('ua_alc', 'plan', true, 'Todo el plan de sus empresas (recomendado)', 'Ve y gestiona todos los módulos que tienen sus empresas. Si cambias el plan de una empresa, lo recibe solo.')}${tarjeta('ua_alc', 'algunos', false, 'Solo algunos módulos', 'Eliges abajo qué módulos y acciones tiene, dentro del plan de sus empresas.')}</div>
            <p class="note ua-chkl" style="margin:0 0 8px">Marca lo que esta persona puede hacer en cada módulo; lo que no marques queda bloqueado y no aparece en su menú. "Editar" incluye crear y eliminar. Inicio siempre es visible. <span id="ua_mnote"></span></p>
            <div class="ua-quick ua-chkl"><button type="button" data-q="todo">Marcar todo</button><button type="button" data-q="ver">Solo lectura</button><button type="button" data-q="nada">Quitar todo</button></div>
            <table class="ua-mt ua-chkl"><thead><tr><th>Módulo</th><th>Ver</th><th>Descargar</th><th>Editar</th></tr></thead><tbody>${checklist}</tbody></table>
          </section>
          ${nuevo ? `<section class="ua-sec"><h3>Cómo entrará</h3>
            <div class="ua-roles">${tarjeta('ua_modo', 'invitar', true, 'Invitación por correo', 'Le llega un enlace y crea su propia contraseña. El plan gratuito de Supabase envía pocos correos por hora: para varias personas conviene la contraseña temporal.')}${tarjeta('ua_modo', 'clave', false, 'Contraseña temporal', 'Se genera una contraseña para cada persona (puedes cambiarla arriba) y se la entregas por un canal seguro.')}</div>
          </section>` : ''}`}
          ${!nuevo && !yo && !esAdm ? `<section class="ua-sec ua-del"><h3>Eliminar usuario</h3>
            <p class="note" style="margin:0 0 8px">Borra la cuenta: ya no podrá entrar y se quitan sus clientes y permisos. No se puede deshacer. Si solo quieres bloquearlo por un tiempo, desmarca "Usuario activo".</p>
            <button type="button" id="ua_del">Eliminar usuario</button>
            <div class="ua-info warn" id="ua_delc" hidden>¿Eliminar a <b>${esc(p.nombre || p.email)}</b> (${esc(p.email)})? Esta acción no se puede deshacer.
              <div class="ua-quick" style="margin:8px 0 0"><button type="button" class="ua-peligro" id="ua_delok">Sí, eliminar</button><button type="button" id="ua_delno">Cancelar</button></div>
              <div id="ua_delmsg" class="ua-err"></div></div>
          </section>` : ''}
        </div>
        <footer><span class="ua-err" id="ua_err" role="alert"></span><button class="pri" id="ua_s">${nuevo ? 'Crear usuario' : 'Guardar cambios'}</button><button id="ua_c">Cancelar</button></footer></aside>`;
      el.appendChild(w);
      const q = s => w.querySelector(s), qa = s => [...w.querySelectorAll(s)];
      let refrescar = false;
      const cerrar = () => { w.remove(); if (refrescar) abrirAdmin('usr'); };
      q('.ua-scrim').onclick = cerrar; q('#ua_x').onclick = cerrar; q('#ua_c').onclick = cerrar;
      w.addEventListener('keydown', e => { if (e.key === 'Escape') cerrar(); });
      const err = t => (q('#ua_err').textContent = t || '');
      const rolSel = () => esAdm ? 'admin_core' : ((q('[name=ua_rol]:checked') || {}).value || '');
      // Módulos contratados por los clientes marcados (null = sin límite). Lo no contratado no se ofrece.
      // Empresas marcadas y su plan de módulos (null = sin límite). Lo permitido es la unión de los planes de esas empresas.
      const empresasMarcadas = () => qa('.ua-cli').filter(c => c.querySelector('[data-g]').checked).flatMap(c => { const g = grupos.find(x => x.id === c.dataset.cli); if (!g) return [];
        const ids = c.classList.contains('alg') ? [...c.querySelectorAll('[data-e]:checked')].map(i => i.dataset.e) : (EMP[g.id] || []).map(e => e.id);
        return ids.map(id => { const e = (EMP[g.id] || []).find(x => x.id === id), pl = (g.planes || {})[id]; return { nombre: e ? nomEmp(e) : id, plan: Array.isArray(pl) ? pl : null }; }); });
      const permitidos = () => { const es = empresasMarcadas(); if (!es.length || es.some(e => !e.plan)) return null; return new Set(['inicio'].concat(...es.map(e => e.plan))); };
      const alcance = () => rolSel() === 'gerente_cliente' ? ((q('[name=ua_alc]:checked') || {}).value || 'plan') : 'algunos';
      const filasMod = rol => { const ok = permitidos();   // las que ese rol puede tener en esos clientes
        return qa('.ua-mt tr[data-m]').filter(tr => (tr.dataset.cliente === '1' || !VISTA_CLIENTE.includes(rol)) && (!ok || ok.has(tr.dataset.m))); };
      const caja = (tr, k) => tr.querySelector(`[data-k=${k}]`);
      // Descargar o editar exigen ver; quitar "ver" quita todo lo del módulo.
      const fijar = (tr, k, v) => { caja(tr, k).checked = v; if (k !== 'ver' && v) caja(tr, 'ver').checked = true; if (k === 'ver' && !v) ACC.forEach(a => (caja(tr, a).checked = false)); };
      let tocado = false;   // mientras no toquen el checklist, cambiar de rol trae lo guardado o lo propio del rol
      if (q('[name=ua_alc]')) { const v = !nuevo && p.rol === 'gerente_cliente' && Object.keys(miPerm).length ? 'algunos' : 'plan'; q(`[name=ua_alc][value=${v}]`).checked = true; }
      const porDefecto = r => { const todo = r === 'gerente_cliente' && !Object.keys(miPerm).length;
        qa('.ua-mt tr[data-m]').forEach(tr => ACC.forEach(k => (caja(tr, k).checked = todo || !!(miPerm[tr.dataset.m] || {})[k]))); };
      const sync = () => {
        qa('.ua-role').forEach(l => l.classList.toggle('sel', l.querySelector('input').checked));
        qa('.ua-cli').forEach(c => { c.classList.toggle('on', c.querySelector('[data-g]').checked); c.classList.toggle('alg', (c.querySelector('input[type=radio]:checked') || {}).value === 'alg'); });
        const r = rolSel(), ms = q('#ua_modsec');
        if (ms) {
          ms.classList.toggle('sin-rol', !ROLES_ASIG.includes(r)); q('.ua-mt').classList.toggle('solo-cli', VISTA_CLIENTE.includes(r));
          ms.classList.toggle('es-ger', r === 'gerente_cliente'); ms.classList.toggle('alc-plan', alcance() === 'plan');
          const em = empresasMarcadas();
          q('#ua_plan').innerHTML = em.length ? `Plan de sus empresas: ${em.map(e => `<b>${esc(e.nombre)}</b> ${e.plan ? `${e.plan.length} de ${mods.length} módulos` : 'todos los módulos'}`).join(' · ')}. Lo que no está en el plan no se puede dar; se cambia en <a href="#" id="ua_irplan">Clientes y empresas</a>.` : 'Marca arriba a qué empresas entrará para ver el plan de módulos que hereda.';
          const ir = q('#ua_irplan'); if (ir) ir.onclick = e => { e.preventDefault(); w.remove(); abrirAdmin('emp'); };
          const fs = filasMod(r), ok = permitidos();
          qa('.ua-mt tr[data-m]').forEach(tr => { const nc = !!ok && !ok.has(tr.dataset.m); tr.classList.toggle('nc', nc); if (nc) ACC.forEach(k => (caja(tr, k).checked = false)); });
          const nNc = ok ? qa('.ua-mt tr[data-m]').filter(tr => !ok.has(tr.dataset.m) && (tr.dataset.cliente === '1' || !VISTA_CLIENTE.includes(r))).length : 0;
          qa('.ua-mt tr[data-sec-h]').forEach(h => { const de = fs.filter(tr => tr.dataset.sec === h.dataset.secH); h.hidden = !de.length;
            ACC.forEach(k => { const i = h.querySelector(`[data-sk=${k}]`), n = de.filter(tr => caja(tr, k).checked).length; i.checked = !!n && n === de.length; i.indeterminate = n > 0 && n < de.length; }); });
          q('#ua_mc').textContent = alcance() === 'plan' ? '· todo el plan' : `· ${fs.filter(tr => caja(tr, 'ver').checked).length} de ${fs.length}`;
          q('#ua_mnote').textContent = nNc ? `${nNc} módulo${nNc === 1 ? '' : 's'} no aparece${nNc === 1 ? '' : 'n'} porque no está${nNc === 1 ? '' : 'n'} en el plan de sus empresas.` : '';
        }
        const ps = q('#ua_ps');
        if (ps) { const n = qa('.ua-p').length; ps.classList.toggle('con-clave', (q('[name=ua_modo]:checked') || {}).value === 'clave'); ps.classList.toggle('una', n === 1);
          q('#ua_pc').textContent = n > 1 ? `· ${n}` : ''; q('#ua_s').textContent = n > 1 ? `Crear ${n} usuarios` : 'Crear usuario'; }
      };
      w.addEventListener('change', e => {
        const t = e.target, d = t.dataset || {};
        if (d.k) { fijar(t.closest('tr'), d.k, t.checked); tocado = true; }
        if (d.sk) { const s = t.closest('tr').dataset.secH; filasMod(rolSel()).filter(tr => tr.dataset.sec === s).forEach(tr => fijar(tr, d.sk, t.checked)); tocado = true; }
        if (t.name === 'ua_rol' && !tocado) porDefecto(t.value);
        err(''); sync();
      });
      qa('[data-q]').forEach(b => b.onclick = () => { const k = b.dataset.q, fs = filasMod(rolSel());
        qa('.ua-mt tr[data-m]').forEach(tr => ACC.forEach(a => (caja(tr, a).checked = fs.includes(tr) && (k === 'todo' || (k === 'ver' && a === 'ver')))));
        tocado = true; err(''); sync(); });
      if (!esAdm) porDefecto(rolIni);
      const padd = q('#ua_padd');
      if (padd) padd.onclick = () => { q('#ua_ps').insertAdjacentHTML('beforeend', persona()); err(''); sync(); const l = qa('[data-pe=email]'); l[l.length - 1].focus(); };
      w.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.ua-prm'); if (b && qa('.ua-p').length > 1) { b.closest('.ua-p').remove(); err(''); sync(); } });
      // Cambiar la contraseña de un usuario existente: la define el administrador y se la entrega (función "usuarios", accion "clave").
      const rok = q('#ua_rok');
      if (rok) {
        const rmsg = h => (q('#ua_rmsg').innerHTML = h);
        q('#ua_rgen').onclick = () => { q('#ua_rcl').value = genClave(); rmsg(''); };
        rok.onclick = async () => {
          const clave = q('#ua_rcl').value;
          if (clave.length < 8) return rmsg('<span class="ua-err">La contraseña debe tener al menos 8 caracteres.</span>');
          rok.disabled = true; rok.textContent = 'Cambiando…'; rmsg('');
          const { data, error } = await sb.functions.invoke('usuarios', { body: { accion: 'clave', usuario_id: p.id, clave } });
          rok.disabled = false; rok.textContent = 'Cambiar contraseña';
          let t = data && data.error || '';
          if (error) {
            t = error.message || ''; try { const j = await error.context.json(); if (j && j.error) t = j.error; } catch (_) {}
            if (/Failed to send|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(t + (error.name || ''))) t = 'no responde la función "usuarios" en Supabase (Edge Functions).';
          }
          if (/correo no es válido/i.test(t)) t = 'la función "usuarios" en Supabase es la versión anterior: hay que volver a desplegarla con el código nuevo.';
          if (t) return rmsg(`<span class="ua-err">No se pudo cambiar: ${esc(t)}</span>`);
          const url = location.origin + '/';
          rmsg(`<div class="ua-cred" style="margin-top:10px"><div><span>Dirección</span><b>${esc(url)}</b></div><div><span>Correo</span><b>${esc(p.email)}</b></div><div><span>Contraseña</span><b>${esc(clave)}</b></div></div>
            <div class="ua-quick" style="margin-top:8px"><button type="button" id="ua_rcp">Copiar datos de acceso</button></div><p class="note" style="margin:0">Listo: la contraseña ya cambió. Entrégasela por un canal seguro.</p>`);
          q('#ua_rcl').value = '';
          q('#ua_rcp').onclick = async e => { try { await navigator.clipboard.writeText(`CORE · ${url}
Correo: ${p.email}
Contraseña: ${clave}`); e.target.textContent = 'Copiado ✓'; } catch (_) { e.target.textContent = 'No se pudo copiar: selecciónalos a mano'; } };
        };
      }
      const fn = async body => {   // llama a la función "usuarios" y devuelve el texto del error ('' si salió bien)
        const { data, error } = await sb.functions.invoke('usuarios', { body });
        let t = data && data.error || '';
        if (error) {
          t = error.message || ''; try { const j = await error.context.json(); if (j && j.error) t = j.error; } catch (_) {}
          if (/Failed to send|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(t + (error.name || ''))) t = 'no responde la función "usuarios" en Supabase (Edge Functions).';
        }
        if (/correo no es válido/i.test(t)) t = 'la función "usuarios" en Supabase es la versión anterior: hay que volver a desplegarla con el código nuevo.';
        return { t, data };
      };
      const como = q('#ua_como');
      if (como) como.onclick = () => { const gs = asigDe(p.id).map(a => a.grupo_id), g = gs.includes(S.grupo) ? S.grupo : gs[0];
        try { localStorage.setItem('core.como', p.id); localStorage.setItem('core.vista', 'cliente'); localStorage.setItem('core.grupo', g); } catch (_) {}
        location.hash = ''; location.reload(); };
      const del = q('#ua_del');
      if (del) {
        del.onclick = () => { q('#ua_delc').hidden = false; del.hidden = true; };
        q('#ua_delno').onclick = () => { q('#ua_delc').hidden = true; del.hidden = false; };
        q('#ua_delok').onclick = async () => {
          const b = q('#ua_delok'); b.disabled = true; b.textContent = 'Eliminando…';
          const { t } = await fn({ accion: 'eliminar', usuario_id: p.id });
          if (t) { b.disabled = false; b.textContent = 'Sí, eliminar'; q('#ua_delmsg').textContent = 'No se pudo eliminar: ' + t; return; }
          w.remove(); aviso('Usuario eliminado.'); abrirAdmin('usr');
        };
      }
      sync(); setTimeout(() => { const f = q('[data-pe=email]') || q('#ua_n'); if (f) f.focus(); }, 60);

      const leerAcceso = () => qa('.ua-cli').filter(c => c.querySelector('[data-g]').checked).map(c => { const alg = c.classList.contains('alg'); return { grupo: c.dataset.cli, alg, empresas: alg ? [...c.querySelectorAll('[data-e]:checked')].map(i => i.dataset.e) : null }; });
      const leerModulos = (uid, rol) => filasMod(rol)
        .map(tr => ({ usuario_id: uid, modulo: tr.dataset.m, ver: caja(tr, 'ver').checked, descargar: caja(tr, 'descargar').checked, editar: caja(tr, 'editar').checked }))
        .filter(f => f.ver || f.descargar || f.editar);
      // Gerente con todo marcado = acceso total: se guarda sin filas en "permisos" (así también recibe los módulos nuevos).
      const esTotal = (rol, filas) => rol === 'gerente_cliente' && filas.length === filasMod(rol).length && filas.every(f => f.ver && f.descargar && f.editar);

      q('#ua_s').onclick = async () => {
        const btn = q('#ua_s'), rol = rolSel(), acc = esAdm ? [] : leerAcceso(), modo = nuevo ? q('[name=ua_modo]:checked').value : '';
        const gente = nuevo
          ? qa('.ua-p').map(f => ({ email: f.querySelector('[data-pe=email]').value.trim().toLowerCase(), nombre: f.querySelector('[data-pe=nombre]').value.trim(), clave: modo === 'clave' ? f.querySelector('[data-pe=clave]').value : '' }))
          : [{ email: q('#ua_em').value.trim().toLowerCase(), nombre: q('#ua_n').value.trim(), clave: '' }];
        const cambiaCorreo = !nuevo && gente[0].email !== (p.email || '').toLowerCase();
        if (cambiaCorreo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gente[0].email)) return err('Escribe un correo válido.');
        if (cambiaCorreo && perfiles.some(y => y.id !== p.id && (y.email || '').toLowerCase() === gente[0].email)) return err('Ese correo ya lo usa otro usuario.');
        const varias = gente.length > 1, de = (x, i) => varias ? ` (persona ${i + 1}${x.email ? ': ' + x.email : ''})` : '';
        for (const [i, x] of gente.entries()) {
          if (nuevo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)) return err('Escribe un correo válido' + de(x, i) + '.');
          if (nuevo && perfiles.some(y => (y.email || '').toLowerCase() === x.email)) return err('Ese correo ya tiene usuario' + de(x, i) + '.');
          if (nuevo && gente.findIndex(y => y.email === x.email) !== i) return err('Ese correo está repetido' + de(x, i) + '.');
          if (!x.nombre) return err('Escribe el nombre de la persona' + de(x, i) + '.');
          if (nuevo && modo === 'clave' && x.clave.length < 8) return err('La contraseña temporal debe tener al menos 8 caracteres' + de(x, i) + '.');
        }
        if (!esAdm) {
          if (!rol) return err('Elige un rol.');
          if (!acc.length) return err('Marca al menos un cliente.');
          const sinE = acc.find(a => a.alg && !a.empresas.length);
          if (sinE) return err(`Marca al menos una empresa de ${gNom(sinE.grupo)}, o elige "Todas sus empresas".`);
          if (alcance() !== 'plan' && !leerModulos('', rol).length) return err('Marca al menos un módulo, o elige "Todo el plan de sus empresas".');
        }
        const rotulo = btn.textContent; btn.disabled = true; err('');
        const fallo = t => { btn.disabled = false; btn.textContent = rotulo; err(t); };
        if (cambiaCorreo) {
          btn.textContent = 'Cambiando correo…';
          const { t } = await fn({ accion: 'correo', usuario_id: p.id, email: gente[0].email });
          if (t) return fallo('No se pudo cambiar el correo: ' + t);
          refrescar = true;
        }
        const hechos = [], fallas = [];
        for (const [i, x] of gente.entries()) {
          btn.textContent = nuevo ? (varias ? `Creando ${i + 1} de ${gente.length}…` : 'Creando…') : 'Guardando…';
          let id = nuevo ? '' : p.id, reparar = false;
          if (nuevo) {
            const { data, error } = await sb.functions.invoke('usuarios', { body: { email: x.email, nombre: x.nombre, rol, grupo: acc[0].grupo, empresas: acc[0].empresas, modo, clave: x.clave, redirectTo: location.origin + '/' } });
            let t = '';
            if (error) {
              t = error.message || ''; try { const j = await error.context.json(); if (j && j.error) t = j.error; } catch (_) {}
              const det = (error.name || '') + ': ' + (error.message || '') + (error.context && error.context.status ? ' (HTTP ' + error.context.status + ')' : '');
              if (/Failed to send|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(t + det)) t = 'no responde la función "usuarios" en Supabase (Edge Functions). Detalle: ' + det;
            } else if (data && data.error) t = data.error;
            if (t) { fallas.push({ ...x, motivo: 'no se creó: ' + t }); continue; }
            id = data.id; reparar = !!data.aviso; refrescar = true;   // "aviso": la función creó la cuenta pero no pudo guardar rol o cliente; se completa aquí
          }
          const errores = [], anota = r => { if (r && r.error) errores.push(r.error.message); };
          if (!nuevo || reparar) {
            const upd = { nombre: x.nombre }; if (nuevo) upd.activo = true; else if (!yo) upd.activo = q('#ua_act').checked; if (!esAdm) upd.rol = rol;
            anota(await sb.from('perfiles').update(upd).eq('id', id));
          }
          if (!esAdm) {
            for (const g of grupos) {
              const a = acc.find(y => y.grupo === g.id);
              if (a) { if (nuevo && !reparar && g.id === acc[0].grupo) continue; anota(await sb.from('asignaciones').upsert({ usuario_id: id, grupo_id: g.id, empresas: a.empresas })); }
              else if (mis.some(y => y.grupo_id === g.id) && !nuevo) anota(await sb.from('asignaciones').delete().eq('usuario_id', id).eq('grupo_id', g.id));
            }
            const filas = leerModulos(id, rol);
            anota(await sb.from('permisos').delete().eq('usuario_id', id));
            if (alcance() !== 'plan' && !esTotal(rol, filas)) anota(await sb.from('permisos').insert(filas));
          }
          if (errores.length) { refrescar = true; if (!nuevo) return fallo('No se pudo guardar todo: ' + errores[0] + '. Cierra y revisa la lista.'); fallas.push({ ...x, motivo: 'se creó, pero no se guardó todo (' + errores[0] + '): ábrelo en la lista y pulsa Guardar cambios' }); continue; }
          hechos.push(x);
        }
        if (!nuevo) { w.remove(); aviso('Cambios guardados.'); return abrirAdmin('usr'); }
        if (!hechos.length) return fallo(fallas.map(f => `${f.email}: ${f.motivo}`).join(' · '));
        const url = location.origin + '/';
        q('#ua_sub').textContent = hechos.length === 1 ? hechos[0].email : `${hechos.length} usuarios`;
        q('.ua-body').innerHTML = `<div class="ua-done"><div class="ua-tick">✓</div><h3>${hechos.length === 1 ? 'Usuario creado' : hechos.length + ' usuarios creados'}</h3>
          <p>${ROL_INFO[rol].t} · ${acc.map(a => esc(gNom(a.grupo))).join(', ')}</p>
          ${modo === 'clave' ? `<div class="ua-cred"><div><span>Dirección</span><b>${esc(url)}</b></div>${hechos.map(x => `<div><span>${esc(x.nombre)}<br>${esc(x.email)}</span><b>${esc(x.clave)}</b></div>`).join('')}</div>
            <button type="button" id="ua_cp">Copiar datos de acceso</button><p class="note">Entrégalos por un canal seguro, a cada persona solo los suyos. Las contraseñas no se volverán a mostrar.</p>`
          : `<p>Se envió una invitación a ${hechos.map(x => `<b>${esc(x.email)}</b>`).join(', ')}.</p><p class="note">Pídeles que revisen también la carpeta de spam. El enlace les permite crear su contraseña.</p>`}
          ${fallas.length ? `<div class="ua-info warn" style="text-align:left;width:100%">No se pudo con ${fallas.length === 1 ? 'esta persona' : 'estas personas'}:<br>${fallas.map(f => `<b>${esc(f.email)}</b>: ${esc(f.motivo)}`).join('<br>')}</div>` : ''}</div>`;
        q('.ua-dw>footer').innerHTML = '<button class="pri" id="ua_ok">Listo</button>'; q('#ua_ok').onclick = cerrar;
        const cp = q('#ua_cp');
        if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(`CORE · ${url}\n` + hechos.map(x => `${x.nombre} · Correo: ${x.email} · Contraseña temporal: ${x.clave}`).join('\n')); cp.textContent = 'Copiado ✓'; } catch (_) { cp.textContent = 'No se pudo copiar: selecciónalos a mano'; } };
      };
    }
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
      // Solo llegan las áreas contratadas (función base_plan en Supabase); el plan completo no se puede leer directo.
      const { data } = await sb.rpc('base_plan', { p_grupo: S.grupo });
      // eslint-disable-next-line no-undef
      if (data && typeof data === 'object' && typeof BASE !== 'undefined') { const b = { ...data }; delete b.id; Object.assign(BASE, b); }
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
