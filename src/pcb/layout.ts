import { isElementNode, isReactiveAssign, type ElementNode } from "@openuidev/lang-core";
import {
  make0603Pads,
  make0805Pads,
  makeCrystalPads,
  makeDip4Pads,
  makeFiducialPads,
  makeLcd16PinPads,
  makeLedBarPads,
  makeMountingHolePads,
  makeOledPads,
  makeQfn56Pads,
  makeRotaryPotPads,
  makeSlideSwitchPads,
  makeSoic8Pads,
  makeSot223Pads,
  makeTactileButtonPads,
  makeUsbCPads,
} from "./footprints";
import { routeBoardTraces } from "./router";
import type { BoardModel, BoardZone, DrillHole, PlacedComponent } from "./types";

interface FlatHardwareItem {
  node: ElementNode;
  zoneTitle: string;
  zoneTag: string;
  zoneStatementId?: string;
}

function sanitizeNetToken(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 14) || "SIG";
}

function collectHardwareItems(root: ElementNode | null): {
  title: string;
  revision: string;
  items: FlatHardwareItem[];
} {
  if (!root) {
    return { title: "TB-BLANK-PCB", revision: "REV 1.0", items: [] };
  }

  const title =
    typeof root.props.title === "string" && root.props.title.trim()
      ? root.props.title.trim()
      : "TB-OPENUI-PCB";
  const revision =
    typeof root.props.revision === "string" && root.props.revision.trim()
      ? root.props.revision.trim()
      : "REV 1.0";

  const items: FlatHardwareItem[] = [];

  const visit = (node: ElementNode, zoneTitle: string, zoneTag: string, zoneStmt?: string) => {
    if (node.typeName === "Stack") {
      const children = Array.isArray(node.props.children) ? node.props.children : [];
      for (const child of children) {
        if (isElementNode(child)) visit(child, zoneTitle, zoneTag, zoneStmt);
      }
      return;
    }

    if (node.typeName === "Card") {
      const cardTitle = typeof node.props.title === "string" ? node.props.title : "MODULE ZONE";
      const cardZone = typeof node.props.zone === "string" ? node.props.zone : zoneTag;
      const children = Array.isArray(node.props.children) ? node.props.children : [];
      for (const child of children) {
        if (isElementNode(child)) visit(child, cardTitle, cardZone, node.statementId);
      }
      return;
    }

    items.push({ node, zoneTitle, zoneTag, zoneStatementId: zoneStmt });
  };

  visit(root, "MAIN CIRCUIT", "ZONE-A", root.statementId);
  return { title, revision, items };
}

const LCD_COLS = 20;

/**
 * Lays table rows onto a 20-column HD44780: each column is as wide as its longest cell, and
 * only when the row would overflow is the widest column trimmed, so "STAGE-1" stays whole.
 */
export function formatLcdRows(grid: unknown[][]): string[] {
  const cells = grid.map((row) => row.map((c) => String(c)));
  const colCount = Math.max(0, ...cells.map((row) => row.length));
  const widths = Array.from({ length: colCount }, (_, i) =>
    Math.max(0, ...cells.map((row) => (row[i] ?? "").length))
  );
  const gaps = Math.max(0, colCount - 1);
  while (widths.reduce((a, b) => a + b, 0) + gaps > LCD_COLS) {
    const widest = widths.indexOf(Math.max(...widths));
    widths[widest] -= 1;
  }
  return cells.map((row) =>
    widths
      .map((w, i) => (row[i] ?? "").slice(0, w).padEnd(w))
      .join(" ")
      .trimEnd()
  );
}

function isDisplayKind(typeName: string): boolean {
  return (
    typeName === "TextContent" ||
    typeName === "Stat" ||
    typeName === "Metric" ||
    typeName === "BarChart" ||
    typeName === "Progress" ||
    typeName === "Table" ||
    typeName === "List"
  );
}

/**
 * Compiles an evaluated OpenUI Lang 1.0 ElementNode tree + reactive Store state
 * into a complete physical, non-overlapping PCB layout with fixed RP2040 MCU
 * compute core, silkscreen courtyards, mounting holes, fiducials, and auto-routed
 * 2-layer copper traces + vias.
 */
export function compileBoardLayout(params: {
  evaluatedRoot: ElementNode | null;
  state: Record<string, unknown>;
  sourceLines: Map<string, { lineNumber: number; raw: string }>;
}): BoardModel {
  const { evaluatedRoot, state, sourceLines } = params;
  const { title, revision, items } = collectHardwareItems(evaluatedRoot);

  const widthMm = 172;
  const heightMm = 108;
  const cornerRadiusMm = 3.5;

  const components: PlacedComponent[] = [];
  const zones: BoardZone[] = [];
  const statementToRefDes: Record<string, string> = {};

  // 1. Corner M3 NPTH Mounting Holes & Gold ENIG Fiducials
  const mhPositions: [string, number, number][] = [
    ["H1", 5.5, 5.5],
    ["H2", widthMm - 5.5, 5.5],
    ["H3", 5.5, heightMm - 5.5],
    ["H4", widthMm - 5.5, heightMm - 5.5],
  ];
  for (const [refDes, x, y] of mhPositions) {
    components.push({
      id: `comp_${refDes}`,
      refDes,
      kind: "mounting_hole",
      footprintName: "MountingHole_3.2mm_M3_Pad",
      lcscPart: "NPTH-M3",
      valueLabel: "M3 3.2mm",
      description: "M3 Corner Mounting Hole (ENIG annular ring)",
      x,
      y,
      width: 6.2,
      height: 6.2,
      rotation: 0,
      pads: makeMountingHolePads(),
      netName: "GND",
      voltage: 0,
      data: {},
    });
  }

  const fidPositions: [string, number, number][] = [
    ["FID1", 12.5, 6.0],
    ["FID2", widthMm - 12.5, 6.0],
    ["FID3", 12.5, heightMm - 6.0],
  ];
  for (const [refDes, x, y] of fidPositions) {
    components.push({
      id: `comp_${refDes}`,
      refDes,
      kind: "fiducial",
      footprintName: "Fiducial_1mm_Mask2mm",
      lcscPart: "FID-1MM",
      valueLabel: "FID",
      description: "SMT Pick-and-Place Optical Fiducial Mark",
      x,
      y,
      width: 2.2,
      height: 2.2,
      rotation: 0,
      pads: makeFiducialPads(),
      netName: "NC",
      voltage: 0,
      data: {},
    });
  }

  // 2. Fixed Compute & Power Backbone (Left Spine: x = 6..38mm)
  components.push({
    id: "comp_J1",
    refDes: "J1",
    kind: "usbc",
    footprintName: "USB_C_Receptacle_HRO_TYPE-C-31-M-12",
    lcscPart: "C165948",
    valueLabel: "USB-C 5V",
    description: "USB Type-C 16-Pin Power & Programming Port",
    x: 8.0,
    y: 23.0,
    width: 9.0,
    height: 9.4,
    rotation: 0,
    pads: makeUsbCPads(),
    netName: "VBUS_5V",
    voltage: 5.0,
    data: {},
  });

  components.push({
    id: "comp_U2",
    refDes: "U2",
    kind: "ldo",
    footprintName: "SOT-223-3_TabPin2",
    lcscPart: "C6186",
    valueLabel: "AMS1117-3.3",
    description: "3.3V 1A Low-Dropout Voltage Regulator",
    x: 24.5,
    y: 22.0,
    width: 6.8,
    height: 7.4,
    rotation: 0,
    pads: makeSot223Pads(),
    netName: "3V3",
    voltage: 3.3,
    data: {},
  });

  components.push({
    id: "comp_C1",
    refDes: "C1",
    kind: "cap",
    footprintName: "C_0603_1608Metric",
    lcscPart: "C15849",
    valueLabel: "10uF",
    description: "0603 MLCC 3.3V Bulk Decoupling Capacitor",
    x: 33.0,
    y: 21.5,
    width: 2.4,
    height: 1.4,
    rotation: 0,
    pads: make0603Pads(false),
    netName: "3V3",
    voltage: 3.3,
    data: {},
  });

  components.push({
    id: "comp_U1",
    refDes: "U1",
    kind: "mcu",
    footprintName: "QFN-56-1EP_7x7mm_P0.4mm",
    lcscPart: "C2040",
    valueLabel: "RP2040",
    description: "Dual-Core ARM Cortex-M0+ MCU (OpenUI Hardware Engine)",
    x: 23.5,
    y: 53.0,
    width: 11.2,
    height: 11.2,
    rotation: 0,
    pads: makeQfn56Pads(),
    netName: "3V3",
    voltage: 3.3,
    data: { chipName: "RP2040", clock: "133MHz" },
  });

  components.push({
    id: "comp_Y1",
    refDes: "Y1",
    kind: "crystal",
    footprintName: "Crystal_SMD_3225-4Pin",
    lcscPart: "C9002",
    valueLabel: "12MHz",
    description: "12.000MHz ±10ppm SMD Quartz Oscillator",
    x: 23.5,
    y: 70.5,
    width: 4.4,
    height: 3.4,
    rotation: 0,
    pads: makeCrystalPads(),
    netName: "XIN",
    voltage: 1.65,
    data: {},
  });

  components.push({
    id: "comp_U3",
    refDes: "U3",
    kind: "flash",
    footprintName: "SOIC-8_3.9x4.9mm_P1.27mm",
    lcscPart: "C97521",
    valueLabel: "W25Q128",
    description: "128Mbit QSPI NOR Flash (Stores OpenUI Firmware)",
    x: 23.5,
    y: 83.5,
    width: 7.4,
    height: 5.8,
    rotation: 0,
    pads: makeSoic8Pads(),
    netName: "QSPI_CS",
    voltage: 3.3,
    data: {},
  });

  components.push({
    id: "comp_DPWR",
    refDes: "D0",
    kind: "led_status",
    footprintName: "LED_0805_2012Metric",
    lcscPart: "C2297",
    valueLabel: "PWR 3V3",
    description: "3.3V Power Rail Status LED",
    x: 13.5,
    y: 35.0,
    width: 3.8,
    height: 2.6,
    rotation: 0,
    pads: make0805Pads(),
    netName: "3V3",
    voltage: 3.3,
    data: { label: "3V3 PWR", tone: "emerald", active: true },
  });

  // Partition streamed OpenUI items into Display/Telemetry Zone (top) and Control/IO Zone (bottom)
  const topItems = items.filter((it) => isDisplayKind(it.node.typeName));
  const bottomItems = items.filter((it) => !isDisplayKind(it.node.typeName));

  const zoneATitle = topItems[0]?.zoneTitle || "TELEMETRY & DISPLAYS";
  const zoneBTitle = bottomItems[0]?.zoneTitle || "SWITCHES & ACTUATORS";

  // Add silkscreen zones (Cards)
  if (topItems.length > 0 || items.length > 0) {
    zones.push({
      id: "zone_A",
      title: zoneATitle,
      zoneTag: topItems[0]?.zoneTag || "ZONE-A",
      x: 42.0,
      y: 9.5,
      width: widthMm - 49.0,
      height: 44.5,
      statementId: topItems[0]?.zoneStatementId,
    });
  }
  if (bottomItems.length > 0 || items.length > 0) {
    zones.push({
      id: "zone_B",
      title: zoneBTitle,
      zoneTag: bottomItems[0]?.zoneTag || "ZONE-B",
      x: 42.0,
      y: 57.5,
      width: widthMm - 49.0,
      height: 41.0,
      statementId: bottomItems[0]?.zoneStatementId,
    });
  }

  // Counters for deterministic RefDes assignment
  const counts = {
    oled: 0,
    bar: 0,
    lcd: 0,
    sw: 0,
    rv: 0,
    dip: 0,
    led: 0,
    slide: 0,
    res: 0,
  };

  // 3. Place Zone A (Top Telemetry Row: OLEDs, LED Bar Graphs, HD44780 LCDs)
  // Compute total natural width so we center/space nicely without overlap
  const topSpecs = topItems.map((it) => {
    const t = it.node.typeName;
    if (t === "Table" || t === "List") return { it, w: 46, h: 26 };
    if (t === "BarChart" || t === "Progress") return { it, w: 34, h: 24 };
    return { it, w: 28, h: 25 }; // OLED
  });

  const zoneAInnerLeft = 45.5;
  const zoneAInnerRight = widthMm - 10.5;
  const zoneASpan = zoneAInnerRight - zoneAInnerLeft;
  const totalTopW = topSpecs.reduce((acc, s) => acc + s.w, 0);
  const topGap =
    topSpecs.length > 1
      ? Math.max(3.5, Math.min(7.5, (zoneASpan - totalTopW) / (topSpecs.length - 1)))
      : 0;
  const scaleTop = totalTopW + topGap * Math.max(0, topSpecs.length - 1) > zoneASpan
    ? zoneASpan / (totalTopW + 3.0 * Math.max(0, topSpecs.length - 1))
    : 1;

  let curX = zoneAInnerLeft;
  const topRowY = 33.5;

  for (const spec of topSpecs) {
    const { node } = spec.it;
    const w = Number((spec.w * scaleTop).toFixed(2));
    const h = spec.h;
    const cx = Number((curX + w / 2).toFixed(2));
    const cy = topRowY;
    curX += w + (scaleTop < 1 ? 3.0 : topGap);

    const stmtId = node.statementId;
    const srcInfo = stmtId ? sourceLines.get(stmtId) : undefined;

    if (node.typeName === "TextContent" || node.typeName === "Stat" || node.typeName === "Metric") {
      counts.oled += 1;
      const refDes = `OLED${counts.oled}`;
      const netName = `NET_I2C_OLED${counts.oled}`;
      if (stmtId) statementToRefDes[stmtId] = refDes;

      components.push({
        id: `comp_${refDes}`,
        refDes,
        kind: "oled",
        footprintName: "OLED_SSD1306_0.96in_128x64_I2C",
        lcscPart: "C5248080",
        valueLabel: "SSD1306 128x64",
        description: `0.96" I2C 128x64 OLED Display (${node.typeName})`,
        x: cx,
        y: cy,
        width: w,
        height: h,
        rotation: 0,
        pads: makeOledPads(netName),
        statementId: stmtId,
        openuiType: node.typeName,
        sourceLine: srcInfo?.raw,
        sourceLineNumber: srcInfo?.lineNumber,
        netName,
        voltage: 3.3,
        data: { ...node.props },
      });
    } else if (node.typeName === "BarChart" || node.typeName === "Progress") {
      counts.bar += 1;
      const refDes = `BAR${counts.bar}`;
      const netName = `NET_LED_BAR${counts.bar}`;
      if (stmtId) statementToRefDes[stmtId] = refDes;

      // Normalize Progress or BarChart into 10 segment values (0..100)
      let values: number[] = [];
      let titleText = "";
      let color = "multi";
      if (node.typeName === "BarChart") {
        const rawVals = Array.isArray(node.props.values) ? node.props.values : [];
        const maxVal = typeof node.props.max === "number" && node.props.max > 0 ? node.props.max : 100;
        values = Array.from({ length: 10 }, (_, idx) => {
          const v = Number(rawVals[idx] ?? 0);
          return Math.max(0, Math.min(100, (v / maxVal) * 100));
        });
        titleText = String(node.props.title ?? "BAR GRAPH");
        color = String(node.props.color ?? "multi");
      } else {
        const rawVal = Number(node.props.value ?? 0);
        const maxVal = typeof node.props.max === "number" && node.props.max > 0 ? node.props.max : 100;
        const pct = Math.max(0, Math.min(100, (rawVal / maxVal) * 100));
        values = Array.from({ length: 10 }, (_, idx) => {
          const threshold = (idx + 1) * 10;
          return pct >= threshold ? 100 : pct > threshold - 10 ? ((pct - (threshold - 10)) / 10) * 100 : 0;
        });
        titleText = String(node.props.label ?? "LEVEL");
        color = String(node.props.color ?? "multi");
      }

      components.push({
        id: `comp_${refDes}`,
        refDes,
        kind: "led_bar",
        footprintName: "LED_BarGraph_10Seg_SMD_Array",
        lcscPart: "C72043",
        valueLabel: "10-SEG LED",
        description: `10-Segment SMD LED Bar-Graph Array (${node.typeName})`,
        x: cx,
        y: cy - 2.0,
        width: w,
        height: 14.0,
        rotation: 0,
        pads: makeLedBarPads(netName),
        statementId: stmtId,
        openuiType: node.typeName,
        sourceLine: srcInfo?.raw,
        sourceLineNumber: srcInfo?.lineNumber,
        netName,
        voltage: values.some((v) => v > 5) ? 3.3 : 0.0,
        data: {
          title: titleText,
          values,
          color,
          labels: Array.isArray(node.props.labels) ? node.props.labels : undefined,
        },
      });

      // Place real 0603 current-limiting resistors (R1..R10) directly below each LED bar segment!
      const pitch = 2.8 * scaleTop;
      const startRx = cx - (9 * pitch) / 2;
      for (let rIdx = 0; rIdx < 10; rIdx++) {
        counts.res += 1;
        const rRef = `R${counts.res}`;
        components.push({
          id: `comp_${rRef}`,
          refDes: rRef,
          kind: "resistor",
          footprintName: "R_0603_1608Metric",
          lcscPart: "C22975",
          valueLabel: "330R",
          description: `0603 330Ω Current-Limiting Resistor for ${refDes} Seg ${rIdx + 1}`,
          x: Number((startRx + rIdx * pitch).toFixed(2)),
          y: Number((cy + 9.2).toFixed(2)),
          width: 1.4,
          height: 2.5,
          rotation: 90,
          pads: make0603Pads(true),
          netName: rIdx === 0 ? netName : `${netName}_${rIdx + 1}`,
          voltage: values[rIdx] > 5 ? 2.1 : 0,
          data: { barRef: refDes, seg: rIdx + 1 },
        });
      }
    } else if (node.typeName === "Table" || node.typeName === "List") {
      counts.lcd += 1;
      const refDes = `LCD${counts.lcd}`;
      const netName = `NET_LCD_BUS${counts.lcd}`;
      if (stmtId) statementToRefDes[stmtId] = refDes;

      const lines: string[] = [];
      if (node.typeName === "Table") {
        const headers = Array.isArray(node.props.headers) ? node.props.headers : [];
        const rows = Array.isArray(node.props.rows) ? node.props.rows : [];
        const grid: unknown[][] = [
          ...(headers.length > 0 ? [headers] : []),
          ...rows.slice(0, 3).filter((row): row is unknown[] => Array.isArray(row)),
        ];
        lines.push(...formatLcdRows(grid));
      } else {
        const listItems = Array.isArray(node.props.items) ? node.props.items : [];
        for (const line of listItems.slice(0, 4)) {
          lines.push(String(line).slice(0, 20));
        }
      }

      components.push({
        id: `comp_${refDes}`,
        refDes,
        kind: "lcd",
        footprintName: "LCD_HD44780_20x4_16Pin",
        lcscPart: "C5106557",
        valueLabel: "HD44780 20x4",
        description: `20x4 Character Backlit HD44780 LCD (${node.typeName})`,
        x: cx,
        y: cy,
        width: w,
        height: h,
        rotation: 0,
        pads: makeLcd16PinPads(netName),
        statementId: stmtId,
        openuiType: node.typeName,
        sourceLine: srcInfo?.raw,
        sourceLineNumber: srcInfo?.lineNumber,
        netName,
        voltage: 3.3,
        data: {
          title: String(node.props.title ?? "LCD 20x4"),
          lines,
          backlight: String(node.props.backlight ?? "green"),
        },
      });
    }
  }

  // 4. Place Zone B (Bottom Controls & Indicators)
  // Organize cleanly into sub-groups from left to right:
  // [0805 Status LEDs stacked vertically] -> [Rotary Pot / DIP / Slide Switch] -> [Omron Tactile Buttons]
  const statusItems = bottomItems.filter(
    (it) => it.node.typeName === "Tag" || it.node.typeName === "Callout"
  );
  const analogItems = bottomItems.filter(
    (it) =>
      it.node.typeName === "Slider" ||
      it.node.typeName === "Input" ||
      it.node.typeName === "Select" ||
      it.node.typeName === "Tabs"
  );
  const buttonItems = bottomItems.filter((it) => it.node.typeName === "Button");

  // Compute exact slot widths across Zone B (x = 45.5 .. widthMm - 9.5 = 162.5mm, span = 117mm)
  const zoneBLeft = 45.5;
  const zoneBRight = widthMm - 9.5;
  const zoneBSpan = zoneBRight - zoneBLeft;
  const zoneBCenterY = 80.0;

  type ZoneBSlot =
    | { kind: "statusCol"; w: number }
    | { kind: "analog"; item: FlatHardwareItem; w: number }
    | { kind: "button"; item: FlatHardwareItem; w: number };

  const slots: ZoneBSlot[] = [];
  if (statusItems.length > 0) slots.push({ kind: "statusCol", w: 12.0 });
  for (const it of analogItems) {
    const t = it.node.typeName;
    const w = t === "Tabs" ? 18.0 : t === "Select" ? 15.0 : 14.5;
    slots.push({ kind: "analog", item: it, w });
  }
  for (const it of buttonItems) {
    slots.push({ kind: "button", item: it, w: 13.0 });
  }

  const totalSlotW = slots.reduce((acc, s) => acc + s.w, 0);
  const slotGap =
    slots.length > 1
      ? Math.max(2.0, Math.min(6.5, (zoneBSpan - totalSlotW) / (slots.length - 1)))
      : 0;
  const slotScale =
    totalSlotW + slotGap * Math.max(0, slots.length - 1) > zoneBSpan
      ? zoneBSpan / (totalSlotW + 2.0 * Math.max(0, slots.length - 1))
      : 1;

  let slotX = zoneBLeft;
  for (const slot of slots) {
    const w = Number((slot.w * slotScale).toFixed(2));
    const cx = Number((slotX + w / 2).toFixed(2));
    slotX += w + (slotScale < 1 ? 2.0 : slotGap);

    if (slot.kind === "statusCol") {
      const stepY = statusItems.length > 1 ? 15.0 : 0;
      const startY = zoneBCenterY - ((statusItems.length - 1) * stepY) / 2;

      statusItems.forEach((it, idx) => {
        counts.led += 1;
        const refDes = `D${counts.led}`;
        const stmtId = it.node.statementId;
        const srcInfo = stmtId ? sourceLines.get(stmtId) : undefined;
        if (stmtId) statementToRefDes[stmtId] = refDes;

        const isCallout = it.node.typeName === "Callout";
        const label = String(isCallout ? it.node.props.title ?? "ALERT" : it.node.props.label ?? "LED");
        const subLabel = isCallout ? String(it.node.props.message ?? "") : "";
        const tone = String(it.node.props.tone ?? "emerald");
        const active =
          typeof it.node.props.active === "boolean"
            ? it.node.props.active
            : tone !== "off";
        const netName = `NET_LED_${sanitizeNetToken(label)}`;

        components.push({
          id: `comp_${refDes}`,
          refDes,
          kind: "led_status",
          footprintName: "LED_0805_2012Metric",
          lcscPart: "C2297",
          valueLabel: `LED ${tone.toUpperCase()}`,
          description: `0805 SMD Status Indicator LED (${it.node.typeName})`,
          x: cx,
          y: Number((startY + idx * stepY).toFixed(2)),
          width: 11.0,
          height: 8.5,
          rotation: 0,
          pads: make0805Pads(),
          statementId: stmtId,
          openuiType: it.node.typeName,
          sourceLine: srcInfo?.raw,
          sourceLineNumber: srcInfo?.lineNumber,
          netName,
          voltage: active ? 3.3 : 0.0,
          data: { label, subLabel, tone, active },
        });
      });
    } else if (slot.kind === "analog") {
      const { node } = slot.item;
      const stmtId = node.statementId;
      const srcInfo = stmtId ? sourceLines.get(stmtId) : undefined;

      if (node.typeName === "Slider" || node.typeName === "Input") {
        counts.rv += 1;
        const refDes = `RV${counts.rv}`;
        if (stmtId) statementToRefDes[stmtId] = refDes;

        const rawValProp = node.props.value;
        const boundVar = isReactiveAssign(rawValProp) ? rawValProp.target : null;
        const currentVal =
          boundVar && boundVar in state ? Number(state[boundVar] ?? 50) : Number(rawValProp ?? 50);
        const min = typeof node.props.min === "number" ? node.props.min : 0;
        const max = typeof node.props.max === "number" ? node.props.max : 100;
        const label = String(node.props.label ?? "POT");
        const unit = String(node.props.unit ?? "");
        const ratio = max > min ? Math.max(0, Math.min(1, (currentVal - min) / (max - min))) : 0.5;
        const netName = `NET_ADC_${sanitizeNetToken(label)}`;

        components.push({
          id: `comp_${refDes}`,
          refDes,
          kind: "pot",
          footprintName: "Potentiometer_Bourns_PTV09A_Rotary",
          lcscPart: "C209775",
          valueLabel: "10kΩ LIN",
          description: `Bourns 10kΩ Rotary Potentiometer (${node.typeName})`,
          x: cx,
          y: zoneBCenterY,
          width: w,
          height: 16.0,
          rotation: 0,
          pads: makeRotaryPotPads(netName),
          statementId: stmtId,
          openuiType: node.typeName,
          sourceLine: srcInfo?.raw,
          sourceLineNumber: srcInfo?.lineNumber,
          netName,
          voltage: Number((ratio * 3.3).toFixed(2)),
          data: { label, value: currentVal, min, max, unit, boundVar },
        });
      } else if (node.typeName === "Select") {
        counts.dip += 1;
        const refDes = `SW_DIP${counts.dip}`;
        if (stmtId) statementToRefDes[stmtId] = refDes;

        const rawValProp = node.props.value;
        const boundVar = isReactiveAssign(rawValProp) ? rawValProp.target : null;
        const currentVal =
          boundVar && boundVar in state ? String(state[boundVar] ?? "") : String(rawValProp ?? "");
        const options = Array.isArray(node.props.options)
          ? node.props.options.map(String).slice(0, 4)
          : ["OPT1", "OPT2", "OPT3", "OPT4"];
        const label = String(node.props.label ?? "DIP SW");
        const netName = `NET_DIP_${sanitizeNetToken(label)}`;

        components.push({
          id: `comp_${refDes}`,
          refDes,
          kind: "dip",
          footprintName: "SW_DIP_SPSTx04_Piano_SMD",
          lcscPart: "C2936178",
          valueLabel: "4-POS DIP",
          description: `4-Position Piano DIP Switch Bank (${node.typeName})`,
          x: cx,
          y: zoneBCenterY,
          width: w,
          height: 14.0,
          rotation: 0,
          pads: makeDip4Pads(netName),
          statementId: stmtId,
          openuiType: node.typeName,
          sourceLine: srcInfo?.raw,
          sourceLineNumber: srcInfo?.lineNumber,
          netName,
          voltage: 3.3,
          data: { label, value: currentVal, options, boundVar },
        });
      } else if (node.typeName === "Tabs") {
        counts.slide += 1;
        const refDes = `S${counts.slide}`;
        if (stmtId) statementToRefDes[stmtId] = refDes;

        const rawActProp = node.props.active;
        const boundVar = isReactiveAssign(rawActProp) ? rawActProp.target : null;
        const activeVal =
          boundVar && boundVar in state ? String(state[boundVar] ?? "") : String(rawActProp ?? "");
        const options = Array.isArray(node.props.options)
          ? node.props.options.map(String).slice(0, 3)
          : ["A", "B", "C"];
        const label = String(node.props.label ?? "SELECTOR");
        const netName = `NET_SEL_${sanitizeNetToken(label)}`;

        components.push({
          id: `comp_${refDes}`,
          refDes,
          kind: "slide_switch",
          footprintName: "SW_Slide_SP3T_SMD_Selector",
          lcscPart: "C431540",
          valueLabel: "3-POS SLIDE",
          description: `Physical Slide-Selector Switch Bank (${node.typeName})`,
          x: cx,
          y: zoneBCenterY,
          width: w,
          height: 13.0,
          rotation: 0,
          pads: makeSlideSwitchPads(netName),
          statementId: stmtId,
          openuiType: node.typeName,
          sourceLine: srcInfo?.raw,
          sourceLineNumber: srcInfo?.lineNumber,
          netName,
          voltage: 3.3,
          data: { label, active: activeVal, options, boundVar },
        });
      }
    } else if (slot.kind === "button") {
      const it = slot.item;
      counts.sw += 1;
      const refDes = `SW${counts.sw}`;
      const stmtId = it.node.statementId;
      const srcInfo = stmtId ? sourceLines.get(stmtId) : undefined;
      if (stmtId) statementToRefDes[stmtId] = refDes;

      const label = String(it.node.props.label ?? `BTN ${counts.sw}`);
      const variant = String(it.node.props.variant ?? "primary");
      const netName = `NET_BTN_${sanitizeNetToken(label)}`;
      const btnW = w;

    components.push({
      id: `comp_${refDes}`,
      refDes,
      kind: "button",
      footprintName: "SW_SPST_Omron_B3F-1000_SMD",
      lcscPart: "C318884",
      valueLabel: "B3F TACT",
      description: `Omron B3F Tactile SMD Switch (${label})`,
      x: cx,
      y: zoneBCenterY,
      width: btnW,
      height: 15.0,
      rotation: 0,
      pads: makeTactileButtonPads(netName),
      statementId: stmtId,
      openuiType: "Button",
      sourceLine: srcInfo?.raw,
      sourceLineNumber: srcInfo?.lineNumber,
      netName,
      voltage: 3.3, // internal RP2040 pull-up
        data: {
          label,
          variant,
          action: it.node.props.action,
        },
      });
    }
  }

  // Collect all physical drill holes across placed components
  const drills: DrillHole[] = [];
  for (const comp of components) {
    for (const pad of comp.pads) {
      if (pad.kind === "thru_hole" && pad.drill) {
        drills.push({
          id: `drl_${comp.refDes}_${pad.id}`,
          x: Number((comp.x + pad.dx).toFixed(3)),
          y: Number((comp.y + pad.dy).toFixed(3)),
          drillMm: pad.drill,
          plated: comp.kind !== "mounting_hole",
          refDes: comp.refDes,
        });
      }
    }
  }

  // 5. Auto-route 2-layer Manhattan/45° copper traces & vias from RP2040 MCU
  const { traces, vias, nets } = routeBoardTraces({
    components,
    widthMm,
    heightMm,
  });

  // Add plated via drills to drill list
  for (const via of vias) {
    drills.push({
      id: `drl_${via.id}`,
      x: via.x,
      y: via.y,
      drillMm: via.drillMm,
      plated: true,
      refDes: "VIA",
    });
  }

  return {
    title,
    revision,
    widthMm,
    heightMm,
    cornerRadiusMm,
    zones,
    components,
    traces,
    vias,
    drills,
    nets,
    statementToRefDes,
  };
}
