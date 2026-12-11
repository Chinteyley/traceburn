import React, { useState } from "react";
import {
  Code2,
  Cpu,
  Download,
  Play,
  Settings,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { BOARD_PRESETS, type BoardPreset } from "../openui/presets";

interface PromptBarProps {
  activePresetId: string | null;
  statusMessage: string;
  isStreaming: boolean;
  muted: boolean;
  drawerOpen: boolean;
  byokActive: boolean;
  onSelectPreset: (preset: BoardPreset) => void;
  onSubmitPrompt: (prompt: string) => void;
  onToggleMute: () => void;
  onToggleDrawer: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
}

export const PromptBar: React.FC<PromptBarProps> = ({
  activePresetId,
  statusMessage,
  isStreaming,
  muted,
  drawerOpen,
  byokActive,
  onSelectPreset,
  onSubmitPrompt,
  onToggleMute,
  onToggleDrawer,
  onOpenExport,
  onOpenSettings,
}) => {
  const [prompt, setPrompt] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned) return;
    onSubmitPrompt(cleaned);
  };

  return (
    <header className="shrink-0 border-b border-white/10 bg-[#0D1016]">
      {/* Top Precision EDA Toolbar */}
      <div className="px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#E5B95C] to-[#9E7223] flex items-center justify-center shadow-[0_0_16px_rgba(229,185,92,0.3)]">
            <Cpu className="w-4 h-4 text-[#0A0B0D]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-[Space_Grotesk] text-base font-bold tracking-tight text-white">
                TRACEBURN
              </h1>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#E5B95C]/15 text-[#E5B95C] border border-[#E5B95C]/35 font-semibold">
                OPENUI 1.0 → FR-4
              </span>
            </div>
            <div className="font-mono text-[10px] text-zinc-400">
              {statusMessage}
            </div>
          </div>
        </div>

        {/* Live Prompt Input */}
        <form onSubmit={handleSubmit} className="flex-1 max-w-xl flex items-center gap-2">
          <div className="relative flex-1">
            <Zap className="w-3.5 h-3.5 text-[#E5B95C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask AI anything — burns straight to a manufacturable PCB..."
              className="w-full rounded-lg border border-white/15 bg-[#121620] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#E5B95C] focus:outline-none transition"
            />
          </div>
          <button
            type="submit"
            disabled={!prompt.trim() || isStreaming}
            className="flex items-center gap-1.5 rounded-lg bg-[#E5B95C] px-3.5 py-1.5 text-xs font-semibold text-[#0A0B0D] hover:bg-[#F2CB78] transition disabled:opacity-45 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Burn PCB</span>
          </button>
        </form>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleDrawer}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
              drawerOpen
                ? "border-[#E5B95C]/50 bg-[#E5B95C]/15 text-[#E5B95C]"
                : "border-white/10 bg-[#141821] text-zinc-300 hover:text-white"
            }`}
            title="Toggle OpenUI Lang 1.0 Source Drawer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">OpenUI AST</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 rounded-md border border-white/10 bg-[#141821] text-zinc-300 hover:text-white transition"
            title={muted ? "Unmute Mechanical Switch Audio" : "Mute Mechanical Switch Audio"}
          >
            {muted ? <VolumeX className="w-4 h-4 text-zinc-500" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className={`p-1.5 rounded-md border transition ${
              byokActive
                ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-300"
                : "border-white/10 bg-[#141821] text-zinc-300 hover:text-white"
            }`}
            title="BYOK LLM Streaming Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="open-export-modal"
            onClick={onOpenExport}
            className="flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Gerbers / KiCad</span>
          </button>
        </div>
      </div>

      {/* Preset Strip */}
      <div className="px-4 py-1.5 border-t border-white/5 bg-[#0A0C11] flex items-center gap-2 overflow-x-auto">
        <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">
          Showcase Presets:
        </span>
        {BOARD_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`preset-${preset.id}`}
              onClick={() => onSelectPreset(preset)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border transition ${
                active
                  ? "border-[#E5B95C]/60 bg-[#E5B95C]/15 text-[#F4E3B8]"
                  : "border-white/10 bg-[#131720] text-zinc-300 hover:border-white/25 hover:text-white"
              }`}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>
    </header>
  );
};
