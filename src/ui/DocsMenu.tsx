import { Copy, Download, Drive, Logout, Refresh } from "./I";
import type { Kind } from "../lib/docs";
import { useStore } from "../lib/store";
import { clientId, connect, disconnect, drive, syncAll } from "../lib/drive";

export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "ontem" : d < 30 ? `há ${d} dias` : new Date(t).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}

export type ExportKind = "fountain" | "fdx" | "pdf" | "html" | "md" | "copy" | "gdoc" | "gfile";

export function DriveBox() {
  const d = useStore(drive, (s) => s);
  const has = !!clientId();
  return (
    <div className={`drive drive-${d.status}`}>
      <span className="drive-ic">
        <Drive size={18} />
      </span>
      <div className="drive-txt">
        <div className="drive-t">Google Drive</div>
        <div className="drive-s">
          {!has
            ? "Login do Google ainda não configurado neste app"
            : d.status === "off"
              ? "Guarde seus textos na pasta Claquete"
              : d.status === "connecting"
                ? "Conectando…"
                : d.status === "syncing"
                  ? "Sincronizando…"
                  : d.status === "expired"
                    ? "Sessão expirou. Toque para reconectar"
                    : d.status === "error"
                      ? d.error || "Erro ao sincronizar"
                      : `${d.user || "Conectado"}${d.lastSync ? ` · ${ago(d.lastSync)}` : ""}`}
        </div>
      </div>
      {has && (d.status === "off" || d.status === "expired" || d.status === "connecting") && (
        <button className="chip accent" onClick={() => connect()}>
          {d.status === "off" ? "Conectar" : "Reconectar"}
        </button>
      )}
      {(d.status === "on" || d.status === "error" || d.status === "syncing") && (
        <>
          <button className={`icon-btn sm ${d.status === "syncing" ? "spin" : ""}`} onClick={() => syncAll()} title="Sincronizar agora" aria-label="Sincronizar agora">
            <Refresh size={16} />
          </button>
          <button className="icon-btn sm" onClick={() => disconnect()} title="Desconectar" aria-label="Desconectar">
            <Logout size={16} />
          </button>
        </>
      )}
    </div>
  );
}

/** Export/publish options for the open document. */
export default function ExportMenu({ kind, onExport }: { kind: Kind; onExport: (k: ExportKind) => void }) {
  const driveOn = useStore(drive, (s) => s.status === "on" || s.status === "syncing");
  return (
    <div className="docs">
      <div className="docs-group first">{kind === "post" ? "Publicar este texto" : "Exportar este roteiro"}</div>
      <div className="docs-export">
        {kind === "post" ? (
          <>
            <button className="chip accent" onClick={() => onExport("copy")}>
              <Copy size={14} /> Copiar p/ Substack
            </button>
            <button className="chip" onClick={() => onExport("html")}>
              <Download size={14} /> HTML
            </button>
            <button className="chip" onClick={() => onExport("md")}>
              <Download size={14} /> Markdown
            </button>
            <button className="chip" onClick={() => onExport("pdf")}>
              <Download size={14} /> PDF
            </button>
            {driveOn && (
              <button className="chip" onClick={() => onExport("gdoc")}>
                <Drive size={14} /> Google Docs
              </button>
            )}
          </>
        ) : (
          <>
            <button className="chip accent" onClick={() => onExport("pdf")}>
              <Download size={14} /> PDF
            </button>
            <button className="chip" onClick={() => onExport("fountain")}>
              <Download size={14} /> Fountain
            </button>
            <button className="chip" onClick={() => onExport("fdx")}>
              <Download size={14} /> Final Draft
            </button>
            {driveOn && (
              <button className="chip" onClick={() => onExport("gfile")}>
                <Drive size={14} /> .fountain no Drive
              </button>
            )}
          </>
        )}
      </div>
      <DriveBox />
    </div>
  );
}
