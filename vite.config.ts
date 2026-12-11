import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Local dev/preview proxy middleware for BYOK LLM streaming so browser requests
 * to OpenAI / Anthropic / OpenUI Gateway / Nebius avoid CORS restrictions.
 */
function byokProxyPlugin(): Plugin {
  const attachMiddleware = (middlewares: { use: Function }) => {
    middlewares.use("/api/llm-stream", async (req: any, res: any) => {
      if (req.method !== "POST") {
        res.statusCode = 405;
        res.end("Method Not Allowed");
        return;
      }

      try {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const body = JSON.parse(Buffer.concat(chunks).toString("utf-8")) as {
          endpoint: string;
          apiKey: string;
          model: string;
          provider: "openai" | "anthropic";
          systemPrompt: string;
          userPrompt: string;
        };

        if (!body.endpoint || !body.apiKey || !body.model) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: "Missing endpoint, apiKey, or model" }));
          return;
        }

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        let payload: unknown;

        if (body.provider === "anthropic") {
          headers["x-api-key"] = body.apiKey;
          headers["anthropic-version"] = "2023-06-01";
          payload = {
            model: body.model,
            max_tokens: 2048,
            stream: true,
            system: body.systemPrompt,
            messages: [{ role: "user", content: body.userPrompt }],
          };
        } else {
          headers["Authorization"] = `Bearer ${body.apiKey}`;
          payload = {
            model: body.model,
            stream: true,
            temperature: 0.4,
            messages: [
              { role: "system", content: body.systemPrompt },
              { role: "user", content: body.userPrompt },
            ],
          };
        }

        const upstream = await fetch(body.endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });

        res.statusCode = upstream.status;
        res.setHeader(
          "Content-Type",
          upstream.headers.get("content-type") || "text/event-stream"
        );
        res.setHeader("Cache-Control", "no-cache");

        if (!upstream.body) {
          res.end(await upstream.text());
          return;
        }

        const reader = upstream.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
        res.end();
      } catch (err) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
      }
    });
  };

  return {
    name: "traceburn-byok-proxy",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), byokProxyPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
