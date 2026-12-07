const { app, BrowserWindow, Menu, protocol, net, ipcMain, dialog, shell, nativeTheme } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");

// A real origin (app://claquete) so WebGPU, Cache Storage and workers behave like on the web.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const DIST = path.join(__dirname, "..", "dist");
const THEME = {
  light: { color: "#00000000", symbolColor: "#1c1915", bg: "#f1ece4" },
  dark: { color: "#00000000", symbolColor: "#efeae2", bg: "#11100f" },
};

let win;

function createWindow() {
  const t = nativeTheme.shouldUseDarkColors ? THEME.dark : THEME.light;
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 420,
    minHeight: 520,
    backgroundColor: t.bg,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: t.color, symbolColor: t.symbolColor, height: 58 },
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      spellcheck: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.webContents.session.setSpellCheckerLanguages(["pt-BR", "en-US"]);
  // Keep Chromium UI zoom at 1x so Claquete's own zoom scales the page cleanly without distorting the titlebar overlay.
  win.webContents.on("did-finish-load", () => {
    win.webContents.setZoomFactor(1);
    win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  });
  win.once("ready-to-show", () => win.show());
  win.loadURL("app://claquete/index.html");
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  // Right-click spelling suggestions
  win.webContents.on("context-menu", (_e, params) => {
    if (!params.misspelledWord) return;
    const { Menu } = require("electron");
    const items = params.dictionarySuggestions.slice(0, 6).map((s) => ({ label: s, click: () => win.webContents.replaceMisspelling(s) }));
    items.push({ type: "separator" }, { label: "Adicionar ao dicionário", click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
    Menu.buildFromTemplate(items).popup();
  });
}

app.whenReady().then(() => {
  protocol.handle("app", (req) => {
    const { pathname } = new URL(req.url);
    const file = path.join(DIST, decodeURIComponent(pathname));
    if (!file.startsWith(DIST)) return new Response("no", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  ipcMain.handle("theme", (_e, t) => {
    const c = THEME[t === "dark" ? "dark" : "light"];
    try {
      win?.setTitleBarOverlay({ color: c.color, symbolColor: c.symbolColor, height: 58 });
      win?.setBackgroundColor(c.bg);
    } catch {}
  });

  ipcMain.handle("print-pdf", async (_e, name) => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: "Exportar PDF",
      defaultPath: path.join(app.getPath("documents"), name || "roteiro.pdf"),
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (canceled || !filePath) return false;
    const data = await win.webContents.printToPDF({ pageSize: "Letter", preferCSSPageSize: true, printBackground: false });
    await fs.writeFile(filePath, data);
    shell.openPath(filePath);
    return true;
  });

  // Google sign-in through the system browser (Google refuses embedded webviews).
  // Code flow to http://localhost:47833/cb; the renderer exchanges the code through api/google.js.
  ipcMain.handle("google-auth", (_e, clientId, scope) => googleAuth(clientId, scope));

  ipcMain.handle("install-update", () => {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.quitAndInstall(true, true);
  });

  // Minimal native menu without Chromium's whole-window zoom accelerators, so Ctrl +/-/0 zoom the writing page smoothly.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Editar",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "Janela",
        submenu: [{ role: "togglefullscreen" }, { role: "toggleDevTools" }, { role: "quit" }],
      },
    ]),
  );

  createWindow();
  setupUpdates();
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

/**
 * Updates from GitHub Releases: every push to main publishes a new version;
 * installed copies download it in the background, tell the page, and install on quit.
 */
function setupUpdates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-downloaded", (info) => win?.webContents.send("update-ready", info.version));
  autoUpdater.on("error", (e) => console.warn("update:", e?.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000);
  setInterval(check, 30 * 60 * 1000);
}

let authServer = null;
function googleAuth(clientId, scope) {
  const http = require("node:http");
  const crypto = require("node:crypto");
  if (authServer) authServer.close();
  const state = crypto.randomBytes(16).toString("hex");
  const PORT = 47833;
  const redirect = `http://localhost:${PORT}/cb`;
  return new Promise((resolve) => {
    const done = (v) => {
      setTimeout(() => authServer?.close(), 500);
      if (win) {
        if (win.isMinimized()) win.restore();
        win.focus();
      }
      resolve(v);
    };
    authServer = http.createServer((req, res) => {
      const u = new URL(req.url, redirect);
      if (u.pathname !== "/cb") return res.writeHead(404).end();
      const code = u.searchParams.get("code");
      const ok = code && u.searchParams.get("state") === state;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><meta charset="utf-8"><title>Claquete</title><body style="font:16px system-ui;display:grid;place-items:center;height:90vh;background:#141210;color:#efeae2">
<p>${ok ? "Pronto! Pode voltar para o Claquete." : "Login cancelado."}</p><script>setTimeout(()=>window.close(),900)</script>`);
      done(ok ? { code, redirect_uri: redirect } : null);
    });
    authServer.on("error", () => resolve(null));
    authServer.listen(PORT, "127.0.0.1", () => {
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      // Code flow with offline access: the app trades the code for a long-lived session (see api/google.js).
      auth.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirect,
        response_type: "code",
        access_type: "offline",
        prompt: "consent",
        scope,
        state,
        include_granted_scopes: "true",
      }).toString();
      shell.openExternal(auth.toString());
    });
    setTimeout(() => done(null), 5 * 60 * 1000);
  });
}

app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());
