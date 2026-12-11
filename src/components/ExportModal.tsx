import React, { useMemo, useState } from "react";
import { Check, Copy, Download, FileCode2, Package, X } from "lucide-react";
import type { BoardModel } from "../pcb/types";
import { buildBOMRows } from "../pcb/exporters/bom";
import {
  buildManufacturingPackage,
  generateManufacturingZip,
} from "../pcb/exporters/zipBundle";

interface ExportModalProps {
  board: BoardModel;
  openuiSource: string;
  onClose: () => void;
}

type ExportTab =
  | "kicad"
  | "F_Cu.gtl"
  | "B_Cu.gbl"
  | "F_SilkS.gto"
  | "F_Mask.gts"
  | "Edge_Cuts.gm1"
  | "Drill.drl"
  | "bom";

export const ExportModal: React.FC<ExportModalProps> = ({
  board,
  openuiSource,
  onClose,
}) => {
  const [tab, setTab] = useState<ExportTab>("kicad");
  const [copied, setCopied] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const pkg = useMemo(
    () => buildManufacturingPackage(board, openuiSource),
    [board, openuiSource]
  );
  const bomRows = useMemo(() => buildBOMRows(board), [board]);

  const activeText = useMemo(() => {
    if (tab === "kicad") return pkg.kicadPcb;
    if (tab === "bom") return pkg.bomCsv;
    return pkg.gerbers[tab];
  }, [pkg, tab]);

  const triggerDownload = (filename: string, data: BlobPart, mime: string) => {
    const blob = new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      const { filename, bytes } = await generateManufacturingZip(board, openuiSource);
      const copy = new Uint8Array(bytes);
      triggerDownload(filename, copy.buffer, "application/zip");
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors in headless environments
    }
  };

  const tabs: Array<{ id: ExportTab; label: string }> = [
    { id: "kicad", label: "KiCad 8 (.kicad_pcb)" },
    { id: "F_Cu.gtl", label: "F_Cu.gtl" },
    { id: "B_Cu.gbl", label: "B_Cu.gbl" },
    { id: "F_SilkS.gto", label: "F_SilkS.gto" },
    { id: "F_Mask.gts", label: "F_Mask.gts" },
    { id: "Edge_Cuts.gm1", label: "Edge_Cuts.gm1" },
    { id: "Drill.drl", label: "Drill.drl" },
    { id: "bom", label: "JLCPCB BOM & CPL" },
  ];

  return (
    <div
      data-testid="export-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6"
    >
      <div className="w-full max-w-5xl h-[82vh] rounded-xl border border-white/15 bg-[#0D1016] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between bg-[#10141C]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#E5B95C]/15 border border-[#E5B95C]/40 flex items-center justify-center">
              <Package className="w-4 h-4 text-[#E5B95C]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white tracking-wide">
                Manufacturing Export Inspector — {board.title} ({board.revision})
              </h2>
              <p className="text-[11px] font-mono text-zinc-400">
                Real KiCad 8 S-Expressions · RS-274X Gerbers · Excellon Drill · JLCPCB SMT BOM &amp; CPL
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  `${pkg.boardSlug}.kicad_pcb`,
                  pkg.kicadPcb,
                  "text/plain;charset=utf-8"
                )
              }
              className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#171C26] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-[#E5B95C]/60 transition"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#E5B95C]" />
              <span>.kicad_pcb</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloadingZip}
              className="flex items-center gap-1.5 rounded-md bg-[#E5B95C] px-3.5 py-1.5 text-xs font-semibold text-[#0A0B0D] hover:bg-[#F0CA75] transition disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingZip ? "Bundling..." : "Download JLCPCB ZIP"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition ml-1"
              aria-label="Close Export Inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* File Tabs */}
        <div className="px-4 py-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto bg-[#0A0D12]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 rounded text-[11px] font-mono whitespace-nowrap transition ${
                tab === t.id
                  ? "bg-[#E5B95C]/20 text-[#E5B95C] border border-[#E5B95C]/50 font-semibold"
                  : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5 border border-transparent"
              }`}
            >
              {t.label}
            </button>
          ))}
          <div className="flex-1" />
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono text-zinc-300 hover:text-white bg-white/5 hover:bg-white/10 transition"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>

        {/* Content Preview */}
        <div className="flex-1 overflow-auto p-4 bg-[#080A0E]">
          {tab === "bom" ? (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-white/10">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="bg-[#12161E] text-zinc-400 border-b border-white/10">
                    <tr>
                      <th className="px-3 py-2">Designators</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Value / Comment</th>
                      <th className="px-3 py-2">Footprint</th>
                      <th className="px-3 py-2">LCSC Part #</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-200">
                    {bomRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-white/[0.03]">
                        <td className="px-3 py-2 text-[#E5B95C] font-semibold">
                          {row.designators.join(", ")}
                        </td>
                        <td className="px-3 py-2">{row.quantity}</td>
                        <td className="px-3 py-2">{row.comment}</td>
                        <td className="px-3 py-2 text-zinc-400">{row.footprint}</td>
                        <td className="px-3 py-2 text-cyan-300 font-semibold">{row.lcscPart}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <div className="text-[11px] font-mono text-zinc-400 mb-1.5 uppercase">
                  Pick-and-Place CPL CSV Preview ({pkg.boardSlug}_CPL_JLCPCB.csv)
                </div>
                <pre className="rounded-lg border border-white/10 bg-[#0C0F14] p-3 font-mono text-[11px] text-emerald-300 overflow-x-auto max-h-56">
                  {pkg.cplCsv}
                </pre>
              </div>
            </div>
          ) : (
            <pre className="font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre">
              {activeText.slice(0, 48000)}
              {activeText.length > 48000
                ? `\n\n... (${activeText.length.toLocaleString()} bytes total — download file for complete output)`
                : ""}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
