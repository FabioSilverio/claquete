import { motion } from "motion/react";
import type { Kind } from "../lib/docs";
import { snappy } from "../lib/motion";
import {
  isCustomPrefs,
  patchPrefs,
  POST_FONTS,
  prefs,
  resetPrefs,
  SCRIPT_FONTS,
  setZoom,
  stepZoom,
  ZOOM_MAX,
  ZOOM_MIN,
  type Leading,
  type PageWidth,
} from "../lib/prefs";
import { useStore } from "../lib/store";
import { Minus, Plus, Refresh } from "./I";

const WIDTHS: { id: PageWidth; label: string }[] = [
  { id: "narrow", label: "Estreita" },
  { id: "normal", label: "Padrão" },
  { id: "wide", label: "Larga" },
];

const LEADINGS: { id: Leading; label: string }[] = [
  { id: "tight", label: "Compacto" },
  { id: "normal", label: "Normal" },
  { id: "loose", label: "Amplo" },
];

const DESKTOP_ZOOMS = [85, 100, 115, 130, 150];
const MOBILE_ZOOMS = [
  { v: 90, label: "P" },
  { v: 100, label: "M" },
  { v: 115, label: "G" },
  { v: 130, label: "GG" },
];

function SwitchRow({ label, sub, checked, onChange }: { label: string; sub?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ap-toggle">
      <span className="ap-toggle-txt">
        <span className="ap-toggle-l">{label}</span>
        {sub && <span className="ap-toggle-s">{sub}</span>}
      </span>
      <span className="ap-sw">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="ap-sw-track">
          <motion.span layout className="ap-sw-thumb" transition={snappy} />
        </span>
      </span>
    </label>
  );
}

export default function AppearanceMenu({ kind, compact = false }: { kind: Kind; compact?: boolean }) {
  const p = useStore(prefs, (s) => s);
  const post = kind === "post";
  const fonts = post ? POST_FONTS : SCRIPT_FONTS;
  const activeFont = post ? p.postFont : p.scriptFont;
  const activeWidth = post ? p.postWidth : p.scriptWidth;
  const minZ = compact ? 85 : ZOOM_MIN;
  const maxZ = compact ? 145 : ZOOM_MAX;

  return (
    <div className="ap">
      <div className="ap-sec first">
        <div className="ap-row-head">
          <span className="ap-label">{compact ? "Tamanho do texto" : "Zoom da página"}</span>
          <span className="ap-val">
            {p.zoom !== 100 && (
              <button className="ap-reset-pill" onClick={() => setZoom(100)} title="Voltar para 100% (Ctrl+0)">
                100%
              </button>
            )}
            <strong>{p.zoom}%</strong>
          </span>
        </div>

        <div className="ap-zoom-bar">
          <button
            className="ap-zbtn"
            onClick={() => stepZoom(-1)}
            disabled={p.zoom <= minZ}
            aria-label="Diminuir zoom"
            title="Diminuir (Ctrl −)"
          >
            <Minus size={15} />
          </button>
          <input
            type="range"
            className="ap-slider"
            min={minZ}
            max={maxZ}
            step={5}
            value={Math.min(maxZ, Math.max(minZ, p.zoom))}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom"
          />
          <button
            className="ap-zbtn"
            onClick={() => stepZoom(1)}
            disabled={p.zoom >= maxZ}
            aria-label="Aumentar zoom"
            title="Aumentar (Ctrl +)"
          >
            <Plus size={15} />
          </button>
        </div>

        <div className="ap-presets">
          {compact
            ? MOBILE_ZOOMS.map((z) => (
                <button key={z.v} className={`ap-preset ${p.zoom === z.v ? "on" : ""}`} onClick={() => setZoom(z.v)}>
                  {p.zoom === z.v && <motion.span layoutId="ap-z-pill" className="ap-seg-bg" transition={snappy} />}
                  <span>{z.label}</span>
                </button>
              ))
            : DESKTOP_ZOOMS.map((z) => (
                <button key={z} className={`ap-preset ${p.zoom === z ? "on" : ""}`} onClick={() => setZoom(z)}>
                  {p.zoom === z && <motion.span layoutId="ap-z-pill" className="ap-seg-bg" transition={snappy} />}
                  <span>{z}%</span>
                </button>
              ))}
        </div>
      </div>

      <div className="ap-sec">
        <div className="ap-label">Fonte {post ? "do texto" : "do roteiro"}</div>
        <div className="ap-fonts" role="radiogroup" aria-label="Fonte">
          {fonts.map((f) => {
            const on = f.id === activeFont;
            return (
              <button
                key={f.id}
                role="radio"
                aria-checked={on}
                className={`ap-font ${on ? "on" : ""}`}
                onClick={() =>
                  post
                    ? patchPrefs({ postFont: f.id as typeof p.postFont })
                    : patchPrefs({ scriptFont: f.id as typeof p.scriptFont })
                }
              >
                {on && <motion.span layoutId={`ap-font-${kind}`} className="ap-font-ring" transition={snappy} />}
                <span className="ap-font-aa" style={{ fontFamily: f.stack }}>
                  Aa
                </span>
                <span className="ap-font-meta">
                  <span className="ap-font-name" style={{ fontFamily: f.stack }}>
                    {f.name}
                  </span>
                  <span className="ap-font-hint">{f.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!compact && (
        <div className="ap-sec">
          <div className="ap-label">Largura da página</div>
          <div className="ap-seg">
            {WIDTHS.map((w) => {
              const on = w.id === activeWidth;
              return (
                <button
                  key={w.id}
                  className={`ap-seg-b ${on ? "on" : ""}`}
                  onClick={() => (post ? patchPrefs({ postWidth: w.id }) : patchPrefs({ scriptWidth: w.id }))}
                >
                  {on && <motion.span layoutId="ap-w-pill" className="ap-seg-bg" transition={snappy} />}
                  <span>{w.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="ap-sec">
        <div className="ap-label">Espaçamento entre linhas</div>
        <div className="ap-seg">
          {LEADINGS.map((l) => {
            const on = l.id === p.leading;
            return (
              <button key={l.id} className={`ap-seg-b ${on ? "on" : ""}`} onClick={() => patchPrefs({ leading: l.id })}>
                {on && <motion.span layoutId="ap-l-pill" className="ap-seg-bg" transition={snappy} />}
                <span>{l.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ap-sec ap-toggles">
        <SwitchRow
          label="Foco no parágrafo"
          sub="Suaviza o resto do texto enquanto você digita"
          checked={p.focusLine}
          onChange={(focusLine) => patchPrefs({ focusLine })}
        />
        {!compact && (
          <SwitchRow
            label="Máquina de escrever"
            sub="Mantém a linha ativa no centro da tela"
            checked={p.typewriter}
            onChange={(typewriter) => patchPrefs({ typewriter })}
          />
        )}
        {!post && (
          <>
            {!compact && (
              <SwitchRow
                label="Números de cena"
                sub="Numera cabeçalhos na margem esquerda"
                checked={p.sceneNums}
                onChange={(sceneNums) => patchPrefs({ sceneNums })}
              />
            )}
            <SwitchRow
              label="Divisórias de página"
              sub="Mostra onde começa cada página (~54 linhas)"
              checked={p.pageGuides}
              onChange={(pageGuides) => patchPrefs({ pageGuides })}
            />
          </>
        )}
      </div>

      {isCustomPrefs(p) && (
        <button className="ap-restore" onClick={resetPrefs}>
          <Refresh size={14} /> Restaurar aparência padrão
        </button>
      )}
    </div>
  );
}
