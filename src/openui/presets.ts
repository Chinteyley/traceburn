import type { SoldermaskFinish } from "../pcb/types";

export interface BoardPreset {
  id: string;
  name: string;
  shortLabel: string;
  prompt: string;
  subtitle: string;
  defaultFinish: SoldermaskFinish;
  code: string;
}

export const BOARD_PRESETS: BoardPreset[] = [
  {
    id: "mission-control",
    name: "Mission Control — Rocket Telemetry & Abort Panel",
    shortLabel: "Mission Control",
    prompt: "Build a Rocket Telemetry & Flight Abort Hardware Control Panel",
    subtitle: "RP2040 Flight Computer · OLED Status · LOX/CH4 LED Bars · Arm/Abort/Vent Switches",
    defaultFinish: "emerald",
    code: `$armed = false
$aborted = false
$vented = false
$thrust = 78
$stage = "STAGE-1"
$propellant = [94, 88, 72, 91, 65, 84, 79, 96, 58, 82]
root = Stack([z_telem, z_ctrl], "TB-ROCKET-CTRL", "REV 2.4")
z_telem = Card("FLIGHT TELEMETRY", [oled_status, oled_thrust, bar_prop, lcd_manifest], "ZONE-A")
oled_status = TextContent($aborted ? "FTS ABORTED" : ($armed ? "IGNITION ARMED" : "SAFE STANDBY"), "FLIGHT STATE", $aborted ? "red" : ($armed ? "amber" : "cyan"))
oled_thrust = Metric("THROTTLE CMD", $aborted ? 0 : $thrust, $armed ? "LIVE T-00:10" : "LOCKED", $armed ? "amber" : "emerald")
bar_prop = BarChart("LOX / CH4 TANKS", $aborted ? [18, 14, 12, 10, 8, 6, 4, 4, 2, 2] : $propellant, ["L1", "L2", "C1", "C2", "HE", "P1", "P2", "RCS", "AUX", "BAT"], 100, "multi")
lcd_manifest = Table("TELEMETRY BUS", ["CH", "VAL", "LIM"], [["STAGE", $stage, "NOM"], ["THRUST", $aborted ? "0%" : $thrust + "%", "100%"], ["VENT", $vented ? "OPEN" : "SHUT", "SAFE"], ["BUS-V", "28.4V", "30V"]], "green")
z_ctrl = Card("PYRO & ACTUATORS", [led_arm, led_abort, pot_thrust, tab_stage, btn_arm, btn_abort, btn_vent], "ZONE-B")
led_arm = Tag("PYRO ARM", $armed ? "amber" : "emerald", $armed)
led_abort = Callout("FTS LINK", $aborted ? "TERMINATED" : "NOMINAL", $aborted ? "red" : "emerald")
pot_thrust = Slider("THRUST %", $thrust, 0, 100, "%")
tab_stage = Tabs("BUS MODE", $stage, ["STAGE-1", "STAGE-2", "ORBIT"])
btn_arm = Button($armed ? "DISARM" : "ARM PYRO", Action([@Set($armed, !$armed), @Set($aborted, false)]), "warning")
btn_abort = Button("FTS ABORT", Action([@Set($aborted, true), @Set($armed, false), @Set($thrust, 0)]), "danger")
btn_vent = Button($vented ? "CLOSE VENT" : "LOX VENT", Action([@Set($vented, !$vented), @Reset($aborted)]), "secondary")`,
  },
  {
    id: "tokyo-weekend",
    name: "Tokyo Weekend Weather & Budget Board",
    shortLabel: "Tokyo Weekend",
    prompt: "Plan a Tokyo weekend itinerary with weather, yen budget, rain plan & Shinkansen booking",
    subtitle: "Pocket Travel PCB · Rain Plan DIP Switch · Shinkansen Switch · Yen Budget Bar",
    defaultFinish: "obsidian",
    code: `$rainPlan = "DRY-OUTDOOR"
$shinkansen = false
$budgetPct = 64
$dayTab = "SAT-SHIBUYA"
$costs = [22, 18, 14, 26, 9, 15, 19, 12, 8, 11]
root = Stack([z_city, z_trip], "TB-TOKYO-POCKET", "REV 1.0")
z_city = Card("TOKYO LIVE FEED", [oled_wx, oled_yen, bar_budget, lcd_itin], "ZONE-A")
oled_wx = TextContent($rainPlan == "RAIN-INDOOR" ? "17C RAIN / TEAMLAB" : "21C CLEAR / YOYOGI", "TYO WEATHER", $rainPlan == "RAIN-INDOOR" ? "cyan" : "amber")
oled_yen = Stat("SPEND EST", $shinkansen ? 48200 : 34000, "JPY", "emerald")
bar_budget = Progress("WEEKEND BUDGET", $shinkansen ? 86 : $budgetPct, 100, "multi")
lcd_itin = Table("ITINERARY", ["TIME", "PLAN", "AREA"], [["09:00", $rainPlan == "RAIN-INDOOR" ? "MORI ART" : "MEIJI", "SHIBUYA"], ["13:00", "RAMEN", "SHINJUKU"], ["17:00", $shinkansen ? "NOZOMI 41" : "GOLDEN GAI", "TOKYO"], ["ITEMS", @Count($costs) + " LOGS", "SUM " + @Sum($costs)]], "blue")
z_trip = Card("POCKET CONTROLS", [led_jr, led_rain, dip_rain, pot_yen, tab_day, btn_book, btn_reset], "ZONE-B")
led_jr = Tag("JR PASS", $shinkansen ? "emerald" : "amber", $shinkansen)
led_rain = Tag("RAIN MODE", $rainPlan == "RAIN-INDOOR" ? "cyan" : "off", $rainPlan == "RAIN-INDOOR")
dip_rain = Select("RAIN PLAN", $rainPlan, ["DRY-OUTDOOR", "RAIN-INDOOR", "FOOD-CRAWL", "AKIBA-HUNT"])
pot_yen = Slider("YEN CAP %", $budgetPct, 20, 100, "%")
tab_day = Tabs("DAY SELECT", $dayTab, ["FRI-ARRIVE", "SAT-SHIBUYA", "SUN-KYOTO"])
btn_book = Button($shinkansen ? "CANCEL JR" : "BOOK NOZOMI", @Set($shinkansen, !$shinkansen), "primary")
btn_reset = Button("RESET PLAN", Action([@Reset($shinkansen), @Reset($rainPlan), @Reset($budgetPct)]), "secondary")`,
  },
  {
    id: "espresso-pid",
    name: "Smart Espresso PID Controller",
    shortLabel: "Espresso PID",
    prompt: "Design a 93C Smart Espresso PID Boiler & 9-Bar Pressure Controller PCB",
    subtitle: "93°C PID Boiler OLED · 9-Bar LED Pressure Array · Pre-Infusion Pot · Shot/Steam/Flush",
    defaultFinish: "crimson",
    code: `$mode = "BREW"
$brewTemp = 93
$preInfuse = 6
$shotActive = false
$steamOn = false
$pressure = [25, 45, 70, 90, 92, 90, 88, 82, 74, 60]
root = Stack([z_boiler, z_group], "TB-ESPRESSO-PID", "REV 3.1")
z_boiler = Card("BOILER & PRESSURE", [oled_temp, oled_timer, bar_bar, lcd_profile], "ZONE-A")
oled_temp = Stat("BOILER PID", $steamOn ? 134 : $brewTemp, "C", $steamOn ? "red" : "amber")
oled_timer = Metric("GROUP STATE", $shotActive ? "EXTRACTING" : ($steamOn ? "STEAMING" : "READY 9.0B"), "PRE " + $preInfuse + "S", $shotActive ? "emerald" : "cyan")
bar_bar = BarChart("BREW BAR x10", $shotActive ? $pressure : [12, 12, 12, 10, 10, 8, 8, 8, 6, 6], ["1S", "3S", "6S", "9S", "12S", "15S", "18S", "21S", "24S", "28S"], 100, "amber")
lcd_profile = List("EXTRACTION SPEC", ["TARGET: " + ($steamOn ? "134C STEAM" : $brewTemp + "C PID"), "PRE-INFUSE: " + $preInfuse + " SEC", "PUMP: " + ($shotActive ? "9.0 BAR ON" : "IDLE 0.0 BAR"), "PROFILE: " + $mode], "amber")
z_group = Card("GROUPHEAD DECK", [led_heat, led_pump, pot_pre, tab_prof, btn_shot, btn_steam, btn_flush], "ZONE-B")
led_heat = Tag("SSR HEATER", $steamOn ? "red" : "amber", true)
led_pump = Tag("ROTARY PUMP", $shotActive ? "emerald" : "off", $shotActive)
pot_pre = Slider("PRE-INFUSE", $preInfuse, 0, 12, "s")
tab_prof = Tabs("ROAST PROFILE", $mode, ["BREW", "SLAYER", "TURBO"])
btn_shot = Button($shotActive ? "STOP SHOT" : "PULL SHOT", Action([@Set($shotActive, !$shotActive), @Set($steamOn, false)]), "primary")
btn_steam = Button($steamOn ? "COOL DOWN" : "STEAM MODE", Action([@Set($steamOn, !$steamOn), @Set($shotActive, false)]), "danger")
btn_flush = Button("GROUP FLUSH", Action([@Reset($shotActive), @Reset($steamOn), @Set($brewTemp, 93)]), "secondary")`,
  },
  {
    id: "devops-deck",
    name: "DevOps Deploy & Rollback Hardware Deck",
    shortLabel: "DevOps Deck",
    prompt: "Create a Production DevOps CI/CD Deploy, Canary & Instant Rollback Hardware Deck",
    subtitle: "Test Suite OLED · P99 Latency LED Array · Canary % Pot · Ship/Rollback/Canary Switches",
    defaultFinish: "cobalt",
    code: `$env = "PROD-US"
$deployed = false
$rolledBack = false
$canaryPct = 25
$latency = [22, 26, 24, 31, 29, 38, 35, 28, 25, 23]
root = Stack([z_obs, z_ops], "TB-DEVOPS-DECK", "REV 4.2")
z_obs = Card("PIPELINE OBSERVABILITY", [oled_tests, oled_rel, bar_lat, lcd_fleet], "ZONE-A")
oled_tests = Metric("CI SUITE", $rolledBack ? "412/412" : "418/418", $deployed ? "SHA 9f3a2c" : "GREEN PASS", "emerald")
oled_rel = TextContent($rolledBack ? "ROLLED BACK v4.1" : ($deployed ? "LIVE v4.2 @ " + $canaryPct + "%" : "READY TO SHIP"), "RELEASE BUS", $rolledBack ? "red" : ($deployed ? "emerald" : "cyan"))
bar_lat = BarChart("P99 LATENCY MS", $rolledBack ? [20, 21, 19, 22, 20, 21, 19, 20, 18, 19] : ($deployed ? [28, 34, 42, 39, 31, 29, 27, 25, 24, 22] : $latency), ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"], 100, "cyan")
lcd_fleet = Table("CLUSTER FLEET", ["NODE", "VER", "STATUS"], [["US-EAST", $deployed ? "v4.2" : "v4.1", $rolledBack ? "REVERT" : "OK"], ["EU-WEST", $deployed ? "v4.2" : "v4.1", "OK"], ["CANARY", $canaryPct + "%", $deployed ? "LIVE" : "HOLD"], ["REGION", $env, "READY"]], "green")
z_ops = Card("RELEASE INTERLOCK", [led_ci, led_alert, pot_canary, dip_env, btn_ship, btn_canary, btn_rollback], "ZONE-B")
led_ci = Tag("CI GREEN", "emerald", true)
led_alert = Callout("PAGERDUTY", $rolledBack ? "INCIDENT" : "QUIET", $rolledBack ? "red" : "emerald")
pot_canary = Slider("CANARY %", $canaryPct, 5, 100, "%")
dip_env = Select("TARGET ENV", $env, ["PROD-US", "PROD-EU", "STAGING", "EDGE-CANARY"])
btn_ship = Button($deployed ? "RE-DEPLOY" : "SHIP PROD", Action([@Set($deployed, true), @Set($rolledBack, false), @Set($canaryPct, 100)]), "primary")
btn_canary = Button("CANARY 25%", Action([@Set($deployed, true), @Set($rolledBack, false), @Set($canaryPct, 25)]), "warning")
btn_rollback = Button("ROLLBACK", Action([@Set($rolledBack, true), @Set($deployed, false), @Set($canaryPct, 0)]), "danger")`,
  },
];

/**
 * Zero-key fallback generator: turns ANY arbitrary user prompt into a valid,
 * reactive OpenUI Lang 1.0 hardware board tailored to their prompt keywords.
 */
export function synthesizePromptBoard(rawPrompt: string): string {
  const clean = rawPrompt.trim();
  const lower = clean.toLowerCase();

  // Match presets if user typed something very close to them
  if (lower.includes("rocket") || lower.includes("abort") || lower.includes("launch")) {
    return BOARD_PRESETS[0].code;
  }
  if (lower.includes("tokyo") || lower.includes("shinkansen") || lower.includes("japan")) {
    return BOARD_PRESETS[1].code;
  }
  if (lower.includes("espresso") || lower.includes("coffee") || lower.includes("pid")) {
    return BOARD_PRESETS[2].code;
  }
  if (lower.includes("devops") || lower.includes("deploy") || lower.includes("rollback")) {
    return BOARD_PRESETS[3].code;
  }

  // Extract concise board title & keywords from prompt
  const words = clean
    .replace(/[^a-zA-Z0-9\s-]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 3);
  const slug = (words.join("-") || "CUSTOM-CTRL").toUpperCase().slice(0, 14);
  const label = (words.join(" ") || "CUSTOM BOARD").toUpperCase().slice(0, 18);

  return `$active = false
$fault = false
$gain = 65
$mode = "AUTO"
$telemetry = [34, 48, 62, 74, 81, 69, 77, 88, 64, 72]
root = Stack([z_disp, z_io], "TB-${slug}", "REV 1.0")
z_disp = Card("${label}", [oled_main, oled_gain, bar_sig, lcd_log], "ZONE-A")
oled_main = TextContent($fault ? "FAULT INTERLOCK" : ($active ? "ACTIVE: ${label}" : "IDLE: ${label}"), "AI SYNTH OLED", $fault ? "red" : ($active ? "emerald" : "cyan"))
oled_gain = Stat("OUTPUT LEVEL", $fault ? 0 : $gain, "%", $active ? "emerald" : "amber")
bar_sig = BarChart("SIGNAL BUS", $active ? $telemetry : [15, 18, 22, 19, 25, 21, 18, 16, 14, 12], ["C0", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"], 100, "multi")
lcd_log = Table("BOARD STATUS", ["KEY", "STATE", "BUS"], [["MODE", $mode, "I2C"], ["GAIN", $gain + "%", "ADC0"], ["RUN", $active ? "HIGH" : "LOW", "GPIO4"], ["MCU", "RP2040", "3.3V"]], "green")
z_io = Card("HARDWARE IO", [led_run, led_err, pot_gain, dip_mode, btn_run, btn_fault, btn_rst], "ZONE-B")
led_run = Tag("RUN LED", $active ? "emerald" : "off", $active)
led_err = Tag("FAULT", $fault ? "red" : "emerald", $fault)
pot_gain = Slider("GAIN TRIM", $gain, 0, 100, "%")
dip_mode = Select("OP MODE", $mode, ["AUTO", "MANUAL", "BURST", "DIAG"])
btn_run = Button($active ? "STOP" : "ENGAGE", Action([@Set($active, !$active), @Set($fault, false)]), "primary")
btn_fault = Button("TEST FAULT", Action([@Set($fault, !$fault), @Set($active, false)]), "danger")
btn_rst = Button("RESET MCU", Action([@Reset($active), @Reset($fault), @Reset($gain), @Reset($mode)]), "secondary")`;
}
