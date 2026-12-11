import type { BoardModel } from "../types";

export interface GerberFileSet {
  "F_Cu.gtl": string;
  "B_Cu.gbl": string;
  "F_SilkS.gto": string;
  "F_Mask.gts": string;
  "Edge_Cuts.gm1": string;
  "Drill.drl": string;
}

/**
 * Converts mm into Gerber 4.6 integer coordinate units (1mm = 1,000,000 units),
 * flipping Y to standard Cartesian (+Y up) for CAM fabrication viewers.
 */
function toGerberCoord(xMm: number, yMm: number, boardHeightMm: number): string {
  const xi = Math.round(xMm * 1_000_000);
  const yi = Math.round((boardHeightMm - yMm) * 1_000_000);
  return `X${xi}Y${yi}`;
}

interface ApertureTable {
  defs: string[];
  getCircle(diameterMm: number): string;
  getRect(wMm: number, hMm: number): string;
}

function createApertureTable(): ApertureTable {
  const map = new Map<string, string>();
  const defs: string[] = [];
  let nextCode = 10;

  const register = (key: string, spec: string): string => {
    const existing = map.get(key);
    if (existing) return existing;
    const code = `D${nextCode++}`;
    map.set(key, code);
    defs.push(`%AD${code}${spec}*%`);
    return code;
  };

  return {
    defs,
    getCircle(d: number) {
      const f = d.toFixed(4);
      return register(`C:${f}`, `C,${f}`);
    },
    getRect(w: number, h: number) {
      const wf = w.toFixed(4);
      const hf = h.toFixed(4);
      return register(`R:${wf}X${hf}`, `R,${wf}X${hf}`);
    },
  };
}

function wrapGerber(layerTitle: string, boardTitle: string, apertures: string[], body: string[]): string {
  return [
    `G04 TraceBurn RS-274X Gerber — ${boardTitle} (${layerTitle})*`,
    `G04 Generated from OpenUI Lang 1.0 Hardware Compiler*`,
    `%FSLAX46Y46*%`,
    `%MOMM*%`,
    `%LPD*%`,
    ...apertures,
    `G01*`,
    ...body,
    `M02*`,
    "",
  ].join("\n");
}

function generateCopperLayer(board: BoardModel, layer: "F.Cu" | "B.Cu"): string {
  const ap = createApertureTable();
  const body: string[] = [];
  let activeAp = "";

  const selectAp = (code: string) => {
    if (activeAp !== code) {
      body.push(`${code}*`);
      activeAp = code;
    }
  };

  // Flash component pads belonging to this copper layer
  for (const comp of board.components) {
    for (const pad of comp.pads) {
      if (pad.layer !== layer && pad.layer !== "*.Cu") continue;
      const code =
        pad.shape === "circle"
          ? ap.getCircle(pad.width)
          : ap.getRect(pad.width, pad.height);
      selectAp(code);
      body.push(`${toGerberCoord(comp.x + pad.dx, comp.y + pad.dy, board.heightMm)}D03*`);
    }
  }

  // Flash plated via annular copper pads (both F.Cu and B.Cu)
  for (const via of board.vias) {
    selectAp(ap.getCircle(via.diameterMm));
    body.push(`${toGerberCoord(via.x, via.y, board.heightMm)}D03*`);
  }

  // Draw copper traces on this layer
  for (const tr of board.traces) {
    if (tr.layer !== layer || tr.points.length < 2) continue;
    selectAp(ap.getCircle(tr.widthMm));
    const p0 = tr.points[0];
    body.push(`${toGerberCoord(p0.x, p0.y, board.heightMm)}D02*`);
    for (let i = 1; i < tr.points.length; i++) {
      const pi = tr.points[i];
      body.push(`${toGerberCoord(pi.x, pi.y, board.heightMm)}D01*`);
    }
  }

  return wrapGerber(layer, board.title, ap.defs, body);
}

function generateSilkscreenLayer(board: BoardModel): string {
  const ap = createApertureTable();
  const body: string[] = [];
  const pen = ap.getCircle(0.15);
  body.push(`${pen}*`);

  const drawRect = (x: number, y: number, w: number, h: number) => {
    const pts = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ];
    body.push(`${toGerberCoord(pts[0][0], pts[0][1], board.heightMm)}D02*`);
    for (let i = 1; i < pts.length; i++) {
      body.push(`${toGerberCoord(pts[i][0], pts[i][1], board.heightMm)}D01*`);
    }
  };

  for (const z of board.zones) {
    drawRect(z.x, z.y, z.width, z.height);
  }
  for (const c of board.components) {
    if (c.kind === "mounting_hole" || c.kind === "fiducial") continue;
    drawRect(c.x - c.width / 2, c.y - c.height / 2, c.width, c.height);
  }

  return wrapGerber("F.SilkS", board.title, ap.defs, body);
}

function generateSoldermaskLayer(board: BoardModel): string {
  const ap = createApertureTable();
  const body: string[] = [];
  let activeAp = "";
  const expansion = 0.1;

  for (const comp of board.components) {
    for (const pad of comp.pads) {
      if (pad.layer !== "F.Cu" && pad.layer !== "*.Cu") continue;
      const code =
        pad.shape === "circle"
          ? ap.getCircle(pad.width + expansion)
          : ap.getRect(pad.width + expansion, pad.height + expansion);
      if (activeAp !== code) {
        body.push(`${code}*`);
        activeAp = code;
      }
      body.push(`${toGerberCoord(comp.x + pad.dx, comp.y + pad.dy, board.heightMm)}D03*`);
    }
  }

  return wrapGerber("F.Mask", board.title, ap.defs, body);
}

function generateEdgeCutsLayer(board: BoardModel): string {
  const ap = createApertureTable();
  const body: string[] = [];
  const pen = ap.getCircle(0.15);
  body.push(`${pen}*`);

  const corners: [number, number][] = [
    [0, 0],
    [board.widthMm, 0],
    [board.widthMm, board.heightMm],
    [0, board.heightMm],
    [0, 0],
  ];
  body.push(`${toGerberCoord(corners[0][0], corners[0][1], board.heightMm)}D02*`);
  for (let i = 1; i < corners.length; i++) {
    body.push(`${toGerberCoord(corners[i][0], corners[i][1], board.heightMm)}D01*`);
  }

  return wrapGerber("Edge.Cuts", board.title, ap.defs, body);
}

/**
 * Generates an Excellon NC Drill file (.drl) in METRIC format with tool table
 * grouped by hole diameter.
 */
export function generateExcellonDrill(board: BoardModel): string {
  const byDiameter = new Map<string, Array<{ x: number; y: number }>>();
  for (const d of board.drills) {
    const key = d.drillMm.toFixed(3);
    const list = byDiameter.get(key) ?? [];
    list.push({ x: d.x, y: board.heightMm - d.y });
    byDiameter.set(key, list);
  }

  const tools = Array.from(byDiameter.entries()).sort(
    (a, b) => Number(a[0]) - Number(b[0])
  );

  const lines: string[] = [
    `M48`,
    `; DRILL file {TraceBurn 1.0.0} board=${board.title}`,
    `; FORMAT={-:-/ absolute / metric / decimal}`,
    `FMAT,2`,
    `METRIC`,
  ];

  tools.forEach(([dia], idx) => {
    lines.push(`T${idx + 1}C${dia}`);
  });
  lines.push(`%`);
  lines.push(`G90`);
  lines.push(`G05`);

  tools.forEach(([, holes], idx) => {
    lines.push(`T${idx + 1}`);
    for (const h of holes) {
      lines.push(`X${h.x.toFixed(3)}Y${h.y.toFixed(3)}`);
    }
  });

  lines.push(`T0`);
  lines.push(`M30`);
  return lines.join("\n") + "\n";
}

export function generateGerberSet(board: BoardModel): GerberFileSet {
  return {
    "F_Cu.gtl": generateCopperLayer(board, "F.Cu"),
    "B_Cu.gbl": generateCopperLayer(board, "B.Cu"),
    "F_SilkS.gto": generateSilkscreenLayer(board),
    "F_Mask.gts": generateSoldermaskLayer(board),
    "Edge_Cuts.gm1": generateEdgeCutsLayer(board),
    "Drill.drl": generateExcellonDrill(board),
  };
}
