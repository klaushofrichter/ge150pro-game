// GE150 Pro's rules on games-service's own runtime: the board's pedal reports, commands from the phone carried out
// once, configurations (captured, edited, synced from the phone), the footswitch, the click, Finish, exact replay and
// a player exchanged mid-game.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadGame, replaysExactly, ROOT, seats, start } from "./harness.ts";
import { model, rawRange, withinCatalog } from "../src/ge150/catalog.ts";
import { PRESET_COUNT, SLOT_COUNT } from "../src/ge150/preset.ts";

const game = await loadGame("ge150-pro");
const one = () => ({ seats: seats(1) });
const names = Array.from({ length: PRESET_COUNT }, (_, i) => `Preset ${i + 1}`);
const chain = Array.from({ length: SLOT_COUNT }, (_, s) => ({ on: s % 2 === 0, type: s }));
const snap = (on: boolean, type: number, first = 50) => ({ on, type, values: [first, 50, 50, 0, 0, 0, 0, 0, 0, 0] });
const config = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Config ${id}`, slot: null, trigger: null, preset: null, modules: { "2": snap(true, 6, 77) }, ...extra });
const wait = (clock: { setTimeout(fn: () => void, ms: number): unknown; advance(): boolean }, ms: number) => {
  clock.setTimeout(() => {}, ms);
  clock.advance();
};

function connected() {
  const g = start(game, 1, {}, 1, one());
  expect(g.rt.submit(0, { name: "pedal", payload: { connected: true, text: "Connected", current: 5, names, chain, modified: false } }, "board")).toEqual({ ok: true });
  return g;
}

describe("GE150 Pro", () => {
  it("starts without a pedal, the same view for the board and the phone", () => {
    const { rt } = start(game, 1, {}, 1, one());
    expect(rt.boardView()).toMatchObject({ seat: 0, done: false, pedal: { connected: false, current: 0 }, configs: [], commands: [] });
    expect(rt.view(0)).toEqual(rt.boardView());
  });

  it("labels each configuration the same way for the board and the phone", () => {
    const { rt } = connected();
    rt.submit(0, { name: "configs", payload: { list: [config("a", { slot: 2, trigger: 5, preset: 7 }), config("b")] } }, "human");
    const configs = (rt.boardView() as any).configs;
    expect(configs.find((c: any) => c.id === "a").tags).toEqual(["Quick 3", "Footswitch 2A", "on 2C"]);
    expect(configs.find((c: any) => c.id === "b").tags).toEqual([]);
    expect(rt.view(0)).toEqual(rt.boardView());
  });

  it("counts presets and modules as the library does", () => {
    // the board sends what the library decodes: a list of PRESET_COUNT names and a chain of SLOT_COUNT modules
    const { rt } = connected();
    expect((rt.boardView() as any).pedal.names).toHaveLength(PRESET_COUNT);
    expect((rt.boardView() as any).pedal.chain).toHaveLength(SLOT_COUNT);
    expect(rt.submit(0, { name: "pedal", payload: { names: [...names, "one more"] } }, "board")).toMatchObject({ ok: false });
    expect(rt.submit(0, { name: "pedal", payload: { chain: chain.slice(1) } }, "board")).toMatchObject({ ok: false });
  });

  it("takes the board's reports about the pedal, field by field, and refuses broken ones", () => {
    const { rt } = connected();
    expect(rt.boardView()).toMatchObject({ pedal: { connected: true, current: 5, chain } });
    expect((rt.boardView() as any).pedal.names[4]).toBe("Preset 5");
    rt.submit(0, { name: "pedal", payload: { rhythm: { playing: true, mode: 0, style: 3, volume: 8, bpm: 123 }, exp: { label: "REV · PRE DELAY", value: "144" } } }, "board");
    expect(rt.boardView()).toMatchObject({ pedal: { rhythm: { bpm: 123, style: 3 }, exp: { value: "144" }, current: 5 } });
    for (const payload of [{ current: 0 }, { current: 201 }, { names: ["x"] }, { chain: [{ on: true }] }, { connected: "yes" }]) {
      const r = rt.submit(0, { name: "pedal", payload }, "board");
      expect(r.ok, JSON.stringify(payload)).toBe(false);
    }
  });

  it("queues the phone's commands for the board, which acknowledges them once done", () => {
    const { rt } = connected();
    expect(rt.submit(0, { name: "select", payload: { step: 1 } }, "human")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "select", payload: { step: -6 } }, "human")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "select", payload: { index: 200 } }, "human")).toEqual({ ok: true });
    const v = rt.boardView() as any;
    expect(v.commands.map((c: any) => [c.n, c.index])).toEqual([[1, 6], [2, 200], [3, 200]]);
    expect(v.pedal.current).toBe(200);
    expect(rt.submit(0, { name: "done", payload: { n: 2 } }, "board")).toEqual({ ok: true });
    expect((rt.boardView() as any).commands.map((c: any) => c.n)).toEqual([3]);
  });

  it("keeps the other screen from switching while one asks about unsaved changes (E-021)", () => {
    const { rt } = connected();
    const v = () => rt.boardView() as any;
    // the board asks: the phone may not select or apply, nor open its own question
    expect(rt.submit(0, { name: "confirm", payload: { from: "board", on: true } }, "board")).toEqual({ ok: true });
    expect(v().confirming).toBe("board");
    expect(rt.view(0)).toEqual(rt.boardView());
    expect(rt.submit(0, { name: "select", payload: { step: 1 } }, "human")).toEqual({ ok: false, reason: "The board is asking about unsaved changes" });
    expect(rt.submit(0, { name: "confirm", payload: { from: "deck", on: true } }, "human")).toMatchObject({ ok: false });
    expect(rt.submit(0, { name: "confirm", payload: { from: "board", on: false } }, "board")).toEqual({ ok: true });
    expect(v().confirming).toBe(null);
    // the phone asks, then answers "save and switch": the board saves first, then selects, and the question closes
    expect(rt.submit(0, { name: "confirm", payload: { from: "deck", on: true } }, "human")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "confirm", payload: { from: "board", on: true } }, "board")).toMatchObject({ ok: false });
    expect(rt.submit(0, { name: "select", payload: { step: 1, save: true, saveIndex: 5 } }, "human")).toEqual({ ok: true });
    expect(v().commands.map((c: any) => c.kind)).toEqual(["save", "select"]);
    expect(v().confirming).toBe(null);
    // a footswitch on the pedal makes an open question moot
    rt.submit(0, { name: "confirm", payload: { from: "deck", on: true } }, "human");
    rt.submit(0, { name: "switched", payload: { index: 9 } }, "board");
    expect(v().confirming).toBe(null);
    // closing someone else's question does nothing; nonsense is refused
    rt.submit(0, { name: "confirm", payload: { from: "board", on: true } }, "board");
    rt.submit(0, { name: "confirm", payload: { from: "deck", on: false } }, "human");
    expect(v().confirming).toBe("board");
    expect(rt.submit(0, { name: "confirm", payload: { from: "nobody", on: true } }, "human")).toEqual({ ok: false, reason: "Unknown question" });
  });

  it("lets the board take over the question of a phone that is gone, and only then (E-047)", () => {
    const { rt } = connected();
    const view = () => rt.boardView() as any, confirm = (p: object, who: "human" | "board" = "board") => (rt.submit(0, { name: "confirm", payload: p }, who) as any).ok;
    expect(confirm({ from: "deck", on: true, wants: { index: 9 } }, "human")).toBe(true);
    expect(view()).toMatchObject({ confirming: "deck", wants: { index: 9 } });
    expect(confirm({ from: "board", on: true })).toBe(false);
    expect(confirm({ from: "board", on: true, takeOver: true })).toBe(true);
    expect(view()).toMatchObject({ confirming: "board", wants: null });
    expect(view().commands).toEqual([]); // nothing is saved or switched by that
    // the phone is back: it can neither answer nor close what the board asks now, nor take it over
    expect((rt.submit(0, { name: "select", payload: { index: 9, save: true, saveIndex: view().pedal.current } }, "human") as any).ok).toBe(false);
    expect(confirm({ from: "deck", on: true, takeOver: true }, "human")).toBe(false);
    confirm({ from: "deck", on: false }, "human");
    expect(view().confirming).toBe("board");
    expect(confirm({ from: "board", on: false })).toBe(true);
    // what the question is about: a preset or a configuration, nothing else
    for (const [wants, kept] of [[{ config: "c1" }, { config: "c1" }], [{ index: 9999 }, null], ["x", null], [undefined, null]] as const) {
      confirm({ from: "deck", on: true, wants }, "human");
      expect(view().wants).toEqual(kept);
      confirm({ from: "deck", on: false }, "human");
      expect(view()).toMatchObject({ confirming: null, wants: null });
    }
  });

  it("replaces every configuration with a file's, settling slots and footswitches, and refuses a file of nothing usable (E-023)", () => {
    const { rt } = connected();
    rt.submit(0, { name: "capture", payload: { config: config("old", { slot: 0 }) } }, "board");
    const list = [config("a", { slot: 2, trigger: 5 }), config("b", { slot: 2 }), config("a"), { id: "bad id!" }];
    expect(rt.submit(0, { name: "configs", payload: { list, replace: true } }, "board")).toEqual({ ok: true });
    const configs = (rt.boardView() as any).configs;
    expect(configs.map((c: any) => [c.id, c.slot, c.trigger])).toEqual([["a", null, 5], ["b", 2, null]]);
    expect(rt.submit(0, { name: "configs", payload: { list: [{ id: "x" }], replace: true } }, "board")).toEqual({ ok: false, reason: "The file holds no configurations this game can use" });
    // a file of none, or no list at all, would wipe every configuration kept: refused, nothing changes (E-034)
    const before = JSON.stringify(rt.state);
    expect(rt.submit(0, { name: "configs", payload: { list: [], replace: true } }, "board")).toEqual({ ok: false, reason: "The file holds no configurations" });
    for (const payload of [{ replace: true }, { list: "a", replace: true }, { list: null, replace: true }]) {
      expect(rt.submit(0, { name: "configs", payload }, "board"), JSON.stringify(payload)).toEqual({ ok: false, reason: "That is not a list of configurations" });
    }
    expect(JSON.stringify(rt.state)).toBe(before);
    expect((rt.boardView() as any).configs.map((c: any) => c.id)).toEqual(["a", "b"]);
  });

  it("saves only the preset the phone asked about, and says which in the queued save (E-034)", () => {
    const { rt } = connected();
    const v = () => rt.boardView() as any;
    rt.submit(0, { name: "capture", payload: { config: config("a", { preset: 9 }) } }, "board");
    // the phone asked about 2A (5); the pedal switched to 2B meanwhile: "Save and switch" is refused and changes nothing
    expect(rt.submit(0, { name: "confirm", payload: { from: "deck", on: true } }, "human")).toEqual({ ok: true });
    rt.submit(0, { name: "pedal", payload: { current: 6 } }, "board");
    const before = JSON.stringify(rt.state);
    for (const intent of [{ name: "select", payload: { step: 1, save: true, saveIndex: 5 } }, { name: "apply", payload: { id: "a", save: true, saveIndex: 5 } }]) {
      expect(rt.submit(0, intent, "human")).toEqual({ ok: false, reason: "The question was about another preset: the pedal has switched" });
    }
    expect(rt.submit(0, { name: "select", payload: { step: 1, save: true, saveIndex: "6" } }, "human")).toMatchObject({ ok: false });
    expect(JSON.stringify(rt.state)).toBe(before);
    expect(v().commands).toEqual([]);
    // about the preset that plays: the board gets a save naming it, then the switch
    expect(rt.submit(0, { name: "select", payload: { step: 1, save: true, saveIndex: 6 } }, "human")).toEqual({ ok: true });
    expect(v().commands.map(({ n, ...c }: any) => c)).toEqual([{ kind: "save", index: 6 }, { kind: "select", index: 7 }]);
    expect(v().confirming).toBe(null);
    // a save without the preset it is about is refused and changes nothing (E-037)
    const asked = JSON.stringify(rt.state);
    expect(rt.submit(0, { name: "select", payload: { step: 1, save: true } }, "human")).toEqual({ ok: false, reason: "Which preset to save is missing" });
    expect(JSON.stringify(rt.state)).toBe(asked);
  });

  it("keeps the modules' values the board reports with the chain, and drops malformed ones (E-024)", () => {
    const { rt } = connected();
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const withValues = chain.map((m, s) => (s === 2 ? { ...m, values } : s === 3 ? { ...m, values: [1, 2] } : m));
    expect(rt.submit(0, { name: "pedal", payload: { chain: withValues } }, "board")).toEqual({ ok: true });
    const got = (rt.boardView() as any).pedal.chain;
    expect(got[2].values).toEqual(values);
    expect(got[3].values).toBeUndefined();
  });

  it("wraps around the 200 presets", () => {
    const { rt } = connected();
    rt.submit(0, { name: "select", payload: { index: 200 } }, "human");
    rt.submit(0, { name: "select", payload: { step: 1 } }, "human");
    expect((rt.boardView() as any).pedal.current).toBe(1);
  });

  it("refuses commands while the pedal is not connected", () => {
    const { rt } = start(game, 1, {}, 1, one());
    const r = rt.submit(0, { name: "select", payload: { step: 1 } }, "human");
    expect(r).toEqual({ ok: false, reason: "The pedal is not connected" });
  });

  it("keeps configurations: captured on the board, recalled from the phone, one per quick slot and trigger", () => {
    const { rt } = connected();
    expect(rt.submit(0, { name: "capture", payload: { config: config("a", { slot: 0, trigger: 5 }) } }, "board")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "capture", payload: { config: config("b", { slot: 0 }) } }, "board")).toEqual({ ok: true });
    let v = rt.boardView() as any;
    // b took quick slot 1 from a; a keeps its trigger
    expect(v.configs.map((c: any) => [c.id, c.slot, c.trigger])).toEqual([["a", null, 5], ["b", 0, null]]);
    expect(rt.submit(0, { name: "edit", payload: { id: "a", name: "Solo", slot: 1 } }, "human")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "apply", payload: { id: "a" } }, "human")).toEqual({ ok: true });
    v = rt.boardView() as any;
    expect(v.configs[0]).toMatchObject({ id: "a", name: "Solo", slot: 1 });
    expect(v.commands.at(-1)).toMatchObject({ kind: "apply", config: { id: "a", name: "Solo" } });
    expect(rt.submit(0, { name: "edit", payload: { id: "b", remove: true } }, "human")).toEqual({ ok: true });
    expect((rt.boardView() as any).configs.map((c: any) => c.id)).toEqual(["a"]);
  });

  it("refuses malformed configurations and edits with words for people", () => {
    const { rt } = connected();
    for (const intent of [
      { name: "capture", payload: { config: { id: "../x", modules: {} } } },
      { name: "capture", payload: { config: config("c", { modules: { "9": snap(true, 1) } }) } },
      { name: "capture", payload: { config: config("c", { modules: { "1": { on: true, type: 1, values: [1] } } }) } },
      { name: "capture", payload: { config: config("c", { slot: 8 }) } },
      { name: "edit", payload: { id: "nope" } },
      { name: "apply", payload: { id: "nope" } },
      { name: "click", payload: { bpm: 1000 } },
      { name: "dance", payload: null },
    ]) {
      const r = rt.submit(0, intent, "human");
      expect(r.ok, JSON.stringify(intent)).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(/^[A-Z]/);
    }
  });

  it("takes the phone's stored configurations once, keeping the ones made before", () => {
    const { rt } = connected();
    rt.submit(0, { name: "capture", payload: { config: config("new", { slot: 2 }) } }, "board");
    expect(rt.submit(0, { name: "configs", payload: { list: [config("old", { slot: 2, trigger: 7 }), config("new"), { bad: true }] } }, "human")).toEqual({ ok: true });
    const v = rt.boardView() as any;
    expect(v.synced).toBe(true);
    expect(v.configs.map((c: any) => [c.id, c.slot, c.trigger])).toEqual([["new", 2, null], ["old", null, 7]]);
    rt.submit(0, { name: "configs", payload: { list: [config("late")] } }, "human");
    expect((rt.boardView() as any).configs).toHaveLength(2);
  });

  it("takes the table's configurations from the board, a phone's old ones on top, and keeps them when the seat changes hands (E-017)", () => {
    const { rt } = connected();
    const ids = () => (rt.boardView() as any).configs.map((c: any) => [c.id, c.slot, c.trigger]);
    expect(rt.boardView()).toMatchObject({ synced: false, shared: false });
    rt.submit(0, { name: "capture", payload: { config: config("new", { slot: 2 }) } }, "board"); // before the table's came
    // a phone's old ones wait for the table's
    rt.submit(0, { name: "configs", payload: { list: [config("phone-early")], merge: true } }, "human");
    expect(ids()).toEqual([["new", 2, null], ["phone-early", null, null]]); // (taken as the first list: no table's yet)
    expect(rt.submit(0, { name: "configs", payload: { list: [config("table-a", { slot: 2, trigger: 7 }), config("new"), { bad: true }], shared: true } }, "board")).toEqual({ ok: true });
    expect(rt.boardView()).toMatchObject({ synced: true, shared: true });
    expect(ids()).toEqual([["new", 2, null], ["phone-early", null, null], ["table-a", null, 7]]);
    // the table's come once; a phone's old ones are added once they are here, without taking a slot that is in use
    rt.submit(0, { name: "configs", payload: { list: [config("table-late")], shared: true } }, "board");
    rt.submit(0, { name: "configs", payload: { list: [config("no-merge")] } }, "human");
    expect(ids()).toHaveLength(3);
    rt.submit(0, { name: "configs", payload: { list: [config("phone-old", { slot: 2, trigger: 9 }), config("table-a")], merge: true } }, "human");
    expect(ids()).toEqual([["new", 2, null], ["phone-early", null, null], ["table-a", null, 7], ["phone-old", null, 9]]);
    const before = rt.state;
    rt.submit(0, { name: "configs", payload: { list: [config("phone-old")], merge: true } }, "human"); // again: nothing new
    expect(rt.state).toBe(before);
    // another person at the table: the table's configurations stay; the last player's commands and counts end
    rt.submit(0, { name: "apply", payload: { id: "new" } }, "human");
    rt.seatChanged({ seat: 0, playerId: "p9", name: "Zoe", kind: "human", edge: "south" });
    const st = rt.state as any;
    expect(st).toMatchObject({ player: "Zoe", shared: true, synced: true, commands: [], stats: { recalls: 0, applied: 0, switched: 0, captured: 0 } });
    expect(st.configs.map((c: any) => c.id)).toEqual(["new", "phone-early", "table-a", "phone-old"]);
  });

  it("counts footswitch selections and the configurations they applied", () => {
    const { rt } = connected();
    rt.submit(0, { name: "capture", payload: { config: config("a", { trigger: 9 }) } }, "board");
    expect(rt.submit(0, { name: "switched", payload: { index: 9, config: "a" } }, "board")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "switched", payload: { index: 10 } }, "board")).toEqual({ ok: true });
    expect((rt.boardView() as any).pedal.current).toBe(10);
    expect((rt.state as any).stats).toMatchObject({ switched: 2, applied: 1 });
  });

  it("edits a configuration field by field: a field left out stays, null clears it, a bad slot is refused", () => {
    const { rt } = connected();
    rt.submit(0, { name: "capture", payload: { config: config("a", { slot: 2, trigger: 5 }) } }, "board");
    const cfg = () => (rt.state as any).configs.find((c: any) => c.id === "a");
    expect(rt.submit(0, { name: "edit", payload: { id: "a", name: "Solo" } }, "human")).toEqual({ ok: true });
    expect(cfg()).toMatchObject({ name: "Solo", slot: 2, trigger: 5 });
    expect(rt.submit(0, { name: "edit", payload: { id: "a", slot: null } }, "human")).toEqual({ ok: true });
    expect(cfg()).toMatchObject({ slot: null, trigger: 5 });
    for (const payload of [{ id: "a", slot: 8 }, { id: "a", trigger: 0 }, { id: "a", slot: "2" }]) {
      expect(rt.submit(0, { name: "edit", payload }, "human"), JSON.stringify(payload)).toMatchObject({ ok: false });
    }
    expect(cfg()).toMatchObject({ name: "Solo", slot: null, trigger: 5 });
  });

  it("starts the click while following a drum machine outside the click's own range", () => {
    const { rt } = connected();
    rt.submit(0, { name: "pedal", payload: { rhythm: { playing: true, mode: 0, style: 1, volume: 5, bpm: 320 } } }, "board");
    rt.submit(0, { name: "click", payload: { follow: true } }, "human");
    expect((rt.boardView() as any).tempo).toBe(320);
    // what the phone's Start sends while following: no tempo of its own
    expect(rt.submit(0, { name: "click", payload: { on: true } }, "human")).toEqual({ ok: true });
    expect((rt.boardView() as any)).toMatchObject({ click: { on: true, follow: true }, tempo: 320 });
  });

  it("takes only models and values the pedal has into a configuration, whatever a file holds (E-045)", () => {
    const { rt } = connected();
    const values = (v: number) => Array(10).fill(v);
    const bad = config("bad", { modules: { "2": { on: true, type: 200, values: values(50) } } });
    expect(rt.submit(0, { name: "capture", payload: { config: bad } }, "board")).toMatchObject({ ok: false });
    const wild = config("wild", { modules: { "2": { on: true, type: 0, values: values(65535) }, "7": { on: true, type: 0, values: values(0) } } });
    rt.submit(0, { name: "configs", payload: { list: [bad, wild], replace: true } }, "board");
    const kept = (rt.boardView() as any).configs;
    expect(kept.map((c: any) => c.id)).toEqual(["wild"]);
    for (const [slot, m] of Object.entries<any>(kept[0].modules)) for (const p of model(Number(slot), m.type)!.params) {
      const [lo, hi] = rawRange(p);
      expect(m.values[p.pos], `${slot} ${p.name}`).toBeGreaterThanOrEqual(lo);
      expect(m.values[p.pos], `${slot} ${p.name}`).toBeLessThanOrEqual(hi);
    }
    expect(kept[0].modules["2"].values.slice(6)).toEqual([0, 0, 0, 0]); // no AMP model uses these
    // what the board saves from the pedal stays as it is
    expect(withinCatalog(1, { on: false, type: 3, values: [100, 0, 50, 0, 0, 0, 0, 0, 0, 0] })).toEqual({ on: false, type: 3, values: [100, 0, 50, 0, 0, 0, 0, 0, 0, 0] });
  });

  it("keeps the board's longest sentence about the pedal whole for the phone (E-045)", () => {
    const { rt } = connected();
    // what the board says by state (STATES in board.js), as status() reports it: "title — text"
    const src = readFileSync(`${ROOT}/games/ge150-pro/board.js`, "utf8");
    const said = [...src.matchAll(/\{ title: "([^"]+)",\s*text: (?:"([^"]*)"|`([^`]*)`)/g)].map((m) => `${m[1]} — ${(m[2] ?? m[3]).replace("${MIN_FIRMWARE}", "V2.1.2")}`);
    expect(said.length).toBe(10);
    for (const text of said) {
      rt.submit(0, { name: "pedal", payload: { text } }, "board");
      expect((rt.boardView() as any).pedal.text).toBe(text.trim());
    }
  });

  it("describes the click with the tempo it plays: the drum machine's while following it (E-045)", () => {
    const { rt } = connected();
    rt.submit(0, { name: "pedal", payload: { rhythm: { playing: true, mode: 0, style: 3, volume: 8, bpm: 123 } } }, "board");
    const said = (payload: Record<string, unknown>) => {
      const before = rt.state;
      rt.submit(0, { name: "click", payload }, "human");
      return (game.def.describe as any)({ kind: "intent", accepted: true, intent: { name: "click", payload }, before, after: rt.state }).text;
    };
    expect(said({ on: true })).toBe("click at 123 BPM");
    expect(said({ bpm: 96, follow: false })).toBe("click at 96 BPM");
  });

  it("runs the table's click: start counts a run, tempo and beats in range", () => {
    const { rt } = connected();
    expect(rt.submit(0, { name: "click", payload: { on: true, bpm: 96, beats: 3, follow: false } }, "human")).toEqual({ ok: true });
    expect((rt.boardView() as any).click).toEqual({ on: true, bpm: 96, beats: 3, follow: false, run: 1 });
    rt.submit(0, { name: "click", payload: { bpm: 120 } }, "human");
    expect((rt.boardView() as any).click).toMatchObject({ on: true, bpm: 120, run: 1 });
    rt.submit(0, { name: "click", payload: { on: false } }, "human");
    rt.submit(0, { name: "click", payload: { on: true } }, "human");
    expect((rt.boardView() as any).click.run).toBe(2);
  });

  it("ends on Finish with a summary, stops the click, and replays exactly", () => {
    const { rt, clock } = connected();
    rt.submit(0, { name: "capture", payload: { config: config("a", { slot: 0 }) } }, "board");
    rt.submit(0, { name: "click", payload: { on: true } }, "human");
    wait(clock, 4 * 60_000);
    rt.submit(0, { name: "apply", payload: { id: "a" } }, "human");
    rt.submit(0, { name: "apply", payload: { id: "a" } }, "human");
    wait(clock, 60_000);
    expect(rt.submit(0, { name: "finish", payload: {} }, "human")).toEqual({ ok: true });
    expect(rt.over).toBe(true);
    const over = game.def.isOver(rt.state) as any;
    expect(over.text).toBe("Ann played for five minutes and recalled two configurations from the phone and saved one new configuration.");
    expect((rt.boardView() as any).click.on).toBe(false);
    expect(replaysExactly(game, rt)).toBe(true);
  });

  it("starts over with the new player's own configurations when the seat changes hands", () => {
    const { rt } = connected();
    rt.submit(0, { name: "capture", payload: { config: config("a") } }, "board");
    rt.submit(0, { name: "apply", payload: { id: "a" } }, "human"); // queued, not yet carried out by the board
    rt.seatChanged({ seat: 0, playerId: "p9", name: "Zoe", kind: "human", edge: "south" });
    const st = rt.state as any;
    expect(st.player).toBe("Zoe");
    expect(st.configs).toEqual([]);
    expect(st.synced).toBe(false);
    // the last player's queued command and counts do not carry over; numbering goes on (the board skips done ones)
    expect(st.commands).toEqual([]);
    expect(st.stats).toEqual({ recalls: 0, applied: 0, switched: 0, captured: 0 });
    rt.submit(0, { name: "select", payload: { index: 7 } }, "human");
    expect((rt.state as any).commands[0].n).toBe(2);
  });
});

describe("what the rules share with the protocol library", () => {
  it("gives board and phone the click's tempo: the drum machine's when following it, else its own", () => {
    const { rt } = connected();
    rt.submit(0, { name: "pedal", payload: { rhythm: { playing: true, mode: 0, style: 3, volume: 8, bpm: 123 } } }, "board");
    rt.submit(0, { name: "click", payload: { bpm: 96, follow: true } }, "human");
    expect((rt.boardView() as any).tempo).toBe(123);
    rt.submit(0, { name: "click", payload: { follow: false } }, "human");
    expect((rt.boardView() as any).tempo).toBe(96);
    expect((rt.view(0) as any).quickSlots).toBe(8);
  });
});
