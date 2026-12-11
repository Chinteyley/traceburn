import { z } from "zod/v4";
import {
  action,
  createLibrary,
  defineComponent,
  generateSystemPrompt,
  type LibraryJSONSchema,
} from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";

// Dummy renderer marker — TraceBurn compiles ElementNodes directly into physical PCB footprints
const pcbRenderer = () => null;

const Stack = defineComponent({
  name: "Stack",
  description:
    "Top-level PCB board layout or FR-4 copper zone containing child hardware modules.",
  props: z.object({
    children: z.array(z.any()),
    title: z.string().optional(),
    revision: z.string().optional(),
  }),
  component: pcbRenderer,
});

const Card = defineComponent({
  name: "Card",
  description:
    "Copper pour island with white silkscreen courtyard grouping related hardware modules.",
  props: z.object({
    title: z.string(),
    children: z.array(z.any()),
    zone: z.string().optional(),
  }),
  component: pcbRenderer,
});

const TextContent = defineComponent({
  name: "TextContent",
  description:
    "SSD1306 128x64 Pixel OLED Display Module showing crisp live text telemetry.",
  props: z.object({
    text: z.string(),
    title: z.string().optional(),
    accent: z.enum(["cyan", "amber", "emerald", "red"]).optional(),
  }),
  component: pcbRenderer,
});

const Stat = defineComponent({
  name: "Stat",
  description:
    "SSD1306 128x64 Pixel OLED Display Module showing a prominent numeric reading.",
  props: z.object({
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    unit: z.string().optional(),
    accent: z.enum(["cyan", "amber", "emerald", "red"]).optional(),
  }),
  component: pcbRenderer,
});

const Metric = defineComponent({
  name: "Metric",
  description:
    "SSD1306 128x64 Pixel OLED Display Module with metric value and secondary status line.",
  props: z.object({
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    delta: z.string().optional(),
    accent: z.enum(["cyan", "amber", "emerald", "red"]).optional(),
  }),
  component: pcbRenderer,
});

const BarChart = defineComponent({
  name: "BarChart",
  description:
    "10-Segment SMD LED Bar-Graph Array with individual 0603 current-limiting resistors (R1..R10).",
  props: z.object({
    title: z.string(),
    values: z.array(z.number()),
    labels: z.array(z.string()).optional(),
    max: z.number().optional(),
    color: z.enum(["emerald", "amber", "red", "cyan", "multi"]).optional(),
  }),
  component: pcbRenderer,
});

const Progress = defineComponent({
  name: "Progress",
  description:
    "10-Segment SMD LED Bar-Graph Array representing a 0-100 percentage level.",
  props: z.object({
    label: z.string(),
    value: z.number(),
    max: z.number().optional(),
    color: z.enum(["emerald", "amber", "red", "cyan", "multi"]).optional(),
  }),
  component: pcbRenderer,
});

const Button = defineComponent({
  name: "Button",
  description:
    "Omron B3F Tactile SMD Push-Button Switch that fires an OpenUI action when clicked.",
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(["primary", "danger", "secondary", "warning"]).optional(),
  }),
  component: pcbRenderer,
});

const Slider = defineComponent({
  name: "Slider",
  description:
    "Bourns Rotary Potentiometer (RV) bound to a reactive $variable. Drag or click to rotate wiper.",
  props: z.object({
    label: z.string(),
    value: reactive(z.number()),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().optional(),
  }),
  component: pcbRenderer,
});

const Input = defineComponent({
  name: "Input",
  description:
    "Bourns Rotary Encoder / Trim Potentiometer bound to a reactive numeric or string $variable.",
  props: z.object({
    label: z.string(),
    value: reactive(z.union([z.number(), z.string()])),
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  component: pcbRenderer,
});

const Select = defineComponent({
  name: "Select",
  description:
    "4-Position Piano DIP Switch Bank (SW_DIP) bound to a reactive $variable. Click rockers to switch.",
  props: z.object({
    label: z.string(),
    value: reactive(z.union([z.string(), z.boolean(), z.number()])),
    options: z.array(z.string()),
  }),
  component: pcbRenderer,
});

const Tag = defineComponent({
  name: "Tag",
  description: "SMD 0805 Status Indicator LED with silkscreen legend.",
  props: z.object({
    label: z.string(),
    tone: z.enum(["emerald", "amber", "red", "cyan", "off"]).optional(),
    active: z.boolean().optional(),
  }),
  component: pcbRenderer,
});

const Callout = defineComponent({
  name: "Callout",
  description:
    "SMD 0805 Alert Status Indicator LED with bold silkscreen annunciator legend.",
  props: z.object({
    title: z.string(),
    message: z.string().optional(),
    tone: z.enum(["emerald", "amber", "red", "cyan", "off"]).optional(),
  }),
  component: pcbRenderer,
});

const Table = defineComponent({
  name: "Table",
  description:
    "20x4 Character HD44780 Backlit LCD Module with 16-pin gold header showing tabular rows.",
  props: z.object({
    title: z.string(),
    headers: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number()]))),
    backlight: z.enum(["green", "blue", "amber"]).optional(),
  }),
  component: pcbRenderer,
});

const List = defineComponent({
  name: "List",
  description:
    "20x4 Character HD44780 Backlit LCD Module displaying live checklist or telemetry lines.",
  props: z.object({
    title: z.string(),
    items: z.array(z.string()),
    backlight: z.enum(["green", "blue", "amber"]).optional(),
  }),
  component: pcbRenderer,
});

const Tabs = defineComponent({
  name: "Tabs",
  description:
    "Physical Slide-Selector Switch Bank switching active board sub-circuits.",
  props: z.object({
    label: z.string(),
    active: reactive(z.string()),
    options: z.array(z.string()),
  }),
  component: pcbRenderer,
});

export const traceburnLibrary = createLibrary({
  id: "traceburn-pcb",
  root: "Stack",
  components: [
    Stack,
    Card,
    TextContent,
    Stat,
    Metric,
    BarChart,
    Progress,
    Button,
    Slider,
    Input,
    Select,
    Tag,
    Callout,
    Table,
    List,
    Tabs,
  ],
  componentGroups: [
    {
      name: "Board Zones",
      components: ["Stack", "Card"],
      notes: ["Stack is the PCB root. Card draws a silkscreen courtyard zone."],
    },
    {
      name: "OLED & LCD Displays",
      components: ["TextContent", "Stat", "Metric", "Table", "List"],
      notes: [
        "TextContent/Stat/Metric compile to SSD1306 128x64 OLED displays.",
        "Table/List compile to 20x4 HD44780 backlit LCD modules.",
      ],
    },
    {
      name: "LED Arrays & Indicators",
      components: ["BarChart", "Progress", "Tag", "Callout"],
      notes: [
        "BarChart/Progress compile to 10-segment SMD LED bar graphs with 0603 resistors.",
        "Tag/Callout compile to 0805 SMD status LEDs.",
      ],
    },
    {
      name: "Interactive Switches & Pots",
      components: ["Button", "Slider", "Input", "Select", "Tabs"],
      notes: [
        "Button compiles to Omron B3F SMD tactile switch with @Set/@Reset/@ToAssistant/@OpenUrl.",
        "Slider/Input compile to Bourns rotary potentiometers bound to $state.",
        "Select compiles to 4-position Piano DIP switch bank; Tabs compiles to a slide-selector switch.",
      ],
    },
  ],
});

export const traceburnSchema: LibraryJSONSchema = traceburnLibrary.toJSONSchema();

export function getTraceburnSystemPrompt(): string {
  return generateSystemPrompt({
    library: traceburnLibrary.toSpec(),
    promptOptions: {
      bindings: true,
      builtinFunctions: true,
      preamble:
        "You are TraceBurn, an AI hardware compiler. You answer every user request ONLY in valid OpenUI Lang 1.0 that compiles live into a physical, JLCPCB-manufacturable Printed Circuit Board driven by an RP2040 MCU. Keep strings concise so they fit on 128x64 OLED and 20x4 LCD displays. Always include interactive tactile Buttons (@Set / @Reset), reactive $variables, LED bars, and OLED/LCD readouts.",
      additionalRules: [
        "Output ONLY valid OpenUI Lang 1.0 statements. No markdown code fences, no prose.",
        "Root must be `root = Stack([...], \"BOARD-NAME\", \"REV 1.0\")`.",
        "Include 6-12 hardware components for a crisp, well-packed PCB layout.",
        "Every defined statement (except root and $state declarations) must be referenced in root or a Card.",
      ],
    },
  });
}
