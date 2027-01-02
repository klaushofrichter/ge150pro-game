// GE150 Pro: remote control for a Mooer GE150 Pro connected to the table, for one player (decisions E-001..).
// The pedal is driven by the table's own board over WebHID (board.js); these rules only keep what the table shares:
// the pedal's state as the board reports it, the configurations (kept by the table between games, E-017), the
// commands the phone asks the board to carry out, and the table's click track. No chance and no secrets: every view
// is the same.
import { count, defineGame, list, type GameContext, type SeatInfo, type StepDescription, type StepInfo } from "@game-table/sdk";
import { PRESET_COUNT as PRESETS, presetLabel, SLOT_COUNT as SLOTS, withinCatalog } from "./assets/ge150.js";

/** One effect module as the pedal stores it: switch, model (0-based) and ten raw values. */
export interface ModuleSnap {
  on: boolean;
  type: number;
  values: number[];
}

/**
 * A configuration: named changes on top of a preset, recalled from a quick slot on the phone or applied when the
 * pedal's footswitch selects the trigger preset (E-004).
 */
export interface Config {
  id: string;
  name: string;
  /** Quick slot on the phone, 0..7, or null. */
  slot: number | null;
  /** Preset (1..200) whose selection on the pedal applies this configuration, or null. */
  trigger: number | null;
  /** Preset (1..200) to select first, or null to change the current one. */
  preset: number | null;
  /** Module slot ("0".."8") → its state. */
  modules: Record<string, ModuleSnap>;
}

/**
 * Something the board does on the pedal for the phone, numbered so the board does each once (E-003). A save names the
 * preset the phone asked about, and the board stores only while that one plays (E-034).
 */
export type NewCommand = { kind: "select"; index: number } | { kind: "apply"; config: Config } | { kind: "save"; index: number };

/** Where a "save unsaved changes before switching?" question is open (E-021): the other screen may not switch meanwhile. */
export type Confirming = "board" | "deck" | null;
/** What the phone's question is about, so that the board can ask it in the phone's place (E-047): a preset, or a configuration on another one. */
export type Wanted = { index: number } | { config: string } | null;
export type Command = NewCommand & { n: number };

export interface PedalRhythm {
  playing: boolean;
  mode: number;
  style: number;
  volume: number;
  bpm: number;
}

/** The pedal as the board reports it. */
export interface Pedal {
  connected: boolean;
  /** What the board says about the connection, for the phone ("Connected", "Tap Connect pedal on the board", …). */
  text: string;
  /** Current preset, 1..200 (0 until known). */
  current: number;
  /** Names of the 200 presets ("" until known). */
  names: string[];
  /** On/off, model and (from the board, E-024) raw values of the nine modules as the pedal plays them now. */
  chain: { on: boolean; type: number; values?: number[] }[];
  /** Unsaved changes on the current preset. */
  modified: boolean;
  rhythm: PedalRhythm | null;
  /** Expression pedal target and its current value, for the phone ("REV · PRE DELAY", "144"). */
  exp: { label: string; value: string } | null;
}

/** The table's own click track, played by the board's speakers (E-005). */
export interface Click {
  on: boolean;
  bpm: number;
  /** Follow the pedal drum machine's tempo. */
  follow: boolean;
  /** Beats per bar (the first is accented). */
  beats: number;
  /** Counts starts, so the board restarts the bar on a new start. */
  run: number;
}

export interface State {
  player: string;
  seat: number;
  done: boolean;
  endedAt: number | null;
  pedal: Pedal;
  configs: Config[];
  /** The configurations from earlier games have come: the table's, or the phone's for this player. */
  synced: boolean;
  /** The configurations are the table's (E-017), shared by everyone who plays here: they stay when the seat changes hands. */
  shared: boolean;
  commands: Command[];
  nextCommand: number;
  click: Click;
  /** For the summary. */
  stats: { recalls: number; applied: number; switched: number; captured: number };
  /** An open "save before switching?" question (E-021). */
  confirming: Confirming;
  /** While the phone asks: what for. */
  wants: Wanted;
}

const QUICK_SLOTS = 8;
const MAX_CONFIGS = 32;
const MAX_COMMANDS = 16;
/** The board's sentence about the connection: the longest it says (Disconnected) is about 180 characters (E-045). */
const MAX_PEDAL_TEXT = 300;
const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null;
/** An optional field: null when absent, the number when valid, false when present but invalid. */
const nullable = (v: unknown, lo: number, hi: number): number | null | false => (v === null || v === undefined ? null : int(v, lo, hi) ?? false);

/** A module of a configuration: what the board later sends to the pedal, so only models and values it has (E-045). */
function module(slot: number, v: unknown): ModuleSnap | null {
  const m = v as Partial<ModuleSnap> | null;
  if (!m || typeof m.on !== "boolean" || int(m.type, 0, 255) === null || !Array.isArray(m.values) || m.values.length !== 10) return null;
  if (!m.values.every((x) => int(x, 0, 65535) !== null)) return null;
  return withinCatalog(slot, { on: m.on, type: m.type!, values: m.values });
}

/** A configuration from a phone or the board, checked field by field; null if it is not one. */
function parseConfig(v: unknown): Config | null {
  const c = v as Record<string, unknown> | null;
  if (!c || typeof c !== "object" || typeof c.id !== "string" || !ID.test(c.id)) return null;
  const modules: Record<string, ModuleSnap> = {};
  const src = (c.modules ?? {}) as Record<string, unknown>;
  for (const [k, m] of Object.entries(src)) {
    const slot = int(Number(k), 0, SLOTS - 1);
    const snap = slot !== null && String(slot) === k ? module(slot, m) : null;
    if (!snap) return null;
    modules[k] = snap;
  }
  const slot = nullable(c.slot, 0, QUICK_SLOTS - 1), trigger = nullable(c.trigger, 1, PRESETS), preset = nullable(c.preset, 1, PRESETS);
  if (slot === false || trigger === false || preset === false) return null;
  if (!Object.keys(modules).length && preset === null) return null;
  return { id: c.id, name: text(c.name, 24) || "Configuration", slot, trigger, preset, modules };
}

/** Quick slots and triggers belong to one configuration each: the newest one takes them. */
function settle(configs: Config[], newest: Config): Config[] {
  return configs.map((c) =>
    c.id === newest.id
      ? newest
      : { ...c, slot: newest.slot !== null && c.slot === newest.slot ? null : c.slot, trigger: newest.trigger !== null && c.trigger === newest.trigger ? null : c.trigger },
  );
}

const BOARD_ASKS = "The board is asking about unsaved changes";

/**
 * The phone's answer to its own question: the question closes, and with `save` the board first stores the preset it
 * asked about (a "save" command before the switch). `saveIndex` names that preset, and a save needs it; an answer
 * about one that no longer plays is refused (E-034).
 */
function answered(state: State, p: Record<string, unknown>): State | { reject: string } {
  if (p.save === true && !("saveIndex" in p)) return { reject: "Which preset to save is missing" };
  const index = "saveIndex" in p ? int(p.saveIndex, 1, PRESETS) : state.pedal.current;
  if (index === null || index !== state.pedal.current) return { reject: "The question was about another preset: the pedal has switched" };
  const s = state.confirming === "deck" ? { ...state, confirming: null, wants: null } : state;
  return p.save === true ? queue(s, { kind: "save", index }) : s;
}

/** What the phone says its question is about; null for anything else. */
function wanted(v: unknown): Wanted {
  const w = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const index = int(w.index, 1, PRESETS);
  return index !== null ? { index } : typeof w.config === "string" ? { config: w.config.slice(0, 40) } : null;
}

function queue(state: State, cmd: NewCommand): State {
  const n = state.nextCommand;
  return { ...state, nextCommand: n + 1, commands: [...state.commands, { ...cmd, n }].slice(-MAX_COMMANDS) };
}

function emptyPedal(): Pedal {
  return { connected: false, text: "", current: 0, names: Array(PRESETS).fill(""), chain: [], modified: false, rhythm: null, exp: null };
}

function rhythm(v: unknown): PedalRhythm | null {
  const r = v as Partial<PedalRhythm> | null;
  if (!r || typeof r.playing !== "boolean") return null;
  const mode = int(r.mode, 0, 1), style = int(r.style, 0, 63), volume = int(r.volume, 0, 255), bpm = int(r.bpm, 20, 400);
  return mode === null || style === null || volume === null || bpm === null ? null : { playing: r.playing, mode, style, volume, bpm };
}

/** A report from the board about the pedal: only the fields it sends, each checked. */
function pedalPatch(state: State, p: Record<string, unknown>): Pedal | { reject: string } {
  const next: Pedal = { ...state.pedal };
  if ("connected" in p) {
    if (typeof p.connected !== "boolean") return { reject: "Unknown connection state" };
    next.connected = p.connected;
  }
  if ("text" in p) next.text = text(p.text, MAX_PEDAL_TEXT);
  if ("current" in p) {
    const c = int(p.current, 1, PRESETS);
    if (c === null) return { reject: "That is not a preset of the GE150 Pro" };
    next.current = c;
  }
  if ("names" in p) {
    if (!Array.isArray(p.names) || p.names.length !== PRESETS) return { reject: "The preset list is incomplete" };
    next.names = p.names.map((n) => text(n, 16));
  }
  if ("chain" in p) {
    const chain = Array.isArray(p.chain) ? p.chain : [];
    if (chain.length !== SLOTS || !chain.every((m) => typeof m?.on === "boolean" && int(m?.type, 0, 255) !== null)) return { reject: "The signal chain is incomplete" };
    const values = (v: unknown) => (Array.isArray(v) && v.length === 10 && v.every((x) => int(x, 0, 65535) !== null) ? { values: v as number[] } : {});
    next.chain = chain.map((m) => ({ on: m.on as boolean, type: m.type as number, ...values(m.values) }));
  }
  if ("modified" in p) next.modified = p.modified === true;
  if ("rhythm" in p) next.rhythm = p.rhythm === null ? null : rhythm(p.rhythm);
  if ("exp" in p) {
    const e = p.exp as { label?: unknown; value?: unknown } | null;
    next.exp = e ? { label: text(e.label, 40), value: text(e.value, 16) } : null;
  }
  return next;
}

/** How a configuration is labelled on the board and the phone: "Quick 3", "Footswitch 2A", "on 5B". */
function configTags(c: Config): string[] {
  return [
    c.slot !== null ? `Quick ${c.slot + 1}` : "",
    c.trigger !== null ? `Footswitch ${presetLabel(c.trigger)}` : "",
    c.preset !== null ? `on ${presetLabel(c.preset)}` : "",
  ].filter(Boolean);
}

/** The click's tempo now: the pedal drum machine's when following it, else its own. */
const tempoOf = (s: State) => (s.click.follow && s.pedal.rhythm?.bpm ? s.pedal.rhythm.bpm : s.click.bpm);

function view(s: State) {
  return {
    seat: s.seat,
    player: s.player,
    done: s.done,
    pedal: s.pedal,
    configs: s.configs.map((c) => ({ ...c, tags: configTags(c) })),
    synced: s.synced,
    shared: s.shared,
    commands: s.commands,
    click: s.click,
    tempo: tempoOf(s),
    quickSlots: QUICK_SLOTS,
    confirming: s.confirming,
    wants: s.wants,
  };
}

function minutes(s: State) {
  return Math.max(0, Math.round((s.endedAt ?? 0) / 60000));
}

function describeStep(step: StepInfo<State>): StepDescription | null {
  if (step.kind !== "intent" || !step.intent || !step.accepted) return null;
  const p = (step.intent.payload ?? {}) as Record<string, unknown>;
  const after = step.after;
  switch (step.intent.name) {
    case "select":
      return { text: `${p.save === true ? "saves the preset and " : ""}selects ${presetLabel(after.pedal.current)}` };
    case "apply":
      return { text: `recalls ${after.configs.find((c) => c.id === p.id)?.name ?? "a configuration"}` };
    case "capture":
      return { text: `saves the configuration ${after.configs.at(-1)?.name ?? ""}` };
    case "switched":
      return { text: `selects ${presetLabel(after.pedal.current)} on the pedal` };
    case "click":
      return { text: after.click.on ? `click at ${tempoOf(after)} BPM` : "click off" };
    case "finish":
      return { text: "is done playing" };
    default:
      return null;
  }
}

export default defineGame<State>({
  setup(ctx: GameContext) {
    const me: SeatInfo | undefined = ctx.seats[0];
    return {
      player: me?.name ?? "",
      seat: me?.seat ?? 0,
      done: false,
      endedAt: null,
      pedal: emptyPedal(),
      configs: [],
      synced: false,
      shared: false,
      commands: [],
      nextCommand: 1,
      click: { on: false, bpm: 100, follow: true, beats: 4, run: 0 },
      stats: { recalls: 0, applied: 0, switched: 0, captured: 0 },
      confirming: null,
      wants: null,
    };
  },

  onIntent(state, _seat, intent, ctx) {
    if (state.done) return { reject: "The session is over" };
    const p = (intent.payload ?? {}) as Record<string, unknown>;
    switch (intent.name) {
      // ---- from the board -------------------------------------------------------------------------------------
      case "pedal": {
        const next = pedalPatch(state, p);
        if ("reject" in next) return next;
        if (JSON.stringify(next) === JSON.stringify(state.pedal)) return { state };
        return { state: { ...state, pedal: next } };
      }
      case "done": {
        // the board carried out every command up to n
        const n = int(p.n, 1, Number.MAX_SAFE_INTEGER);
        if (n === null) return { reject: "Unknown command" };
        const commands = state.commands.filter((c) => c.n > n);
        return commands.length === state.commands.length ? { state } : { state: { ...state, commands } };
      }
      case "switched": {
        // a footswitch on the pedal selected a preset; the board applied the configuration triggered by it, if any
        const index = int(p.index, 1, PRESETS);
        if (index === null) return { reject: "That is not a preset of the GE150 Pro" };
        const applied = typeof p.config === "string" && state.configs.some((c) => c.id === p.config);
        return {
          // (a question about switching is moot: the pedal switched by itself)
          state: { ...state, confirming: null, wants: null, pedal: { ...state.pedal, current: index }, stats: { ...state.stats, switched: state.stats.switched + 1, applied: state.stats.applied + (applied ? 1 : 0) } },
          events: applied ? [{ name: "applied", data: { id: p.config, index } }] : [],
        };
      }
      case "capture": {
        // a new configuration from the board's live chain (E-004)
        if (state.configs.length >= MAX_CONFIGS) return { reject: `At most ${MAX_CONFIGS} configurations; delete one first` };
        const c = parseConfig(p.config);
        if (!c) return { reject: "That is not a configuration" };
        if (state.configs.some((x) => x.id === c.id)) return { reject: "That configuration exists already" };
        return { state: { ...state, configs: settle([...state.configs, c], c), stats: { ...state.stats, captured: state.stats.captured + 1 } } };
      }
      // ---- from the board or the phone ------------------------------------------------------------------------
      case "edit": {
        // rename, move to another quick slot or trigger, or delete
        const id = typeof p.id === "string" ? p.id : "";
        const c = state.configs.find((x) => x.id === id);
        if (!c) return { reject: "That configuration is gone" };
        if (p.remove === true) return { state: { ...state, configs: state.configs.filter((x) => x.id !== id) } };
        // a field left out keeps its value; null clears it
        const slot = "slot" in p ? nullable(p.slot, 0, QUICK_SLOTS - 1) : c.slot;
        const trigger = "trigger" in p ? nullable(p.trigger, 1, PRESETS) : c.trigger;
        if (slot === false || trigger === false) return { reject: "That slot does not exist" };
        const next: Config = { ...c, name: "name" in p ? text(p.name, 24) || c.name : c.name, slot, trigger };
        return { state: { ...state, configs: settle(state.configs, next) } };
      }
      case "apply": {
        const c = state.configs.find((x) => x.id === p.id);
        if (!c) return { reject: "That configuration is gone" };
        if (!state.pedal.connected) return { reject: "The pedal is not connected" };
        if (state.confirming === "board") return { reject: BOARD_ASKS };
        const a = answered(state, p);
        if ("reject" in a) return a;
        const next = queue(a, { kind: "apply", config: c });
        return { state: { ...next, stats: { ...state.stats, recalls: state.stats.recalls + 1 } }, events: [{ name: "apply", data: { id: c.id } }] };
      }
      case "select": {
        if (!state.pedal.connected) return { reject: "The pedal is not connected" };
        const index = "index" in p ? int(p.index, 1, PRESETS) : null;
        const step = int(p.step, -PRESETS, PRESETS);
        const target = index ?? (step !== null && state.pedal.current ? ((state.pedal.current - 1 + step + PRESETS * 2) % PRESETS) + 1 : null);
        if (target === null) return { reject: "That is not a preset of the GE150 Pro" };
        if (state.confirming === "board") return { reject: BOARD_ASKS };
        const a = answered(state, p);
        if ("reject" in a) return a;
        return { state: queue({ ...a, pedal: { ...state.pedal, current: target } }, { kind: "select", index: target }) };
      }
      case "confirm": {
        // a screen opens or closes its "save before switching?" question; the other screen may not switch meanwhile
        const from = p.from === "board" || p.from === "deck" ? p.from : null;
        if (!from || typeof p.on !== "boolean") return { reject: "Unknown question" };
        const now = state.confirming;
        if (p.on) {
          // the phone is gone with its question open: the board takes the question over (E-047)
          const over = now === "deck" && from === "board" && p.takeOver === true;
          if (now && now !== from && !over) return { reject: now === "board" ? BOARD_ASKS : "The phone is asking about unsaved changes" };
          return now === from ? { state } : { state: { ...state, confirming: from, wants: from === "deck" ? wanted(p.wants) : null } };
        }
        return now === from ? { state: { ...state, confirming: null, wants: null } } : { state };
      }
      case "click": {
        const bpm = "bpm" in p ? int(p.bpm, 30, 300) : state.click.bpm;
        const beats = "beats" in p ? int(p.beats, 1, 12) : state.click.beats;
        if (bpm === null || beats === null) return { reject: "That tempo is out of range (30 to 300 BPM)" };
        const on = typeof p.on === "boolean" ? p.on : state.click.on;
        const follow = typeof p.follow === "boolean" ? p.follow : state.click.follow;
        const click: Click = { on, bpm, beats, follow, run: on && !state.click.on ? state.click.run + 1 : state.click.run };
        return JSON.stringify(click) === JSON.stringify(state.click) ? { state } : { state: { ...state, click } };
      }
      // ---- from the phone -------------------------------------------------------------------------------------
      case "configs": {
        // All configurations from a file, loaded on the board (E-023): they replace the ones kept, quick slots and
        // footswitches settled newest first.
        if (p.replace === true) {
          // (a missing list, or a file of none, would wipe every configuration kept: refused, E-034)
          if (!Array.isArray(p.list)) return { reject: "That is not a list of configurations" };
          if (!p.list.length) return { reject: "The file holds no configurations" };
          const sent = p.list;
          let configs: Config[] = [];
          for (const raw of sent) {
            const c = parseConfig(raw);
            if (c && !configs.some((x) => x.id === c.id) && configs.length < MAX_CONFIGS) configs = settle([...configs, c], c);
          }
          if (!configs.length) return { reject: "The file holds no configurations this game can use" };
          return { state: { ...state, configs, synced: true } };
        }
        // The configurations from earlier games: the table's, sent by the board (`shared`, E-017), or on a table
        // without game data the phone's, once per player. Ones made before they came stay (newer). `merge` adds a
        // phone's old ones to the table's, once the table's are here (the move from the phone to the table).
        const merge = p.merge === true && state.shared;
        const tables = p.shared === true && !state.shared; // the table's come once, whatever came before
        if (state.synced && !merge && !tables) return { state };
        const sent = Array.isArray(p.list) ? p.list : [];
        let configs = [...state.configs];
        for (const raw of sent.slice(0, MAX_CONFIGS)) {
          const c = parseConfig(raw);
          if (c && !configs.some((x) => x.id === c.id) && configs.length < MAX_CONFIGS) {
            configs.push({ ...c, slot: configs.some((x) => x.slot === c.slot) ? null : c.slot, trigger: configs.some((x) => x.trigger === c.trigger) ? null : c.trigger });
          }
        }
        const shared = state.shared || tables;
        if (state.synced && shared === state.shared && configs.length === state.configs.length) return { state };
        return { state: { ...state, configs, synced: true, shared } };
      }
      case "finish":
        return { state: { ...state, done: true, endedAt: ctx.now(), click: { ...state.click, on: false } }, events: [{ name: "finished" }] };
      default:
        return { reject: "Not something this game knows" };
    }
  },

  view: (state) => view(state),
  boardView: (state) => view(state),

  isOver(state) {
    if (!state.done) return null;
    const m = minutes(state);
    const { recalls, applied, switched, captured } = state.stats;
    const parts = [
      recalls ? `recalled ${count(recalls, "configuration")} from the phone` : "",
      applied ? `had ${count(applied, "configuration")} applied by the footswitches` : "",
      captured ? `saved ${count(captured, "new configuration")}` : "",
    ].filter(Boolean);
    return {
      text: `${state.player || "The player"} played${m ? ` for ${count(m, "minute")}` : ""}${parts.length ? ` and ${list(parts)}` : ""}.`,
      highlights: { minutes: m, recalls, applied, switched, captured },
      table: { columns: ["Player", "Recalls", "Footswitch", "Minutes"], rows: [[state.player, recalls, switched, m]] },
    };
  },

  onSeatChanged(state, seat) {
    // Another person: the last player's queued commands and counts end. The table's configurations are everyone's
    // who plays here (E-017); on a table without game data they are the player's own, and the phone brings theirs.
    const fresh = { ...state, player: seat.name, commands: [], confirming: null, wants: null, stats: { recalls: 0, applied: 0, switched: 0, captured: 0 } };
    return { state: state.shared ? fresh : { ...fresh, configs: [], synced: false } };
  },

  describe: describeStep,
});
