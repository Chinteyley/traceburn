import React from "react";
import { Code2, Cpu, PanelLeftClose } from "lucide-react";

interface OpenUIDrawerProps {
  source: string;
  statementToRefDes: Record<string, string>;
  isStreaming: boolean;
  statementCount: number;
  errorCount: number;
  hoveredStatementId: string | null;
  onHoverStatement: (stmtId: string | null) => void;
  onClose: () => void;
}

function highlightOpenUILine(line: string): React.ReactNode {
  const trimmed = line.trim();
  if (!trimmed) return "\u00A0";

  // Match LHS = RHS
  const eqIdx = line.indexOf("=");
  if (eqIdx === -1) {
    return <span className="text-zinc-300">{line}</span>;
  }

  const lhs = line.slice(0, eqIdx);
  const rhs = line.slice(eqIdx + 1);
  const isState = lhs.trim().startsWith("$");

  // Tokenize RHS cleanly for crisp readable EDA syntax colors
  const tokens = rhs.split(/("(?:[^"\\]|\\.)*"|\$[A-Za-z_]\w*|@[A-Za-z_]\w*|\b(?:Stack|Card|TextContent|Stat|Metric|BarChart|Progress|Button|Slider|Input|Select|Tag|Callout|Table|List|Tabs|Action|true|false)\b|\b\d+(?:\.\d+)?\b)/g);

  return (
    <>
      <span className={isState ? "text-amber-300 font-semibold" : "text-cyan-300 font-medium"}>
        {lhs}
      </span>
      <span className="text-zinc-500">=</span>
      {tokens.map((tok, i) => {
        if (!tok) return null;
        if (tok.startsWith('"')) {
          return (
            <span key={i} className="text-emerald-300">
              {tok}
            </span>
          );
        }
        if (tok.startsWith("$")) {
          return (
            <span key={i} className="text-amber-300">
              {tok}
            </span>
          );
        }
        if (tok.startsWith("@")) {
          return (
            <span key={i} className="text-fuchsia-300 font-semibold">
              {tok}
            </span>
          );
        }
        if (
          /^(Stack|Card|TextContent|Stat|Metric|BarChart|Progress|Button|Slider|Input|Select|Tag|Callout|Table|List|Tabs|Action)$/.test(
            tok
          )
        ) {
          return (
            <span key={i} className="text-[#E5B95C] font-semibold">
              {tok}
            </span>
          );
        }
        if (/^(true|false|\d+(?:\.\d+)?)$/.test(tok)) {
          return (
            <span key={i} className="text-sky-300">
              {tok}
            </span>
          );
        }
        return (
          <span key={i} className="text-zinc-300">
            {tok}
          </span>
        );
      })}
    </>
  );
}

export const OpenUIDrawer: React.FC<OpenUIDrawerProps> = ({
  source,
  statementToRefDes,
  isStreaming,
  statementCount,
  errorCount,
  hoveredStatementId,
  onHoverStatement,
  onClose,
}) => {
  const lines = source.split("\n");

  return (
    <aside className="w-[340px] shrink-0 h-full border-r border-white/10 bg-[#0D1015] flex flex-col">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-[#E5B95C]" />
          <div>
            <div className="text-xs font-semibold tracking-wide text-white uppercase">
              OpenUI Lang 1.0
            </div>
            <div className="text-[10px] font-mono text-zinc-400">
              {statementCount} stmts · {errorCount === 0 ? "0 errors" : `${errorCount} err`}
              {isStreaming ? " · STREAMING" : " · PARSED"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition"
          title="Collapse OpenUI Lang Drawer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Live AST Source Lines with RefDes Mapping */}
      <div className="flex-1 overflow-y-auto py-2 font-mono text-[11px] leading-[1.6]">
        {lines.map((line, idx) => {
          const match = line.trim().match(/^(\$?[A-Za-z_][A-Za-z0-9_]*)\s*=/);
          const stmtId = match ? match[1] : null;
          const refDes = stmtId ? statementToRefDes[stmtId] : undefined;
          const isHighlighted = stmtId !== null && hoveredStatementId === stmtId;

          return (
            <div
              key={idx}
              onMouseEnter={() => stmtId && onHoverStatement(stmtId)}
              onMouseLeave={() => onHoverStatement(null)}
              className={`group flex items-start gap-2 px-3 py-0.5 transition-colors ${
                isHighlighted
                  ? "bg-[#E5B95C]/15 border-l-2 border-[#E5B95C]"
                  : "hover:bg-white/[0.04] border-l-2 border-transparent"
              }`}
            >
              <span className="w-5 shrink-0 text-right text-zinc-600 select-none">
                {idx + 1}
              </span>
              <div className="flex-1 min-w-0 break-all">
                {highlightOpenUILine(line)}
              </div>
              {refDes && (
                <span className="shrink-0 ml-1 px-1.5 py-0.2 rounded bg-[#E5B95C]/15 border border-[#E5B95C]/40 text-[#E5B95C] text-[9px] font-bold">
                  {refDes}
                </span>
              )}
            </div>
          );
        })}
        {isStreaming && (
          <div className="px-10 py-1 text-cyan-400 animate-pulse text-[11px]">
            ▋ compiling footprint...
          </div>
        )}
      </div>

      {/* Hardware Mapping Footer */}
      <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#0A0C10]">
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mb-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#E5B95C]" />
          <span className="uppercase tracking-wider">Hardware AST Mapping</span>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[10px] font-mono text-zinc-400">
          <span>Text/Stat → SSD1306</span>
          <span>BarChart → 10-LED</span>
          <span>Button → Omron B3F</span>
          <span>Slider → Bourns Pot</span>
          <span>Select → 4-Pos DIP</span>
          <span>Table → HD44780 LCD</span>
        </div>
      </div>
    </aside>
  );
};
