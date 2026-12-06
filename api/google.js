// Keeps the Google Drive session alive without asking the user to sign in every hour.
// The browser gets a one-time code from Google; this function trades it for a refresh token
// (which needs the client secret), encrypts it and hands the sealed blob back to the app.
// Later the app sends the blob to get a fresh access token. Nothing is stored here.
import crypto from "node:crypto";

const CLIENT_ID = "189082959857-26q9eu1l23d4ku5o9cfoas1khm8f9qha.apps.googleusercontent.com";
const ORIGINS = [/^https:\/\/claquete[\w-]*\.vercel\.app$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, /^app:\/\//];
const REDIRECTS = new Set(["postmessage", "http://localhost:47833/cb"]);

const key = () => crypto.createHash("sha256").update(process.env.CLAQUETE_KEY || "").digest();

function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

function open(blob) {
  const raw = Buffer.from(String(blob), "base64url");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

function cors(req) {
  const origin = req.headers.get("origin") || "";
  return ORIGINS.some((r) => r.test(origin))
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : {};
}

const json = (req, status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(req) } });

async function google(params) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET || "", ...params }),
  });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

export function OPTIONS(req) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return json(req, 400, { error: "bad_request" });
  }
  if (body.action === "exchange") {
    if (!body.code || !REDIRECTS.has(body.redirect_uri)) return json(req, 400, { error: "bad_request" });
    const { ok, data } = await google({ grant_type: "authorization_code", code: body.code, redirect_uri: body.redirect_uri });
    if (!ok) return json(req, 401, { error: data.error || "exchange_failed" });
    return json(req, 200, { access_token: data.access_token, expires_in: data.expires_in, rt: data.refresh_token ? seal(data.refresh_token) : null });
  }
  if (body.action === "refresh" || body.action === "revoke") {
    let refresh;
    try {
      refresh = open(body.rt);
    } catch {
      return json(req, 401, { error: "invalid_grant" });
    }
    if (body.action === "revoke") {
      await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(refresh), { method: "POST" }).catch(() => {});
      return json(req, 200, { ok: true });
    }
    const { ok, data } = await google({ grant_type: "refresh_token", refresh_token: refresh });
    // invalid_grant = access revoked or expired: the app must ask again
    if (!ok) return json(req, data.error === "invalid_grant" ? 401 : 502, { error: data.error || "refresh_failed" });
    return json(req, 200, { access_token: data.access_token, expires_in: data.expires_in });
  }
  return json(req, 400, { error: "bad_request" });
}
