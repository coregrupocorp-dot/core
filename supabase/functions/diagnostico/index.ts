// CORE · Función "diagnostico" para la landing pública del Diagnóstico 360°.
// Acciones (POST JSON):
//   {accion:"ruc", ruc}                         → datos públicos de SUNAT: Decolecta → ApisTED → apis.net.pe (con caché de 30 días)
//   {accion:"lead", ...}                        → guarda el resultado y los datos de contacto
//   {accion:"subir", lead_id, nombre, tipo, tam} → URL firmada para subir un documento privado
//   {accion:"doc_ok", lead_id, path, nombre}    → registra el documento subido
// Secrets: DECOLECTA_TOKEN y/o APISTED_API_TOKEN (al menos uno; con ambos, Decolecta va primero y ApisTED respalda), DIAG_ORIGENES (opcional, dominios permitidos separados por coma),
//          DIAG_LIMITE_DIA (opcional, consultas nuevas a Decolecta por día; por defecto 150).
// Desactivar "Enforce JWT verification" en la configuración de la función: la llaman visitantes sin sesión.
// Tablas y bucket: supabase/008_diagnostico.sql. Copia traída desde Supabase (versión 4) el 24/11/2026.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const ORIGENES = (Deno.env.get("DIAG_ORIGENES") ?? "*").split(",").map((s) => s.trim()).filter(Boolean);
const LIMITE_DIA = Number(Deno.env.get("DIAG_LIMITE_DIA") ?? "150");
const BUCKET = "diag-documentos";
const EXT_OK = /\.(pdf|xlsx?|jpe?g|png)$/i;

function headers(req: Request) {
  const o = req.headers.get("origin") ?? "";
  const permitido = ORIGENES.includes("*") || ORIGENES.includes(o);
  return {
    "Access-Control-Allow-Origin": permitido ? (o || "*") : ORIGENES[0] ?? "",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}
const res = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: headers(req) });
const err = (req: Request, code: string, error: string, status = 400) => res(req, { ok: false, code, error }, status);

function rucValido(r: string) {
  if (!/^\d{11}$/.test(r) || !["10", "15", "16", "17", "20"].includes(r.slice(0, 2))) return false;
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let s = 0;
  for (let k = 0; k < 10; k++) s += +r[k] * w[k];
  let d = 11 - (s % 11);
  if (d === 10) d = 0;
  if (d === 11) d = 1;
  return d === +r[10];
}
async function hash(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t + "core-diag"));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
const txt = (v: unknown, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : null);

// ---- Fuentes de datos del RUC (en este orden) ----
//  1) Decolecta  GET  /v1/sunat/ruc/full                 → ficha completa + número de trabajadores
//  2) ApisTED    POST /api/sunat/consultar-contribuyente → actividad, contabilidad, facturación, ubicación (sin clave SOL)
//  3) apis.net.pe (gratis, sin clave)                    → solo nombre, estado, condición y ubicación (dato parcial)
// Si una fuente falla (token vencido, plan sin acceso, límite o caída), se pasa a la siguiente.
type Ficha = Record<string, unknown>;
const NO_ENCONTRADO = Symbol("no_encontrado");
type Resultado = Ficha | typeof NO_ENCONTRADO | null;

async function pedir(url: string, init: RequestInit, ms = 10000): Promise<Response | null> {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } catch (_) { return null; } finally { clearTimeout(to); }
}

async function viaDecolecta(ruc: string): Promise<Resultado> {
  const token = Deno.env.get("DECOLECTA_TOKEN")?.trim();
  if (!token) return null;
  const r = await pedir(`https://api.decolecta.com/v1/sunat/ruc/full?numero=${ruc}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r) return null;
  if (r.status === 404 || r.status === 422) return NO_ENCONTRADO;
  if (!r.ok) return null; // 401/403 (token o plan), 429 (límite), 5xx: se prueba la siguiente fuente
  const j = await r.json();
  if (!j?.razon_social) return null;
  return {
    ok: true, ruc,
    razonSocial: j.razon_social ?? "",
    estado: j.estado ?? "", condicion: j.condicion ?? "",
    tipo: j.tipo ?? "", actividad: j.actividad_economica ?? "",
    trabajadores: j.numero_trabajadores != null && j.numero_trabajadores !== "" ? Number(j.numero_trabajadores) : null,
    contabilidad: j.tipo_contabilidad ?? "", facturacion: j.tipo_facturacion ?? "",
    comercioExterior: j.comercio_exterior ?? "",
    distrito: j.distrito ?? "", departamento: j.departamento ?? "",
    buenContribuyente: !!j.es_buen_contribuyente, agenteRetencion: !!j.es_agente_retencion,
  };
}

async function viaApisted(ruc: string): Promise<Resultado> {
  const token = Deno.env.get("APISTED_API_TOKEN")?.trim().replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const r = await pedir("https://apisted.com/api/sunat/consultar-contribuyente", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ruc }),
  }, 15000);
  if (!r) return null;
  if (r.status === 404 || r.status === 422) return NO_ENCONTRADO;
  if (!r.ok) return null;
  const j = await r.json();
  if (!j?.razon_social) return null;
  const act = Array.isArray(j.actividades_economicas) && j.actividades_economicas[0] ? String(j.actividades_economicas[0].descripcion ?? "") : "";
  const padrones = (Array.isArray(j.padrones) ? j.padrones : []).map((x: any) => String(x?.descripcion ?? "")).join(" | ");
  const u = j.ubigeo_sunat ?? {};
  return {
    ok: true, ruc,
    razonSocial: j.razon_social ?? "",
    estado: j.estado ?? "", condicion: j.condicion ?? "",
    tipo: j.tipo_contribuyente ?? "",
    actividad: act.replace(/^\s*\d{3,5}\s*[-–]\s*/, ""),
    trabajadores: null, // ApisTED no entrega el número de trabajadores
    contabilidad: j.sistema_contabilidad ?? "", facturacion: j.sistema_emision_comprobante ?? "",
    comercioExterior: j.actividad_comercio_exterior ?? "",
    distrito: u.distrito ?? "", departamento: u.departamento ?? "",
    buenContribuyente: /buen contribuyente/i.test(padrones), agenteRetencion: /agente de retenci/i.test(padrones),
  };
}

async function viaRespaldo(ruc: string): Promise<Resultado> {
  const r = await pedir(`https://api.apis.net.pe/v1/ruc?numero=${ruc}`, {});
  if (!r) return null;
  if (r.status === 400 || r.status === 404 || r.status === 422) return NO_ENCONTRADO;
  if (!r.ok) return null;
  const j = await r.json();
  if (!j?.nombre) return null;
  return {
    ok: true, ruc, parcial: true,
    razonSocial: j.nombre ?? "", estado: j.estado ?? "", condicion: j.condicion ?? "",
    tipo: "", actividad: "", trabajadores: null, contabilidad: "", facturacion: "", comercioExterior: "",
    distrito: j.distrito ?? "", departamento: j.departamento ?? "",
    buenContribuyente: false, agenteRetencion: false,
  };
}

async function consultarRuc(req: Request, ruc: string) {
  if (!rucValido(ruc)) return err(req, "ruc_invalido", "RUC no válido");
  // Caché: 30 días; los datos parciales (solo respaldo) se renuevan al día siguiente para no perder los completos
  const { data: c } = await sb.from("diag_ruc_cache").select("data, consultado").eq("ruc", ruc).maybeSingle();
  if (c) {
    const edad = Date.now() - new Date(c.consultado).getTime();
    if (edad < (c.data?.parcial ? 864e5 : 30 * 864e5)) return res(req, { ok: true, data: c.data, cache: true });
  }

  if (!Deno.env.get("DECOLECTA_TOKEN") && !Deno.env.get("APISTED_API_TOKEN")) {
    return err(req, "sin_token", "Falta DECOLECTA_TOKEN o APISTED_API_TOKEN", 500);
  }
  const hoy = new Date().toISOString().slice(0, 10);
  const { data: usadas } = await sb.rpc("diag_contar", { p_dia: hoy });
  if (typeof usadas === "number" && usadas > LIMITE_DIA) return err(req, "limite", "Límite diario de consultas alcanzado", 429);

  for (const fuente of [viaDecolecta, viaApisted, viaRespaldo]) {
    const d = await fuente(ruc);
    if (d === NO_ENCONTRADO) return err(req, "ruc_no_encontrado", "SUNAT no devolvió datos", 404);
    if (d) {
      await sb.from("diag_ruc_cache").upsert({ ruc, data: d, consultado: new Date().toISOString() });
      return res(req, { ok: true, data: d });
    }
  }
  return err(req, "proveedor", "Ninguna fuente de SUNAT respondió. Intenta de nuevo en unos minutos.", 502);
}

async function guardarLead(req: Request, b: Record<string, any>) {
  if (b.hp) return res(req, { ok: true, id: crypto.randomUUID() }); // bot: se ignora en silencio
  const c = b.contacto ?? {};
  if (!c.consentimiento) return err(req, "sin_consentimiento", "Falta el consentimiento");
  if (!/^(\+?51)?9\d{8}$/.test(String(c.whatsapp ?? ""))) return err(req, "whatsapp", "WhatsApp no válido");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(c.email ?? ""))) return err(req, "email", "Correo no válido");
  if (!rucValido(String(b.ruc ?? ""))) return err(req, "ruc_invalido", "RUC no válido");
  if (JSON.stringify(b).length > 60000) return err(req, "grande", "Datos demasiado grandes");
  const ip = await hash(req.headers.get("x-forwarded-for")?.split(",")[0] ?? "sin-ip");
  const { count } = await sb.from("diag_leads").select("id", { count: "exact", head: true })
    .eq("ip_hash", ip).gte("creado", new Date(Date.now() - 3600e3).toISOString());
  if ((count ?? 0) >= 6) return err(req, "muchos", "Demasiados envíos, intenta más tarde", 429);
  const r = b.resultado ?? {};
  const { data, error } = await sb.from("diag_leads").insert({
    origen: txt(b.origen, 60), campana: txt(b.campana, 60), ruc: b.ruc, razon_social: txt(b.razon_social),
    nombre: txt(c.nombre, 120), empresa: txt(c.empresa, 160), whatsapp: txt(c.whatsapp, 15), email: txt(c.email, 160),
    cargo: txt(c.cargo, 20), contabilidad: txt(c.contabilidad, 20), consentimiento: true,
    indice: Number.isFinite(r.indice) ? r.indice : null,
    libertad: Number.isFinite(r.libertad) ? r.libertad : null,
    ruta: txt(r.ruta, 20), respuestas: b.respuestas ?? null, resultado: r, sunat: b.sunat ?? null,
    duracion_seg: Number.isFinite(b.duracion_seg) ? b.duracion_seg : null, ip_hash: ip,
  }).select("id").single();
  if (error) return err(req, "bd", error.message, 500);
  return res(req, { ok: true, id: data.id });
}

async function leadVigente(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return false;
  const { data } = await sb.from("diag_leads").select("creado").eq("id", id).maybeSingle();
  return !!data && Date.now() - new Date(data.creado).getTime() < 48 * 3600e3;
}

async function urlSubida(req: Request, b: Record<string, any>) {
  const id = String(b.lead_id ?? "");
  if (!(await leadVigente(id))) return err(req, "lead", "Resultado no encontrado o vencido", 404);
  const nombre = String(b.nombre ?? "documento").normalize("NFD").replace(/[^\w.\-]+/g, "_").slice(-80);
  if (!EXT_OK.test(nombre)) return err(req, "tipo", "Solo PDF, Excel o imagen");
  if (!(Number(b.tam) > 0 && Number(b.tam) <= 10 * 1024 * 1024)) return err(req, "tam", "Máximo 10 MB");
  const { count } = await sb.from("diag_documentos").select("id", { count: "exact", head: true }).eq("lead_id", id);
  if ((count ?? 0) >= 5) return err(req, "muchos", "Máximo 5 documentos");
  const path = `${id}/${Date.now()}_${nombre}`;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) return err(req, "storage", error.message, 500);
  return res(req, { ok: true, signedUrl: data.signedUrl, path: data.path });
}

async function docOk(req: Request, b: Record<string, any>) {
  const id = String(b.lead_id ?? ""), path = String(b.path ?? "");
  if (!(await leadVigente(id)) || !path.startsWith(id + "/")) return err(req, "lead", "Datos no válidos", 404);
  const { error } = await sb.from("diag_documentos").insert({ lead_id: id, path, nombre: txt(b.nombre, 120) });
  if (error) return err(req, "bd", error.message, 500);
  return res(req, { ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(req) });
  if (req.method !== "POST") return err(req, "metodo", "Usa POST", 405);
  const o = req.headers.get("origin") ?? "";
  if (!ORIGENES.includes("*") && o && !ORIGENES.includes(o)) return err(req, "origen", "Origen no permitido", 403);
  let b: Record<string, any>;
  try { b = await req.json(); } catch (_) { return err(req, "json", "Cuerpo no válido"); }
  try {
    switch (b.accion) {
      case "ruc": return await consultarRuc(req, String(b.ruc ?? ""));
      case "lead": return await guardarLead(req, b);
      case "subir": return await urlSubida(req, b);
      case "doc_ok": return await docOk(req, b);
      default: return err(req, "accion", "Acción no válida");
    }
  } catch (e) {
    return err(req, "interno", String((e as Error)?.message ?? e), 500);
  }
});
