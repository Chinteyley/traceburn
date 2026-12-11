import type { BoardModel } from "../types";

function esc(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

function fmt(n: number): string {
  return Number(n.toFixed(4)).toString();
}

function deterministicUuid(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const hex = (v: number) => ((v >>> 0).toString(16)).padStart(8, "0");
  const a = hex(h1);
  const b = hex(h2);
  const c = hex(h1 ^ h2);
  const d = hex((h1 + h2) | 0);
  return `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-8${c.slice(1, 4)}-${c.slice(4)}${d.slice(0, 4)}`;
}

/**
 * Generates a spec-compliant KiCad 8 `.kicad_pcb` S-expression board file
 * that opens directly in KiCad 8 PCB Editor.
 */
export function generateKiCadPcb(board: BoardModel): string {
  const lines: string[] = [];
  const netCodeByName = new Map<string, number>();
  board.nets.forEach((n) => netCodeByName.set(n.name, n.code));

  lines.push(`(kicad_pcb`);
  lines.push(`  (version 20240108)`);
  lines.push(`  (generator "traceburn")`);
  lines.push(`  (generator_version "1.0.0")`);
  lines.push(`  (general`);
  lines.push(`    (thickness 1.6)`);
  lines.push(`    (legacy_teardrops no)`);
  lines.push(`  )`);
  lines.push(`  (paper "A4")`);
  lines.push(`  (title_block`);
  lines.push(`    (title "${esc(board.title)}")`);
  lines.push(`    (rev "${esc(board.revision)}")`);
  lines.push(`    (company "TraceBurn OpenUI Hardware Compiler")`);
  lines.push(`  )`);
  lines.push(`  (layers`);
  lines.push(`    (0 "F.Cu" signal)`);
  lines.push(`    (31 "B.Cu" signal)`);
  lines.push(`    (36 "B.SilkS" user "B.Silkscreen")`);
  lines.push(`    (37 "F.SilkS" user "F.Silkscreen")`);
  lines.push(`    (38 "B.Mask" user)`);
  lines.push(`    (39 "F.Mask" user)`);
  lines.push(`    (44 "Edge.Cuts" user)`);
  lines.push(`    (46 "B.CrtYd" user "B.Courtyard")`);
  lines.push(`    (47 "F.CrtYd" user "F.Courtyard")`);
  lines.push(`    (49 "F.Fab" user)`);
  lines.push(`  )`);
  lines.push(`  (setup`);
  lines.push(`    (pad_to_mask_clearance 0.05)`);
  lines.push(`    (allow_soldermask_bridges_in_footprints no)`);
  lines.push(`    (pcbplotparams`);
  lines.push(`      (layerselection 0x00010fc_ffffffff)`);
  lines.push(`      (outputformat 1)`);
  lines.push(`      (usegerberattributes yes)`);
  lines.push(`    )`);
  lines.push(`  )`);

  // Nets
  lines.push(`  (net 0 "")`);
  for (const net of board.nets) {
    lines.push(`  (net ${net.code} "${esc(net.name)}")`);
  }

  // Edge.Cuts board outline
  lines.push(`  (gr_rect`);
  lines.push(`    (start 0 0)`);
  lines.push(`    (end ${fmt(board.widthMm)} ${fmt(board.heightMm)})`);
  lines.push(`    (stroke (width 0.15) (type solid))`);
  lines.push(`    (fill none)`);
  lines.push(`    (layer "Edge.Cuts")`);
  lines.push(`    (uuid "${deterministicUuid("edge_cuts")}")`);
  lines.push(`  )`);

  // Board silkscreen title legend
  lines.push(`  (gr_text "${esc(board.title)} ${esc(board.revision)} // OPENUI LANG 1.0"`);
  lines.push(`    (at 44 5.2 0)`);
  lines.push(`    (layer "F.SilkS")`);
  lines.push(`    (uuid "${deterministicUuid("silk_title")}")`);
  lines.push(`    (effects (font (size 1.4 1.4) (thickness 0.22)))`);
  lines.push(`  )`);

  // Silkscreen zone courtyards (from OpenUI Card components)
  for (const zone of board.zones) {
    lines.push(`  (gr_rect`);
    lines.push(`    (start ${fmt(zone.x)} ${fmt(zone.y)})`);
    lines.push(`    (end ${fmt(zone.x + zone.width)} ${fmt(zone.y + zone.height)})`);
    lines.push(`    (stroke (width 0.15) (type dash))`);
    lines.push(`    (fill none)`);
    lines.push(`    (layer "F.SilkS")`);
    lines.push(`    (uuid "${deterministicUuid(`zone_${zone.id}`)}")`);
    lines.push(`  )`);
    lines.push(`  (gr_text "${esc(zone.title)}"`);
    lines.push(`    (at ${fmt(zone.x + 3)} ${fmt(zone.y + 2.4)} 0)`);
    lines.push(`    (layer "F.SilkS")`);
    lines.push(`    (uuid "${deterministicUuid(`zone_txt_${zone.id}`)}")`);
    lines.push(`    (effects (font (size 1.1 1.1) (thickness 0.18)) (justify left))`);
    lines.push(`  )`);
  }

  // Footprints
  for (const comp of board.components) {
    const hw = comp.width / 2;
    const hh = comp.height / 2;
    lines.push(`  (footprint "TraceBurn:${esc(comp.footprintName)}"`);
    lines.push(`    (layer "F.Cu")`);
    lines.push(`    (uuid "${deterministicUuid(`fp_${comp.refDes}`)}")`);
    lines.push(`    (at ${fmt(comp.x)} ${fmt(comp.y)}${comp.rotation ? ` ${comp.rotation}` : ""})`);
    lines.push(`    (property "Reference" "${esc(comp.refDes)}"`);
    lines.push(`      (at 0 ${fmt(-hh - 1.4)} 0)`);
    lines.push(`      (layer "F.SilkS")`);
    lines.push(`      (uuid "${deterministicUuid(`ref_${comp.refDes}`)}")`);
    lines.push(`      (effects (font (size 1 1) (thickness 0.15)))`);
    lines.push(`    )`);
    lines.push(`    (property "Value" "${esc(comp.valueLabel)}"`);
    lines.push(`      (at 0 ${fmt(hh + 1.4)} 0)`);
    lines.push(`      (layer "F.Fab")`);
    lines.push(`      (uuid "${deterministicUuid(`val_${comp.refDes}`)}")`);
    lines.push(`      (effects (font (size 0.9 0.9) (thickness 0.15)))`);
    lines.push(`    )`);
    lines.push(`    (property "LCSC" "${esc(comp.lcscPart)}"`);
    lines.push(`      (at 0 0 0)`);
    lines.push(`      (layer "F.Fab")`);
    lines.push(`      (hide yes)`);
    lines.push(`      (uuid "${deterministicUuid(`lcsc_${comp.refDes}`)}")`);
    lines.push(`      (effects (font (size 0.8 0.8) (thickness 0.12)))`);
    lines.push(`    )`);
    lines.push(`    (fp_rect`);
    lines.push(`      (start ${fmt(-hw)} ${fmt(-hh)})`);
    lines.push(`      (end ${fmt(hw)} ${fmt(hh)})`);
    lines.push(`      (stroke (width 0.12) (type solid))`);
    lines.push(`      (fill none)`);
    lines.push(`      (layer "F.CrtYd")`);
    lines.push(`      (uuid "${deterministicUuid(`crtyd_${comp.refDes}`)}")`);
    lines.push(`    )`);

    for (const pad of comp.pads) {
      const padNetName = pad.netName ?? comp.netName;
      const padNetCode = netCodeByName.get(padNetName) ?? 0;
      const padType = pad.kind === "thru_hole" ? "thru_hole" : "smd";
      const padLayers =
        pad.kind === "thru_hole"
          ? `"*.Cu" "*.Mask"`
          : `"F.Cu" "F.Paste" "F.Mask"`;
      const drillExpr = pad.drill ? ` (drill ${fmt(pad.drill)})` : "";
      const netExpr =
        padNetCode > 0 ? ` (net ${padNetCode} "${esc(padNetName)}")` : "";
      lines.push(
        `    (pad "${esc(pad.id)}" ${padType} ${pad.shape} (at ${fmt(pad.dx)} ${fmt(pad.dy)}) (size ${fmt(pad.width)} ${fmt(pad.height)})${drillExpr} (layers ${padLayers})${netExpr} (uuid "${deterministicUuid(`pad_${comp.refDes}_${pad.id}`)}"))`
      );
    }

    lines.push(`  )`);
  }

  // Routed Copper Segments (F.Cu and B.Cu)
  for (const tr of board.traces) {
    for (let i = 1; i < tr.points.length; i++) {
      const a = tr.points[i - 1];
      const b = tr.points[i];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01) continue;
      lines.push(
        `  (segment (start ${fmt(a.x)} ${fmt(a.y)}) (end ${fmt(b.x)} ${fmt(b.y)}) (width ${fmt(tr.widthMm)}) (layer "${tr.layer}") (net ${tr.netCode}) (uuid "${deterministicUuid(`seg_${tr.id}_${i}`)}"))`
      );
    }
  }

  // Plated Through-Hole Vias
  for (const via of board.vias) {
    lines.push(
      `  (via (at ${fmt(via.x)} ${fmt(via.y)}) (size ${fmt(via.diameterMm)}) (drill ${fmt(via.drillMm)}) (layers "F.Cu" "B.Cu") (net ${via.netCode}) (uuid "${deterministicUuid(`via_${via.id}`)}"))`
    );
  }

  lines.push(`)`);
  return lines.join("\n") + "\n";
}
