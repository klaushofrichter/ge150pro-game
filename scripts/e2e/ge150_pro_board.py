"""Browser check of the board alone (E-045): board.js with the simulated pedal (fake_pedal.js) and a small stand-in for
the table, for moments a whole table cannot be brought to at will: a footswitch while a window is open, a store the
pedal does not confirm, an edit between two messages, a table that does not answer, a remote player's board.
  python3 scripts/e2e/ge150_pro_board.py out/
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(1, os.path.join(ROOT, ".games-service", "scripts", "e2e"))
from playwright.sync_api import sync_playwright  # noqa: E402
from common import errors, start_table, wait, watch  # noqa: E402
from game_check import FAKE, launch, sent  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8094
BASE = f"http://127.0.0.1:{PORT}"
STUB = "<!doctype html><meta charset=utf-8><title>board</title><style>[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0}</style><div id=game style='position:relative;width:1920px;height:1080px'></div>"
# The table's part: the view the rules would give, and what they do with the board's reports (rules.ts has its own tests).
TABLE = """async (over) => {
  const names = Array.from({ length: 200 }, (_, i) => `Preset ${i + 1}`);
  const view = { seat: 0, player: "Klaus", done: false, synced: true, shared: false, commands: [], configs: [], confirming: null,
    pedal: { connected: false, text: "", current: 0, names: names.map(() => ""), chain: [], modified: false, rhythm: null, exp: null },
    click: { on: false, bpm: 100, follow: true, beats: 4, run: 0 }, tempo: 100, quickSlots: 8 };
  const info = { controlSeats: [0], players: [{ seat: 0, name: "Klaus", connected: true }], seatPositions: { 0: { x: 960, y: 1060, rot: 0 } }, rotation: 0, prefs: {}, colors: {}, ...over };
  const t = (window.T = { view, info, acts: [], down: false, n: 1 });
  t.update = () => t.inst.update(structuredClone(view), [], info);
  const later = () => setTimeout(() => t.inst && t.update(), 5);
  const act = async (_seat, name, p) => {
    t.acts.push([name, p, t.down]);
    if (t.down) return { ok: false, reason: "no connection" };
    if (name === "pedal") Object.assign(view.pedal, p);
    if (name === "done") view.commands = view.commands.filter((c) => c.n > p.n);
    if (name === "confirm") view.confirming = p.on ? p.from : null;
    if (name === "capture") view.configs.push({ ...p.config, tags: [] });
    if (name === "switched") view.pedal.current = p.index;
    later();
    return { ok: true };
  };
  t.command = (...cs) => {
    for (const c of cs) {
      if (c.index && c.kind === "select") view.pedal.current = c.index;
      view.commands.push({ ...c, n: t.n++ });
    }
    t.update();
  };
  t.end = () => { const i = t.inst; t.inst = null; i.destroy(); };
  const mod = await import("/games/ge150-pro/board.js");
  t.inst = mod.mount(document.getElementById("game"), { assetUrl: (f) => `/games/ge150-pro/assets/${f}`, act });
  t.update();
}"""
CURRENT = "() => window.__pedal.state.current"


def main():
    proc = start_table(PORT, TABLE_KEY="k", GAMES_DIR=os.path.join(ROOT, "games"), PUBLIC_URL=BASE)
    try:
        with sync_playwright() as p:
            browser = launch(p)
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080})
            ctx.set_default_timeout(6000)
            ctx.add_init_script(FAKE)
            ctx.route(BASE + "/stub", lambda r: r.fulfill(content_type="text/html", body=STUB))

            def board(connects=True, **info):
                b = ctx.new_page()
                watch(b, "board")
                b.goto(BASE + "/stub")
                b.evaluate(TABLE, info)
                if connects:
                    wait(lambda: b.locator(".gp-dot[data-state=on]").count() and "Preset 5" in b.locator(".gp-name").inner_text(), 15, "the board to connect")
                    b.wait_for_timeout(300)  # (the connect's reads are over)
                return b

            name = lambda b: b.locator(".gp-name").inner_text()
            bar = lambda b: b.locator(".gp-conn-text").inner_text()
            press = lambda b, i: b.evaluate("(i) => window.__pedal.press(i)", i)
            edit = lambda b, slot=1: b.locator(f".gp-power[data-power='{slot}']").first.click()

            def save_sheet():
                """Save preset… for 2A, and the footswitch selects 5D before the tap: nothing is stored."""
                b = board()
                b.locator(".gp-save").click()
                press(b, 20)
                wait(lambda: "Preset 20" in name(b), 5, "the board to follow the footswitch")
                b.locator(".gp-sheet .gp-yes").click()
                wait(lambda: "not saved" in bar(b), 5, "the board to say that nothing was saved")
                assert sent(b, 0xC3) == 0, "a slot nobody was asked about was written"

            def save_and_switch():
                """The pedal does not confirm the store: no switch, on the board and for the phone, and it is said."""
                b = board(prefs={"confirm": True})
                b.evaluate("() => (window.__pedal.opts.noAck = true)")
                edit(b)
                wait(lambda: name(b).endswith("*"), 5, "the unsaved mark")
                b.locator(".gp-preset[data-index='6']").click()
                b.locator(".gp-sheet .gp-yes").click()
                wait(lambda: "did not confirm" in bar(b), 6, "the board to say that the save failed")
                b.wait_for_timeout(500)
                assert sent(b, 0x96) == 0 and name(b).endswith("*"), "switched although the changes were not saved"
                b.evaluate("() => T.command({ kind: 'save', index: 5 }, { kind: 'select', index: 6 })")
                wait(lambda: sent(b, 0xC3) == 2, 5, "the phone's save")
                wait(lambda: b.evaluate("() => T.view.commands.length") == 0, 6, "the phone's commands to be done")
                wait(lambda: b.evaluate("() => T.view.pedal.current") == 5, 5, "the table to show the preset that plays")
                assert sent(b, 0x96) == 0, "the phone's switch went ahead without the save"
                b.evaluate("() => { window.__pedal.opts.noAck = false; T.command({ kind: 'save', index: 5 }, { kind: 'select', index: 6 }); }")
                wait(lambda: b.evaluate(CURRENT) == 6, 5, "a confirmed save to switch")

            def edit_after_select():
                """An edit right after a selection stays on the board, marked unsaved, as the pedal has it."""
                b = board()
                b.locator(".gp-preset[data-index='6']").click()
                b.wait_for_timeout(100)
                edit(b, 0)
                b.wait_for_timeout(1200)
                has = b.evaluate("() => window.__pedal.state.live[0].on")
                shows = b.locator(".gp-chain .gp-power[data-power='0']").get_attribute("aria-pressed") == "true"
                assert has == shows and "Preset 6 *" == name(b), f"the pedal has {has}, the board shows {shows}: {name(b)}"
                # the same footswitch again loads the stored preset again
                press(b, 6)
                wait(lambda: name(b) == "Preset 6", 5, "the stored preset after its footswitch")

            def phone_gone():
                """The phone goes away with its question open: the board asks it, after a moment, and waits for an answer."""
                b = board(prefs={"confirm": True})
                sheet = b.locator(".gp-sheet .gp-discard")
                asks = lambda wants, here: b.evaluate("([w, c]) => { T.view.confirming = 'deck'; T.view.wants = w; T.info.players[0].connected = c; T.update(); }", [wants, here])
                edit(b)
                wait(lambda: name(b).endswith("*"), 5, "the unsaved mark")
                at = b.evaluate(CURRENT)
                asks({"index": 6}, False)
                b.wait_for_timeout(2000)
                asks({"index": 6}, True)  # back after a moment: the question stays on the phone
                b.wait_for_timeout(4500)
                assert sheet.is_hidden(), "the board took a question the phone can answer"
                asks({"index": 6}, False)
                wait(lambda: sheet.is_visible(), 8, "the board to ask in the phone's place")
                assert b.evaluate(CURRENT) == at and sent(b, 0xC3) == 0, "something happened without an answer"
                b.locator(".gp-sheet .gp-yes").click()
                wait(lambda: b.evaluate(CURRENT) == 6, 6, "Save and switch to switch")
                assert sent(b, 0xC3) == 1, "Save and switch stores the preset once"
                asks({"config": "gone"}, False)
                wait(lambda: b.evaluate("() => T.acts.some(([n, p]) => n === 'confirm' && p.from === 'deck' && !p.on)"), 8, "a question about a deleted configuration to close")
                assert sheet.is_hidden()

            def turned_fader():
                """On a board turned to a north player a fader follows the finger."""
                b = board(rotation=180)
                track = b.locator(".gp-f-track").first
                r = track.bounding_box()
                for part in (0.1, 0.8):
                    b.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] * part)
                    b.wait_for_timeout(200)
                    k = track.locator(".gp-f-knob").bounding_box()
                    at = (k["y"] + k["height"] / 2 - r["y"]) / r["height"]
                    assert abs(at - part) < 0.08, f"touched at {part}, the knob is at {at:.2f}"
                b.wait_for_timeout(200)
                assert b.evaluate("() => window.__pedal.state.live[2].values[0]") == 80, "the pedal's value (the low end is at the top)"

            def remote_board():
                """A remote player's own board has their seat, and leaves a pedal on that computer alone."""
                b = board(connects=False, remote=True)
                b.wait_for_timeout(1200)
                assert b.evaluate("() => window.__pedal.log.length") == 0, "a remote board talks to a pedal"
                assert b.evaluate("() => T.acts.length") == 0, b.evaluate("() => T.acts")
                assert b.locator(".gp-away").is_visible() and b.locator(".gp-connect").is_hidden(), "the remote board's note"

            def ended_while_choosing():
                """The game ends while the device chooser is open: the board of that game stays off the pedal."""
                b = board()
                b.locator(".gp-dot").click()
                b.locator(".gp-sheet .gp-yes").click()
                b.evaluate("() => { window.__pedal.log.length = 0; window.__pedal.opts.choose = () => new Promise((r) => (window.pick = r)); }")
                b.locator(".gp-connect").click()
                wait(lambda: b.evaluate("() => !!window.pick"), 5, "the chooser")
                b.evaluate("() => { T.end(); window.pick(true); }")
                b.wait_for_timeout(600)
                assert b.evaluate("() => window.__pedal.log.length") == 0, "a closed board connected to the pedal"

            def chooser_cancelled():
                """After Disconnect the chooser is opened and closed again: the pedal stays free for another program."""
                b = board()
                b.locator(".gp-dot").click()
                b.locator(".gp-sheet .gp-yes").click()
                b.evaluate("() => { window.__pedal.log.length = 0; window.__pedal.opts.choose = async () => false; }")
                b.locator(".gp-connect").click()
                wait(lambda: "No pedal chosen" in bar(b), 5, "the board to say that none was chosen")
                b.evaluate("() => T.update()")
                b.wait_for_timeout(600)
                assert b.evaluate("() => window.__pedal.log.length") == 0 and "Connected" not in bar(b), "the board took the pedal back"
                b.evaluate("() => (window.__pedal.opts.choose = undefined)")
                b.locator(".gp-connect").click()
                wait(lambda: bar(b) == "Connected", 15, "a choice to connect")

            def edit_while_saving():
                """An edit between the store and its acknowledgement is not saved, and keeps its mark."""
                b = board()
                b.evaluate("() => (window.__pedal.opts.ackMs = 700)")
                b.locator(".gp-save").click()
                b.locator(".gp-sheet .gp-yes").click()
                wait(lambda: sent(b, 0xC3) == 1, 5, "the store")
                edit(b)
                b.wait_for_timeout(1400)
                assert name(b) == "Preset 5 *", f"{name(b)}: the slot does not hold this edit"
                assert b.evaluate("() => window.__pedal.state.live[1].on") is True, "the pedal plays the edit"

            def capture_sheet():
                """Save configuration… keeps the preset and the sound the sheet was opened for."""
                b = board()
                edit(b)
                b.wait_for_timeout(200)
                b.locator(".gp-tab[data-tab=configs]").click()
                b.locator(".gp-capture").click()
                press(b, 20)
                wait(lambda: "Preset 20" in name(b), 5, "the board to follow the footswitch")
                b.locator(".gp-chip[data-opt=trigger]").click()
                b.locator(".gp-sheet .gp-yes").click()
                c = wait(lambda: b.evaluate("() => T.view.configs[0]"), 5, "the configuration")
                assert c["trigger"] == 5 and c["name"].endswith("2A") and c["modules"]["1"]["on"] is True, c

            def quick_presses():
                """Two quick presses of the phone's ▶: the board never reports the first preset after the second press."""
                b = board()
                b.evaluate("() => { T.acts.length = 0; T.command({ kind: 'select', index: 6 }); setTimeout(() => T.command({ kind: 'select', index: 7 }), 60); }")
                wait(lambda: b.evaluate(CURRENT) == 7, 5, "the second preset")
                b.wait_for_timeout(900)
                said = b.evaluate("() => T.acts.filter((a) => a[0] === 'pedal' && 'current' in a[1]).map((a) => a[1].current)")
                assert 6 not in said and b.evaluate("() => T.view.pedal.current") == 7, f"reported {said}"

            def table_away():
                """A footswitch while the table does not answer: reported with the next update."""
                b = board()
                b.evaluate("() => (T.down = true)")
                press(b, 20)
                b.wait_for_timeout(500)
                assert b.evaluate("() => T.view.pedal.current") == 5
                b.evaluate("() => { T.down = false; T.update(); }")
                wait(lambda: b.evaluate("() => T.view.pedal.current") == 20, 3, "the table to hear of the preset")

            failed = []
            for check in (save_sheet, save_and_switch, phone_gone, edit_after_select, turned_fader, remote_board, ended_while_choosing,
                          chooser_cancelled, edit_while_saving, capture_sheet, quick_presses, table_away):
                try:
                    check()
                except Exception as e:  # (every check runs: each has its own page)
                    failed.append(f"{check.__name__}: {str(e)[:400]}")
                    ctx.pages[-1].screenshot(path=os.path.join(OUT, f"ge150-pro-board-{check.__name__}.png"))
                for page in ctx.pages:
                    page.close()
            assert not failed, "\n".join(failed)
            assert not errors, f"browser errors: {errors}"
            print("ge150-pro board: ok")
    finally:
        proc.terminate()


if __name__ == "__main__":
    main()
