import { getTraceburnSystemPrompt } from "./library";
import { synthesizePromptBoard } from "./presets";

export interface ByokConfig {
  enabled: boolean;
  provider: "openai" | "anthropic";
  endpoint: string;
  apiKey: string;
  model: string;
}

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  enabled: false,
  provider: "openai",
  endpoint: "https://api.openai.com/v1/chat/completions",
  apiKey: "",
  model: "gpt-4o-mini",
};

export function loadByokConfig(): ByokConfig {
  try {
    const raw = localStorage.getItem("traceburn_byok_v1");
    if (!raw) return DEFAULT_BYOK_CONFIG;
    return { ...DEFAULT_BYOK_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_BYOK_CONFIG;
  }
}

export function saveByokConfig(cfg: ByokConfig): void {
  try {
    localStorage.setItem("traceburn_byok_v1", JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

/**
 * Strips optional markdown fences if an LLM wraps OpenUI Lang in ```openui ... ```.
 */
function stripFences(raw: string): string {
  return raw
    .replace(/^```[a-zA-Z0-9_-]*\s*\n?/, "")
    .replace(/\n?```\s*$/, "");
}

/**
 * Streams OpenUI Lang 1.0 tokens either from a live BYOK LLM endpoint (via Vite
 * `/api/llm-stream` proxy) or from the deterministic zero-key token streamer.
 */
export async function streamOpenUIBoard(params: {
  prompt: string;
  presetCode?: string;
  byok: ByokConfig;
  speedMs?: number;
  signal: AbortSignal;
  onToken: (accumulated: string, complete: boolean) => void;
  onStatus?: (status: string) => void;
}): Promise<void> {
  const { prompt, presetCode, byok, speedMs = 14, signal, onToken, onStatus } = params;

  // Live BYOK LLM streaming path when user supplies an API key and did not pick a canned preset
  if (byok.enabled && byok.apiKey.trim().length > 0 && !presetCode) {
    onStatus?.(`Streaming live OpenUI Lang 1.0 from ${byok.model}...`);
    try {
      const response = await fetch("/api/llm-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          endpoint: byok.endpoint,
          apiKey: byok.apiKey.trim(),
          model: byok.model,
          provider: byok.provider,
          systemPrompt: getTraceburnSystemPrompt(),
          userPrompt: prompt,
        }),
      });

      if (!response.ok || !response.body) {
        const errText = await response.text().catch(() => `HTTP ${response.status}`);
        throw new Error(`LLM stream error (${response.status}): ${errText.slice(0, 140)}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuf = "";
      let rawAcc = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuf += decoder.decode(value, { stream: true });
        const lines = sseBuf.split("\n");
        sseBuf = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          try {
            const parsed = JSON.parse(data);
            const delta =
              byok.provider === "anthropic"
                ? parsed?.delta?.text ?? ""
                : parsed?.choices?.[0]?.delta?.content ?? "";
            if (delta) {
              rawAcc += delta;
              onToken(stripFences(rawAcc), false);
            }
          } catch {
            // ignore non-JSON SSE keepalives
          }
        }
      }

      if (rawAcc.trim().length > 0) {
        onToken(stripFences(rawAcc).trim(), true);
        onStatus?.(`Compiled live from ${byok.model}`);
        return;
      }
    } catch (err) {
      if (signal.aborted) return;
      onStatus?.(
        `BYOK fallback (${err instanceof Error ? err.message : "offline"}) — synthesizing local OpenUI Lang 1.0`
      );
    }
  }

  // Zero-key live token-by-token OpenUI Lang 1.0 stream
  const fullCode = presetCode ?? synthesizePromptBoard(prompt);
  const chunks = tokenizeIntoStreamChunks(fullCode);
  let acc = "";

  onStatus?.("Streaming OpenUI Lang 1.0 → routing copper traces...");
  for (let i = 0; i < chunks.length; i++) {
    if (signal.aborted) return;
    acc += chunks[i];
    const isLast = i === chunks.length - 1;
    onToken(acc, isLast);
    if (!isLast) {
      await delay(chunks[i].includes("\n") ? speedMs * 2.2 : speedMs, signal);
    }
  }
  onStatus?.("Board compiled · DRC clean · Ready for fab");
}

function tokenizeIntoStreamChunks(code: string): string[] {
  const chunks: string[] = [];
  const lines = code.split("\n");
  lines.forEach((line, idx) => {
    const withNl = idx < lines.length - 1 ? line + "\n" : line;
    // Chunk into ~14-char tokens so streaming feels crisp and alive (~0.9-1.4s total)
    for (let i = 0; i < withNl.length; i += 14) {
      chunks.push(withNl.slice(i, i + 14));
    }
  });
  return chunks;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true }
    );
  });
}
