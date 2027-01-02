"""Browser check for GE150 Pro on a real games-service Table Host: the board page with a simulated pedal
(scripts/e2e/fake_pedal.js replaces WebHID) and one phone at the smallest supported size, 320 x 568.

Checks on the way:
  - no browser console error or uncaught exception, on the board or the phone;
  - the lobby's way in: the player joins, marks ready, the game starts with the player on South;
  - the board connects to the pedal by itself, loads its 200 presets and shows the current one; so does the phone;
  - the board switches a module on and off and moves a fader: the pedal receives the module writes;
  - Save configuration… on the board puts a configuration on quick slot 1 and on the footswitch of the current preset;
  - the phone's quick slot recalls it (the pedal receives it), ▶ selects the next preset (the pedal switches);
  - the pedal's footswitch selecting the trigger preset applies the configuration;
  - the Rhythm tab shows the pedal's drum machine by name and runs the table's click;
  - the phone layout rules of games-service (D-065) on every tab;
  - Finish asks first, then ends with a summary.
  python3 scripts/e2e/ge150_pro.py out/
"""
import json, os, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(1, os.path.join(ROOT, ".games-service", "scripts", "e2e"))
from playwright.sync_api import sync_playwright  # noqa: E402
from common import errors, start_table, wait  # noqa: E402
from game_check import CHECK, TableCheck, launch, sent  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8097
BASE = f"http://127.0.0.1:{PORT}"
KEY = "e2ekey"
T = TableCheck(BASE, KEY, OUT, "ge150-pro", CHECK)
a, shot, check, phone, problems = T.a, T.shot, T.check, T.phone, T.problems


def hold(page, loc, ms=800):
    """A long press with one finger (the mouse stands in for it)."""
    loc.scroll_into_view_if_needed()
    b = loc.bounding_box()
    page.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(ms)
    page.mouse.up()


# A phone whose connection can be taken away for a while, with its page still open (as one that sleeps).
SOCKETS = """(() => { const WS = window.WebSocket; window.__sockets = [];
  window.WebSocket = class extends WS { constructor(...a) { super(...a); window.__sockets.push(this); if (window.__gone) this.close(); } }; })()"""


def main():
    proc = start_table(PORT, TABLE_KEY=KEY, GAMES_DIR=os.path.join(ROOT, "games"), PUBLIC_URL=BASE)
    try:
        with sync_playwright() as p:
            browser = launch(p, "--autoplay-policy=no-user-gesture-required")
            board = T.board(browser)
            board.wait_for_selector("button.tile")
            deck = phone(browser, "Klaus", 320, 568)
            deck.context.add_init_script(SOCKETS)
            deck.reload()
            deck.wait_for_selector(".who h1")
            # A configuration this phone kept in its browser with an earlier version (E-006): with the table's game
            # data (E-017, games-service D-302) it moves to the table once; without, the phone sends it as before.
            old = {"id": "old-phone-config", "name": "From the phone", "slot": 7, "trigger": None, "preset": 9, "modules": {}}
            deck.evaluate("(c) => localStorage.setItem('ge150-pro.configs', JSON.stringify([c]))", old)
            try:
                a("GET", "/game-data")
                kept_by_table = True
            except Exception:
                kept_by_table = False

            def table_configs():
                try:
                    return [c["id"] for c in a("GET", "/game-data/ge150-pro")["data"].get("configs", [])]
                except Exception:
                    return []

            T.start(board, deck)
            st = a("GET", "/state")
            seat = next(x for x in st["players"] if x["name"] == "Klaus")["seat"]
            assert st["seatEdges"][seat] == "south", f"the player sits {st['seatEdges'][seat]}, not south"

            # The board connects by itself (a pedal granted before) and loads the presets.
            wait(lambda: board.locator(".gp-dot[data-state=on]").count(), 20, "the board to connect to the pedal")
            wait(lambda: "Preset 5" in board.locator(".gp-name").inner_text(), 10, "the board to show the current preset")
            assert board.locator(".gp-label").inner_text() == "2A", board.locator(".gp-label").inner_text()
            assert board.locator(".gp-notice").is_hidden(), "no notice once the pedal is connected and supported"
            wait(lambda: "Preset 5" in deck.locator(".gd-name").inner_text(), 10, "the phone to show the current preset")
            shot(board, "board")
            # The settings window during the game (games-service D-326): the running board's items, with Connect the
            # pedal again among them.
            board.click("#settings-button")
            board.locator('.game-settings .row:has-text("Connect the pedal again")').wait_for(timeout=5000)
            assert board.locator('.game-settings .row:has-text("Click volume")').count() == 1, "the click volume is missing"
            board.locator(".overlay [data-close-overlay]").first.click()
            # Turned to North: the connection and Save stay at the top of the screen, clear of the platform's buttons.
            a("POST", "/face", {"edge": "north"})
            wait(lambda: board.locator(".gp-root.gp-north").count(), 5, "the board to turn north")
            time.sleep(0.3)
            for sel in (".gp-conn", ".gp-save"):
                b = board.locator(sel).bounding_box()
                assert b and b["y"] + b["height"] <= 120, f"{sel} stays at the top when turned: {b}"
            shot(board, "board-north")
            a("POST", "/face", {"edge": "south"})
            wait(lambda: not board.locator(".gp-root.gp-north").count(), 5, "the board to turn back south")
            check(deck, "phone Play")
            tabs = deck.locator(".gd-tabs").bounding_box()
            card = deck.locator(".gd-now").bounding_box()
            assert tabs and card and tabs["y"] + tabs["height"] <= card["y"], f"the game's tabs sit above the preset card: {tabs} {card}"
            assert deck.locator(".gd-tab[data-tab=play]").inner_text() == "Preset"
            shot(deck, "phone-play")

            # Edit on the board: DS on/off, then a fader of the open module (AMP).
            before = sent(board, 0x83)
            board.locator(".gp-power[data-power='1']").click()
            wait(lambda: sent(board, 0x83) > before, 5, "the pedal to receive the DS switch")
            on = board.evaluate("() => window.__pedal.state.live[1].on")
            assert on is True, "DS should be on after the tap (preset 5 has it off)"
            before = sent(board, 0x84)
            track = board.locator(".gp-f-track").first
            box = track.bounding_box()
            board.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.8)
            board.mouse.down()
            board.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.2, steps=8)
            board.mouse.up()
            wait(lambda: sent(board, 0x84) > before, 5, "the pedal to receive the AMP fader")
            time.sleep(0.3)  # the fader's last write (sends are throttled) has arrived
            amp = board.evaluate("() => window.__pedal.state.live[2].values[0]")
            assert amp > 50, f"the fader moved AMP's first value up, the pedal has {amp}"
            wait(lambda: board.locator(".gp-name").inner_text().endswith("*"), 5, "the board to mark unsaved changes")

            # Save configuration… on quick slot 1 and on the footswitch of 2A.
            board.locator(".gp-tab[data-tab=configs]").click()
            board.locator(".gp-capture").click()
            board.wait_for_selector(".gp-sheet")
            shot(board, "board-capture")
            board.locator(".gp-chip[data-opt=trigger]").click()
            board.locator(".gp-sheet .gp-yes").click()
            wait(lambda: board.locator(".gp-config").count() == 2, 5, "the new configuration beside the phone's old one on the board")
            wait(lambda: deck.locator(".gd-slot:not(.empty)").count() == 2, 5, "quick slots 1 and 8 on the phone")
            if kept_by_table:
                wait(lambda: len(table_configs()) == 2 and "old-phone-config" in table_configs(), 5, "the table to keep both configurations")
                assert deck.evaluate("() => localStorage.getItem('ge150-pro.configs.moved')") == "1", "the phone did not note that its configuration moved"
                assert len(json.loads(deck.evaluate("() => localStorage.getItem('ge150-pro.configs')"))) == 1, "the phone still writes its own copy"
            else:
                wait(lambda: len(json.loads(deck.evaluate("() => localStorage.getItem('ge150-pro.configs')") or "[]")) == 2, 5, "the phone to keep both configurations")
            name = deck.locator(".gd-slot:not(.empty) b").first.inner_text()
            assert "2A" in name, f"the configuration's name names the preset: {name}"

            # Tapping a configuration's name on the board shows what it sets; Load is there too.
            assert board.locator(".gp-save").inner_text() == "Save preset…"
            board.locator(".gp-config-text", has_text=name).click()
            board.wait_for_selector(".gp-sheet .gp-cfg-mod")
            details = board.locator(".gp-sheet").inner_text()
            assert "DS" in details and "AMP" in details and "GAIN" in details, f"the stored modules and values: {details}"
            assert board.locator(".gp-sheet .gp-yes").inner_text() == "Load"
            assert board.locator(".gp-sheet .gp-cfg-mods.touch-scroll").count() == 1, "the wide scrollbar's list in the window"
            board.wait_for_timeout(300)
            shot(board, "board-config")
            board.locator(".gp-sheet .gp-no").click()
            assert board.locator(".gp-apply").first.inner_text() == "Load"

            # E-024: the preset's name in the middle of the bar; tapping it (board or phone) shows what the preset plays.
            nb = board.locator(".gp-now").bounding_box()
            assert abs(nb["x"] + nb["width"] / 2 - 960) < 40, f"the preset's name is centered: {nb}"
            board.locator(".gp-now").click()
            board.wait_for_selector(".gp-sheet .gp-cfg-mod")
            assert board.locator(".gp-sheet .gp-cfg-mod").count() == 9, "every module of the preset"
            info = board.locator(".gp-sheet").inner_text()
            assert "AMP" in info and "GAIN" in info and "CAB" in info, info
            # E-030: the unsaved DS switch and AMP fader marked with the saved values; Reset beside Close
            assert board.locator(".gp-sheet .gp-cfg-mod.changed").count() == 2, board.locator(".gp-sheet .gp-cfg-mod.changed").count()
            assert board.locator(".gp-sheet .gp-cfg-mod-head .chg").count() == 1 and board.locator(".gp-sheet .gp-cfg-vals .chg").count() >= 1
            assert "saved" in board.locator(".gp-sheet .gp-cfg-vals .chg").first.inner_text()
            assert board.locator(".gp-sheet button").count() == 2 and board.locator(".gp-sheet .gp-reset").is_visible(), "Close and Reset"
            assert board.locator(".gp-sheet .gp-cfg-mods.touch-scroll").count() == 1, "the wide scrollbar's list in the window"
            board.wait_for_timeout(300)
            shot(board, "board-preset-info")
            board.locator(".gp-sheet .gp-no").click()
            # Reset goes back to the saved preset; afterwards only Close
            board.locator(".gp-now").click()
            board.locator(".gp-sheet .gp-reset").click()
            wait(lambda: not board.locator(".gp-name").inner_text().endswith("*"), 5, "Reset to drop the unsaved change")
            wait(lambda: board.evaluate("() => window.__pedal.state.live[1].on") is False, 5, "DS off again, as saved")
            board.locator(".gp-now").click()
            assert board.locator(".gp-sheet button").count() == 1 and board.locator(".gp-sheet .chg").count() == 0, "nothing unsaved: only Close"
            board.locator(".gp-sheet .gp-no").click()
            deck.locator(".gd-now").click()
            wait(lambda: deck.locator(".gd-info-wrap").is_visible(), 5, "the phone's preset window")
            wait(lambda: deck.locator(".gd-info-wrap .gd-info-mod").count() == 9 and "GAIN" in deck.locator(".gd-info-wrap .gd-info-mods").inner_text(), 5, "the modules with values on the phone")
            shot(deck, "phone-preset-info")
            deck.locator(".gd-info-close").click()

            # E-023: all configurations to one file and back; X asks before deleting, on the board and the phone.
            board.locator(".gp-file-save").click()
            with board.expect_download() as dl:
                board.locator(".gp-sheet .gp-yes").click()
            saved = json.loads(open(dl.value.path()).read())
            assert saved["format"] == "ge150-pro-configurations" and len(saved["configs"]) == 2, saved
            board.locator(".gp-delete").first.click()
            board.wait_for_selector(".gp-sheet .gp-yes")
            assert "Delete" in board.locator(".gp-sheet-title").inner_text()
            board.locator(".gp-sheet .gp-no").click()
            assert board.locator(".gp-config").count() == 2, "Cancel keeps the configuration"
            board.locator(".gp-delete").first.click()
            board.locator(".gp-sheet .gp-yes").click()
            wait(lambda: board.locator(".gp-config").count() == 1, 5, "the board's delete")
            deck.locator(".gd-tab[data-tab=config]").click()
            # E-031: holding a configuration opens its details with Rename and Remove; a tap loads it
            hold(deck, deck.locator(".gd-slot:not(.empty)").first)
            wait(lambda: deck.locator(".gd-cfg-wrap").is_visible(), 5, "the configuration's details after a long press")
            assert deck.locator(".gd-cfg-mods .gd-info-mod").count() >= 1, deck.locator(".gd-cfg-wrap").inner_text()
            shot(deck, "phone-config-details")
            deck.locator(".gd-cfg-remove").click()
            wait(lambda: deck.locator(".gd-q-wrap").is_visible(), 5, "the phone to ask before removing")
            deck.locator(".gd-del-no").click()
            assert deck.locator(".gd-slot:not(.empty)").count() == 1, "Cancel on the phone keeps it"
            hold(deck, deck.locator(".gd-slot:not(.empty)").first)
            deck.locator(".gd-cfg-remove").click()
            deck.locator(".gd-del-yes").click()
            wait(lambda: board.locator(".gp-config").count() == 0, 5, "the phone's delete")
            deck.locator(".gd-tab[data-tab=play]").click()
            board.locator(".gp-file-input").set_input_files(dl.value.path())
            board.wait_for_selector(".gp-sheet .gp-yes")
            assert "Load 2 configurations" in board.locator(".gp-sheet-title").inner_text()
            board.locator(".gp-sheet .gp-yes").click()
            wait(lambda: board.locator(".gp-config").count() == 2, 5, "the file's configurations back on the board")
            wait(lambda: deck.locator(".gd-slot:not(.empty)").count() == 2, 5, "and on the phone's quick slots")

            # The phone: ▶ selects 2B on the pedal; quick slot 1 recalls the configuration there.
            deck.locator(".gd-next").click()
            wait(lambda: board.evaluate("() => window.__pedal.state.current") == 6, 5, "the pedal to switch to 2B")
            wait(lambda: "Preset 6" in board.locator(".gp-name").inner_text(), 5, "the board to show 2B")
            wait(lambda: "Preset 6" in deck.locator(".gd-name").inner_text(), 5, "the phone to show 2B")
            before = sent(board, 0x83)
            deck.locator(".gd-tab[data-tab=config]").click()
            deck.locator(".gd-slot:not(.empty)").first.click()
            wait(lambda: sent(board, 0x83) > before, 5, "the pedal to receive the recalled configuration")
            assert deck.locator(".gd-cfg-wrap").is_hidden(), "a tap loads, it opens no window"
            deck.locator(".gd-tab[data-tab=play]").click()
            assert board.evaluate("() => window.__pedal.state.live[1].on") is True, "the configuration switches DS on"
            assert board.evaluate("() => window.__pedal.state.live[2].values[0]") == amp, "the configuration sets AMP's value"

            # The footswitch selects 2A on the pedal: the configuration triggered by it is applied.
            board.evaluate("() => window.__pedal.press(6)")  # (another preset first: 2B has DS off again)
            time.sleep(0.3)
            before = sent(board, 0x83)
            board.evaluate("() => window.__pedal.press(5)")
            wait(lambda: sent(board, 0x83) > before, 5, "the footswitch to apply the configuration")
            wait(lambda: "Preset 5" in deck.locator(".gd-name").inner_text(), 5, "the phone to follow the footswitch")

            # A damaged transfer (a bad CRC, then the same report intact): the configuration is applied all the same,
            # and the phone still sees a connected pedal (a passing note on the board, not "not connected").
            board.evaluate("() => window.__pedal.press(6)")
            time.sleep(0.3)
            before = sent(board, 0x83)
            board.evaluate("() => window.__pedal.pressGarbled(5)")
            wait(lambda: sent(board, 0x83) > before, 5, "the footswitch to apply the configuration after a damaged report")
            wait(lambda: "bad CRC" in board.locator(".gp-conn-text").inner_text(), 5, "the board to note the damaged report")
            deck.locator(".gd-tab[data-tab=config]").click()
            status = deck.locator(".gd-status-text").inner_text()
            assert status.startswith("Connected"), f"the phone still sees a connected pedal: {status}"
            deck.locator(".gd-tab[data-tab=play]").click()

            # E-031: favorites on the Preset tab: + adds the playing preset, the card dragged down too; sorted by the
            # grip, − removes, a tap selects; kept on this phone by label. The EXP mode is a badge on the card.
            assert deck.locator(".gd-slots").is_hidden(), "no quick slots on the Preset tab"
            assert deck.locator(".gd-exp-badge").is_visible() and deck.locator(".gd-exp-badge").inner_text().startswith("EXP"), deck.locator(".gd-exp-badge").inner_text()
            deck.locator(".gd-fav-add").click()  # 2A
            wait(lambda: deck.locator(".gd-fav").count() == 1, 5, "the first favorite")
            assert deck.locator(".gd-fav-add").is_disabled(), "a favorite already: no second +"
            deck.locator(".gd-next").click()
            wait(lambda: "Preset 6" in deck.locator(".gd-name").inner_text(), 5, "the phone on 2B")
            card = deck.locator(".gd-now").bounding_box()
            favs = deck.locator(".gd-favs").bounding_box()
            deck.mouse.move(card["x"] + 60, card["y"] + 20)
            deck.mouse.down()
            deck.mouse.move(card["x"] + 60, favs["y"] + 30, steps=10)
            deck.mouse.up()
            wait(lambda: deck.locator(".gd-fav").count() == 2, 5, "the card dragged onto the list")
            assert deck.locator(".gd-info-wrap").is_hidden(), "a drag opens no preset window"
            order = lambda: deck.evaluate("() => [...document.querySelectorAll('.gd-fav b')].map((b) => b.textContent)")
            assert order() == ["2A", "2B"], order()
            g = deck.locator(".gd-fav-grip").nth(1).bounding_box()
            top = deck.locator(".gd-fav").nth(0).bounding_box()
            deck.mouse.move(g["x"] + g["width"] / 2, g["y"] + g["height"] / 2)
            deck.mouse.down()
            deck.mouse.move(g["x"] + g["width"] / 2, top["y"] + top["height"] - 4, steps=4)
            # E-045: the pedal's reports during the drag (here an edit marks 2B as modified) leave the list alone
            board.locator(".gp-power[data-power='1']").click()
            wait(lambda: deck.locator(".gd-name").inner_text().endswith("*"), 5, "the unsaved mark on the phone")
            deck.mouse.move(g["x"] + g["width"] / 2, top["y"] + 4, steps=4)
            deck.mouse.up()
            wait(lambda: order() == ["2B", "2A"], 5, "2B sorted to the top")
            assert deck.evaluate("() => localStorage.getItem('ge150-pro.favorites')") == '["2B","2A"]'
            shot(deck, "phone-favorites")
            deck.locator(".gd-fav-pick[data-index='5']").click()
            wait(lambda: board.evaluate("() => window.__pedal.state.current") == 5, 5, "the favorite selects 2A")
            time.sleep(0.8)  # (the pedal loads it, the board reads it back)
            deck.locator(".gd-fav-del[data-index='6']").click()
            wait(lambda: order() == ["2A"], 5, "− removes 2B")

            # E-021: with "Confirm when changing presets after edits" on, a switch with unsaved changes asks first, on
            # the screen it was asked for; the other screen cannot switch meanwhile.
            a("POST", "/game/prefs", {"prefs": {"confirm": True}})
            board.locator(".gp-tab[data-tab=presets]").click()
            board.locator(".gp-power[data-power='3']").click()  # an edit: the current preset has unsaved changes
            wait(lambda: deck.locator(".gd-name").inner_text().endswith("*"), 5, "the phone to see unsaved changes")
            start_at = board.evaluate("() => window.__pedal.state.current")
            stores = sent(board, 0xc3)
            deck.locator(".gd-next").click()
            wait(lambda: deck.locator(".gd-q-wrap").is_visible(), 5, "the phone to ask first")
            wait(lambda: board.locator(".gp-preset").first.is_disabled(), 5, "the board's presets to wait for the phone")
            assert "phone is asking" in board.locator(".gp-presets-hint").inner_text()
            assert board.evaluate("() => window.__pedal.state.current") == start_at, "nothing switched while asking"
            check(deck, "phone question")
            shot(deck, "phone-confirm")
            # E-047: the phone is gone with its question open: after a moment the board asks it, and nothing switches before
            # an answer. Back again, the phone has no question any more.
            here = board.evaluate("() => window.__pedal.state.current")
            title = deck.locator(".gd-q-title").inner_text()
            deck.evaluate("() => { window.__gone = true; window.__sockets.forEach((s) => s.close()); }")
            wait(lambda: board.locator(".gp-sheet .gp-discard").is_visible(), 60, "the board to ask in the phone's place")
            assert board.locator(".gp-sheet-title").inner_text() == title, "the board asks something else"
            assert board.evaluate("() => window.__pedal.state.current") == here and sent(board, 0xc3) == stores, "something happened without an answer"
            shot(board, "board-asks-for-phone")
            deck.evaluate("() => { window.__gone = false; }")
            wait(lambda: deck.locator(".gd-q-wrap").is_hidden(), 40, "the phone's question to close")
            board.locator(".gp-sheet .gp-no").click()
            wait(lambda: deck.locator(".gd-next").is_enabled(), 10, "the phone free again")
            assert deck.locator(".gd-name").inner_text().endswith("*"), "Cancel keeps the unsaved changes"
            deck.locator(".gd-next").click()
            wait(lambda: deck.locator(".gd-q-wrap").is_visible(), 5, "the phone to ask again")
            deck.locator(".gd-ask-save").click()
            wait(lambda: board.evaluate("() => window.__pedal.state.current") == start_at + 1, 5, "the pedal to switch after saving")
            assert sent(board, 0xc3) == stores + 1, "Save and switch stores the preset once"
            order = board.evaluate("() => window.__pedal.log.map((m) => m.cmd).filter((c) => c === 0xc3 || c === 0x96).slice(-2)")
            assert order == [0xC3, 0x96], f"saved before switching: {order}"
            wait(lambda: board.locator(".gp-preset").first.is_enabled(), 5, "the board's presets back after the answer")
            # the next edit only once the pedal has loaded the new preset: an edit during the load is overwritten by
            # it, on the hardware too (and then there is nothing unsaved to ask about)
            wait(lambda: f"Preset {start_at + 1}" in board.locator(".gp-name").inner_text(), 5, "the board on the new preset")
            time.sleep(0.8)

            board.locator(".gp-power[data-power='3']").click()  # unsaved changes again, now asked on the board
            wait(lambda: board.locator(".gp-name").inner_text().endswith("*"), 5, "the board to mark unsaved changes")
            target = start_at + 2 if (start_at + 2) % 4 != 1 else start_at  # a preset of the shown bank
            board.locator(f".gp-preset[data-index='{target}']").click()
            board.wait_for_selector(".gp-sheet .gp-discard")
            wait(lambda: deck.locator(".gd-next").is_disabled(), 5, "the phone's arrows to wait for the board")
            assert deck.locator(".gd-board-asks").is_visible()
            shot(board, "board-confirm")
            board.locator(".gp-sheet .gp-no").click()
            wait(lambda: deck.locator(".gd-next").is_enabled(), 5, "the phone free again after Cancel")
            assert board.evaluate("() => window.__pedal.state.current") == start_at + 1, "Cancel keeps the preset"
            assert board.locator(".gp-name").inner_text().endswith("*"), "Cancel keeps the unsaved changes"
            preset = board.locator(f".gp-preset[data-index='{target}']")
            wait(lambda: preset.is_enabled(), 5, "the board's presets after Cancel")
            preset.click()
            try:
                wait(lambda: board.locator(".gp-sheet .gp-discard").is_visible(), 5, "the board to ask again")
            except AssertionError:
                raise AssertionError(f"the board did not ask again: pedal on {board.evaluate('() => window.__pedal.state.current')}, "
                                     f"name {board.locator('.gp-name').inner_text()!r}, view {board.evaluate('() => document.querySelector(\'.gp-presets-hint\').textContent')!r}")
            board.locator(".gp-sheet .gp-discard").click()
            wait(lambda: board.evaluate("() => window.__pedal.state.current") == target, 5, "Discard and switch to switch")
            assert sent(board, 0xc3) == stores + 1, "Discard and switch stores nothing"
            a("POST", "/game/prefs", {"prefs": {"confirm": False}})

            # E-027: EXP on a slider moves the expression pedal's target there (98), the badge follows, and Save preset…
            # stores it with the preset.
            board.locator(".gp-tile-body[data-slot='2']").click()  # AMP
            exp_before = board.evaluate("() => window.__pedal.state.exp.slice(0, 2)")
            assert board.locator(".gp-tile[data-slot='2'] .gp-exp-badge").count() == 0, f"EXP is elsewhere first: {exp_before}"
            assert board.locator(f".gp-tile[data-slot='{exp_before[0]}'] .gp-exp-badge").count() == 1, "the badge shows where EXP is"
            gain = board.locator(".gp-fader[data-i='0'] .gp-f-exp")
            assert gain.get_attribute("aria-pressed") == "false"
            before = sent(board, 0x98)
            gain.click()  # (right after the switch above: the board may still be reading the new preset)
            wait(lambda: sent(board, 0x98) > before, 5, "the pedal to get the new EXP target")
            assert board.evaluate("() => window.__pedal.state.exp.slice(0, 2)") == [2, 13], "AMP GAIN (13) is the target"
            wait(lambda: board.locator(".gp-tile[data-slot='2'] .gp-exp-badge").count() == 1, 5, "the badge on AMP")
            assert board.locator(".gp-exp-badge").count() == 1, "one target only"
            assert gain.get_attribute("aria-pressed") == "true" and not gain.is_disabled(), "the active one stays until another is chosen"
            mode = board.evaluate("() => window.__pedal.state.exp[2]")
            assert mode == 1, f"a new target keeps the mode the pedal is in (EXP): {mode}"
            assert "vol" not in (gain.get_attribute("class") or ""), "EXP mode: the target is filled"
            # E-028: the active EXP again switches the mode, as the toe switch does; volume mode only outlines it
            gain.click()
            wait(lambda: board.evaluate("() => window.__pedal.state.exp[2]") == 0, 5, "volume mode on the pedal")
            wait(lambda: "vol" in (gain.get_attribute("class") or ""), 5, "the outlined EXP in volume mode")
            assert "vol" in board.locator(".gp-tile[data-slot='2'] .gp-exp-badge").get_attribute("class"), "the badge outlined too"
            assert board.locator(".gp-exp-note").is_visible(), "the volume-mode note"
            board.wait_for_timeout(300)  # the platform fades button backgrounds (0.15 s)
            shot(board, "board-exp-volume")
            reads = sent(board, 0xb0)
            gain.click()
            wait(lambda: board.evaluate("() => window.__pedal.state.exp[2]") == 1, 5, "EXP mode on the pedal again")
            wait(lambda: sent(board, 0xb0) > reads, 5, "a read of the live values for the pedal's position")
            wait(lambda: "vol" not in (gain.get_attribute("class") or ""), 5, "filled again in EXP mode")
            assert board.locator(".gp-name").inner_text().endswith("*"), "the read keeps the unsaved target (a new target is an unsaved change)"
            shot(board, "board-exp")
            target_now = board.evaluate("() => window.__pedal.state.current")
            board.locator(".gp-save").click()
            board.locator(".gp-sheet .gp-yes").click()
            wait(lambda: not board.locator(".gp-name").inner_text().endswith("*"), 5, "Save preset… to clear the mark")
            stored_exp = board.evaluate("() => { const m = window.__pedal.log.filter((x) => x.cmd === 0xc3).at(-1).payload; return [m[17 + 216] | (m[18 + 216] << 8), m[19 + 216] | (m[20 + 216] << 8), m[0]]; }")
            assert stored_exp == [2, 13, target_now], f"the preset stores the EXP target: {stored_exp}"

            # Rhythm: the pedal's drum machine by name, and the table's click.
            deck.locator(".gd-tab[data-tab=rhythm]").click()
            wait(lambda: "8 BEAT 4" in deck.locator(".gd-pr-style").inner_text(), 5, "the drum machine's style on the phone")
            assert "123 BPM" in deck.locator(".gd-pr-detail").inner_text(), deck.locator(".gd-pr-detail").inner_text()
            deck.locator(".gd-start").click()
            wait(lambda: deck.locator(".gd-start").inner_text() == "Stop", 5, "the click to start")
            stop = deck.evaluate("() => { const b = document.querySelector('.gd-start'); return [b.classList.contains('primary'), getComputedStyle(b).color]; }")
            assert stop[0] is False, f"a running click's Stop is not drawn as the primary action: {stop}"
            check(deck, "phone Rhythm")
            shot(deck, "phone-rhythm")
            deck.locator(".gd-start").click()

            # The Pedal tab: the preset card stays, no Finish (the game is left through the platform's player tab).
            deck.locator(".gd-tab[data-tab=config]").click()
            tabs_on = deck.evaluate("() => [...document.querySelectorAll('.gd-tab.on')].map((b) => b.dataset.tab)")
            assert tabs_on == ["config"], f"the Config tab is the one marked: {tabs_on}"
            assert deck.locator(".gd-tab[data-tab=config]").inner_text() == "Config"
            assert deck.locator(".gd-now").is_visible(), "the preset card shows on every tab"
            assert deck.locator("button", has_text="Finish").count() == 0, "no Finish on the phone"
            check(deck, "phone Config")
            shot(deck, "phone-config")

            # E-025: tapping "Connected" on the board offers to disconnect; only Connect pedal connects again.
            board.locator(".gp-conn-text").click()
            board.wait_for_selector(".gp-sheet .gp-yes")
            assert "Disconnect" in board.locator(".gp-sheet-title").inner_text()
            board.locator(".gp-sheet .gp-no").click()
            assert board.locator(".gp-dot[data-state=on]").count() == 1, "Cancel stays connected"
            board.locator(".gp-conn-text").click()
            shot(board, "board-disconnect")
            board.locator(".gp-sheet .gp-yes").click()
            wait(lambda: board.locator(".gp-conn-text").inner_text() == "Disconnected", 5, "the board to let go of the pedal")
            wait(lambda: "Disconnected" in deck.locator(".gd-status-text").inner_text(), 5, "the phone to see it")
            assert deck.locator(".gd-status-text").inner_text().endswith("to connect again."), "the whole sentence (E-045)"
            time.sleep(1.5)  # updates arrive meanwhile: the board does not connect again by itself
            assert "github.io/ge150pro-editor" in board.locator(".gp-notice-text").inner_text(), "the web editor's address"
            assert "CALIBRATE" in board.locator(".gp-req").inner_text(), "the calibration note"
            shot(board, "board-released")
            assert board.locator(".gp-dot[data-state=on]").count() == 0, "no reconnect without a touch"
            board.locator(".gp-connect").click()
            wait(lambda: board.locator(".gp-dot[data-state=on]").count(), 10, "Connect pedal to connect again")
            a("POST", "/game/end")
            wait(lambda: a("GET", "/state")["phase"] != "active", 10, "the game to end")
            shot(board, "board-end")

            assert not errors, f"browser errors: {errors}"
            assert not problems, "phone layout problems:\n  " + "\n  ".join(problems)
            print("ge150-pro: ok")
    finally:
        proc.terminate()


if __name__ == "__main__":
    main()
