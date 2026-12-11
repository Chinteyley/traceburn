import React from "react";
import {
  Activity,
  CheckCircle2,
  Eye,
  Layers,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
} from "lucide-react";
import {
  SOLDERMASK_PALETTES,
  type DRCReport,
  type LayerVisibility,
  type SoldermaskFinish,
} from "../pcb/types";

interface InspectorSidebarProps {
  finish: SoldermaskFinish;
  onFinishChange: (finish: SoldermaskFinish) => void;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  drc: DRCReport;
  state: Record<string, unknown>;
  lastActionLog: string | null;
}

const FINISH_LIST: SoldermaskFinish[] = ["emerald", "obsidian", "cobalt", "crimson"];

const LAYER_ROWS: Array<{
  key: keyof LayerVisibility;
  code: string;
  label: string;
  dotColor: string;
}> = [
  { key: "fCu", code: "F.Cu", label: "Top Copper", dotColor: "#D9824B" },
  { key: "bCu", code: "B.Cu", label: "Bottom Copper", dotColor: "#38BDF8" },
  { key: "fSilkS", code: "F.SilkS", label: "Silkscreen", dotColor: "#F4F4F0" },
  { key: "fMask", code: "F.Mask", label: "Soldermask", dotColor: "#299C60" },
  { key: "edgeCuts", code: "Edge.Cuts", label: "Board Outline", dotColor: "#E5B95C" },
  { key: "drill", code: "Drill", label: "PTH / NPTH Holes", dotColor: "#94A3B8" },
];

export const InspectorSidebar: React.FC<InspectorSidebarProps> = ({
  finish,
  onFinishChange,
  layers,
  onToggleLayer,
  drc,
  state,
  lastActionLog,
}) => {
  const stateEntries = Object.entries(state).filter(([, v]) => !Array.isArray(v));

  return (
    <aside className="w-[295px] shrink-0 h-full border-l border-white/10 bg-[#0D1015] flex flex-col overflow-y-auto">
      {/* 1. Soldermask Finish */}
      <section className="p-3.5 border-b border-white/10">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
            <Sparkles className="w-3.5 h-3.5 text-[#E5B95C]" />
            <span>Soldermask Finish</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">ENIG Gold</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {FINISH_LIST.map((f) => {
            const p = SOLDERMASK_PALETTES[f];
            const active = finish === f;
            return (
              <button
                key={f}
                type="button"
                data-testid={`finish-${f}`}
                onClick={() => onFinishChange(f)}
                className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition ${
                  active
                    ? "border-[#E5B95C] bg-[#E5B95C]/12 text-white"
                    : "border-white/10 bg-[#12161E] text-zinc-300 hover:border-white/25"
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0 shadow-inner"
                  style={{ backgroundColor: p.maskHighlight }}
                />
                <span className="text-[11px] font-medium truncate">{p.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Gerber Layer Inspector + X-Ray Mode */}
      <section className="p-3.5 border-b border-white/10">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
            <Layers className="w-3.5 h-3.5 text-[#E5B95C]" />
            <span>Gerber Layers</span>
          </div>
          <button
            type="button"
            data-testid="toggle-xray"
            onClick={() => onToggleLayer("xray")}
            className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-mono font-semibold border transition ${
              layers.xray
                ? "border-cyan-400 bg-cyan-400/20 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.25)]"
                : "border-white/15 bg-[#12161E] text-zinc-300 hover:border-cyan-400/50"
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>X-RAY COPPER</span>
          </button>
        </div>
        <div className="space-y-1">
          {LAYER_ROWS.map((row) => {
            const on = layers[row.key];
            return (
              <button
                key={row.key}
                type="button"
                onClick={() => onToggleLayer(row.key)}
                className={`w-full flex items-center justify-between rounded px-2 py-1 text-[11px] transition ${
                  on
                    ? "bg-[#141821] text-zinc-100"
                    : "bg-transparent text-zinc-500 hover:bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-sm transition-opacity"
                    style={{
                      backgroundColor: row.dotColor,
                      opacity: on ? 1 : 0.2,
                    }}
                  />
                  <span className="font-mono text-[10px] font-semibold w-14 text-left">
                    {row.code}
                  </span>
                  <span className="text-[11px]">{row.label}</span>
                </div>
                <span
                  className={`font-mono text-[9px] px-1.5 py-0.2 rounded ${
                    on ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-zinc-500"
                  }`}
                >
                  {on ? "ON" : "OFF"}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Live MCU $state Register Watch */}
      <section className="p-3.5 border-b border-white/10">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            <span>Live MCU State</span>
          </div>
          <span className="text-[10px] font-mono text-emerald-400">3.30V NOM</span>
        </div>

        {lastActionLog && (
          <div
            data-testid="last-action-log"
            className="mb-2 rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 font-mono text-[10px] text-cyan-200 truncate"
            title={lastActionLog}
          >
            ⚡ {lastActionLog}
          </div>
        )}

        <div className="space-y-1 font-mono text-[11px]">
          {stateEntries.map(([k, v]) => (
            <div
              key={k}
              className="flex items-center justify-between rounded bg-[#12161E] px-2 py-1 border border-white/5"
            >
              <span className="text-amber-300">{k}</span>
              <span
                data-testid={`state-${k.replace("$", "")}`}
                className={
                  v === true
                    ? "text-emerald-300 font-semibold"
                    : v === false
                      ? "text-zinc-400"
                      : "text-cyan-300 font-semibold"
                }
              >
                {typeof v === "string" ? `"${v}"` : String(v)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Real DRC & JLCPCB Fab Estimate */}
      <section className="p-3.5 flex-1">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>DRC &amp; Fab Quote</span>
          </div>
          <span
            className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
              drc.allPassed
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
            }`}
          >
            {drc.allPassed ? "DRC PASS" : "CHECK"}
          </span>
        </div>

        {/* Physical Telemetry Grid */}
        <div className="grid grid-cols-2 gap-1.5 mb-3 font-mono">
          <div className="rounded bg-[#12161E] border border-white/5 px-2 py-1.5">
            <div className="text-[9px] text-zinc-500 uppercase">Board Size</div>
            <div className="text-xs font-semibold text-white">
              {drc.widthMm}×{drc.heightMm}mm
            </div>
          </div>
          <div className="rounded bg-[#12161E] border border-white/5 px-2 py-1.5">
            <div className="text-[9px] text-zinc-500 uppercase">Components</div>
            <div className="text-xs font-semibold text-white">
              {drc.componentCount} parts
            </div>
          </div>
          <div className="rounded bg-[#12161E] border border-white/5 px-2 py-1.5">
            <div className="text-[9px] text-zinc-500 uppercase">SMD / THT Pads</div>
            <div className="text-xs font-semibold text-white">
              {drc.smdPadCount} / {drc.thruHoleCount}
            </div>
          </div>
          <div className="rounded bg-[#12161E] border border-white/5 px-2 py-1.5">
            <div className="text-[9px] text-zinc-500 uppercase">Copper · Vias</div>
            <div className="text-xs font-semibold text-white">
              {drc.totalTraceLengthMm}mm · {drc.viaCount}
            </div>
          </div>
        </div>

        {/* JLCPCB 5-Board Pricing Card */}
        <div className="rounded-lg border border-[#E5B95C]/30 bg-gradient-to-br from-[#E5B95C]/12 to-[#12161E] p-2.5 mb-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[10px] font-mono uppercase text-[#E5B95C] font-semibold">
              JLCPCB Est. (5 Boards)
            </span>
            <span className="font-mono text-sm font-bold text-white">
              ${drc.totalFiveBoardsUsd.toFixed(2)}
            </span>
          </div>
          <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
            FR-4 Fab ${drc.fabPriceUsd.toFixed(2)} + SMT Assembly ${drc.smtAssemblyUsd.toFixed(2)}
          </div>
        </div>

        {/* Rule Checks */}
        <div className="space-y-1.5">
          {drc.checks.map((chk) => (
            <div key={chk.id} className="flex items-start gap-2 text-[11px]">
              {chk.status === "pass" ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-zinc-200 font-medium leading-tight">{chk.label}</div>
                <div className="text-[10px] font-mono text-zinc-500 truncate">{chk.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
};
