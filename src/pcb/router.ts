import type { PlacedComponent, TracePoint, TraceSegment, ViaDef } from "./types";

interface RouteResult {
  traces: TraceSegment[];
  vias: ViaDef[];
  nets: Array<{ code: number; name: string; voltage: number }>;
}

/**
 * Generates a 45-degree chamfered polyline between two points via a mid-channel
 * coordinate so copper tracks look authentically EDA-routed (no sharp 90° stubs).
 */
function buildChamferedPath(
  start: TracePoint,
  viaPoint: TracePoint,
  end: TracePoint,
  chamfer = 1.4
): { topPoints: TracePoint[]; bottomPoints: TracePoint[] } {
  const dx1 = viaPoint.x - start.x;
  const dy1 = viaPoint.y - start.y;
  const c1 = Math.min(chamfer, Math.abs(dx1) * 0.4, Math.abs(dy1) * 0.4);

  // F.Cu leg: start -> horizontal jog with 45° bevel -> viaPoint
  const topPoints: TracePoint[] = [start];
  if (Math.abs(dy1) > 0.25 && Math.abs(dx1) > 0.25) {
    const dirX = Math.sign(dx1);
    const dirY = Math.sign(dy1);
    topPoints.push({
      x: Number((viaPoint.x - dirX * c1).toFixed(2)),
      y: Number(start.y.toFixed(2)),
    });
    topPoints.push({
      x: Number(viaPoint.x.toFixed(2)),
      y: Number((start.y + dirY * c1).toFixed(2)),
    });
  }
  topPoints.push(viaPoint);

  // B.Cu leg: viaPoint -> vertical run with 45° bevel -> end
  const dx2 = end.x - viaPoint.x;
  const dy2 = end.y - viaPoint.y;
  const c2 = Math.min(chamfer, Math.abs(dx2) * 0.4, Math.abs(dy2) * 0.4);

  const bottomPoints: TracePoint[] = [viaPoint];
  if (Math.abs(dx2) > 0.25 && Math.abs(dy2) > 0.25) {
    const dirX = Math.sign(dx2);
    const dirY = Math.sign(dy2);
    bottomPoints.push({
      x: Number(viaPoint.x.toFixed(2)),
      y: Number((end.y - dirY * c2).toFixed(2)),
    });
    bottomPoints.push({
      x: Number((viaPoint.x + dirX * c2).toFixed(2)),
      y: Number(end.y.toFixed(2)),
    });
  }
  bottomPoints.push(end);

  return { topPoints, bottomPoints };
}

/**
 * Deterministic 2-layer Manhattan/45° PCB auto-router.
 * Routes power (VBUS_5V, 3V3), clock (XIN/XOUT), QSPI Flash, and every OpenUI
 * component signal net from the RP2040 QFN-56 MCU pins through dedicated F.Cu
 * horizontal bus channels and B.Cu vertical drops connected via plated vias.
 */
export function routeBoardTraces(params: {
  components: PlacedComponent[];
  widthMm: number;
  heightMm: number;
}): RouteResult {
  const { components } = params;
  const traces: TraceSegment[] = [];
  const vias: ViaDef[] = [];
  const netMap = new Map<string, { code: number; voltage: number }>();

  const getNetCode = (name: string, voltage: number): number => {
    const existing = netMap.get(name);
    if (existing) return existing.code;
    const code = netMap.size + 1;
    netMap.set(name, { code, voltage });
    return code;
  };

  // Seed core power & ground nets
  getNetCode("GND", 0);
  getNetCode("3V3", 3.3);
  getNetCode("VBUS_5V", 5.0);

  const mcu = components.find((c) => c.kind === "mcu");
  const usbc = components.find((c) => c.kind === "usbc");
  const ldo = components.find((c) => c.kind === "ldo");
  const xtal = components.find((c) => c.kind === "crystal");
  const flash = components.find((c) => c.kind === "flash");
  const cap1 = components.find((c) => c.refDes === "C1");
  const pwrLed = components.find((c) => c.refDes === "D0");

  if (!mcu) {
    return {
      traces,
      vias,
      nets: Array.from(netMap.entries()).map(([name, v]) => ({ code: v.code, name, voltage: v.voltage })),
    };
  }

  let traceSeq = 0;
  let viaSeq = 0;

  // 1. Power Backbone: USB-C -> AMS1117 LDO (5V, 0.6mm heavy power trace)
  if (usbc && ldo) {
    const vbusCode = getNetCode("VBUS_5V", 5.0);
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "VBUS_5V",
      netCode: vbusCode,
      layer: "F.Cu",
      widthMm: 0.6,
      points: [
        { x: Number((usbc.x + 3.8).toFixed(2)), y: Number((usbc.y - 1.6).toFixed(2)) },
        { x: 17.0, y: Number((usbc.y - 1.6).toFixed(2)) },
        { x: 19.5, y: Number((ldo.y + 2.9).toFixed(2)) },
        { x: Number((ldo.x + 2.3).toFixed(2)), y: Number((ldo.y + 2.9).toFixed(2)) },
      ],
      sourceComponentId: usbc.id,
      targetComponentId: ldo.id,
      voltage: 5.0,
    });

    // USB D+/D- differential pair from USB-C to RP2040 left pins
    const dpCode = getNetCode("USB_DP", 3.3);
    const dmCode = getNetCode("USB_DM", 3.3);
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "USB_DP",
      netCode: dpCode,
      layer: "F.Cu",
      widthMm: 0.25,
      points: [
        { x: Number((usbc.x + 3.8).toFixed(2)), y: Number((usbc.y + 0.55).toFixed(2)) },
        { x: 14.5, y: Number((usbc.y + 0.55).toFixed(2)) },
        { x: 16.5, y: 49.5 },
        { x: Number((mcu.x - 3.65).toFixed(2)), y: 49.5 },
      ],
      sourceComponentId: usbc.id,
      targetComponentId: mcu.id,
      voltage: 3.3,
    });
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "USB_DM",
      netCode: dmCode,
      layer: "F.Cu",
      widthMm: 0.25,
      points: [
        { x: Number((usbc.x + 3.8).toFixed(2)), y: Number((usbc.y + 1.35).toFixed(2)) },
        { x: 13.7, y: Number((usbc.y + 1.35).toFixed(2)) },
        { x: 15.7, y: 50.5 },
        { x: Number((mcu.x - 3.65).toFixed(2)), y: 50.5 },
      ],
      sourceComponentId: usbc.id,
      targetComponentId: mcu.id,
      voltage: 3.3,
    });
  }

  // 2. LDO 3V3 -> Cap -> RP2040 VCC & Power LED
  if (ldo) {
    const v33Code = getNetCode("3V3", 3.3);
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "3V3",
      netCode: v33Code,
      layer: "F.Cu",
      widthMm: 0.5,
      points: [
        { x: Number(ldo.x.toFixed(2)), y: Number((ldo.y + 2.9).toFixed(2)) },
        { x: Number(ldo.x.toFixed(2)), y: 38.0 },
        { x: Number(mcu.x.toFixed(2)), y: Number((mcu.y - 3.65).toFixed(2)) },
      ],
      sourceComponentId: ldo.id,
      targetComponentId: mcu.id,
      voltage: 3.3,
    });
    if (cap1) {
      traces.push({
        id: `tr_${++traceSeq}`,
        netName: "3V3",
        netCode: v33Code,
        layer: "F.Cu",
        widthMm: 0.45,
        points: [
          { x: Number(ldo.x.toFixed(2)), y: Number((ldo.y - 2.9).toFixed(2)) },
          { x: Number((cap1.x - 0.82).toFixed(2)), y: Number((ldo.y - 2.9).toFixed(2)) },
          { x: Number((cap1.x - 0.82).toFixed(2)), y: Number(cap1.y.toFixed(2)) },
        ],
        sourceComponentId: ldo.id,
        targetComponentId: cap1.id,
        voltage: 3.3,
      });
    }
    if (pwrLed) {
      traces.push({
        id: `tr_${++traceSeq}`,
        netName: "3V3",
        netCode: v33Code,
        layer: "F.Cu",
        widthMm: 0.3,
        points: [
          { x: Number(ldo.x.toFixed(2)), y: 35.0 },
          { x: Number((pwrLed.x - 1.05).toFixed(2)), y: 35.0 },
        ],
        sourceComponentId: ldo.id,
        targetComponentId: pwrLed.id,
        voltage: 3.3,
      });
    }
  }

  // 3. 12MHz Crystal & QSPI Flash to RP2040 bottom pins
  if (xtal) {
    const xinCode = getNetCode("XIN", 1.65);
    const xoutCode = getNetCode("XOUT", 1.65);
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "XIN",
      netCode: xinCode,
      layer: "F.Cu",
      widthMm: 0.25,
      points: [
        { x: Number((mcu.x - 1.35).toFixed(2)), y: Number((mcu.y + 3.65).toFixed(2)) },
        { x: Number((xtal.x - 1.35).toFixed(2)), y: Number((xtal.y - 0.95).toFixed(2)) },
      ],
      sourceComponentId: mcu.id,
      targetComponentId: xtal.id,
      voltage: 1.65,
    });
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "XOUT",
      netCode: xoutCode,
      layer: "F.Cu",
      widthMm: 0.25,
      points: [
        { x: Number((mcu.x + 1.35).toFixed(2)), y: Number((mcu.y + 3.65).toFixed(2)) },
        { x: Number((xtal.x + 1.35).toFixed(2)), y: Number((xtal.y + 0.95).toFixed(2)) },
      ],
      sourceComponentId: mcu.id,
      targetComponentId: xtal.id,
      voltage: 1.65,
    });
  }

  if (flash) {
    const qspiCode = getNetCode("QSPI_BUS", 3.3);
    for (let lane = 0; lane < 3; lane++) {
      const xOff = -3.8 + lane * 0.9;
      traces.push({
        id: `tr_${++traceSeq}`,
        netName: `QSPI_D${lane}`,
        netCode: qspiCode + lane,
        layer: "B.Cu",
        widthMm: 0.25,
        points: [
          { x: Number((mcu.x + xOff).toFixed(2)), y: Number((mcu.y + 3.65).toFixed(2)) },
          { x: Number((mcu.x - 4.8 - lane * 0.8).toFixed(2)), y: 63.0 },
          { x: Number((mcu.x - 4.8 - lane * 0.8).toFixed(2)), y: Number((flash.y - 1.9 + lane * 1.27).toFixed(2)) },
          { x: Number((flash.x - 2.6).toFixed(2)), y: Number((flash.y - 1.9 + lane * 1.27).toFixed(2)) },
        ],
        sourceComponentId: mcu.id,
        targetComponentId: flash.id,
        voltage: 3.3,
      });
    }
  }

  // 4. Route every OpenUI Hardware Module from the RP2040 Right-Side GPIO Bank
  // Using dedicated non-overlapping bus lanes in the central highway (y = 50..60mm)
  const routableKinds = new Set([
    "oled",
    "led_bar",
    "lcd",
    "button",
    "pot",
    "dip",
    "led_status",
    "slide_switch",
  ]);
  const targets = components.filter((c) => routableKinds.has(c.kind) && c.refDes !== "D0");

  // Sort targets by x so outer tracks never cross inner tracks
  const sortedTargets = [...targets].sort((a, b) => a.x - b.x || a.y - b.y);
  const rightPads = mcu.pads.filter((p) => p.dx > 3.0);

  sortedTargets.forEach((comp, idx) => {
    const mcuPad = rightPads[idx % rightPads.length];
    const startPt: TracePoint = {
      x: Number((mcu.x + mcuPad.dx).toFixed(2)),
      y: Number((mcu.y + mcuPad.dy).toFixed(2)),
    };

    // Pick primary signal pad on target component
    const sigPad =
      comp.pads.find((p) => p.netName === comp.netName) ??
      comp.pads.find((p) => p.netName !== "GND" && p.netName !== "3V3") ??
      comp.pads[0];

    const endPt: TracePoint = {
      x: Number((comp.x + sigPad.dx).toFixed(2)),
      y: Number((comp.y + sigPad.dy).toFixed(2)),
    };

    const netCode = getNetCode(comp.netName, comp.voltage);

    // Central horizontal bus corridor between Zone A (bottom ~54mm) and Zone B (top ~57.5mm)
    // Fan out lanes cleanly from y = 49.0..60.5mm with 0.85mm center-to-center pitch (>0.5mm clearance)
    const busLaneY = Number((49.2 + (idx % 14) * 0.82).toFixed(2));
    const fanOutX = Number((33.5 + (idx % 12) * 0.72).toFixed(2));

    // Plated through-hole via right at target's column in the central corridor
    const viaPt: TracePoint = {
      x: Number(endPt.x.toFixed(2)),
      y: busLaneY,
    };

    const { bottomPoints } = buildChamferedPath(
      { x: fanOutX, y: busLaneY },
      viaPt,
      endPt,
      1.5
    );

    // F.Cu leg: MCU pin -> diagonal breakout -> fanOutX -> horizontal highway -> viaPt
    const fCuPoints: TracePoint[] = [
      startPt,
      { x: fanOutX, y: startPt.y },
      { x: fanOutX, y: busLaneY },
      viaPt,
    ];

    traces.push({
      id: `tr_${++traceSeq}`,
      netName: comp.netName,
      netCode,
      layer: "F.Cu",
      widthMm: 0.25,
      points: fCuPoints,
      sourceComponentId: mcu.id,
      targetComponentId: comp.id,
      voltage: comp.voltage,
    });

    vias.push({
      id: `via_${++viaSeq}`,
      x: viaPt.x,
      y: viaPt.y,
      diameterMm: 0.7,
      drillMm: 0.35,
      netName: comp.netName,
      netCode,
    });

    traces.push({
      id: `tr_${++traceSeq}`,
      netName: comp.netName,
      netCode,
      layer: "B.Cu",
      widthMm: 0.25,
      points: bottomPoints,
      sourceComponentId: mcu.id,
      targetComponentId: comp.id,
      voltage: comp.voltage,
    });

    // Secondary I2C clock line for OLEDs so dual-wire bus looks authentic
    if (comp.kind === "oled" && comp.pads.length >= 3) {
      const sclPad = comp.pads[2];
      const sclCode = getNetCode("I2C_SCL", 3.3);
      const sclEnd: TracePoint = {
        x: Number((comp.x + sclPad.dx).toFixed(2)),
        y: Number((comp.y + sclPad.dy).toFixed(2)),
      };
      const sclVia: TracePoint = {
        x: sclEnd.x,
        y: Number((busLaneY - 1.1).toFixed(2)),
      };
      vias.push({
        id: `via_${++viaSeq}`,
        x: sclVia.x,
        y: sclVia.y,
        diameterMm: 0.65,
        drillMm: 0.3,
        netName: "I2C_SCL",
        netCode: sclCode,
      });
      traces.push({
        id: `tr_${++traceSeq}`,
        netName: "I2C_SCL",
        netCode: sclCode,
        layer: "B.Cu",
        widthMm: 0.22,
        points: [sclVia, sclEnd],
        sourceComponentId: mcu.id,
        targetComponentId: comp.id,
        voltage: 3.3,
      });
    }
  });

  // 5. Connect 0603 resistors directly to their LED Bar cathode pads on F.Cu
  const resistors = components.filter((c) => c.kind === "resistor");
  for (const res of resistors) {
    const barRef = String(res.data.barRef ?? "");
    const barComp = components.find((c) => c.refDes === barRef);
    if (!barComp) continue;
    const netCode = getNetCode(res.netName, res.voltage);
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: res.netName,
      netCode,
      layer: "F.Cu",
      widthMm: 0.22,
      points: [
        { x: res.x, y: Number((barComp.y + 3.2).toFixed(2)) },
        { x: res.x, y: Number((res.y - 0.82).toFixed(2)) },
      ],
      sourceComponentId: barComp.id,
      targetComponentId: res.id,
      voltage: res.voltage,
    });
  }

  // 6. Add top-edge 3V3 power distribution rail along y = 13.0mm on B.Cu
  const v33Code = getNetCode("3V3", 3.3);
  if (ldo && sortedTargets.length > 0) {
    const rightmostX = Math.max(...sortedTargets.map((t) => t.x));
    traces.push({
      id: `tr_${++traceSeq}`,
      netName: "3V3",
      netCode: v33Code,
      layer: "B.Cu",
      widthMm: 0.45,
      points: [
        { x: ldo.x, y: 13.0 },
        { x: Number(Math.min(162, rightmostX).toFixed(2)), y: 13.0 },
      ],
      sourceComponentId: ldo.id,
      targetComponentId: sortedTargets[sortedTargets.length - 1].id,
      voltage: 3.3,
    });
  }

  return {
    traces,
    vias,
    nets: Array.from(netMap.entries()).map(([name, v]) => ({
      code: v.code,
      name,
      voltage: v.voltage,
    })),
  };
}
