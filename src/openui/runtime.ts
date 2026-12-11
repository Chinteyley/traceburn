import {
  createParser,
  createStore,
  createStreamingParser,
  evaluate,
  evaluateRoot,
  isReactiveAssign,
  type ActionPlan,
  type ElementNode,
  type EvaluationContext,
  type ParseResult,
  type Store,
  type StreamParser,
} from "@openuidev/lang-core";
import { traceburnLibrary, traceburnSchema } from "./library";

export interface RuntimeSnapshot {
  parseResult: ParseResult;
  evaluatedRoot: ElementNode | null;
  state: Record<string, unknown>;
  sourceLines: Map<string, { lineNumber: number; raw: string }>;
  lastActionLog: string | null;
}

export interface ActionExecutionResult {
  changedKeys: string[];
  assistantPrompt?: string;
  openUrl?: string;
  summary: string;
}

/**
 * Extracts statementId -> { lineNumber, raw } map so the canvas probe HUD and
 * OpenUI Lang drawer can show the exact statement that spawned each component.
 */
export function indexSourceStatements(
  source: string
): Map<string, { lineNumber: number; raw: string }> {
  const map = new Map<string, { lineNumber: number; raw: string }>();
  const lines = source.split(/\r?\n/);
  lines.forEach((raw, idx) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const match = trimmed.match(/^(\$?[A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match) {
      map.set(match[1], { lineNumber: idx + 1, raw: trimmed });
    }
  });
  return map;
}

export class TraceBurnRuntime {
  private streamParser: StreamParser;
  private store: Store;
  private defaults: Record<string, unknown> = {};
  private dirtyKeys = new Set<string>();
  private lastParseResult: ParseResult | null = null;
  private lastSource = "";

  constructor() {
    this.streamParser = createStreamingParser(traceburnSchema, "Stack");
    this.store = createStore();
  }

  reset(): void {
    this.streamParser = createStreamingParser(traceburnSchema, "Stack");
    this.store.dispose();
    this.store = createStore();
    this.defaults = {};
    this.dirtyKeys.clear();
    this.lastParseResult = null;
    this.lastSource = "";
  }

  /**
   * Feeds the accumulated OpenUI Lang 1.0 text into @openuidev/lang-core's
   * streaming parser, updating pristine $variable declarations as partial
   * tokens complete without clobbering user-interacted state keys.
   */
  updateSource(fullText: string, complete: boolean): RuntimeSnapshot {
    if (!fullText.startsWith(this.lastSource) && this.lastSource.length > 0) {
      this.reset();
    }
    this.lastSource = fullText;
    const parseResult = this.streamParser.set(fullText, complete);
    this.lastParseResult = parseResult;

    const declared = parseResult.stateDeclarations ?? {};
    this.defaults = { ...declared };

    for (const [k, v] of Object.entries(declared)) {
      if (!this.dirtyKeys.has(k)) {
        this.store.set(k, v, { pristine: true });
      }
    }

    return this.evaluateCurrent(null);
  }

  /** One-shot parse (used in unit tests & instant loads). */
  parseComplete(fullText: string): RuntimeSnapshot {
    this.reset();
    const parser = createParser(traceburnSchema, "Stack");
    const parseResult = parser.parse(fullText);
    this.lastSource = fullText;
    this.lastParseResult = parseResult;
    this.defaults = { ...(parseResult.stateDeclarations ?? {}) };
    this.store.initialize(this.defaults, {});
    return this.evaluateCurrent(null);
  }

  getEvaluationContext(): EvaluationContext {
    return {
      getState: (name: string) => this.store.get(name),
      resolveRef: () => undefined,
    };
  }

  getStateValue(name: string): unknown {
    return this.store.get(name);
  }

  setStateValue(name: string, value: unknown): RuntimeSnapshot {
    this.dirtyKeys.add(name);
    this.store.set(name, value);
    return this.evaluateCurrent(`SET ${name} = ${JSON.stringify(value)}`);
  }

  /**
   * Resolves a reactive prop (from Slider / Input / Select / Tabs) to its
   * target $variable name and current evaluated value.
   */
  resolveReactiveProp(propVal: unknown): { target: string | null; value: unknown } {
    if (isReactiveAssign(propVal)) {
      return {
        target: propVal.target,
        value: this.store.get(propVal.target),
      };
    }
    return { target: null, value: propVal };
  }

  /**
   * Executes a real OpenUI Lang 1.0 ActionPlan (@Set, @Reset, @Run, @ToAssistant, @OpenUrl)
   * when the user clicks a physical SMD tactile button on the PCB!
   */
  executeAction(plan: unknown): { snapshot: RuntimeSnapshot; result: ActionExecutionResult } {
    const changedKeys: string[] = [];
    const logs: string[] = [];
    let assistantPrompt: string | undefined;
    let openUrl: string | undefined;

    const actionPlan = plan as ActionPlan | undefined;
    if (actionPlan && Array.isArray(actionPlan.steps)) {
      const ctx = this.getEvaluationContext();
      for (const step of actionPlan.steps) {
        if (step.type === "set") {
          const nextVal = evaluate(step.valueAST, ctx);
          this.dirtyKeys.add(step.target);
          this.store.set(step.target, nextVal);
          changedKeys.push(step.target);
          logs.push(`@Set(${step.target}, ${JSON.stringify(nextVal)})`);
        } else if (step.type === "reset") {
          for (const target of step.targets) {
            if (target in this.defaults) {
              this.dirtyKeys.delete(target);
              this.store.set(target, this.defaults[target], { pristine: true });
              changedKeys.push(target);
              logs.push(`@Reset(${target})`);
            }
          }
        } else if (step.type === "continue_conversation") {
          assistantPrompt = step.message;
          logs.push(`@ToAssistant("${step.message}")`);
        } else if (step.type === "open_url") {
          openUrl = step.url;
          logs.push(`@OpenUrl("${step.url}")`);
        } else if (step.type === "run") {
          logs.push(`@Run(${step.statementId})`);
        }
      }
    }

    const summary = logs.length > 0 ? logs.join(" → ") : "PULSE OK";
    const snapshot = this.evaluateCurrent(summary);
    return {
      snapshot,
      result: { changedKeys, assistantPrompt, openUrl, summary },
    };
  }

  private evaluateCurrent(lastActionLog: string | null): RuntimeSnapshot {
    const parseResult: ParseResult = this.lastParseResult ?? {
      root: null,
      meta: {
        incomplete: false,
        unresolved: [],
        orphaned: [],
        statementCount: 0,
        errors: [],
      },
      stateDeclarations: {},
      queryStatements: [],
      mutationStatements: [],
    };

    const evaluatedRoot = evaluateRoot(parseResult, {
      ctx: this.getEvaluationContext(),
      library: traceburnLibrary,
      store: this.store,
    });

    return {
      parseResult,
      evaluatedRoot,
      state: this.store.getSnapshot(),
      sourceLines: indexSourceStatements(this.lastSource),
      lastActionLog,
    };
  }
}
