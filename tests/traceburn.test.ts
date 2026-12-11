import { describe, expect, test } from "bun:test";
import JSZip from "jszip";
import { createParser, createStreamingParser } from "@openuidev/lang-core";
import { getTraceburnSystemPrompt, traceburnSchema } from "../src/openui/library";
import { BOARD_PRESETS, synthesizePromptBoard } from "../src/openui/presets";
import { TraceBurnRuntime } from "../src/openui/runtime";
import { runBoardDRC } from "../src/pcb/drc";
import { generateJlcpcbBomCsv, generateJlcpcbCplCsv } from "../src/pcb/exporters/bom";
import { generateExcellonDrill, generateGerberSet } from "../src/pcb/exporters/gerber";
import { generateKiCadPcb } from "../src/pcb/exporters/kicad";
import { generateManufacturingZip } from "../src/pcb/exporters/zipBundle";
import { compileBoardLayout, formatLcdRows } from "../src/pcb/layout";

function checkBalancedParens(src: string): boolean {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0 && !inString;
}

describe("TraceBurn OpenUI Lang 1.0 Parsing & Reactive Runtime", () => {
  test("all 4 presets parse cleanly via createParser and createStreamingParser with zero errors", () => {
    const oneShot = createParser(traceburnSchema, "Stack");

    for (const preset of BOARD_PRESETS) {
      const fullRes = oneShot.parse(preset.code);
      expect(fullRes.meta.errors).toEqual([]);
      expect(fullRes.meta.unresolved).toEqual([]);
      expect(fullRes.meta.orphaned).toEqual([]);
      expect(fullRes.root).not.toBeNull();

      // Verify incremental streaming parser produces identical error-free final result
      const sp = createStreamingParser(traceburnSchema, "Stack");
      let acc = "";
      for (let i = 0; i < preset.code.length; i += 19) {
        acc += preset.code.slice(i, i + 19);
        sp.set(acc, false);
      }
      const finalStream = sp.set(preset.code, true);
      expect(finalStream.meta.errors).toEqual([]);
      expect(finalStream.meta.unresolved).toEqual([]);
      expect(finalStream.root).not.toBeNull();
    }
  });

  test("reactive @Set and @Reset button actions live-update evaluated OLED and LED props", () => {
    const rt = new TraceBurnRuntime();
    const snap1 = rt.parseComplete(BOARD_PRESETS[0].code);
    const board1 = compileBoardLayout({
      evaluatedRoot: snap1.evaluatedRoot,
      state: snap1.state,
      sourceLines: snap1.sourceLines,
    });

    const oledBefore = board1.components.find((c) => c.refDes === "OLED1");
    expect(oledBefore?.data.text).toBe("SAFE STANDBY");

    // Press ARM PYRO tactile switch (SW1)
    const armBtn = board1.components.find((c) => c.kind === "button" && String(c.data.label).includes("ARM"));
    expect(armBtn).toBeDefined();
    const { snapshot: snap2 } = rt.executeAction(armBtn!.data.action);
    expect(snap2.state.$armed).toBe(true);

    const board2 = compileBoardLayout({
      evaluatedRoot: snap2.evaluatedRoot,
      state: snap2.state,
      sourceLines: snap2.sourceLines,
    });
    const oledAfter = board2.components.find((c) => c.refDes === "OLED1");
    expect(oledAfter?.data.text).toBe("IGNITION ARMED");

    // Press FTS ABORT tactile switch
    const abortBtn = board2.components.find((c) => c.kind === "button" && String(c.data.label).includes("ABORT"));
    expect(abortBtn).toBeDefined();
    const { snapshot: snap3 } = rt.executeAction(abortBtn!.data.action);
    expect(snap3.state.$aborted).toBe(true);
    expect(snap3.state.$armed).toBe(false);
    expect(snap3.state.$thrust).toBe(0);
  });

  test("generateSystemPrompt emits valid OpenUI hardware prompt and custom synthesizer parses cleanly", () => {
    const sysPrompt = getTraceburnSystemPrompt();
    expect(sysPrompt).toContain("Stack");
    expect(sysPrompt).toContain("Button");
    expect(sysPrompt).toContain("BarChart");

    const customCode = synthesizePromptBoard("Build a Geiger Counter Radiation Monitor");
    const rt = new TraceBurnRuntime();
    const snap = rt.parseComplete(customCode);
    expect(snap.parseResult.meta.errors).toEqual([]);
    expect(snap.evaluatedRoot).not.toBeNull();
  });

  test("incremental streaming updateSource completes partial $state declarations cleanly", () => {
    const rt = new TraceBurnRuntime();
    const code = BOARD_PRESETS[0].code;
    let acc = "";
    let lastSnap = rt.updateSource("", false);
    for (let i = 0; i < code.length; i += 14) {
      acc += code.slice(i, i + 14);
      lastSnap = rt.updateSource(acc, i + 14 >= code.length);
    }
    expect(lastSnap.state.$vented).toBe(false);
    expect(lastSnap.state.$stage).toBe("STAGE-1");
    expect(Array.isArray(lastSnap.state.$propellant)).toBe(true);
    expect((lastSnap.state.$propellant as number[]).length).toBe(10);
  });
});

describe("TraceBurn PCB Layout, Copper Router & DRC", () => {
  test("LCD rows size columns to their cells so short values stay whole within 20 columns", () => {
    const lines = formatLcdRows([
      ["CH", "VAL", "LIM"],
      ["STAGE", "STAGE-1", "NOM"],
      ["THRUST", "78%", "100%"],
    ]);
    expect(lines[1]).toContain("STAGE-1");
    expect(lines.every((l) => l.length <= 20)).toBe(true);
    const crowded = formatLcdRows([["ABCDEFGHIJ", "KLMNOPQRST", "UVWXYZ"]]);
    expect(crowded[0].length).toBeLessThanOrEqual(20);
  });

  test("all 4 presets compile into non-overlapping layouts within board bounds with valid traces & vias", () => {
    for (const preset of BOARD_PRESETS) {
      const rt = new TraceBurnRuntime();
      const snap = rt.parseComplete(preset.code);
      const board = compileBoardLayout({
        evaluatedRoot: snap.evaluatedRoot,
        state: snap.state,
        sourceLines: snap.sourceLines,
      });

      const drc = runBoardDRC(board);
      expect(drc.allPassed).toBe(true);
      expect(drc.componentCount).toBeGreaterThanOrEqual(18);
      expect(drc.smdPadCount).toBeGreaterThan(80);
      expect(drc.viaCount).toBeGreaterThan(6);
      expect(drc.totalTraceLengthMm).toBeGreaterThan(200);

      // Verify both F.Cu and B.Cu copper layers have routed segments
      expect(board.traces.some((t) => t.layer === "F.Cu")).toBe(true);
      expect(board.traces.some((t) => t.layer === "B.Cu")).toBe(true);

      // Verify RP2040 MCU + 4 M3 mounting holes + 3 fiducials exist
      expect(board.components.some((c) => c.refDes === "U1" && c.kind === "mcu")).toBe(true);
      expect(board.components.filter((c) => c.kind === "mounting_hole").length).toBe(4);
      expect(board.components.filter((c) => c.kind === "fiducial").length).toBe(3);
    }
  });
});

describe("TraceBurn Real Manufacturable Exporters (KiCad 8, RS-274X Gerber, Excellon, BOM/CPL, ZIP)", () => {
  const rt = new TraceBurnRuntime();
  const snap = rt.parseComplete(BOARD_PRESETS[0].code);
  const board = compileBoardLayout({
    evaluatedRoot: snap.evaluatedRoot,
    state: snap.state,
    sourceLines: snap.sourceLines,
  });

  test("KiCad 8 .kicad_pcb exporter produces balanced S-expressions with full board geometry", () => {
    const kicad = generateKiCadPcb(board);
    expect(checkBalancedParens(kicad)).toBe(true);
    expect(kicad).toContain("(kicad_pcb");
    expect(kicad).toContain("(version 20240108)");
    expect(kicad).toContain('(generator "traceburn")');
    expect(kicad).toContain("(layers");
    expect(kicad).toContain('(net 0 "")');
    expect(kicad).toContain('(footprint "TraceBurn:QFN-56-1EP_7x7mm_P0.4mm"');
    expect(kicad).toContain("(segment ");
    expect(kicad).toContain("(via ");
    expect(kicad).toContain('(layer "Edge.Cuts")');
  });

  test("RS-274X Gerber exporter and Excellon Drill exporter match fabrication specs", () => {
    const gerbers = generateGerberSet(board);
    const layerNames = [
      "F_Cu.gtl",
      "B_Cu.gbl",
      "F_SilkS.gto",
      "F_Mask.gts",
      "Edge_Cuts.gm1",
    ] as const;

    for (const name of layerNames) {
      const content = gerbers[name];
      expect(content).toContain("%FSLAX46Y46*%");
      expect(content).toContain("%MOMM*%");
      expect(content).toContain("%ADD10");
      expect(content).toContain("M02*");
    }

    // Copper layers have both pad flashes (D03) and trace draws (D02/D01)
    expect(gerbers["F_Cu.gtl"]).toContain("D01*");
    expect(gerbers["F_Cu.gtl"]).toContain("D02*");
    expect(gerbers["F_Cu.gtl"]).toContain("D03*");
    expect(gerbers["B_Cu.gbl"]).toContain("D01*");
    expect(gerbers["B_Cu.gbl"]).toContain("D03*");

    // Excellon drill file
    const drl = generateExcellonDrill(board);
    expect(drl).toContain("M48");
    expect(drl).toContain("METRIC");
    expect(drl).toContain("T1C");
    expect(drl).toContain("%");
    expect(drl).toContain("M30");
  });

  test("JLCPCB BOM CSV, CPL CSV, and ZIP bundle generate valid fab archives", async () => {
    const bom = generateJlcpcbBomCsv(board);
    expect(bom).toContain("Comment,Designator,Footprint,LCSC Part #");
    expect(bom).toContain("C2040"); // RP2040
    expect(bom).toContain("C318884"); // Omron B3F tactile switch
    expect(bom).toContain("C22975"); // 0603 resistor
    expect(bom).toContain("C72043"); // LED array

    const cpl = generateJlcpcbCplCsv(board);
    expect(cpl).toContain("Designator,Mid X,Mid Y,Layer,Rotation");
    expect(cpl).toContain("U1,");

    const { filename, bytes } = await generateManufacturingZip(board, BOARD_PRESETS[0].code);
    expect(filename).toEndWith(".zip");
    // ZIP magic bytes PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // Unzip and verify all expected manufacturing artifacts are present
    const parsedZip = await JSZip.loadAsync(bytes);
    const files = Object.keys(parsedZip.files);
    expect(files).toContain("gerbers/F_Cu.gtl");
    expect(files).toContain("gerbers/B_Cu.gbl");
    expect(files).toContain("gerbers/F_SilkS.gto");
    expect(files).toContain("gerbers/F_Mask.gts");
    expect(files).toContain("gerbers/Edge_Cuts.gm1");
    expect(files).toContain("gerbers/Drill.drl");
    expect(files.some((f) => f.endsWith(".kicad_pcb"))).toBe(true);
    expect(files.some((f) => f.endsWith("_BOM_JLCPCB.csv"))).toBe(true);
    expect(files.some((f) => f.endsWith("_CPL_JLCPCB.csv"))).toBe(true);
  });
});
