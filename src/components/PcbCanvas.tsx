import React, { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  SOLDERMASK_PALETTES,
  type BoardModel,
  type LayerVisibility,
  type PlacedComponent,
  type SignalPulse,
  type SoldermaskFinish,
  type TraceSegment,
} from "../pcb/types";

interface PcbCanvasProps {
  board: BoardModel;
  finish: SoldermaskFinish;
  layers: LayerVisibility;
  pulses: SignalPulse[];
  isStreaming: boolean;
  hoveredStatementId: string | null;
  onHoverComponent?: (comp: PlacedComponent | null) => void;
  onButtonClick: (comp: PlacedComponent) => void;
  onPotChange: (comp: PlacedComponent, newValue: number) => void;
  onDipSelect: (comp: PlacedComponent, option: string) => void;
  onSlideSelect: (comp: PlacedComponent, option: string) => void;
}

interface HoverProbe {
  screenX: number;
  screenY: number;
  component?: PlacedComponent;
  trace?: TraceSegment;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function accentHex(accent?: string): string {
  switch (accent) {
    case "amber":
      return "#FFB830";
    case "emerald":
      return "#38F59C";
    case "red":
      return "#FF4D5E";
    case "cyan":
    default:
      return "#3CEEFF";
  }
}

function pointOnPolyline(
  points: Array<{ x: number; y: number }>,
  t: number
): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const lens: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const l = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lens.push(l);
    total += l;
  }
  if (total < 0.001) return points[0];
  let dist = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lens.length; i++) {
    if (dist <= lens[i] || i === lens.length - 1) {
      const ratio = lens[i] > 0 ? dist / lens[i] : 0;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      };
    }
    dist -= lens[i];
  }
  return points[points.length - 1];
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const PcbCanvas: React.FC<PcbCanvasProps> = ({
  board,
  finish,
  layers,
  pulses,
  isStreaming,
  hoveredStatementId,
  onHoverComponent,
  onButtonClick,
  onPotChange,
  onDipSelect,
  onSlideSelect,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const weavePatternRef = useRef<CanvasPattern | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [probe, setProbe] = useState<HoverProbe | null>(null);
  const [pressedId, setPressedId] = useState<string | null>(null);

  // Refs for smooth 60fps animation & drag state without re-binding listeners
  const stateRef = useRef({
    board,
    finish,
    layers,
    pulses,
    isStreaming,
    hoveredStatementId,
    zoom,
    pan,
    pressedId,
    hoveredCompId: null as string | null,
  });
  stateRef.current = {
    board,
    finish,
    layers,
    pulses,
    isStreaming,
    hoveredStatementId,
    zoom,
    pan,
    pressedId,
    hoveredCompId: probe?.component?.id ?? null,
  };

  const dragRef = useRef<{
    mode: "none" | "pan" | "pot";
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    potComp?: PlacedComponent;
    potStartVal?: number;
  }>({
    mode: "none",
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  // Compute mm -> canvas CSS pixel transform
  const getTransform = useCallback(
    (cssW: number, cssH: number) => {
      const padding = 42;
      const baseScale = Math.min(
        (cssW - padding * 2) / board.widthMm,
        (cssH - padding * 2) / board.heightMm
      );
      const scale = Math.max(1.5, baseScale) * stateRef.current.zoom;
      const offsetX =
        (cssW - board.widthMm * scale) / 2 + stateRef.current.pan.x;
      const offsetY =
        (cssH - board.heightMm * scale) / 2 + stateRef.current.pan.y;
      return { scale, offsetX, offsetY };
    },
    [board.widthMm, board.heightMm]
  );

  const screenToBoardMm = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { mx: -100, my: -100, sx: 0, sy: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { scale, offsetX, offsetY } = getTransform(rect.width, rect.height);
      return {
        mx: (sx - offsetX) / scale,
        my: (sy - offsetY) / scale,
        sx,
        sy,
      };
    },
    [getTransform]
  );

  const hitTestComponent = useCallback(
    (mx: number, my: number): PlacedComponent | undefined => {
      // Check interactive and major components first (reverse order so top items win)
      for (let i = board.components.length - 1; i >= 0; i--) {
        const c = board.components[i];
        const padMargin = c.kind === "button" || c.kind === "pot" || c.kind === "dip" || c.kind === "slide_switch" ? 1.4 : 0.6;
        if (
          mx >= c.x - c.width / 2 - padMargin &&
          mx <= c.x + c.width / 2 + padMargin &&
          my >= c.y - c.height / 2 - padMargin &&
          my <= c.y + c.height / 2 + padMargin
        ) {
          return c;
        }
      }
      return undefined;
    },
    [board.components]
  );

  const hitTestTrace = useCallback(
    (mx: number, my: number): TraceSegment | undefined => {
      let best: TraceSegment | undefined;
      let bestDist = 1.4;
      for (const tr of board.traces) {
        for (let i = 1; i < tr.points.length; i++) {
          const d = distToSegment(
            mx,
            my,
            tr.points[i - 1].x,
            tr.points[i - 1].y,
            tr.points[i].x,
            tr.points[i].y
          );
          if (d < bestDist) {
            bestDist = d;
            best = tr;
          }
        }
      }
      return best;
    },
    [board.traces]
  );

  // Create subtle FR-4 fiberglass crosshatch pattern once
  const ensureWeavePattern = (ctx: CanvasRenderingContext2D) => {
    if (weavePatternRef.current) return weavePatternRef.current;
    const off = document.createElement("canvas");
    off.width = 12;
    off.height = 12;
    const octx = off.getContext("2d");
    if (octx) {
      octx.strokeStyle = "rgba(255,255,255,0.032)";
      octx.lineWidth = 1;
      octx.beginPath();
      octx.moveTo(0, 6);
      octx.lineTo(12, 6);
      octx.moveTo(6, 0);
      octx.lineTo(6, 12);
      octx.stroke();
      octx.fillStyle = "rgba(0,0,0,0.035)";
      octx.fillRect(0, 0, 6, 6);
      octx.fillRect(6, 6, 6, 6);
      weavePatternRef.current = ctx.createPattern(off, "repeat");
    }
    return weavePatternRef.current;
  };

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    let rafId = 0;

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = container.clientWidth;
      const cssH = container.clientHeight;
      if (cssW === 0 || cssH === 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const s = stateRef.current;
      const pal = SOLDERMASK_PALETTES[s.finish];
      const { scale, offsetX, offsetY } = getTransform(cssW, cssH);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // Move into physical millimeter board coordinate space
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      const W = s.board.widthMm;
      const H = s.board.heightMm;
      const R = s.board.cornerRadiusMm;

      // 1. Board outer ambient drop shadow
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
      ctx.shadowBlur = 32;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 16;
      roundRectPath(ctx, 0, 0, W, H, R);
      ctx.fillStyle = s.layers.xray ? "#0C1118" : pal.maskBase;
      ctx.fill();
      ctx.restore();

      // Clip inside PCB outline for FR-4 texture, copper pours, and traces
      ctx.save();
      roundRectPath(ctx, 0, 0, W, H, R);
      ctx.clip();

      // 2. FR-4 Substrate & Soldermask Base
      if (s.layers.xray) {
        const xGrad = ctx.createLinearGradient(0, 0, W, H);
        xGrad.addColorStop(0, "#0A1019");
        xGrad.addColorStop(0.5, "#0D1520");
        xGrad.addColorStop(1, "#070C12");
        ctx.fillStyle = xGrad;
        ctx.fillRect(0, 0, W, H);
      } else if (s.layers.fMask) {
        const mGrad = ctx.createLinearGradient(0, 0, W, H);
        mGrad.addColorStop(0, pal.maskHighlight);
        mGrad.addColorStop(0.55, pal.maskBase);
        mGrad.addColorStop(1, pal.maskShadow);
        ctx.fillStyle = mGrad;
        ctx.fillRect(0, 0, W, H);

        // Subtle FR-4 weave
        const pat = ensureWeavePattern(ctx);
        if (pat) {
          ctx.save();
          ctx.scale(1 / scale, 1 / scale);
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, W * scale, H * scale);
          ctx.restore();
        }
      } else {
        // Bare FR-4 fiberglass core when soldermask layer is toggled off
        ctx.fillStyle = "#5B5436";
        ctx.fillRect(0, 0, W, H);
      }

      // 3. Copper Pour Islands for OpenUI Card zones
      if (s.layers.fCu) {
        for (const z of s.board.zones) {
          roundRectPath(ctx, z.x + 0.6, z.y + 0.6, z.width - 1.2, z.height - 1.2, 1.8);
          ctx.fillStyle = s.layers.xray
            ? "rgba(217, 130, 75, 0.08)"
            : s.layers.fMask
              ? pal.pourTint
              : "rgba(205, 132, 74, 0.25)";
          ctx.fill();
        }
      }

      // 4. Bottom Copper Traces (B.Cu)
      if (s.layers.bCu) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const tr of s.board.traces) {
          if (tr.layer !== "B.Cu" || tr.points.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo(tr.points[0].x, tr.points[0].y);
          for (let i = 1; i < tr.points.length; i++) {
            ctx.lineTo(tr.points[i].x, tr.points[i].y);
          }
          ctx.strokeStyle = s.layers.xray
            ? "rgba(56, 189, 248, 0.78)"
            : s.layers.fMask
              ? pal.traceBottom
              : "rgba(96, 165, 250, 0.65)";
          ctx.lineWidth = Math.max(tr.widthMm, 0.28);
          ctx.stroke();
        }
      }

      // 5. Top Copper Traces (F.Cu)
      if (s.layers.fCu) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const tr of s.board.traces) {
          if (tr.layer !== "F.Cu" || tr.points.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo(tr.points[0].x, tr.points[0].y);
          for (let i = 1; i < tr.points.length; i++) {
            ctx.lineTo(tr.points[i].x, tr.points[i].y);
          }
          ctx.strokeStyle = s.layers.xray
            ? "#E89152"
            : s.layers.fMask
              ? pal.traceTop
              : "#D9824B";
          ctx.lineWidth = Math.max(tr.widthMm, 0.3);
          ctx.stroke();

          // Subtle specular ridge on top copper
          if (!s.layers.xray && s.layers.fMask) {
            ctx.strokeStyle = "rgba(255,255,255,0.12)";
            ctx.lineWidth = Math.max(tr.widthMm * 0.35, 0.1);
            ctx.stroke();
          }
        }
      }

      // 6. Plated Through-Hole Vias
      if (s.layers.fCu || s.layers.bCu || s.layers.drill) {
        for (const via of s.board.vias) {
          ctx.beginPath();
          ctx.arc(via.x, via.y, via.diameterMm / 2, 0, Math.PI * 2);
          ctx.fillStyle = s.layers.xray ? "#F2A86B" : pal.padGold;
          ctx.fill();

          if (s.layers.drill) {
            ctx.beginPath();
            ctx.arc(via.x, via.y, via.drillMm / 2, 0, Math.PI * 2);
            ctx.fillStyle = "#090B0E";
            ctx.fill();
          }
        }
      }

      // 7. Live Animated Voltage Signal Pulses along Copper Traces!
      const traceById = new Map(s.board.traces.map((t) => [t.id, t]));
      for (const pulse of s.pulses) {
        const elapsed = now - pulse.startedAt;
        if (elapsed < 0 || elapsed > pulse.durationMs) continue;
        const tr = traceById.get(pulse.traceId);
        if (!tr || tr.points.length < 2) continue;
        const rawT = elapsed / pulse.durationMs;
        const t = pulse.direction === 1 ? rawT : 1 - rawT;
        const pos = pointOnPolyline(tr.points, t);

        // Glowing trace energy aura
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tr.points[0].x, tr.points[0].y);
        for (let i = 1; i < tr.points.length; i++) {
          ctx.lineTo(tr.points[i].x, tr.points[i].y);
        }
        ctx.strokeStyle = pulse.color;
        ctx.globalAlpha = 0.28 * (1 - rawT * 0.5);
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // Moving luminous electron packet
        const g = ctx.createRadialGradient(pos.x, pos.y, 0.1, pos.x, pos.y, 2.6);
        g.addColorStop(0, "#FFFFFF");
        g.addColorStop(0.3, pulse.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 8. Silkscreen Layer (Zone Courtyards + Board Title + Fab Metadata)
      if (s.layers.fSilkS) {
        ctx.save();
        ctx.strokeStyle = s.layers.xray ? "rgba(244,244,240,0.35)" : pal.silkColor;
        ctx.fillStyle = s.layers.xray ? "rgba(244,244,240,0.45)" : pal.silkColor;

        // Board header silkscreen
        ctx.font = `700 2.6px "JetBrains Mono", monospace`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(`${s.board.title}  ${s.board.revision}`, 42.5, 5.2);

        ctx.font = `500 1.65px "JetBrains Mono", monospace`;
        ctx.globalAlpha = 0.72;
        ctx.fillText(
          `TRACEBURN OPENUI LANG 1.0  ·  FR-4 1.6MM ENIG  ·  ${W}x${H}MM`,
          42.5,
          7.7
        );
        ctx.globalAlpha = 1;

        // Compute spine courtyard
        ctx.setLineDash([1.2, 0.8]);
        ctx.lineWidth = 0.2;
        ctx.globalAlpha = 0.48;
        roundRectPath(ctx, 11.0, 13.0, 26.5, 85.0, 1.5);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.85;
        ctx.font = `600 1.6px "JetBrains Mono", monospace`;
        ctx.fillText("RP2040 CORE", 12.2, 15.2);

        // OpenUI Card zones
        for (const z of s.board.zones) {
          ctx.save();
          ctx.lineWidth = 0.24;
          ctx.globalAlpha = 0.65;
          ctx.setLineDash([1.6, 1.0]);
          roundRectPath(ctx, z.x, z.y, z.width, z.height, 1.8);
          ctx.stroke();
          ctx.setLineDash([]);

          // Zone label pill on silkscreen
          ctx.globalAlpha = 0.92;
          ctx.font = `700 1.85px "JetBrains Mono", monospace`;
          ctx.fillText(`${z.zoneTag} // ${z.title.toUpperCase()}`, z.x + 2.2, z.y + 2.6);
          ctx.restore();
        }
        ctx.restore();
      }

      // 9. Render Every Physical Component Footprint
      for (const comp of s.board.components) {
        const isHovered =
          s.hoveredCompId === comp.id ||
          (s.hoveredStatementId !== null && comp.statementId === s.hoveredStatementId);
        const isPressed = s.pressedId === comp.id;

        drawComponent(ctx, comp, pal, s.layers, {
          isHovered,
          isPressed,
          now,
        });
      }

      // Streaming scanning laser effect while OpenUI Lang 1.0 streams in
      if (s.isStreaming) {
        const scanX = ((now * 0.14) % (W + 20)) - 10;
        const lg = ctx.createLinearGradient(scanX - 8, 0, scanX + 8, 0);
        lg.addColorStop(0, "rgba(60, 238, 255, 0)");
        lg.addColorStop(0.5, "rgba(60, 238, 255, 0.22)");
        lg.addColorStop(1, "rgba(60, 238, 255, 0)");
        ctx.fillStyle = lg;
        ctx.fillRect(scanX - 8, 0, 16, H);
      }

      ctx.restore(); // end PCB outline clip

      // 10. Edge.Cuts Board Outline Bevel
      if (s.layers.edgeCuts) {
        roundRectPath(ctx, 0, 0, W, H, R);
        ctx.strokeStyle = s.layers.xray ? "#E5B95C" : pal.edgeColor;
        ctx.lineWidth = 0.42;
        ctx.stroke();

        // Subtle top-left bevel catch-light
        roundRectPath(ctx, 0.35, 0.35, W - 0.7, H - 0.7, R - 0.2);
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 0.2;
        ctx.stroke();
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [getTransform]);

  // Mouse Interactions: Click tactile switches / DIP rockers / slide selectors, drag rotary pots, pan canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { mx, my } = screenToBoardMm(e.clientX, e.clientY);
    const hit = hitTestComponent(mx, my);

    if (hit?.kind === "button") {
      setPressedId(hit.id);
      onButtonClick(hit);
      window.setTimeout(() => setPressedId((cur) => (cur === hit.id ? null : cur)), 135);
      return;
    }

    if (hit?.kind === "pot") {
      const currentVal = Number(hit.data.value ?? 50);
      dragRef.current = {
        mode: "pot",
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        potComp: hit,
        potStartVal: currentVal,
      };
      (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
      return;
    }

    if (hit?.kind === "dip") {
      const options = Array.isArray(hit.data.options)
        ? (hit.data.options as string[])
        : [];
      if (options.length > 0) {
        // Map click X position inside DIP body to rocker index 0..3
        const relX = mx - (hit.x - 5.1);
        const idx = Math.max(0, Math.min(options.length - 1, Math.floor(relX / 2.54)));
        onDipSelect(hit, options[idx]);
      }
      return;
    }

    if (hit?.kind === "slide_switch") {
      const options = Array.isArray(hit.data.options)
        ? (hit.data.options as string[])
        : [];
      if (options.length > 0) {
        const rel = (mx - (hit.x - hit.width / 2)) / hit.width;
        const idx = Math.max(0, Math.min(options.length - 1, Math.floor(rel * options.length)));
        onSlideSelect(hit, options[idx]);
      }
      return;
    }

    // Otherwise start panning the PCB workbench
    dragRef.current = {
      mode: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;

    if (drag.mode === "pot" && drag.potComp) {
      const min = Number(drag.potComp.data.min ?? 0);
      const max = Number(drag.potComp.data.max ?? 100);
      const deltaPx = (e.clientX - drag.startClientX) - (e.clientY - drag.startClientY);
      const span = max - min;
      const next = Math.round(
        Math.max(min, Math.min(max, (drag.potStartVal ?? min) + (deltaPx / 120) * span))
      );
      if (next !== Number(drag.potComp.data.value)) {
        onPotChange(drag.potComp, next);
      }
      return;
    }

    if (drag.mode === "pan") {
      setPan({
        x: drag.startPanX + (e.clientX - drag.startClientX),
        y: drag.startPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    const { mx, my, sx, sy } = screenToBoardMm(e.clientX, e.clientY);
    const comp = hitTestComponent(mx, my);
    if (comp) {
      setProbe({ screenX: sx, screenY: sy, component: comp });
      onHoverComponent?.(comp);
      return;
    }
    const trace = hitTestTrace(mx, my);
    if (trace) {
      setProbe({ screenX: sx, screenY: sy, trace });
      onHoverComponent?.(null);
      return;
    }
    if (probe !== null) {
      setProbe(null);
      onHoverComponent?.(null);
    }
  };

  const handlePointerUp = () => {
    dragRef.current.mode = "none";
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    setZoom((z) => Math.max(0.6, Math.min(2.6, Number((z * factor).toFixed(3)))));
  };

  const isInteractiveHover =
    probe?.component?.kind === "button" ||
    probe?.component?.kind === "pot" ||
    probe?.component?.kind === "dip" ||
    probe?.component?.kind === "slide_switch";

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full w-full overflow-hidden eda-grid-bg select-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="pcb-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.mode = "none";
          setProbe(null);
          onHoverComponent?.(null);
        }}
        onWheel={handleWheel}
        className={`block w-full h-full ${
          dragRef.current.mode === "pan"
            ? "cursor-grabbing"
            : isInteractiveHover
              ? "cursor-pointer"
              : "cursor-crosshair"
        }`}
      />

      {/* Subtle Canvas Pan / Zoom / Reset HUD */}
      <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-lg border border-white/10 bg-[#111318]/90 px-1.5 py-1 backdrop-blur-md shadow-xl">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
          className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-white/10 transition"
          title="Zoom Out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono text-[11px] text-zinc-300 px-1.5 min-w-[44px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.15).toFixed(2))))}
          className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-white/10 transition"
          title="Zoom In"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-white/10 mx-0.5" />
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-white/10 transition"
          title="Reset View"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interactive Hint Pill */}
      <div className="pointer-events-none absolute top-3 left-4 flex items-center gap-2 rounded-md border border-white/10 bg-[#111318]/85 px-2.5 py-1 text-[11px] font-mono text-zinc-300 backdrop-blur-sm">
        <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>
          CLICK TACTILE SWITCHES · DRAG ROTARY POTS · FLIP DIP ROCKERS · HOVER TO PROBE NETS
        </span>
      </div>

      {/* Hardware Probe Tooltip HUD */}
      {probe && (probe.component || probe.trace) && (
        <div
          className="pointer-events-none absolute z-20 max-w-[420px] rounded-lg border border-[#E5B95C]/40 bg-[#0D1016]/95 px-3 py-2 text-[14px] shadow-2xl backdrop-blur-md"
          style={{
            left: Math.min(
              (containerRef.current?.clientWidth ?? 800) - 435,
              Math.max(12, probe.screenX + 16)
            ),
            top: Math.min(
              (containerRef.current?.clientHeight ?? 600) - 175,
              Math.max(12, probe.screenY + 16)
            ),
          }}
        >
          {probe.component ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono font-bold text-[#E5B95C]">
                  {probe.component.refDes}
                </span>
                <span className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {probe.component.voltage.toFixed(2)}V
                </span>
              </div>
              <div className="text-zinc-200 font-medium leading-tight">
                {probe.component.description}
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[13px] text-zinc-400 pt-0.5">
                <span>FP: {probe.component.footprintName.slice(0, 20)}</span>
                <span>LCSC: {probe.component.lcscPart}</span>
                <span className="col-span-2 text-cyan-300">
                  NET: {probe.component.netName}
                </span>
              </div>
              {probe.component.sourceLine && (
                <div className="mt-1 rounded bg-black/60 border border-white/10 px-2 py-1 font-mono text-[13px] text-amber-200 truncate">
                  L{probe.component.sourceLineNumber}: {probe.component.sourceLine}
                </div>
              )}
            </div>
          ) : probe.trace ? (
            <div className="space-y-0.5 font-mono">
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold text-cyan-300">{probe.trace.netName}</span>
                <span className="text-emerald-300">{probe.trace.voltage.toFixed(2)}V</span>
              </div>
              <div className="text-[13px] text-zinc-400">
                Layer: {probe.trace.layer} · Width: {probe.trace.widthMm.toFixed(2)}mm · Net #{probe.trace.netCode}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

// =============================================================================
// Physical Component Footprint Drawing Functions (in exact mm coordinates)
// =============================================================================

function drawPads(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  padGold: string,
  padHighlight: string,
  layers: LayerVisibility
) {
  if (!layers.fCu && !layers.drill) return;
  for (const pad of comp.pads) {
    const px = comp.x + pad.dx;
    const py = comp.y + pad.dy;
    if (layers.fCu) {
      ctx.fillStyle = layers.xray ? "#E89152" : padGold;
      if (pad.shape === "circle") {
        ctx.beginPath();
        ctx.arc(px, py, pad.width / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        roundRectPath(
          ctx,
          px - pad.width / 2,
          py - pad.height / 2,
          pad.width,
          pad.height,
          pad.shape === "roundrect" ? Math.min(pad.width, pad.height) * 0.25 : 0
        );
        ctx.fill();
        ctx.strokeStyle = padHighlight;
        ctx.lineWidth = 0.06;
        ctx.stroke();
      }
    }
    if (pad.drill && layers.drill) {
      ctx.beginPath();
      ctx.arc(px, py, pad.drill / 2, 0, Math.PI * 2);
      ctx.fillStyle = "#080A0D";
      ctx.fill();
    }
  }
}

function drawComponent(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility,
  flags: { isHovered: boolean; isPressed: boolean; now: number }
) {
  ctx.save();

  // Hover highlight halo
  if (flags.isHovered) {
    roundRectPath(
      ctx,
      comp.x - comp.width / 2 - 0.9,
      comp.y - comp.height / 2 - 0.9,
      comp.width + 1.8,
      comp.height + 1.8,
      1.2
    );
    ctx.strokeStyle = "#E5B95C";
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  // Always draw physical copper pads first
  drawPads(ctx, comp, pal.padGold, pal.padGoldHighlight, layers);

  // In X-Ray mode, render component bodies as translucent wireframe ghosts so bare copper shines through
  if (layers.xray && comp.kind !== "mounting_hole" && comp.kind !== "fiducial") {
    ctx.globalAlpha = 0.38;
  }

  switch (comp.kind) {
    case "mounting_hole": {
      // M3 NPTH annular ring + grounding vias
      ctx.beginPath();
      ctx.arc(comp.x, comp.y, 2.9, 0, Math.PI * 2);
      ctx.strokeStyle = pal.padGoldHighlight;
      ctx.lineWidth = 0.2;
      ctx.stroke();
      break;
    }

    case "fiducial": {
      ctx.beginPath();
      ctx.arc(comp.x, comp.y, 1.0, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(229,185,92,0.5)";
      ctx.lineWidth = 0.14;
      ctx.stroke();
      break;
    }

    case "usbc": {
      // Stainless steel USB-C receptacle shell
      const grad = ctx.createLinearGradient(comp.x - 4.5, comp.y - 4.5, comp.x + 4.5, comp.y + 4.5);
      grad.addColorStop(0, "#B8C0CC");
      grad.addColorStop(0.5, "#7E8796");
      grad.addColorStop(1, "#525A68");
      roundRectPath(ctx, comp.x - 4.5, comp.y - 4.5, 8.2, 9.0, 0.8);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "#D4DCE8";
      ctx.lineWidth = 0.18;
      ctx.stroke();
      ctx.fillStyle = "#111318";
      ctx.font = `700 1.45px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("USB-C", comp.x - 0.5, comp.y);
      break;
    }

    case "ldo": {
      // SOT-223 black epoxy body
      roundRectPath(ctx, comp.x - 3.3, comp.y - 1.9, 6.6, 3.8, 0.3);
      ctx.fillStyle = "#181B22";
      ctx.fill();
      ctx.strokeStyle = "#343B48";
      ctx.lineWidth = 0.14;
      ctx.stroke();
      ctx.fillStyle = "#C5CCD6";
      ctx.font = `600 1.05px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("1117-3.3", comp.x, comp.y);
      break;
    }

    case "cap":
    case "resistor": {
      const horiz = comp.rotation === 0;
      const bw = horiz ? 1.3 : 0.9;
      const bh = horiz ? 0.9 : 1.3;
      ctx.fillStyle = comp.kind === "cap" ? "#9C6B3B" : "#1B1E26";
      ctx.fillRect(comp.x - bw / 2, comp.y - bh / 2, bw, bh);
      if (comp.kind === "resistor") {
        ctx.fillStyle = "#D6DBE4";
        ctx.font = `600 0.52px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("331", comp.x, comp.y);
      }
      break;
    }

    case "crystal": {
      const cg = ctx.createLinearGradient(comp.x - 2, comp.y - 1.5, comp.x + 2, comp.y + 1.5);
      cg.addColorStop(0, "#E0E5EE");
      cg.addColorStop(1, "#8D96A6");
      roundRectPath(ctx, comp.x - 1.9, comp.y - 1.4, 3.8, 2.8, 0.35);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.fillStyle = "#1A1E26";
      ctx.font = `700 0.9px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("12.0M", comp.x, comp.y);
      break;
    }

    case "flash": {
      roundRectPath(ctx, comp.x - 2.1, comp.y - 2.6, 4.2, 5.2, 0.3);
      ctx.fillStyle = "#171A21";
      ctx.fill();
      ctx.strokeStyle = "#353C4A";
      ctx.lineWidth = 0.14;
      ctx.stroke();
      ctx.fillStyle = "#AEB7C4";
      ctx.font = `600 0.85px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("W25Q", comp.x, comp.y - 0.6);
      ctx.fillText("128", comp.x, comp.y + 0.7);
      break;
    }

    case "mcu": {
      // RP2040 QFN-56 7x7mm matte silicon package
      const mg = ctx.createLinearGradient(comp.x - 3.6, comp.y - 3.6, comp.x + 3.6, comp.y + 3.6);
      mg.addColorStop(0, "#242832");
      mg.addColorStop(0.5, "#161920");
      mg.addColorStop(1, "#0E1015");
      roundRectPath(ctx, comp.x - 3.5, comp.y - 3.5, 7.0, 7.0, 0.4);
      ctx.fillStyle = mg;
      ctx.fill();
      ctx.strokeStyle = "#485163";
      ctx.lineWidth = 0.18;
      ctx.stroke();

      // Pin-1 laser dot
      ctx.beginPath();
      ctx.arc(comp.x - 2.5, comp.y - 2.5, 0.42, 0, Math.PI * 2);
      ctx.fillStyle = "#E5B95C";
      ctx.fill();

      // Laser-etched markings
      ctx.fillStyle = "#D4DAE4";
      ctx.font = `700 1.45px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("RP2040", comp.x, comp.y - 0.8);
      ctx.fillStyle = "#8C97AA";
      ctx.font = `500 0.9px "JetBrains Mono", monospace`;
      ctx.fillText("OPENUI 1.0", comp.x, comp.y + 0.8);
      ctx.fillText("QFN-56", comp.x, comp.y + 2.0);
      break;
    }

    case "oled": {
      drawOledModule(ctx, comp, pal, layers, flags.now);
      break;
    }

    case "led_bar": {
      drawLedBarModule(ctx, comp, layers);
      break;
    }

    case "lcd": {
      drawLcdModule(ctx, comp, pal, layers);
      break;
    }

    case "button": {
      drawTactileButton(ctx, comp, pal, layers, flags.isPressed, flags.isHovered);
      break;
    }

    case "pot": {
      drawRotaryPot(ctx, comp, pal, layers, flags.isHovered);
      break;
    }

    case "dip": {
      drawDipSwitch(ctx, comp, pal, layers);
      break;
    }

    case "slide_switch": {
      drawSlideSwitch(ctx, comp, pal, layers);
      break;
    }

    case "led_status": {
      drawStatusLed(ctx, comp, pal, layers, flags.now);
      break;
    }
  }

  // Reference Designator Silkscreen (for core parts)
  if (
    layers.fSilkS &&
    comp.kind !== "mounting_hole" &&
    comp.kind !== "fiducial" &&
    comp.kind !== "resistor" &&
    comp.kind !== "oled" &&
    comp.kind !== "lcd" &&
    comp.kind !== "led_bar" &&
    comp.kind !== "button" &&
    comp.kind !== "pot" &&
    comp.kind !== "dip" &&
    comp.kind !== "slide_switch" &&
    comp.kind !== "led_status"
  ) {
    ctx.fillStyle = pal.silkColor;
    ctx.font = `600 1.35px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(comp.refDes, comp.x, comp.y - comp.height / 2 - 0.5);
  }

  ctx.restore();
}

function drawOledModule(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility,
  now: number
) {
  const hw = comp.width / 2;
  const hh = comp.height / 2;

  // Blue/matte carrier PCB
  roundRectPath(ctx, comp.x - hw, comp.y - hh, comp.width, comp.height, 1.0);
  ctx.fillStyle = "#101724";
  ctx.fill();
  ctx.strokeStyle = "#3A465C";
  ctx.lineWidth = 0.22;
  ctx.stroke();

  // Re-draw 4-pin I2C header gold pads on top of carrier
  drawPads(ctx, comp, pal.padGold, pal.padGoldHighlight, layers);

  // Pin labels (GND VCC SCL SDA)
  if (layers.fSilkS) {
    const pinLbl = ["G", "V", "C", "D"];
    ctx.fillStyle = "#C5CFE0";
    ctx.font = `600 1.0px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    pinLbl.forEach((lbl, i) => {
      ctx.fillText(lbl, comp.x - 3.81 + i * 2.54, comp.y - 7.5);
    });
  }

  // Glossy black OLED glass screen
  const sx = comp.x - hw + 1.5;
  const sy = comp.y - hh + 6.4;
  const sw = comp.width - 3.0;
  const sh = comp.height - 9.0;
  roundRectPath(ctx, sx, sy, sw, sh, 0.7);
  ctx.fillStyle = "#03060A";
  ctx.fill();
  ctx.strokeStyle = "#2A3342";
  ctx.lineWidth = 0.2;
  ctx.stroke();

  // Determine OLED text content & accent color
  const accent = accentHex(String(comp.data.accent ?? "cyan"));
  let headerText = "";
  let mainText = "";
  let subText = "";

  if (comp.openuiType === "TextContent") {
    headerText = String(comp.data.title ?? "OLED 128x64");
    mainText = String(comp.data.text ?? "");
  } else if (comp.openuiType === "Stat") {
    headerText = String(comp.data.label ?? "STAT");
    mainText = `${comp.data.value ?? ""}${comp.data.unit ? " " + comp.data.unit : ""}`;
  } else {
    headerText = String(comp.data.label ?? "METRIC");
    mainText = String(comp.data.value ?? "");
    subText = String(comp.data.delta ?? "");
  }

  // Crisp glowing OLED phosphor display
  ctx.save();
  roundRectPath(ctx, sx + 0.5, sy + 0.5, sw - 1.0, sh - 1.0, 0.4);
  ctx.clip();

  // Subtle top yellow/amber SSD1306 status band (classic dual-color 0.96" OLED look!)
  ctx.fillStyle = "rgba(255, 196, 61, 0.09)";
  ctx.fillRect(sx + 0.5, sy + 0.5, sw - 1.0, 3.6);

  ctx.shadowColor = "#FFB830";
  ctx.shadowBlur = 2.5;
  ctx.fillStyle = "#FFD166";
  ctx.font = `700 1.45px "JetBrains Mono", monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(headerText.toUpperCase().slice(0, 16), sx + 1.4, sy + 2.4);

  // Main live evaluated readout (auto-fit inside OLED glass width so nothing clips)
  ctx.shadowColor = accent;
  ctx.shadowBlur = 4.5;
  ctx.fillStyle = accent;
  const displayStr = mainText.slice(0, 20);
  let fontPx = displayStr.length > 10 ? 2.1 : 3.2;
  ctx.font = `700 ${fontPx}px "JetBrains Mono", monospace`;
  const maxGlassW = sw - 2.4;
  const measuredW = ctx.measureText(displayStr).width;
  if (measuredW > maxGlassW && measuredW > 0) {
    fontPx = Math.max(1.35, fontPx * (maxGlassW / measuredW));
    ctx.font = `700 ${fontPx.toFixed(2)}px "JetBrains Mono", monospace`;
  }
  ctx.textAlign = "center";
  ctx.fillText(displayStr, comp.x, sy + sh * 0.57);

  if (subText) {
    ctx.shadowBlur = 2;
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.font = `600 1.35px "JetBrains Mono", monospace`;
    ctx.fillText(subText.slice(0, 18), comp.x, sy + sh - 2.1);
  }

  // Subtle live cursor heartbeat dot
  if (Math.floor(now / 650) % 2 === 0) {
    ctx.fillStyle = accent;
    ctx.fillRect(sx + sw - 2.2, sy + 1.8, 0.9, 1.1);
  }

  // Authentic faint horizontal OLED pixel scanlines
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  for (let y = sy + 1; y < sy + sh; y += 0.9) {
    ctx.fillRect(sx, y, sw, 0.25);
  }
  ctx.restore();

  // Silkscreen RefDes under module
  if (layers.fSilkS) {
    ctx.fillStyle = pal.silkColor;
    ctx.font = `600 1.35px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(`${comp.refDes} · SSD1306`, comp.x, comp.y + hh + 0.6);
  }
}

function drawLedBarModule(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  layers: LayerVisibility
) {
  const hw = comp.width / 2;
  const hh = comp.height / 2;

  // Molded matte black 10-segment LED array package
  roundRectPath(ctx, comp.x - hw, comp.y - hh, comp.width, comp.height, 0.7);
  ctx.fillStyle = "#161920";
  ctx.fill();
  ctx.strokeStyle = "#3A4252";
  ctx.lineWidth = 0.22;
  ctx.stroke();

  const values = Array.isArray(comp.data.values)
    ? (comp.data.values as number[])
    : Array(10).fill(0);
  const colorMode = String(comp.data.color ?? "multi");
  const title = String(comp.data.title ?? "LED BAR");

  const segCount = 10;
  const innerW = comp.width - 3.6;
  const pitch = innerW / segCount;
  const segW = pitch * 0.68;
  const segH = comp.height - 5.2;

  for (let i = 0; i < segCount; i++) {
    const val = Math.max(0, Math.min(100, Number(values[i] ?? 0)));
    const sx = comp.x - innerW / 2 + i * pitch + (pitch - segW) / 2;
    const sy = comp.y - segH / 2 + 0.9;

    // Pick physical LED diode color
    let ledColor = "#38F59C";
    if (colorMode === "amber") ledColor = "#FFB830";
    else if (colorMode === "red") ledColor = "#FF4D5E";
    else if (colorMode === "cyan") ledColor = "#3CEEFF";
    else if (colorMode === "multi") {
      if (i >= 8) ledColor = "#FF4D5E";
      else if (i >= 6) ledColor = "#FFB830";
      else ledColor = "#38F59C";
    }

    // Dark recessed window
    roundRectPath(ctx, sx, sy, segW, segH, 0.25);
    ctx.fillStyle = "#090B0E";
    ctx.fill();

    // Lit LED height proportional to evaluated OpenUI data value
    const litFrac = val / 100;
    if (litFrac > 0.04) {
      const litH = Math.max(1.2, segH * litFrac);
      const litY = sy + (segH - litH);
      ctx.save();
      ctx.shadowColor = ledColor;
      ctx.shadowBlur = 4.5;
      roundRectPath(ctx, sx + 0.15, litY, segW - 0.3, litH, 0.2);
      ctx.fillStyle = ledColor;
      ctx.globalAlpha = 0.4 + 0.6 * litFrac;
      ctx.fill();
      ctx.restore();
    }
  }

  // Title silkscreen above bar
  if (layers.fSilkS) {
    ctx.fillStyle = "#F4F4F0";
    ctx.font = `700 1.35px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${comp.refDes} · ${title.toUpperCase().slice(0, 18)}`, comp.x, comp.y - hh - 0.6);
  }
}

function drawLcdModule(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility
) {
  const hw = comp.width / 2;
  const hh = comp.height / 2;

  // Green/dark PCB module carrier
  roundRectPath(ctx, comp.x - hw, comp.y - hh, comp.width, comp.height, 0.9);
  ctx.fillStyle = "#121C18";
  ctx.fill();
  ctx.strokeStyle = "#3E4A5C";
  ctx.lineWidth = 0.24;
  ctx.stroke();

  // Re-draw 16-pin gold header along top edge
  drawPads(ctx, comp, pal.padGold, pal.padGoldHighlight, layers);

  // Dark brushed aluminum bezel
  const bx = comp.x - hw + 1.6;
  const by = comp.y - hh + 4.8;
  const bw = comp.width - 3.2;
  const bh = comp.height - 6.6;
  roundRectPath(ctx, bx, by, bw, bh, 0.7);
  ctx.fillStyle = "#181B21";
  ctx.fill();
  ctx.strokeStyle = "#485161";
  ctx.lineWidth = 0.22;
  ctx.stroke();

  // Authentic HD44780 Backlit Glass
  const gx = bx + 1.5;
  const gy = by + 1.5;
  const gw = bw - 3.0;
  const gh = bh - 3.0;
  const bl = String(comp.data.backlight ?? "green");
  const bgCol = bl === "blue" ? "#1045A8" : bl === "amber" ? "#B86E14" : "#679E28";
  const fgCol = bl === "blue" ? "#E8F6FF" : "#0D1A06";

  roundRectPath(ctx, gx, gy, gw, gh, 0.35);
  ctx.fillStyle = bgCol;
  ctx.fill();

  // Inner subtle backlight glow
  const g = ctx.createRadialGradient(comp.x, gy + gh / 2, 1, comp.x, gy + gh / 2, gw * 0.6);
  g.addColorStop(0, "rgba(255,255,255,0.22)");
  g.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = g;
  ctx.fill();

  // 4 Character Rows
  const lines = Array.isArray(comp.data.lines) ? (comp.data.lines as string[]) : [];
  ctx.save();
  roundRectPath(ctx, gx, gy, gw, gh, 0.35);
  ctx.clip();
  ctx.fillStyle = fgCol;
  ctx.font = `700 2.05px "JetBrains Mono", monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const rowStep = gh / 4.2;
  lines.slice(0, 4).forEach((line, idx) => {
    ctx.fillText(line.toUpperCase().slice(0, 21), gx + 1.2, gy + rowStep * (idx + 0.65));
  });
  ctx.restore();

  if (layers.fSilkS) {
    const title = String(comp.data.title ?? "HD44780 20x4");
    ctx.fillStyle = pal.silkColor;
    ctx.font = `600 1.35px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(`${comp.refDes} · ${title.toUpperCase()}`, comp.x, comp.y + hh + 0.6);
  }
}

function drawTactileButton(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility,
  isPressed: boolean,
  isHovered: boolean
) {
  const pressOffset = isPressed ? 0.35 : 0;

  // Omron B3F square matte body (7.4x7.4mm centered)
  roundRectPath(ctx, comp.x - 3.7, comp.y - 3.7, 7.4, 7.4, 0.6);
  ctx.fillStyle = "#1E222B";
  ctx.fill();
  ctx.strokeStyle = isHovered ? "#E5B95C" : "#4A5466";
  ctx.lineWidth = 0.24;
  ctx.stroke();

  // Metallic stainless top plate
  roundRectPath(ctx, comp.x - 3.0, comp.y - 3.0, 6.0, 6.0, 0.45);
  ctx.fillStyle = "#8F99AA";
  ctx.fill();

  // 4 corner black heat-stake bosses
  const bossOff = 2.35;
  ctx.fillStyle = "#111318";
  for (const [bx, by] of [
    [-bossOff, -bossOff],
    [bossOff, -bossOff],
    [-bossOff, bossOff],
    [bossOff, bossOff],
  ]) {
    ctx.beginPath();
    ctx.arc(comp.x + bx, comp.y + by, 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Colored tactile actuator dome cap
  const variant = String(comp.data.variant ?? "primary");
  let capTop = "#2ECC71";
  let capEdge = "#167A40";
  if (variant === "danger") {
    capTop = "#FF4D5E";
    capEdge = "#9E1624";
  } else if (variant === "warning") {
    capTop = "#FFB830";
    capEdge = "#A36B08";
  } else if (variant === "secondary") {
    capTop = "#4B5568";
    capEdge = "#252B36";
  }

  // Shadow under cap
  ctx.beginPath();
  ctx.arc(comp.x, comp.y + 0.35, 2.35, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fill();

  // Dome cap with 3D specular highlight
  const capG = ctx.createRadialGradient(
    comp.x - 0.7,
    comp.y - 0.7 + pressOffset,
    0.2,
    comp.x,
    comp.y + pressOffset,
    2.4
  );
  capG.addColorStop(0, "#FFFFFF");
  capG.addColorStop(0.22, capTop);
  capG.addColorStop(1, capEdge);
  ctx.beginPath();
  ctx.arc(comp.x, comp.y + pressOffset, isPressed ? 2.15 : 2.3, 0, Math.PI * 2);
  ctx.fillStyle = capG;
  ctx.fill();

  // Silkscreen RefDes & Action Label
  if (layers.fSilkS) {
    const label = String(comp.data.label ?? comp.refDes).toUpperCase();
    ctx.fillStyle = pal.silkColor;
    ctx.font = `700 1.4px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(comp.refDes, comp.x, comp.y - 4.4);

    ctx.font = `700 1.45px "JetBrains Mono", monospace`;
    ctx.textBaseline = "top";
    ctx.fillText(label.slice(0, 12), comp.x, comp.y + 4.8);
  }
}

function drawRotaryPot(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility,
  isHovered: boolean
) {
  const min = Number(comp.data.min ?? 0);
  const max = Number(comp.data.max ?? 100);
  const val = Number(comp.data.value ?? 50);
  const ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0.5;

  // Calibration silkscreen tick arc (-135° to +135°, where 0° is up -> -90° canvas)
  const startAngle = (-225 * Math.PI) / 180;
  const endAngle = (45 * Math.PI) / 180;
  const curAngle = startAngle + ratio * (endAngle - startAngle);

  if (layers.fSilkS) {
    ctx.strokeStyle = pal.silkColor;
    ctx.lineWidth = 0.22;
    for (let i = 0; i <= 10; i++) {
      const a = startAngle + (i / 10) * (endAngle - startAngle);
      ctx.beginPath();
      ctx.moveTo(comp.x + Math.cos(a) * 5.6, comp.y + Math.sin(a) * 5.6);
      ctx.lineTo(comp.x + Math.cos(a) * 6.5, comp.y + Math.sin(a) * 6.5);
      ctx.stroke();
    }
  }

  // Outer mounting housing
  ctx.beginPath();
  ctx.arc(comp.x, comp.y, 5.1, 0, Math.PI * 2);
  ctx.fillStyle = "#161920";
  ctx.fill();
  ctx.strokeStyle = isHovered ? "#E5B95C" : "#4E586B";
  ctx.lineWidth = 0.3;
  ctx.stroke();

  // Knurled anodized aluminum dial cap
  const kg = ctx.createRadialGradient(comp.x - 1.2, comp.y - 1.2, 0.4, comp.x, comp.y, 4.3);
  kg.addColorStop(0, "#4B5364");
  kg.addColorStop(0.7, "#232833");
  kg.addColorStop(1, "#12151B");
  ctx.beginPath();
  ctx.arc(comp.x, comp.y, 4.1, 0, Math.PI * 2);
  ctx.fillStyle = kg;
  ctx.fill();

  // High-contrast pointer notch
  ctx.beginPath();
  ctx.moveTo(comp.x + Math.cos(curAngle) * 1.1, comp.y + Math.sin(curAngle) * 1.1);
  ctx.lineTo(comp.x + Math.cos(curAngle) * 3.85, comp.y + Math.sin(curAngle) * 3.85);
  ctx.strokeStyle = "#FFB830";
  ctx.lineWidth = 0.68;
  ctx.lineCap = "round";
  ctx.stroke();

  // Silkscreen label & live reading
  if (layers.fSilkS) {
    const label = String(comp.data.label ?? "POT").toUpperCase();
    const unit = String(comp.data.unit ?? "");
    ctx.fillStyle = pal.silkColor;
    ctx.font = `700 1.35px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${comp.refDes} ${val}${unit}`, comp.x, comp.y - 6.8);

    ctx.textBaseline = "top";
    ctx.fillText(label.slice(0, 12), comp.x, comp.y + 7.5);
  }
}

function drawDipSwitch(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility
) {
  // Piano DIP Switch royal blue housing
  roundRectPath(ctx, comp.x - 6.2, comp.y - 3.6, 12.4, 7.2, 0.5);
  ctx.fillStyle = "#19489E";
  ctx.fill();
  ctx.strokeStyle = "#5B8BE6";
  ctx.lineWidth = 0.22;
  ctx.stroke();

  const options = Array.isArray(comp.data.options)
    ? (comp.data.options as string[])
    : ["1", "2", "3", "4"];
  const activeVal = String(comp.data.value ?? "");

  // 4 physical white rockers
  const pitch = 2.54;
  for (let i = 0; i < 4; i++) {
    const rx = comp.x - 3.81 + i * pitch;
    const isOn = options[i] === activeVal;

    // Recessed dark slot
    ctx.fillStyle = "#0B162C";
    ctx.fillRect(rx - 0.85, comp.y - 2.3, 1.7, 4.6);

    // Physical white actuator slider (UP = ON, DOWN = OFF)
    const sliderY = isOn ? comp.y - 2.1 : comp.y + 0.1;
    ctx.fillStyle = isOn ? "#FFFFFF" : "#B8C2D1";
    ctx.fillRect(rx - 0.72, sliderY, 1.44, 2.0);

    // Tiny silkscreen rocker index
    ctx.fillStyle = "#DCE7FF";
    ctx.font = `700 1.0px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${i + 1}`, rx, comp.y + 3.0);
  }

  if (layers.fSilkS) {
    const label = String(comp.data.label ?? "DIP").toUpperCase();
    ctx.fillStyle = pal.silkColor;
    ctx.font = `700 1.3px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${comp.refDes} · ON`, comp.x, comp.y - 5.4);
    ctx.textBaseline = "top";
    ctx.fillText(`${label}: ${activeVal.slice(0, 10)}`, comp.x, comp.y + 5.7);
  }
}

function drawSlideSwitch(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility
) {
  const options = Array.isArray(comp.data.options)
    ? (comp.data.options as string[])
    : ["A", "B", "C"];
  const active = String(comp.data.active ?? options[0] ?? "");
  const activeIdx = Math.max(0, options.indexOf(active));

  // Brushed metal housing
  roundRectPath(ctx, comp.x - 8.2, comp.y - 3.0, 16.4, 6.0, 0.5);
  ctx.fillStyle = "#8D97A8";
  ctx.fill();
  ctx.strokeStyle = "#CBD4E3";
  ctx.lineWidth = 0.2;
  ctx.stroke();

  // Dark slider track
  roundRectPath(ctx, comp.x - 6.8, comp.y - 1.5, 13.6, 3.0, 0.35);
  ctx.fillStyle = "#0F1218";
  ctx.fill();

  // Thumb actuator at active detent
  const frac = options.length > 1 ? activeIdx / (options.length - 1) : 0.5;
  const knobX = comp.x - 4.8 + frac * 9.6;
  roundRectPath(ctx, knobX - 1.7, comp.y - 1.9, 3.4, 3.8, 0.35);
  ctx.fillStyle = "#262B36";
  ctx.fill();
  ctx.strokeStyle = "#E5B95C";
  ctx.lineWidth = 0.22;
  ctx.stroke();

  // Tactile grip ridges on knob
  ctx.strokeStyle = "#7D8799";
  ctx.lineWidth = 0.16;
  for (const dx of [-0.7, 0, 0.7]) {
    ctx.beginPath();
    ctx.moveTo(knobX + dx, comp.y - 1.2);
    ctx.lineTo(knobX + dx, comp.y + 1.2);
    ctx.stroke();
  }

  if (layers.fSilkS) {
    const label = String(comp.data.label ?? "MODE").toUpperCase();
    ctx.fillStyle = pal.silkColor;
    ctx.font = `700 1.3px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${comp.refDes} · ${active.slice(0, 11)}`, comp.x, comp.y - 4.0);
    ctx.textBaseline = "top";
    ctx.fillText(label.slice(0, 14), comp.x, comp.y + 5.2);
  }
}

function drawStatusLed(
  ctx: CanvasRenderingContext2D,
  comp: PlacedComponent,
  pal: (typeof SOLDERMASK_PALETTES)[SoldermaskFinish],
  layers: LayerVisibility,
  now: number
) {
  const tone = String(comp.data.tone ?? "emerald");
  const active = Boolean(comp.data.active) && tone !== "off";
  const ledCol = accentHex(tone);

  // 0805 epoxy dome body
  roundRectPath(ctx, comp.x - 0.9, comp.y - 0.65, 1.8, 1.3, 0.25);
  ctx.fillStyle = active ? ledCol : "#252B36";
  ctx.fill();

  // Radial light bloom when energized
  if (active) {
    const pulse = 0.85 + 0.15 * Math.sin(now * 0.006);
    const g = ctx.createRadialGradient(comp.x, comp.y, 0.2, comp.x, comp.y, 3.8 * pulse);
    g.addColorStop(0, "#FFFFFF");
    g.addColorStop(0.25, ledCol);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(comp.x, comp.y, 3.8 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (layers.fSilkS) {
    const label = String(comp.data.label ?? comp.refDes).toUpperCase();
    const sub = String(comp.data.subLabel ?? "").toUpperCase();
    ctx.fillStyle = pal.silkColor;
    ctx.font = `700 1.35px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${comp.refDes} ${label.slice(0, 10)}`, comp.x, comp.y - 1.6);
    if (sub) {
      ctx.font = `600 1.15px "JetBrains Mono", monospace`;
      ctx.fillStyle = active ? ledCol : "#9CA3AF";
      ctx.textBaseline = "top";
      ctx.fillText(sub.slice(0, 12), comp.x, comp.y + 1.6);
    }
  }
}
