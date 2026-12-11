import JSZip from "jszip";
import type { BoardModel } from "../types";
import { generateJlcpcbBomCsv, generateJlcpcbCplCsv } from "./bom";
import { generateGerberSet } from "./gerber";
import { generateKiCadPcb } from "./kicad";

export interface ManufacturingPackage {
  boardSlug: string;
  kicadPcb: string;
  gerbers: ReturnType<typeof generateGerberSet>;
  bomCsv: string;
  cplCsv: string;
  openuiSource: string;
}

export function buildManufacturingPackage(
  board: BoardModel,
  openuiSource: string
): ManufacturingPackage {
  const boardSlug =
    board.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "traceburn-board";

  return {
    boardSlug,
    kicadPcb: generateKiCadPcb(board),
    gerbers: generateGerberSet(board),
    bomCsv: generateJlcpcbBomCsv(board),
    cplCsv: generateJlcpcbCplCsv(board),
    openuiSource,
  };
}

/**
 * Packages RS-274X Gerbers, Excellon Drill, KiCad 8 PCB, JLCPCB BOM/CPL CSVs,
 * and the originating OpenUI Lang 1.0 source into a fab-ready `.zip` archive.
 */
export async function generateManufacturingZip(
  board: BoardModel,
  openuiSource: string
): Promise<{ filename: string; bytes: Uint8Array }> {
  const pkg = buildManufacturingPackage(board, openuiSource);
  const zip = new JSZip();

  const gerberFolder = zip.folder("gerbers")!;
  for (const [name, content] of Object.entries(pkg.gerbers)) {
    gerberFolder.file(name, content);
  }

  zip.file(`${pkg.boardSlug}.kicad_pcb`, pkg.kicadPcb);
  zip.file(`${pkg.boardSlug}_BOM_JLCPCB.csv`, pkg.bomCsv);
  zip.file(`${pkg.boardSlug}_CPL_JLCPCB.csv`, pkg.cplCsv);
  zip.file(`${pkg.boardSlug}.openui`, openuiSource + "\n");
  zip.file(
    "README_FAB.txt",
    [
      `TraceBurn Manufacturing Package — ${board.title} (${board.revision})`,
      `================================================================`,
      `Board Dimensions: ${board.widthMm}mm x ${board.heightMm}mm, 2-Layer FR-4 1.6mm`,
      `Surface Finish:   ENIG Gold (RoHS)`,
      `Min Trace/Space:  0.22mm / 0.20mm (JLCPCB Standard Pool)`,
      ``,
      `Contents:`,
      `  gerbers/F_Cu.gtl        Top Copper (RS-274X)`,
      `  gerbers/B_Cu.gbl        Bottom Copper (RS-274X)`,
      `  gerbers/F_SilkS.gto     Top Silkscreen (RS-274X)`,
      `  gerbers/F_Mask.gts      Top Soldermask (RS-274X)`,
      `  gerbers/Edge_Cuts.gm1   Board Outline (RS-274X)`,
      `  gerbers/Drill.drl       Excellon NC Drill (METRIC)`,
      `  ${pkg.boardSlug}.kicad_pcb   KiCad 8 Board File`,
      `  ${pkg.boardSlug}_BOM_JLCPCB.csv  JLCPCB SMT Bill of Materials`,
      `  ${pkg.boardSlug}_CPL_JLCPCB.csv  JLCPCB Pick-and-Place Coordinates`,
      `  ${pkg.boardSlug}.openui          Originating OpenUI Lang 1.0 Source`,
      ``,
      `Upload gerbers/ directly to https://jlcpcb.com to fabricate 5 boards.`,
    ].join("\n")
  );

  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return {
    filename: `${pkg.boardSlug}-jlcpcb-gerbers.zip`,
    bytes,
  };
}
