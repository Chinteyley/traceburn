import React, { useMemo, useState } from "react";
import { KeyRound, Save, X } from "lucide-react";
import { getTraceburnSystemPrompt } from "../openui/library";
import type { ByokConfig } from "../openui/llmStream";

interface SettingsModalProps {
  config: ByokConfig;
  onSave: (cfg: ByokConfig) => void;
  onClose: () => void;
}

const ENDPOINT_PRESETS = [
  {
    label: "OpenAI",
    provider: "openai" as const,
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
  },
  {
    label: "Nebius / OpenAI-Compat",
    provider: "openai" as const,
    endpoint: "https://api.studio.nebius.com/v1/chat/completions",
    model: "meta-llama/Meta-Llama-3.1-70B-Instruct",
  },
  {
    label: "Anthropic",
    provider: "anthropic" as const,
    endpoint: "https://api.anthropic.com/v1/messages",
    model: "claude-sonnet-4-20250514",
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  config,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<ByokConfig>(config);
  const sysPrompt = useMemo(() => getTraceburnSystemPrompt(), []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6">
      <div className="w-full max-w-2xl rounded-xl border border-white/15 bg-[#0D1016] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between bg-[#10141C]">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-[#E5B95C]" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Live BYOK LLM Streaming Settings
              </h2>
              <p className="text-[11px] font-mono text-zinc-400">
                Optional API key — streams real OpenUI Lang 1.0 via local Vite proxy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#131720] px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-white">
                Enable Live LLM Streaming for Custom Prompts
              </div>
              <div className="text-[11px] text-zinc-400">
                When disabled (or blank key), TraceBurn uses the built-in zero-key OpenUI Lang 1.0 hardware synthesizer.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              className="w-4 h-4 accent-[#E5B95C]"
            />
          </label>

          <div className="flex items-center gap-2">
            {ENDPOINT_PRESETS.map((ep) => (
              <button
                key={ep.label}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    provider: ep.provider,
                    endpoint: ep.endpoint,
                    model: ep.model,
                  })
                }
                className="px-2.5 py-1 rounded border border-white/10 bg-[#141821] text-[11px] font-mono text-zinc-300 hover:border-[#E5B95C]/50 hover:text-white transition"
              >
                {ep.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono text-zinc-400 mb-1">
                Provider Protocol
              </label>
              <select
                value={draft.provider}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    provider: e.target.value as "openai" | "anthropic",
                  })
                }
                className="w-full rounded-md border border-white/15 bg-[#12161F] px-3 py-1.5 text-xs text-white focus:border-[#E5B95C] focus:outline-none"
              >
                <option value="openai">OpenAI / OpenUI Gateway / Nebius</option>
                <option value="anthropic">Anthropic Messages API</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-mono text-zinc-400 mb-1">
                Model ID
              </label>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className="w-full rounded-md border border-white/15 bg-[#12161F] px-3 py-1.5 text-xs font-mono text-white focus:border-[#E5B95C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono text-zinc-400 mb-1">
              Completion Endpoint URL
            </label>
            <input
              type="text"
              value={draft.endpoint}
              onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })}
              className="w-full rounded-md border border-white/15 bg-[#12161F] px-3 py-1.5 text-xs font-mono text-white focus:border-[#E5B95C] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono text-zinc-400 mb-1">
              API Key (stored locally in browser localStorage)
            </label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full rounded-md border border-white/15 bg-[#12161F] px-3 py-1.5 text-xs font-mono text-white focus:border-[#E5B95C] focus:outline-none"
            />
          </div>

          <div>
            <div className="text-[11px] font-mono text-zinc-400 mb-1">
              Auto-Generated OpenUI System Prompt (`generateSystemPrompt()`)
            </div>
            <pre className="rounded-lg border border-white/10 bg-[#080A0E] p-3 font-mono text-[10px] text-zinc-400 max-h-40 overflow-auto whitespace-pre-wrap">
              {sysPrompt}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-white/10 bg-[#10141C] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md text-xs text-zinc-300 hover:text-white hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#E5B95C] text-[#0A0B0D] text-xs font-semibold hover:bg-[#F0CA75]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Settings</span>
          </button>
        </div>
      </div>
    </div>
  );
};
