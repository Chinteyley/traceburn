# TraceBurn

**AI answers with a real, electrically simulated, JLCPCB-manufacturable Printed Circuit Board.**

Built for the OpenUI **Burn The Chat** Buildathon (Wildcard Track).

**Live demo:** https://traceburn-openui.vercel.app Instead of rendering chat bubbles or web cards, TraceBurn streams real **OpenUI Lang 1.0** via `@openuidev/lang-core`, evaluates reactive `$state` and `@Set`/`@Reset` actions live, auto-places non-overlapping SMD/THT footprints around an **RP2040 QFN-56** microcontroller, auto-routes 2-layer copper traces (`F.Cu` / `B.Cu`) with plated through-hole vias, simulates clickable hardware with glowing trace pulses & Web Audio switch clicks, and exports a genuine **KiCad 8 `.kicad_pcb` + RS-274X Gerber + Excellon Drill + JLCPCB BOM/CPL `.zip`** manufacturing bundle.

---

## Screenshots

| Classic FR-4 Emerald (Mission Control) | Matte Obsidian ENIG Gold (Tokyo Weekend) |
| --- | --- |
| ![Mission Control Emerald PCB](docs/screenshots/01-pcb-emerald.png) | ![Tokyo Weekend Obsidian Gold PCB](docs/screenshots/02-pcb-obsidian-tokyo.png) |

| X-Ray Copper Inspection Mode | Live KiCad 8 & RS-274X Gerber Export Inspector |
| --- | --- |
| ![X-Ray Copper Mode](docs/screenshots/03-xray-copper.png) | ![KiCad 8 and Gerber Export Inspector](docs/screenshots/04-gerber-export.png) |

---

## OpenUI Lang 1.0 → Physical Hardware Mapping

Every component in our `@openuidev/lang-core` library compiles deterministically into a physical millimeter footprint with real ENIG pads, silkscreen legend, LCSC part number, and routed RP2040 copper nets:

| OpenUI Lang 1.0 Component | Physical Hardware Footprint | RefDes | LCSC Part # | Interactive Behavior |
| --- | --- | --- | --- | --- |
| `Stack` / `Card` | FR-4 Copper Pour Islands, Silkscreen Courtyards, 4× M3 NPTH Mounting Holes, 3× Optical Fiducials | `H1..H4`, `FID1..FID3` | `NPTH-M3` | Board outline (`Edge.Cuts`) & zone framing |
| `TextContent` / `Stat` / `Metric` | **SSD1306 0.96" 128×64 Pixel OLED Display Module** (4-pin I²C header) | `OLED1..N` | `C5248080` | Renders live glowing pixel telemetry as tokens stream & `$state` mutates |
| `BarChart` / `Progress` | **10-Segment SMD LED Bar-Graph Array** + 10× `0603` 330Ω current-limiting resistors | `BAR1..N`, `R1..R10` | `C72043` / `C22975` | Real-time LED brightness reflects evaluated OpenUI arrays/percentages |
| `Button` | **Omron B3F Tactile SMD Push-Button Switch** (4 gull-wing ENIG pads) | `SW1..N` | `C318884` | Clickable! Synthesizes mechanical dome click, fires glowing voltage pulse along routed copper traces, executes `@Set` / `@Reset` / `@ToAssistant` / `@OpenUrl` |
| `Slider` / `Input` | **Bourns PTV09A 10kΩ Rotary Potentiometer** | `RV1..N` | `C209775` | Drag on canvas to rotate wiper angle & live-mutate reactive `$variable` |
| `Select` | **4-Position Piano DIP Switch Bank** | `SW_DIP1..N` | `C2936178` | Click individual physical white rockers to flip reactive enum `$state` |
| `Tabs` | **3-Position Physical Slide-Selector Switch** | `S1..N` | `C431540` | Click detents to switch active board sub-circuits |
| `Tag` / `Callout` | **0805 SMD Status Indicator LED** | `D1..N` | `C2297` | Dynamic emerald/amber/red/cyan radial light bloom |
| `Table` / `List` | **HD44780 20×4 Character Backlit LCD Module** (16-pin gold header) | `LCD1..N` | `C5106557` | Displays live evaluated OpenUI tabular rows & `@Count` / `@Sum` formulas |
| *Core Compute Spine* | **RP2040 QFN-56 MCU**, USB-C 16-Pin Receptacle, AMS1117-3.3 LDO, 12MHz Crystal, W25Q128 QSPI Flash | `U1`, `J1`, `U2`, `Y1`, `U3` | `C2040`, `C165948`, `C6186`, `C9002`, `C97521` | Drives all routed I²C, ADC, and GPIO copper nets |

---

## Architecture

```text
Prompt / Preset / BYOK LLM Stream
        │
        ▼
@openuidev/lang-core (v1.3.0)
  ├── createStreamingParser() / createParser()
  ├── createStore() + evaluate() + evaluateRoot()
  └── generateSystemPrompt()
        │
        ▼  Evaluated ElementNode AST + Reactive $state
PCB Compiler (src/pcb/)
  ├── layout.ts       Deterministic non-overlapping mm placer & RefDes allocator
  ├── router.ts       2-layer Manhattan / 45° chamfered copper trace auto-router (F.Cu + B.Cu + Vias)
  ├── drc.ts          Geometric Design Rule Check (clearance, courtyard, Edge.Cuts, drills, JLCPCB quote)
  └── audio.ts        Zero-dep Web Audio synthesizer (Omron B3F click, pot detent tick, boot chirp)
        │
        ├──► High-DPR HTML5 Canvas EDA Renderer (src/components/PcbCanvas.tsx)
        │      • 4 Soldermask finishes (Emerald, Obsidian ENIG Gold, Cobalt, Crimson)
        │      • Toggleable Gerber layers + X-Ray Bare Copper mode
        │      • 60fps voltage pulses racing along routed traces + Hover Net Probe HUD
        │
        └──► Real Manufacturing Exporters (src/pcb/exporters/)
               ├── kicad.ts      Balanced KiCad 8 `.kicad_pcb` S-expressions
               ├── gerber.ts     RS-274X Gerbers (F_Cu, B_Cu, F_SilkS, F_Mask, Edge_Cuts) + Excellon `.drl`
               ├── bom.ts        JLCPCB SMT BOM CSV + Pick-and-Place CPL CSV with real LCSC parts
               └── zipBundle.ts  Fab-ready `.zip` archive via JSZip
```

---

## Quick Start

```bash
bun install
bun run dev
```

### Build & Verify

```bash
bunx tsc --noEmit
bun run build
bun test
```

### Live BYOK LLM Streaming (Optional)

TraceBurn works out of the box with zero API keys (4 interactive showcase presets + local OpenUI Lang 1.0 board synthesizer for custom prompts). To stream live boards from your own LLM, click the **Settings** gear icon in the top bar and configure any OpenAI-compatible (OpenAI, OpenUI Gateway, Nebius) or Anthropic API key; Vite's built-in `/api/llm-stream` proxy handles CORS-free SSE streaming using the live `generateSystemPrompt()` output from `@openuidev/lang-core`.

---

## Manufacturing Export Verification

Every exported `.zip` bundle contains files ready for KiCad 8 and JLCPCB upload:
- **`*.kicad_pcb`**: Balanced KiCad 8 (`version 20240108`) S-expressions with `(layers)`, `(net)`, `(footprint)` pads & courtyards, `(segment)` F.Cu/B.Cu copper tracks, `(via)` plated vias, and `(gr_rect ... (layer "Edge.Cuts"))`.
- **`gerbers/F_Cu.gtl`, `B_Cu.gbl`, `F_SilkS.gto`, `F_Mask.gts`, `Edge_Cuts.gm1`**: Spec-compliant RS-274X Gerbers with `%FSLAX46Y46*%`, `%MOMM*%`, `%ADD` aperture tables, `D01`/`D02`/`D03` commands, and `M02*` EOF.
- **`gerbers/Drill.drl`**: Metric Excellon NC drill file (`M48`, `METRIC`, tool table `T1C...`, `M30`).
- **`*_BOM_JLCPCB.csv` & `*_CPL_JLCPCB.csv`**: Ready for JLCPCB SMT assembly with real LCSC part numbers.
