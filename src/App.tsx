import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExportModal } from "./components/ExportModal";
import { InspectorSidebar } from "./components/InspectorSidebar";
import { OpenUIDrawer } from "./components/OpenUIDrawer";
import { PcbCanvas } from "./components/PcbCanvas";
import { PromptBar } from "./components/PromptBar";
import { SettingsModal } from "./components/SettingsModal";
import {
  loadByokConfig,
  saveByokConfig,
  streamOpenUIBoard,
  type ByokConfig,
} from "./openui/llmStream";
import { BOARD_PRESETS, type BoardPreset } from "./openui/presets";
import { TraceBurnRuntime, type RuntimeSnapshot } from "./openui/runtime";
import { hardwareAudio } from "./pcb/audio";
import { runBoardDRC } from "./pcb/drc";
import { compileBoardLayout } from "./pcb/layout";
import {
  DEFAULT_LAYERS,
  type LayerVisibility,
  type PlacedComponent,
  type SignalPulse,
  type SoldermaskFinish,
} from "./pcb/types";

export const App: React.FC = () => {
  const runtimeRef = useRef<TraceBurnRuntime>(new TraceBurnRuntime());
  const abortRef = useRef<AbortController | null>(null);
  const pulseCounterRef = useRef(0);

  const [activePresetId, setActivePresetId] = useState<string | null>(BOARD_PRESETS[0].id);
  const [sourceCode, setSourceCode] = useState<string>("");
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot>(() =>
    runtimeRef.current.parseComplete(BOARD_PRESETS[0].code)
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusMessage, setStatusMessage] = useState("RP2040 Ready · OpenUI Lang 1.0");

  const [finish, setFinish] = useState<SoldermaskFinish>(BOARD_PRESETS[0].defaultFinish);
  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYERS);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [muted, setMuted] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [byok, setByok] = useState<ByokConfig>(() => loadByokConfig());
  const [pulses, setPulses] = useState<SignalPulse[]>([]);
  const [hoveredStatementId, setHoveredStatementId] = useState<string | null>(null);

  // Compile evaluated OpenUI ElementNode tree -> physical PCB layout + routed traces
  const board = useMemo(
    () =>
      compileBoardLayout({
        evaluatedRoot: snapshot.evaluatedRoot,
        state: snapshot.state,
        sourceLines: snapshot.sourceLines,
      }),
    [snapshot]
  );

  const drc = useMemo(() => runBoardDRC(board), [board]);

  // Spawn glowing electrical pulses traveling along actual routed copper traces
  const emitHardwarePulses = useCallback(
    (sourceCompId: string, color = "#3CEEFF") => {
      const now = performance.now();
      const spawned: SignalPulse[] = [];

      // 1. Pulse from clicked switch/pot -> RP2040 MCU (reverse direction along routed legs)
      const inputTraces = board.traces.filter((t) => t.targetComponentId === sourceCompId);
      inputTraces.forEach((tr) => {
        spawned.push({
          id: `p_${++pulseCounterRef.current}`,
          traceId: tr.id,
          progress: 0,
          direction: -1,
          color,
          startedAt: now,
          durationMs: 360,
        });
      });

      // 2. Cascade output pulses from RP2040 MCU -> OLEDs, LED Bar Graphs, LCD, and Status LEDs
      const displayTargets = new Set(
        board.components
          .filter(
            (c) =>
              c.kind === "oled" ||
              c.kind === "led_bar" ||
              c.kind === "lcd" ||
              c.kind === "led_status"
          )
          .map((c) => c.id)
      );
      const outTraces = board.traces.filter((t) => displayTargets.has(t.targetComponentId));
      outTraces.forEach((tr, idx) => {
        spawned.push({
          id: `p_${++pulseCounterRef.current}`,
          traceId: tr.id,
          progress: 0,
          direction: 1,
          color: tr.layer === "F.Cu" ? "#F7DC94" : "#3CEEFF",
          startedAt: now + 180 + (idx % 6) * 28,
          durationMs: 520,
        });
      });

      setPulses((prev) => {
        const alive = prev.filter((p) => now - p.startedAt < p.durationMs + 250);
        return [...alive, ...spawned].slice(-64);
      });
    },
    [board]
  );

  // Stream any OpenUI Lang 1.0 preset or user prompt live onto the PCB
  const runStream = useCallback(
    (promptText: string, preset?: BoardPreset) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      runtimeRef.current.reset();
      setActivePresetId(preset ? preset.id : null);
      if (preset) {
        setFinish(preset.defaultFinish);
      }
      setSourceCode("");
      setIsStreaming(true);

      streamOpenUIBoard({
        prompt: promptText,
        presetCode: preset?.code,
        byok,
        speedMs: 10,
        signal: ctrl.signal,
        onStatus: setStatusMessage,
        onToken: (acc, complete) => {
          setSourceCode(acc);
          const nextSnap = runtimeRef.current.updateSource(acc, complete);
          setSnapshot(nextSnap);
          if (complete) {
            setIsStreaming(false);
            hardwareAudio.playBoardReady();
          }
        },
      }).catch(() => {
        if (!ctrl.signal.aborted) {
          setIsStreaming(false);
        }
      });
    },
    [byok]
  );

  // Boot directly into streaming Showcase Preset #1 on first mount
  useEffect(() => {
    runStream(BOARD_PRESETS[0].prompt, BOARD_PRESETS[0]);
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Physical Component Interactions on the PCB Canvas
  const handleButtonClick = useCallback(
    (comp: PlacedComponent) => {
      const variant = String(comp.data.variant ?? "primary");
      hardwareAudio.playTactileClick(variant);
      const pulseCol =
        variant === "danger"
          ? "#FF4D5E"
          : variant === "warning"
            ? "#FFB830"
            : "#38F59C";
      emitHardwarePulses(comp.id, pulseCol);

      const { snapshot: nextSnap, result } = runtimeRef.current.executeAction(
        comp.data.action
      );
      setSnapshot(nextSnap);
      setStatusMessage(`${comp.refDes} pressed · ${result.summary}`);

      if (result.openUrl) {
        window.open(result.openUrl, "_blank", "noopener,noreferrer");
      }
      if (result.assistantPrompt) {
        runStream(result.assistantPrompt);
      }
    },
    [emitHardwarePulses, runStream]
  );

  const handlePotChange = useCallback(
    (comp: PlacedComponent, newValue: number) => {
      const boundVar = comp.data.boundVar as string | null;
      const min = Number(comp.data.min ?? 0);
      const max = Number(comp.data.max ?? 100);
      const ratio = max > min ? (newValue - min) / (max - min) : 0.5;
      hardwareAudio.playDetentTick(ratio);

      if (boundVar) {
        const nextSnap = runtimeRef.current.setStateValue(boundVar, newValue);
        setSnapshot(nextSnap);
        emitHardwarePulses(comp.id, "#FFB830");
        setStatusMessage(`${comp.refDes} wiper → ${boundVar} = ${newValue}`);
      }
    },
    [emitHardwarePulses]
  );

  const handleDipSelect = useCallback(
    (comp: PlacedComponent, option: string) => {
      hardwareAudio.playTactileClick("secondary");
      const boundVar = comp.data.boundVar as string | null;
      if (boundVar) {
        const nextSnap = runtimeRef.current.setStateValue(boundVar, option);
        setSnapshot(nextSnap);
        emitHardwarePulses(comp.id, "#3CEEFF");
        setStatusMessage(`${comp.refDes} DIP → ${boundVar} = "${option}"`);
      }
    },
    [emitHardwarePulses]
  );

  const handleSlideSelect = useCallback(
    (comp: PlacedComponent, option: string) => {
      hardwareAudio.playDetentTick(0.75);
      const boundVar = comp.data.boundVar as string | null;
      if (boundVar) {
        const nextSnap = runtimeRef.current.setStateValue(boundVar, option);
        setSnapshot(nextSnap);
        emitHardwarePulses(comp.id, "#E5B95C");
        setStatusMessage(`${comp.refDes} Slide → ${boundVar} = "${option}"`);
      }
    },
    [emitHardwarePulses]
  );

  const handleToggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      hardwareAudio.muted = !prev;
      return !prev;
    });
  }, []);

  const handleSaveByok = useCallback((nextCfg: ByokConfig) => {
    setByok(nextCfg);
    saveByokConfig(nextCfg);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0A0B0D] text-[#F4F4F0] overflow-hidden">
      <PromptBar
        activePresetId={activePresetId}
        statusMessage={statusMessage}
        isStreaming={isStreaming}
        muted={muted}
        drawerOpen={drawerOpen}
        byokActive={byok.enabled && byok.apiKey.trim().length > 0}
        onSelectPreset={(preset) => runStream(preset.prompt, preset)}
        onSubmitPrompt={(text) => runStream(text)}
        onToggleMute={handleToggleMute}
        onToggleDrawer={() => setDrawerOpen((o) => !o)}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 min-h-0 flex overflow-hidden">
        {drawerOpen && (
          <OpenUIDrawer
            source={sourceCode}
            statementToRefDes={board.statementToRefDes}
            isStreaming={isStreaming}
            statementCount={snapshot.parseResult.meta.statementCount}
            errorCount={snapshot.parseResult.meta.errors.length}
            hoveredStatementId={hoveredStatementId}
            onHoverStatement={setHoveredStatementId}
            onClose={() => setDrawerOpen(false)}
          />
        )}

        <PcbCanvas
          board={board}
          finish={finish}
          layers={layers}
          pulses={pulses}
          isStreaming={isStreaming}
          hoveredStatementId={hoveredStatementId}
          onHoverComponent={(comp) =>
            setHoveredStatementId(comp?.statementId ?? null)
          }
          onButtonClick={handleButtonClick}
          onPotChange={handlePotChange}
          onDipSelect={handleDipSelect}
          onSlideSelect={handleSlideSelect}
        />

        <InspectorSidebar
          finish={finish}
          onFinishChange={setFinish}
          layers={layers}
          onToggleLayer={handleToggleLayer}
          drc={drc}
          state={snapshot.state}
          lastActionLog={snapshot.lastActionLog}
        />
      </main>

      {exportOpen && (
        <ExportModal
          board={board}
          openuiSource={sourceCode}
          onClose={() => setExportOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          config={byok}
          onSave={handleSaveByok}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
