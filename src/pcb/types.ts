export type SoldermaskFinish = "emerald" | "obsidian" | "cobalt" | "crimson";

export type CopperLayer = "F.Cu" | "B.Cu";

export interface LayerVisibility {
  fCu: boolean;
  bCu: boolean;
  fSilkS: boolean;
  fMask: boolean;
  edgeCuts: boolean;
  drill: boolean;
  xray: boolean;
}

export const DEFAULT_LAYERS: LayerVisibility = {
  fCu: true,
  bCu: true,
  fSilkS: true,
  fMask: true,
  edgeCuts: true,
  drill: true,
  xray: false,
};

export interface PadDef {
  id: string;
  /** Offset in mm relative to component center (x, y) */
  dx: number;
  dy: number;
  width: number;
  height: number;
  shape: "rect" | "roundrect" | "circle";
  kind: "smd" | "thru_hole";
  drill?: number;
  netName?: string;
  layer: "F.Cu" | "B.Cu" | "*.Cu";
}

export type ComponentKind =
  | "mcu"
  | "usbc"
  | "ldo"
  | "crystal"
  | "flash"
  | "cap"
  | "resistor"
  | "oled"
  | "led_bar"
  | "lcd"
  | "button"
  | "pot"
  | "dip"
  | "led_status"
  | "slide_switch"
  | "mounting_hole"
  | "fiducial";

export interface PlacedComponent {
  id: string;
  refDes: string;
  kind: ComponentKind;
  footprintName: string;
  lcscPart: string;
  valueLabel: string;
  description: string;
  /** Center position in mm on the board */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  pads: PadDef[];
  /** OpenUI metadata for hardware-to-code traceability */
  statementId?: string;
  openuiType?: string;
  sourceLine?: string;
  sourceLineNumber?: number;
  netName: string;
  voltage: number;
  /** Live evaluated props from OpenUI Lang 1.0 */
  data: Record<string, unknown>;
}

export interface BoardZone {
  id: string;
  title: string;
  zoneTag: string;
  x: number;
  y: number;
  width: number;
  height: number;
  statementId?: string;
}

export interface TracePoint {
  x: number;
  y: number;
}

export interface TraceSegment {
  id: string;
  netName: string;
  netCode: number;
  layer: CopperLayer;
  widthMm: number;
  points: TracePoint[];
  sourceComponentId: string;
  targetComponentId: string;
  voltage: number;
}

export interface ViaDef {
  id: string;
  x: number;
  y: number;
  diameterMm: number;
  drillMm: number;
  netName: string;
  netCode: number;
}

export interface DrillHole {
  id: string;
  x: number;
  y: number;
  drillMm: number;
  plated: boolean;
  refDes: string;
}

export interface SignalPulse {
  id: string;
  traceId: string;
  /** 0..1 progress along trace path */
  progress: number;
  /** +1 forward (source->target), -1 reverse (target->source) */
  direction: 1 | -1;
  color: string;
  startedAt: number;
  durationMs: number;
}

export interface BoardModel {
  title: string;
  revision: string;
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  zones: BoardZone[];
  components: PlacedComponent[];
  traces: TraceSegment[];
  vias: ViaDef[];
  drills: DrillHole[];
  nets: Array<{ code: number; name: string; voltage: number }>;
  statementToRefDes: Record<string, string>;
}

export interface DRCCheckItem {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface DRCReport {
  widthMm: number;
  heightMm: number;
  areaCm2: number;
  componentCount: number;
  smdPadCount: number;
  thruHoleCount: number;
  traceCount: number;
  totalTraceLengthMm: number;
  viaCount: number;
  netCount: number;
  minClearanceMm: number;
  fabPriceUsd: number;
  smtAssemblyUsd: number;
  totalFiveBoardsUsd: number;
  checks: DRCCheckItem[];
  allPassed: boolean;
}

export interface SoldermaskPalette {
  id: SoldermaskFinish;
  label: string;
  shortLabel: string;
  maskBase: string;
  maskHighlight: string;
  maskShadow: string;
  pourTint: string;
  traceTop: string;
  traceBottom: string;
  edgeColor: string;
  silkColor: string;
  padGold: string;
  padGoldHighlight: string;
}

export const SOLDERMASK_PALETTES: Record<SoldermaskFinish, SoldermaskPalette> = {
  emerald: {
    id: "emerald",
    label: "Classic FR-4 Emerald",
    shortLabel: "Emerald",
    maskBase: "#0D4D2E",
    maskHighlight: "#14663E",
    maskShadow: "#08331E",
    pourTint: "rgba(38, 138, 86, 0.24)",
    traceTop: "#299C60",
    traceBottom: "#176B45",
    edgeColor: "#48B57C",
    silkColor: "#F4F4F0",
    padGold: "#E5B95C",
    padGoldHighlight: "#F7DC94",
  },
  obsidian: {
    id: "obsidian",
    label: "Matte Obsidian ENIG Gold",
    shortLabel: "Obsidian",
    maskBase: "#13161B",
    maskHighlight: "#1D222B",
    maskShadow: "#090B0E",
    pourTint: "rgba(52, 60, 74, 0.30)",
    traceTop: "#444D5E",
    traceBottom: "#29303D",
    edgeColor: "#E5B95C",
    silkColor: "#F5F2E8",
    padGold: "#E8BF63",
    padGoldHighlight: "#FCE3A4",
  },
  cobalt: {
    id: "cobalt",
    label: "Royal Cobalt",
    shortLabel: "Cobalt",
    maskBase: "#0E2F6B",
    maskHighlight: "#17428F",
    maskShadow: "#081C42",
    pourTint: "rgba(42, 102, 204, 0.24)",
    traceTop: "#3375E0",
    traceBottom: "#1D4A99",
    edgeColor: "#6CA0F5",
    silkColor: "#F4F6FA",
    padGold: "#E5B95C",
    padGoldHighlight: "#F7DC94",
  },
  crimson: {
    id: "crimson",
    label: "Crimson Proto",
    shortLabel: "Crimson",
    maskBase: "#6E141E",
    maskHighlight: "#8E1D2A",
    maskShadow: "#470B12",
    pourTint: "rgba(186, 48, 62, 0.24)",
    traceTop: "#C43546",
    traceBottom: "#821F2B",
    edgeColor: "#E86A78",
    silkColor: "#FAF4F4",
    padGold: "#E5B95C",
    padGoldHighlight: "#F7DC94",
  },
};
