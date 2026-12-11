import type { PadDef } from "./types";

/**
 * Generates real millimeter SMD/THT pad arrays for every physical component
 * supported by TraceBurn. Used identically by the Canvas renderer, copper
 * trace router, KiCad 8 exporter, and RS-274X Gerber generator.
 */

export function makeQfn56Pads(): PadDef[] {
  const pads: PadDef[] = [];
  const sideCount = 14;
  const pitch = 0.45;
  const span = (sideCount - 1) * pitch;
  const offset = 3.65;

  // Bottom (1..14), Right (15..28), Top (29..42), Left (43..56)
  for (let i = 0; i < sideCount; i++) {
    const pos = -span / 2 + i * pitch;
    // Left side
    pads.push({
      id: `${i + 1}`,
      dx: -offset,
      dy: pos,
      width: 0.85,
      height: 0.26,
      shape: "roundrect",
      kind: "smd",
      layer: "F.Cu",
    });
    // Bottom side
    pads.push({
      id: `${sideCount + i + 1}`,
      dx: pos,
      dy: offset,
      width: 0.26,
      height: 0.85,
      shape: "roundrect",
      kind: "smd",
      layer: "F.Cu",
    });
    // Right side (routing pins to board modules)
    pads.push({
      id: `${sideCount * 2 + i + 1}`,
      dx: offset,
      dy: span / 2 - i * pitch,
      width: 0.85,
      height: 0.26,
      shape: "roundrect",
      kind: "smd",
      layer: "F.Cu",
    });
    // Top side
    pads.push({
      id: `${sideCount * 3 + i + 1}`,
      dx: span / 2 - i * pitch,
      dy: -offset,
      width: 0.26,
      height: 0.85,
      shape: "roundrect",
      kind: "smd",
      layer: "F.Cu",
    });
  }

  // Central exposed thermal GND pad
  pads.push({
    id: "57",
    dx: 0,
    dy: 0,
    width: 3.4,
    height: 3.4,
    shape: "rect",
    kind: "smd",
    netName: "GND",
    layer: "F.Cu",
  });

  return pads;
}

export function makeUsbCPads(): PadDef[] {
  const pads: PadDef[] = [];
  // 12 signal SMD pads along right rear edge
  const count = 12;
  const pitch = 0.55;
  const span = (count - 1) * pitch;
  for (let i = 0; i < count; i++) {
    pads.push({
      id: `A${i + 1}`,
      dx: 3.8,
      dy: -span / 2 + i * pitch,
      width: 1.15,
      height: 0.34,
      shape: "roundrect",
      kind: "smd",
      layer: "F.Cu",
    });
  }
  // 4 through-hole shield anchors
  const shields: [string, number, number][] = [
    ["S1", -2.2, -4.5],
    ["S2", -2.2, 4.5],
    ["S3", 2.4, -4.5],
    ["S4", 2.4, 4.5],
  ];
  for (const [id, dx, dy] of shields) {
    pads.push({
      id,
      dx,
      dy,
      width: 1.5,
      height: 1.5,
      shape: "circle",
      kind: "thru_hole",
      drill: 0.8,
      netName: "GND",
      layer: "*.Cu",
    });
  }
  return pads;
}

export function makeSot223Pads(): PadDef[] {
  return [
    { id: "1", dx: -2.3, dy: 2.9, width: 1.1, height: 1.7, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
    { id: "2", dx: 0, dy: 2.9, width: 1.1, height: 1.7, shape: "roundrect", kind: "smd", netName: "3V3", layer: "F.Cu" },
    { id: "3", dx: 2.3, dy: 2.9, width: 1.1, height: 1.7, shape: "roundrect", kind: "smd", netName: "VBUS_5V", layer: "F.Cu" },
    { id: "4", dx: 0, dy: -2.9, width: 3.4, height: 1.8, shape: "roundrect", kind: "smd", netName: "3V3", layer: "F.Cu" },
  ];
}

export function makeCrystalPads(): PadDef[] {
  return [
    { id: "1", dx: -1.35, dy: -0.95, width: 1.1, height: 0.9, shape: "roundrect", kind: "smd", netName: "XIN", layer: "F.Cu" },
    { id: "2", dx: 1.35, dy: -0.95, width: 1.1, height: 0.9, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
    { id: "3", dx: 1.35, dy: 0.95, width: 1.1, height: 0.9, shape: "roundrect", kind: "smd", netName: "XOUT", layer: "F.Cu" },
    { id: "4", dx: -1.35, dy: 0.95, width: 1.1, height: 0.9, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
  ];
}

export function makeSoic8Pads(): PadDef[] {
  const pads: PadDef[] = [];
  for (let i = 0; i < 4; i++) {
    const dy = -1.905 + i * 1.27;
    pads.push({ id: `${i + 1}`, dx: -2.6, dy, width: 1.5, height: 0.6, shape: "roundrect", kind: "smd", layer: "F.Cu" });
    pads.push({ id: `${8 - i}`, dx: 2.6, dy, width: 1.5, height: 0.6, shape: "roundrect", kind: "smd", layer: "F.Cu" });
  }
  return pads;
}

export function make0603Pads(vertical = false): PadDef[] {
  if (vertical) {
    return [
      { id: "1", dx: 0, dy: -0.82, width: 0.9, height: 0.85, shape: "roundrect", kind: "smd", layer: "F.Cu" },
      { id: "2", dx: 0, dy: 0.82, width: 0.9, height: 0.85, shape: "roundrect", kind: "smd", layer: "F.Cu" },
    ];
  }
  return [
    { id: "1", dx: -0.82, dy: 0, width: 0.85, height: 0.9, shape: "roundrect", kind: "smd", layer: "F.Cu" },
    { id: "2", dx: 0.82, dy: 0, width: 0.85, height: 0.9, shape: "roundrect", kind: "smd", layer: "F.Cu" },
  ];
}

export function make0805Pads(): PadDef[] {
  return [
    { id: "A", dx: -1.05, dy: 0, width: 1.0, height: 1.3, shape: "roundrect", kind: "smd", layer: "F.Cu" },
    { id: "K", dx: 1.05, dy: 0, width: 1.0, height: 1.3, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
  ];
}

export function makeOledPads(netSignal: string): PadDef[] {
  // 4-pin 2.54mm I2C header centered along top edge of SSD1306 27x23mm module
  const names = ["GND", "3V3", "I2C_SCL", netSignal];
  return names.map((net, i) => ({
    id: `${i + 1}`,
    dx: -3.81 + i * 2.54,
    dy: -9.6,
    width: 1.7,
    height: 1.7,
    shape: i === 0 ? "rect" : "circle",
    kind: "thru_hole",
    drill: 0.95,
    netName: net,
    layer: "*.Cu",
  }));
}

export function makeLedBarPads(netSignal: string): PadDef[] {
  // 10 anode/cathode SMD pairs along 32mm bar
  const pads: PadDef[] = [];
  const pitch = 2.8;
  const startX = -((9 * pitch) / 2);
  for (let i = 0; i < 10; i++) {
    const dx = startX + i * pitch;
    pads.push({
      id: `A${i + 1}`,
      dx,
      dy: -3.2,
      width: 1.3,
      height: 1.1,
      shape: "roundrect",
      kind: "smd",
      netName: i === 0 ? netSignal : `${netSignal}_${i + 1}`,
      layer: "F.Cu",
    });
    pads.push({
      id: `K${i + 1}`,
      dx,
      dy: 3.2,
      width: 1.3,
      height: 1.1,
      shape: "roundrect",
      kind: "smd",
      netName: "GND",
      layer: "F.Cu",
    });
  }
  return pads;
}

export function makeLcd16PinPads(netSignal: string): PadDef[] {
  const pads: PadDef[] = [];
  const pitch = 2.2;
  const startX = -((15 * pitch) / 2);
  for (let i = 0; i < 16; i++) {
    pads.push({
      id: `${i + 1}`,
      dx: startX + i * pitch,
      dy: -10.2,
      width: 1.5,
      height: 1.5,
      shape: i === 0 ? "rect" : "circle",
      kind: "thru_hole",
      drill: 0.85,
      netName: i === 0 ? "GND" : i === 1 ? "3V3" : i === 4 ? netSignal : undefined,
      layer: "*.Cu",
    });
  }
  return pads;
}

export function makeTactileButtonPads(netSignal: string): PadDef[] {
  // Omron B3F SMD 4 gull-wing pads
  return [
    { id: "1", dx: -4.2, dy: -2.25, width: 1.8, height: 1.2, shape: "roundrect", kind: "smd", netName: netSignal, layer: "F.Cu" },
    { id: "2", dx: 4.2, dy: -2.25, width: 1.8, height: 1.2, shape: "roundrect", kind: "smd", netName: netSignal, layer: "F.Cu" },
    { id: "3", dx: -4.2, dy: 2.25, width: 1.8, height: 1.2, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
    { id: "4", dx: 4.2, dy: 2.25, width: 1.8, height: 1.2, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
  ];
}

export function makeRotaryPotPads(netSignal: string): PadDef[] {
  return [
    { id: "1", dx: -2.54, dy: 6.2, width: 1.7, height: 1.7, shape: "circle", kind: "thru_hole", drill: 1.0, netName: "GND", layer: "*.Cu" },
    { id: "2", dx: 0, dy: 6.2, width: 1.7, height: 1.7, shape: "rect", kind: "thru_hole", drill: 1.0, netName: netSignal, layer: "*.Cu" },
    { id: "3", dx: 2.54, dy: 6.2, width: 1.7, height: 1.7, shape: "circle", kind: "thru_hole", drill: 1.0, netName: "3V3", layer: "*.Cu" },
  ];
}

export function makeDip4Pads(netSignal: string): PadDef[] {
  const pads: PadDef[] = [];
  const pitch = 2.54;
  for (let i = 0; i < 4; i++) {
    const dx = -3.81 + i * pitch;
    pads.push({
      id: `${i + 1}`,
      dx,
      dy: -4.4,
      width: 1.3,
      height: 1.8,
      shape: "roundrect",
      kind: "smd",
      netName: i === 0 ? netSignal : `${netSignal}_${i + 1}`,
      layer: "F.Cu",
    });
    pads.push({
      id: `${8 - i}`,
      dx,
      dy: 4.4,
      width: 1.3,
      height: 1.8,
      shape: "roundrect",
      kind: "smd",
      netName: "GND",
      layer: "F.Cu",
    });
  }
  return pads;
}

export function makeSlideSwitchPads(netSignal: string): PadDef[] {
  return [
    { id: "1", dx: -5.0, dy: 4.0, width: 1.4, height: 1.8, shape: "roundrect", kind: "smd", netName: "3V3", layer: "F.Cu" },
    { id: "2", dx: 0, dy: 4.0, width: 1.4, height: 1.8, shape: "roundrect", kind: "smd", netName: netSignal, layer: "F.Cu" },
    { id: "3", dx: 5.0, dy: 4.0, width: 1.4, height: 1.8, shape: "roundrect", kind: "smd", netName: "GND", layer: "F.Cu" },
  ];
}

export function makeMountingHolePads(): PadDef[] {
  return [
    {
      id: "MH",
      dx: 0,
      dy: 0,
      width: 5.8,
      height: 5.8,
      shape: "circle",
      kind: "thru_hole",
      drill: 3.2,
      netName: "GND",
      layer: "*.Cu",
    },
  ];
}

export function makeFiducialPads(): PadDef[] {
  return [
    {
      id: "FID",
      dx: 0,
      dy: 0,
      width: 1.0,
      height: 1.0,
      shape: "circle",
      kind: "smd",
      layer: "F.Cu",
    },
  ];
}
