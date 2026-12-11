import type { BoardModel } from "../types";

export interface BOMRow {
  comment: string;
  designators: string[];
  footprint: string;
  lcscPart: string;
  quantity: number;
  description: string;
}

function csvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Aggregates placed components into a JLCPCB-ready Bill of Materials grouped
 * by LCSC part number and footprint.
 */
export function buildBOMRows(board: BoardModel): BOMRow[] {
  const groups = new Map<string, BOMRow>();

  for (const comp of board.components) {
    if (comp.kind === "mounting_hole" || comp.kind === "fiducial") continue;
    const key = `${comp.lcscPart}::${comp.footprintName}::${comp.valueLabel}`;
    const existing = groups.get(key);
    if (existing) {
      existing.designators.push(comp.refDes);
      existing.quantity += 1;
    } else {
      groups.set(key, {
        comment: comp.valueLabel,
        designators: [comp.refDes],
        footprint: comp.footprintName,
        lcscPart: comp.lcscPart,
        quantity: 1,
        description: comp.description,
      });
    }
  }

  return Array.from(groups.values());
}

/**
 * Generates JLCPCB SMT Assembly BOM CSV (`Comment,Designator,Footprint,LCSC Part #`).
 */
export function generateJlcpcbBomCsv(board: BoardModel): string {
  const rows = buildBOMRows(board);
  const lines = ["Comment,Designator,Footprint,LCSC Part #"];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.comment),
        csvCell(row.designators.join(" ")),
        csvCell(row.footprint),
        csvCell(row.lcscPart),
      ].join(",")
    );
  }
  return lines.join("\n") + "\n";
}

/**
 * Generates JLCPCB Pick-and-Place CPL CSV (`Designator,Mid X,Mid Y,Layer,Rotation`).
 */
export function generateJlcpcbCplCsv(board: BoardModel): string {
  const lines = ["Designator,Mid X,Mid Y,Layer,Rotation"];
  for (const comp of board.components) {
    if (comp.kind === "mounting_hole" || comp.kind === "fiducial") continue;
    lines.push(
      [
        csvCell(comp.refDes),
        `${comp.x.toFixed(3)}mm`,
        `${(board.heightMm - comp.y).toFixed(3)}mm`,
        "Top",
        `${comp.rotation}`,
      ].join(",")
    );
  }
  return lines.join("\n") + "\n";
}
