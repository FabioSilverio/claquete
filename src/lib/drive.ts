/**
 * Google Drive sync. Scope is drive.file: the app only sees files it created itself,
 * all of them inside a "Claquete" folder in the user's Drive.
 */
import { createStore, ls } from "./store";
import { adoptDoc, deleteDoc, getMeta, listDocs, loadDoc, parseDocJSON, patchMeta, replaceDoc, serialize } from "./docs";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

type Bridge = { googleAuth?: (clientId: string, scope: string) => Promise<{ code: string; redirect_uri: string } | null> };
const bridge = (window as unknown as { claquete?: Bridge }).claquete;

export const clientId = () => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || ls.get("claquete:gclient") || "";

/** Token service (api/google.js). The site calls itself; the Windows app and dev builds call the deployed site. */
const AUTH_API = (location.protocol === "https:" ? "" : "https://claquete-gamma.vercel.app") + "/api/google";
const RT_KEY = "claquete:grt"; // sealed refresh token: keeps the session alive across hours and app restarts
const TOKEN_KEY = "claquete:gtoken";

let token: { value: string; exp: number } | null = null;
try {
  const t = JSON.parse(ls.get(TOKEN_KEY) || "null");
  if (t && t.exp > Date.now() + 60_000) token = t;
} catch {
  /* no session */
}
const hasSession = () => !!token || !!ls.get(RT_KEY);

export type DriveStatus = "off" | "connecting" | "on" | "syncing" | "expired" | "error";
export const drive = createStore({
  status: (ls.get("claquete:drive") ? (hasSession() ? "on" : "expired") : "off") as DriveStatus,
  user: ls.get("claquete:drive-user") || "",
  error: "",
  lastSync: 0,
  /** bumps when a doc changed remotely, so the open editor can reload it */
  remoteRev: 0,
  remoteIds: [] as string[],
});

/* ---------------------------------- auth ---------------------------------- */

let gisLoaded: Promise<void> | null = null;
export function loadGIS() {
  gisLoaded ??= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error("Não consegui carregar o login do Google."));
    document.head.appendChild(s);
  });
  return gisLoaded;
}

type GIS = {
  accounts: { oauth2: { initCodeClient: (o: object) => { requestCode: () => void }; revoke: (t: string, cb: () => void) => void } };
};

class AuthError extends Error {
  /** true when Google refused the saved session (revoked or expired), false for network trouble */
  constructor(msg: string, readonly revoked: boolean) {
    super(msg);
  }
}

async function authCall(body: object): Promise<{ access_token: string; expires_in: number; rt?: string | null }> {
  let r: Response;
  try {
    r = await fetch(AUTH_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new AuthError("Sem conexão com o Google.", false);
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new AuthError("Sessão do Google expirou.", true);
  if (!r.ok || !j.access_token) throw new AuthError("O Google não respondeu. Tento de novo em instantes.", false);
  return j;
}

function keep(got: { access_token: string; expires_in: number }) {
  token = { value: got.access_token, exp: Date.now() + (Number(got.expires_in) || 3600) * 1000 };
  ls.set(TOKEN_KEY, JSON.stringify(token));
  return token.value;
}

let refreshing: Promise<string> | null = null;
/** Silent renewal with the saved refresh token. No popup, works from timers and on app start. */
function refresh(rt: string) {
  refreshing ??= authCall({ action: "refresh", rt })
    .then(keep)
    .catch((e) => {
      if (e instanceof AuthError && e.revoked) ls.del(RT_KEY);
      throw e;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

/** Interactive sign-in: Google gives a one-time code, the token service turns it into a lasting session. */
async function signIn(id: string): Promise<string> {
  let code: { code: string; redirect_uri: string } | null;
  if (bridge?.googleAuth) {
    code = await bridge.googleAuth(id, SCOPE);
  } else {
    // Safari only allows the popup inside the tap: the script is preloaded at startup, so this await is instant.
    await loadGIS();
    const google = (window as unknown as { google: GIS }).google;
    code = await new Promise((resolve, reject) => {
      google.accounts.oauth2
        .initCodeClient({
          client_id: id,
          scope: SCOPE,
          ux_mode: "popup",
          access_type: "offline",
          prompt: "consent", // without it Google skips the refresh token after the first grant
          callback: (r: { code?: string; error?: string }) => (r.code ? resolve({ code: r.code, redirect_uri: "postmessage" }) : reject(new Error(r.error || "Login cancelado."))),
          error_callback: (e: { type?: string }) => reject(new Error(e?.type === "popup_closed" ? "Login cancelado." : "Não deu pra abrir o login do Google.")),
        })
        .requestCode();
    });
  }
  if (!code) throw new Error("Login cancelado.");
  const got = await authCall({ action: "exchange", ...code });
  if (got.rt) ls.set(RT_KEY, got.rt);
  return keep(got);
}

async function getToken(interactive: boolean): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const id = clientId();
  if (!id) throw new Error("Falta configurar o Client ID do Google.");
  const rt = ls.get(RT_KEY);
  if (rt) {
    try {
      return await refresh(rt);
    } catch (e) {
      if (!interactive || !(e instanceof AuthError && e.revoked)) throw e;
    }
  }
  if (!interactive) {
    drive.set({ status: "expired" });
    throw new Error("Sessão do Google expirou.");
  }
  return signIn(id);
}

async function api(path: string, init: RequestInit = {}, base = API, retry = true): Promise<Response> {
  const t = await getToken(false);
  const r = await fetch(base + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${t}` } });
  if (r.status === 401) {
    token = null;
    ls.del(TOKEN_KEY);
    if (retry && ls.get(RT_KEY)) return api(path, init, base, false); // renew once and try again
    drive.set({ status: "expired" });
    throw new Error("Sessão do Google expirou.");
  }
  if (!r.ok) throw new Error(`Drive respondeu ${r.status}`);
  return r;
}

/** Status after a failed call: a saved session means "try again later", not "sign in again". */
const failStatus = (): DriveStatus => (hasSession() ? "error" : "expired");

export async function connect() {
  drive.set({ status: "connecting", error: "" });
  try {
    await getToken(true);
    const about = await (await api("/about?fields=user(displayName,emailAddress)")).json();
    const user = about.user?.emailAddress || about.user?.displayName || "";
    ls.set("claquete:drive", "1");
    ls.set("claquete:drive-user", user);
    drive.set({ status: "on", user });
    await syncAll();
  } catch (e) {
    drive.set({ status: ls.get("claquete:drive") ? failStatus() : "off", error: e instanceof Error ? e.message : String(e) });
  }
}

export function disconnect() {
  const rt = ls.get(RT_KEY);
  if (rt) void fetch(AUTH_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "revoke", rt }) }).catch(() => {});
  token = null;
  for (const k of ["claquete:drive", "claquete:drive-user", "claquete:drive-folder", RT_KEY, TOKEN_KEY]) ls.del(k);
  drive.set({ status: "off", user: "", error: "" });
}

/* --------------------------------- files ---------------------------------- */

async function folder(): Promise<string> {
  const cached = ls.get("claquete:drive-folder");
  if (cached) return cached;
  const q = encodeURIComponent("name='Claquete' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const found = await (await api(`/files?q=${q}&fields=files(id)&spaces=drive`)).json();
  let id = found.files?.[0]?.id as string | undefined;
  if (!id) {
    const r = await api("/files?fields=id", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Claquete", mimeType: "application/vnd.google-apps.folder" }),
    });
    id = (await r.json()).id as string;
  }
  ls.set("claquete:drive-folder", id);
  return id;
}

function multipart(meta: object, body: string, type: string) {
  const b = "claquete" + Math.random().toString(36).slice(2);
  return {
    body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${body}\r\n--${b}--`,
    headers: { "Content-Type": `multipart/related; boundary=${b}` },
  };
}

const fileName = (title: string, kind: string) => `${(title || "Sem título").replace(/[\\/:*?"<>|]/g, "-")} · ${kind === "post" ? "texto" : "roteiro"}.claquete.json`;

export async function upload(id: string) {
  const d = loadDoc(id);
  const m = getMeta(id);
  if (!d || !m) return;
  const parent = await folder();
  const meta: Record<string, unknown> = { name: fileName(d.title, d.kind), appProperties: { claqueteId: id, kind: d.kind } };
  let r: Response;
  if (m.driveId) {
    const mp = multipart(meta, serialize(d), "application/json");
    r = await api(`/files/${m.driveId}?uploadType=multipart&fields=id,modifiedTime`, { method: "PATCH", ...mp }, UPLOAD).catch(async (e) => {
      if (String(e).includes("404")) return create();
      throw e;
    });
  } else r = await create();
  async function create() {
    const mp = multipart({ ...meta, parents: [parent] }, serialize(d!), "application/json");
    return api(`/files?uploadType=multipart&fields=id,modifiedTime`, { method: "POST", ...mp }, UPLOAD);
  }
  const j = await r.json();
  patchMeta(id, { driveId: j.id, driveSynced: Date.parse(j.modifiedTime) || Date.now() });
}

type Remote = { id: string; name: string; modifiedTime: string; appProperties?: { claqueteId?: string } };

/* ------------------------------- deletions -------------------------------- */
// Deleting a doc trashes its Drive file too. If we're offline, the id waits in a
// queue (and is never re-imported) until the next sync can reach Drive.

const TRASH_KEY = "claquete:drive-trash";
const pendingTrash = (): string[] => {
  try {
    return JSON.parse(ls.get(TRASH_KEY) || "[]");
  } catch {
    return [];
  }
};
const setPendingTrash = (ids: string[]) => ls.set(TRASH_KEY, JSON.stringify([...new Set(ids)]));

async function flushTrash() {
  for (const id of pendingTrash()) {
    try {
      await api(`/files/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
    } catch (e) {
      if (!String(e).includes("404")) throw e; // already gone is fine
    }
    setPendingTrash(pendingTrash().filter((x) => x !== id));
  }
}

export async function trashRemote(driveId: string | undefined) {
  if (!driveId) return;
  setPendingTrash([...pendingTrash(), driveId]);
  if (drive.get().status !== "on") return;
  try {
    await flushTrash();
  } catch {
    /* retried on the next sync */
  }
}

export async function syncAll() {
  if (drive.get().status === "syncing") return;
  drive.set({ status: "syncing", error: "" });
  try {
    await flushTrash();
    const parent = await folder();
    const q = encodeURIComponent(`'${parent}' in parents and trashed=false and mimeType='application/json'`);
    const trash = new Set(pendingTrash());
    const remote: Remote[] = ((await (await api(`/files?q=${q}&fields=files(id,name,modifiedTime,appProperties)&pageSize=200`)).json()).files || []).filter(
      (f: Remote) => !trash.has(f.id),
    );
    const remoteIds = new Set(remote.map((f) => f.id));
    const changedIds: string[] = [];
    // Deleted on another device: drop it here too, unless it was edited here since.
    for (const d of listDocs()) {
      if (!d.driveId || remoteIds.has(d.driveId)) continue;
      if (d.updated <= (d.driveSynced || 0) + 1500) {
        deleteDoc(d.id);
        changedIds.push(d.id);
      } else patchMeta(d.id, { driveId: undefined, driveSynced: 0 });
    }
    const local = listDocs();
    for (const f of remote) {
      const mine = local.find((d) => d.driveId === f.id);
      const rtime = Date.parse(f.modifiedTime);
      if (!mine) {
        const data = parseDocJSON(await (await api(`/files/${f.id}?alt=media`)).json());
        adoptDoc(data, { driveId: f.id, driveSynced: rtime }, rtime);
      } else if (rtime > (mine.driveSynced || 0) + 1500 && mine.updated <= (mine.driveSynced || 0) + 1500) {
        // changed on another device, untouched here: take theirs
        const data = parseDocJSON(await (await api(`/files/${f.id}?alt=media`)).json());
        replaceDoc(mine.id, data, rtime);
        patchMeta(mine.id, { driveSynced: rtime });
        changedIds.push(mine.id);
      }
    }
    for (const d of listDocs()) if (!d.driveId || d.updated > (d.driveSynced || 0) + 1500) await upload(d.id);
    drive.set({ status: "on", lastSync: Date.now(), ...(changedIds.length ? { remoteRev: drive.get().remoteRev + 1, remoteIds: changedIds } : {}) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    drive.set({ status: failStatus(), error: msg });
  }
}

let timer = 0;
const pendingUploads = new Set<string>();
/** Called after each local save: pushes the doc(s) a few seconds after you stop typing. */
export function scheduleUpload(id: string) {
  if (drive.get().status !== "on" && drive.get().status !== "syncing") return;
  pendingUploads.add(id);
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (drive.get().status === "syncing") return scheduleUpload(id); // let the running sync finish
    try {
      drive.set({ status: "syncing" });
      for (const pid of [...pendingUploads]) {
        pendingUploads.delete(pid);
        await upload(pid);
      }
      drive.set({ status: "on", lastSync: Date.now() });
    } catch (e) {
      drive.set({ status: failStatus(), error: e instanceof Error ? e.message : String(e) });
    }
  }, 3500);
}

/** Uploads HTML and lets Drive turn it into a real Google Doc. */
export async function saveAsGoogleDoc(title: string, html: string): Promise<string> {
  await getToken(true);
  const parent = await folder();
  const mp = multipart({ name: title || "Sem título", mimeType: "application/vnd.google-apps.document", parents: [parent] }, html, "text/html");
  const j = await (await api(`/files?uploadType=multipart&fields=id,webViewLink`, { method: "POST", ...mp }, UPLOAD)).json();
  return j.webViewLink as string;
}

/** Plain file copy (e.g. a .fountain) into the Claquete folder. */
export async function saveFile(name: string, content: string, type: string): Promise<string> {
  await getToken(true);
  const parent = await folder();
  const mp = multipart({ name, parents: [parent] }, content, type);
  const j = await (await api(`/files?uploadType=multipart&fields=id,webViewLink`, { method: "POST", ...mp }, UPLOAD)).json();
  return j.webViewLink as string;
}
