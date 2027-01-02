# Decision log: GE150 Pro for Game Table

Decisions for the Game Table game in this repository (`games/ge150-pro`), newest last. Platform decisions live in
games-service `docs/decisions.md`; the pedal's protocol is researched in the GE150PRO repository
(`klaushofrichter/GE150PRO`, private). "Klaus" marks product decisions; "Claude" marks
implementation choices, which Klaus can overrule.

Format: **E-nnn · date · decided by** — decision. *Why:* reason.

Records are history: an older record is not edited when a newer one changes it. Where that happened:

| Earlier | Changed by | What changed |
| --- | --- | --- |
| E-010 | E-016 | `docs/protocol.md` is written for the game, no longer generated from the research |
| E-021, E-034 | E-037 | No fallbacks for logs from before them: `confirming` is always in the state; a "save and switch" names its preset |
| E-039 | E-041 | The apt retry of the browser's system packages: dpkg's lock waited for 2 minutes, not 5; dpkg finishes an ended try's work before a retry; no wait after the last try; a 20-minute step; Google Chrome's .deb comes from dl.google.com, not apt |

- **E-001 · 2026-11-13 · Klaus** — A Mooer GE150 Pro connected to the table by USB becomes a game for Game Table, in
  this repository's `games/` folder (an extra game repository, like synth-game): one player at the table on South, no
  AI players, no remote player. The game controls the pedal only; no guitar audio goes through the table. The board
  controls the signal chain and programs configurations; the phone is the remote while playing (quick access to
  configurations and rhythm) with its own tabs. The official editor's layout is not copied: the design is for touch.
  No setlist. The only platform request is the console configuration that lets tables download the repository.
  *Why:* recall and shape sounds while playing, without bending down to the pedal.
- **E-002 · 2026-11-13 · Claude** — The pedal is driven over WebHID by `board.js`, and only on the table's own board
  for the player sitting at it (`info.controlSeats`), like synth-game's emulator (synth-game E-002). The board connects
  by itself to a pedal the browser already allows; otherwise **Connect pedal** opens the browser's device chooser (a
  touch is the user gesture WebHID needs). A remote board shows the state and a note. *Why:* the pedal is on the table
  PC's USB; WebHID works in the kiosk's secure page at 127.0.0.1 without platform changes.
- **E-003 · 2026-11-13 · Claude** — The rules keep what the table shares: the pedal's state as the board reports it
  (connection, current preset, the 200 names, the chain's on/off and models, rhythm, EXP), the configurations, the
  click track, and a numbered command queue. The phone's `select` and `apply` intents append commands; the board
  carries each out once and acknowledges with `done`; commands still unacknowledged when a board starts are carried
  out then. Full preset data stays in the board's memory. Reports to the rules are merged for 150 ms, since each
  counts as a move. *Why:* the rules stay pure and replayable while the board talks to the hardware; the preset
  bodies (200 × 245 bytes) are too large to copy on every step.
- **E-004 · 2026-11-13 · Klaus (what), Claude (how)** — A configuration is a named set of modules exactly as they are
  on the pedal, optionally with a preset to select first, saved from the board (**Save configuration…**). It goes on
  one of eight quick slots on the phone and/or on a footswitch: when the pedal reports that its footswitch selected the
  trigger preset (`16`), the board applies the configuration right after. Each quick slot and each trigger belongs to
  one configuration; the newest one takes it. *Why:* the pedal's footswitches cannot be reassigned (their functions
  are fixed in the firmware); reacting to what they report adds functions without changing the pedal. The pedal
  sends `16` only for its own selections, never for the host's, so the board needs no filter for its own.
- **E-005 · 2026-11-13 · Klaus** — Rhythm on the phone: the pedal's drum machine is shown (style by name, tempo,
  volume, a light at its tempo) but cannot be started, stopped or changed: the firmware has no USB rhythm command
  (V2.1.2 and V2.1.4) and ignores USB-MIDI start/stop and clock. The phone instead controls a
  **table click**, played by the board's speakers: start/stop, tempo (±, tap, or following the pedal's drum machine),
  beats per bar with an accent. Its volume is a board setting. *Why:* a rhythm the phone can control, honestly
  labelled as the table's.
  2026-11-16: tap tempo takes two taps, like the pedal's TAP (which reports its new BPM in one `0C`); while the
  click follows the pedal, a note says that tapping on the phone sets the table click only.
- **E-006 · 2026-11-13 · Claude** — The player's configurations are kept in the phone's browser between games (like
  synth-game's favourites, synth-game E-013): sent to the game once (`configs`), kept up to date from it. Another
  player taking the seat starts without configurations until their phone sends its own. *Why:* they belong to the
  player, not the table.
- **E-007 · 2026-11-13 · Claude** — The protocol library (`src/ge150/`) is a copy of the GE150PRO repository's,
  bundled with esbuild into `assets/ge150.js`, the one module board and phone import; `tests/assets.test.ts` fails
  while the committed bundle is out of date. Its model catalog keeps model names, parameter specs and value positions
  but not the manual's model descriptions. *Why:* games ship plain browser modules; the library stays testable as
  TypeScript; the descriptions are the manual's text.
- **E-008 · 2026-11-13 · Claude** — The browser check runs against a simulated pedal (`scripts/e2e/fake_pedal.js`,
  injected as WebHID), which answers like the hardware: framing and CRC, the connect sequence, live module state, a
  store acknowledgement and a footswitch. *Why:* CI has no pedal; the simulation exercises the real WebHID code path.
- **E-009 · 2026-11-13 · Claude** — Safety: the game sends only commands observed from Mooer's editor, never factory
  reset, firmware or the codes that erase the pedal's memory (`8B`, `BA`), and writing a preset slot
  (**Save…**) always asks first. *Why:* the pedal holds the player's own presets.
- **E-010 · 2026-11-13 · Klaus** — The protocol specification is published here as a sanitized copy,
  `docs/protocol.md`, taken from the GE150PRO repository, which stays the original source. The copy leaves out how the
  research was done.
  *Why:* the protocol is obvious to anyone who looks; the research set-up is not the game's business.
- **E-011 · 2026-11-13 · Klaus (what), Claude (how)** — The game takes games-service's look (`shared/theme.css`), not
  the pedal maker's editor: felt, brass as the only accent (a module that is on is lit in brass), the display serif for
  names, letter-spaced brass labels, pill buttons, the board games' rim (dark wood, brass ring) around the signal
  chain, jade only for the connection's OK. *Why:* it is a Game Table game and should look like one.
- **E-012 · 2026-11-13 · Klaus (what), Claude (how)** — The checks are the gate for releasing without a person at the
  pedal: (1) the rules on games-service's runtime, including seeded random sessions of valid and broken intents that
  must keep the game's limits and replay exactly; (2) the protocol library's WebHID device against the simulated pedal,
  in Node; (3) a static check that the board and phone send only intents the rules know and the manifest allows;
  (4) the bundle as a table installs it, and the committed library bundle being current; (5) two browser checks in
  Google Chrome, which tables run, on a real Table Host with the simulated pedal: the first session, and the flows
  beyond it (saving, models, a board that was away carrying out a waiting command exactly once, configurations in the
  next game, a browser without WebHID). *Why:* releases from `main` to `production` can then be automated with
  confidence; what only the real pedal shows (USB in the kiosk, footswitch timing) stays a manual check per release
  of the protocol use.
- **E-013 · 2026-11-13 · Klaus (what), Claude (how)** — Supported firmware: V2.1.2 and newer. The version number
  cannot be read over the pedal's HID control channel, so the board checks the answers to the connect sequence against those of V2.1.2
  (every answer, exact sizes, 8 s; V2.1.4 has the same command set). Until a pedal passes, the board reports nothing
  about it and writes nothing to it; a pedal that answers differently is shown as not supported and stays untouched.
  The board says what is wrong in a notice in the editor's place: no WebHID, no pedal, none chosen, in use by another
  program, disconnected, unsupported. It connects by itself when the pedal is plugged in (the browser's `connect`
  event for a pedal it may use). *Why:* a firmware with another protocol could misread what the game sends; the game
  only works where its behaviour is tested.
- **E-014 · 2026-11-13 · Claude** — Tables are Debian 13 PCs running Google Chrome in a kiosk (as user `table` in a
  login session) with an HP E24t G5 1920 × 1080 multitouch screen. The README's udev rule (`uaccess`) and Chrome policy
  are written for that; the browser checks run in Google Chrome; the faders follow each finger separately.
- **E-015 · 2026-11-13 · Klaus** — Since the firmware version cannot be read, the game states what it needs: the lobby
  tile's description, a **Requires** card on the board whenever the pedal is not ready (device, firmware V2.1.2 or
  newer, why the version is checked by the pedal's answers, how to update), the board's settings window and the
  phone's Pedal tab. A test keeps every mention equal to the library's minimum. *Why:* the player learns the
  requirement before and while it matters, not from a refusal alone.
- **E-016 · 2026-11-13 · Klaus** — This public repository holds what the game needs at run time and its tests, nothing
  more: `docs/protocol.md` is a compact description of the protocol as the game uses it (written for the game, no
  longer generated; `scripts/import-protocol.mjs` removed), and code comments, tests, the catalog's `source` field and
  the decision records no longer name the vendor software's internals, analysis tools, recordings or how the research
  was done. Wording in E-005, E-009, E-010 and E-013 was shortened for this; their decisions are unchanged. *Why:* the
  research is not needed to run the game and stays in the private GE150PRO repository. The commit history is not
  rewritten: earlier wording stays in it (Klaus accepts that).
- **E-017 · 2026-11-17 · Klaus** — **The configurations are kept by the table, not by the phone.** "There is a growing
  need for games to store some preferences … per game PC … not per authentication code" (games-service D-302, the
  table's game data); "go ahead with the GE150 migration". This replaces E-006.
  - The manifest says `storage: true`; the configurations are one entry of the table's game data (`configs`, the list
    as the rules keep it; 32 configurations are about 30 KB, under the 48 KB an entry may have), shared by everyone
    who plays at that table.
  - The board that drives the pedal brings them to the game once (`configs { list, shared: true }`, a board intent
    now) and writes the game's list back to the table whenever it changes: a capture, a rename, a delete, from the
    board or the phone. The rules never read the store. A write the table refuses shows in the board's bar.
  - They stay when the seat changes hands (E-006 emptied them: they were one player's); the last player's queued
    commands and counts still end.
  - **The move:** a phone that kept configurations sends them once after the table's have come (`merge: true`): they
    are added behind the table's, without taking a quick slot or footswitch that is in use, and the phone notes that
    it has moved them (`ge150-pro.configs.moved`). Its old copy is left in place, unused.
  - **An older table** (no `ctx.store`): as before, the phone keeps them and they are one player's (E-006).
  - Preset favourites are not part of this: nothing of the kind exists in the game yet.
  *Checks:* `tests/ge150-pro.test.ts` (the table's list, the merge, a seat change), `tests/robustness.test.ts`,
  `scripts/e2e/ge150_pro.py` (a phone's old configuration moves; the table keeps both) and `ge150_pro_flows.py` (the
  next game has them).
- **E-018 · 2026-11-17 · Klaus** — Fixes from the code review of all game repositories (games-service D-304), in how
  the board keeps the table's configurations (E-017).
  - **A table that could not be asked was taken for one without configurations.** If the board's connection was
    not up when the game started, the read gave nothing, the game began with no configurations "from the table", and
    the first capture wrote that single one over everything the table kept. The platform's read now throws when the
    table gives no answer; the board asks again (with the next update, or after three seconds) and brings nothing
    until it has an answer.
  - **A write the table refused was never tried again** (too many changes at once, a dropped connection): the board
    noted the list as saved before it was. It now notes it once the table has it, says when saving failed, and tries
    again, also when nothing else changes.
- **E-019 · 2026-11-17 · Klaus** — With the board turned to a north player, the connection status and Save keep their
  places at the top of the screen, turned in place, instead of moving to the bottom edge with the rest of the board,
  where they overlapped the platform's Lobby, settings and rotate buttons. The preset name stays in the bar (at the
  bottom between those buttons). The browser check turns the board north and checks both stay at the top.
- **E-020 · 2026-11-17 · Klaus** — The phone's game tabs move from the bottom to the top, right under the platform's
  player and game tabs; the current preset's card follows on every tab, then the tab's page (pages should still fit
  without scrolling). **Play** is renamed **Preset**, which is what it selects. **Finish** leaves the Pedal tab: the
  game is left through the platform's player tab (the rules still accept `finish`). With no quick slot filled, the
  Preset tab says what the eight slots are for (Save configuration… on the board).
- **E-021 · 2026-11-17 · Klaus** — A game setting, **Confirm when changing presets after edits** (off by default, as
  before): switching to another preset with unsaved changes then asks first, on the screen where the switch was asked
  for (board or phone): Save and switch, Discard and switch, Cancel. It asks only when the sound differs from the
  preset as stored (the board's modified mark). While one screen asks, the other cannot switch presets or apply a
  configuration on another preset. *Implementation (Claude):* a board pref (`info.prefs.confirm`, reaching the phone
  too); the rules keep which screen asks (`confirming`, intent `confirm` from the board or the phone) and refuse the
  phone's `select`/`apply` while the board asks; the phone's answer is its `select`/`apply`, with `save: true` queuing
  a `save` command first, so the board stores and waits for the pedal's acknowledgement before it switches. A
  footswitch switch on the pedal closes the question (moot); a screen reloaded with its question open clears it. The
  pedal's footswitches cannot be held, so they never ask. Checks: rules test for the lock, browser check (both
  screens: save then switch in that order, cancel, discard).
- **E-022 · 2026-11-17 · Klaus** — The board's **Save…** is now **Save preset…**, apart from Save configuration…; a
  configuration's **Apply** is **Load**. Tapping a configuration's name opens what it sets: the preset it selects (or
  the one playing), its quick slot and footswitch, and each stored module with its switch, model and values (the other
  modules stay as they are), with Load and Close.
- **E-023 · 2026-11-17 · Klaus** — The board's Configurations tab gets **Save all to file…** (one JSON file with every
  configuration, `format: "ge150-pro-configurations"`) and **Load all from file…**, which replaces the configurations
  the table keeps (rules: `configs` with `replace: true`; quick slots and footswitches settled; a file with nothing
  usable is refused). Both ask first. **✕** asks before deleting, on the board and the phone, since a configuration
  is gone for everyone at the table. *Fixed on the way (Claude):* Save configuration… left its click handler on the
  board's sheet container, so the next sheet's confirm button (Save preset…, a configuration's details) also saved
  the configuration again; every sheet now starts without it. The browser check covers it (a file save after a
  capture would add a third configuration).
- **E-024 · 2026-11-17 · Klaus** — Tapping the preset's name (the board's top row, the phone's preset card) opens what
  the preset plays now: every module with its switch, model and values, read only (editing stays in the board's
  chain or the web editor). The board's preset name sits in the middle of the bar. *Implementation (Claude):* the
  board's chain report carries each module's raw values (`chain[].values`, checked by the rules; a malformed list is
  dropped), so the phone can show them; the phone's dialogs get a solid background (they were see-through).
- **E-025 · 2026-11-17 · Klaus** — Tapping **Connected** on the board offers to disconnect the pedal (with a
  confirmation that mentions unsaved changes), so another program can use it. The board then shows *Disconnected*
  with Connect pedal, and does not connect again by itself (updates and hotplugs leave it alone) until Connect pedal
  or the settings' *Connect the pedal again* is tapped. The phone shows the state; it has no disconnect of its own.
- **E-026 · 2026-11-17 · Klaus** — Connect pedal in fullscreen: Chrome's device chooser ends fullscreen; once a pedal
  is chosen (or the chooser is closed) the board asks for fullscreen again, on the same page the table's Fullscreen
  uses. If the browser no longer allows it without a touch, the next touch anywhere brings it back. Not covered by
  the browser checks (their pedal has no chooser); to be tried on the table. *Fix (2026-11-18):* on the table it
  stayed out of fullscreen. The chooser uses up the touch, and the board waited for the next finger to land
  (pointerdown), which a browser does not count as a gesture for a touch; it now asks when the finger lifts
  (pointerup) or a key is pressed, and keeps trying on each touch until fullscreen is back.
- **E-027 · 2026-11-17 · Klaus** — Each fader the expression pedal can control gets an **EXP** toggle: tapping it makes
  that value the preset's EXP target (one per preset, moved there without asking; the active toggle cannot be turned
  off, since the pedal always has a target). The chain shows an **EXP** badge on the module that has it; a note says
  when the pedal is in volume mode. A new target is an unsaved change (the `*`, Save preset…, E-021) and is stored
  with the preset. *Implementation (Claude):* the library sends `98` (MODULE_CTRL, PARA_CTRL, FUN_SWITCH), the message
  the official editor sends (decoded in the GE150PRO research repository); `expParamId` finds which catalog
  parameters the pedal accepts. Fixed on the way: the board did not redraw on the pedal's EXP reports, and a target
  chosen while the board was still reading a just-selected preset was shown as the old one; the board now shows it
  again once the pedal has it. Configurations do not keep the EXP target.
- **E-028 · 2026-11-18 · Klaus** — The board shows the expression pedal's mode: in volume mode the chosen **EXP**
  under a fader and the chain's **EXP** badge are outlined in brass (thick border, no fill); in EXP mode they are
  filled as before. Tapping another fader's EXP moves the target and keeps the mode; tapping the chosen EXP again
  switches the mode, EXP ⇄ volume, as the toe switch does (the preset's own start mode is unchanged). Into EXP mode
  the board reads the live values so the slider shows what the pedal set, if the pedal sets it at once. The Requires
  card (wider now) asks to calibrate the pedal (EXP → CALIBRATE on the pedal) for its full range, and the
  Disconnected text names the web editor's address. *Implementation (Claude):* the mode is `FUN_SWITCH` in `98`,
  which the pedal reports in `18` when its toe switch changes; the live read (`B0`) does not take the stored preset
  again, so unsaved edits stay. Not tried on the pedal: whether the value jumps to the pedal's position on the switch,
  and volume mode in a preset whose EXP VOL is off.
- **E-029 · 2026-11-18 · Klaus** — Tapping the bank name ("Bank 14") on the board opens every bank, a row each with
  its A–D presets; the shown bank is marked and in view, the playing preset outlined. Tapping a preset (or a bank's
  number) shows that bank on the right and closes the window; it selects nothing on the pedal. This window and the
  model window scroll with the platform's wide bar for a finger (`touchScroll`, games-service D-306) instead of the
  browser's thin one. *Implementation (Claude):* the board kit is imported as a namespace and `touchScroll` used only
  where the table has it, so an older table still runs the game with the browser's bar.
  *2026-11-18 later (Klaus):* the configuration list, a configuration's details and the preset view scroll with the
  wide bar too.
- **E-030 · 2026-11-18 · Klaus** — In the banks window a preset selects it on the pedal (asking about unsaved
  changes, as A–D do); a bank's number only shows that bank. The bank shown on the right and the playing preset are
  marked clearly (filled), the playing one with * for unsaved changes. **Reload saved** (after asking) selects the
  playing preset again, which drops its unsaved changes (only the playing preset can have any). The preset view marks
  unsaved changes in brass with the saved value, and **Reset** goes back to the saved preset. *Implementation
  (Claude):* why a preset selected on the board showed * at once: the USB captures show that a footswitch loads the
  preset's EXP target and mode (`18` right after `16`), while a selection from the host (`96`) keeps the ones from
  before (a later `B0` reports the earlier preset's target). The board now sends the preset's own target and mode
  (`98`) after a selection when they differ. *Inferred* from the captures; the EXP volume range (`B3`) is not
  restored.
  *2026-11-18 later (Claude):* on the table the board ran 2026.11.18.6 with the stylesheet of .5: the table loads
  `board.js`/`deck.js` with `?v=<version>` but `useStyles` and `assetUrl` give plain paths, which Chrome served from
  its cache. The game now adds its own `?v=…` (from `import.meta.url`) to its stylesheet and to `ge150.js`. Checked
  on the pedal: selecting from the banks window sets the preset's own EXP target (no *), Reset and Reload saved go
  back to the saved preset.
- **E-031 · 2026-11-18 · Klaus** — The phone's tabs are **Preset**, **Rhythm** and **Config** (was Pedal). Preset:
  the preset card (with the expression pedal's mode as a badge: **VOL**, or **EXP** with the parameter and its value),
  **◀ ▶**, and the player's **favorites**: up to 12 presets, added with **+** on the card or by dragging the card down
  onto the list, sorted by dragging an entry's grip, removed with **−**, selected with a tap (asking about unsaved
  changes as ◀ ▶ do). An entry shows its bank and letter, its name, and **modified** for the playing preset with
  unsaved changes. The favorites are kept in the phone's browser by label ("23A"); other presets loaded into the pedal
  are not noticed. Config: the eight quick slots as before (moved from Preset), then configurations not on a slot,
  then the pedal's connection; a tap loads a configuration, a long press opens what it sets with **Rename**,
  **Remove** (after asking) and **Close**. The rules shown on the phone describe both tabs. *Implementation (Claude):*
  pointer events for the drags (the sorting listens on the window: moving the entry in the page would drop a pointer
  capture), a 550 ms hold for the details.
- **E-032 · 2026-11-24 · Klaus** — **The settings window's *Connect the pedal again* comes from the running board**
  (games-service D-326, "do this optimization, but for all games for consistency"). The object `mount` returns has
  `settings()`, which adds the button with that board's own reconnect; the module's export still gives the click
  volume and the confirm switch before the game is on the table. The file-level `live` goes. A table with a
  games-service from before D-326 shows no *Connect the pedal again* button. Check: `scripts/e2e/ge150_pro.py` (the
  settings window during the game).
- **E-033 · 2026-11-24 · Klaus** — **A third simplify pass** ("run a /simplify and /code-review over all *-games
  repositories"). Nothing the pedal receives changes, nor when: the same commands in the same order, and Save preset…
  (`C3`) still asks first. Done: the library's EXP assignment (`98`) packs its numbers with `packU16` (the same
  bytes, pinned by `tests/protocol.test.ts`). The board's questions come from one `ask(title, text, buttons)`, Save
  preset… and "Save the changes first?" included; on the phone the delete and switch questions share one window
  and a `question()` helper (the preset and configuration windows keep their own). One `asStored` gives the preset
  as Save keeps it, for the store and for the pedal's acknowledgement (one `stored` listener); one `setExp` sends and
  shows an EXP target, for the EXP toggle and after a selection. The board draws at most once per frame (a read of
  the pedal reported a redraw per module), at once after a touch; the configuration list's wide bar is set up only
  when the list changed (the kit measures by itself since games-service D-327). Going back to fullscreen after the
  device chooser keeps one set of touch listeners, gives up after three tries and ends with the board. Names, the
  playing preset and unsaved changes are worked out in one place for the bar, the A–D buttons and the banks window;
  Reload saved and Reset share `reloadCurrent()`. The phone's favorites list is measured only when it or what stands
  above it changes, or the screen; its long-press and card-drag listeners go with each gesture; it uses the
  library's label and preset count once loaded. The question left open by a reload is closed once, not with every
  update, on both screens. *Left out on purpose:* one shared module for the wording both screens use ("Save the
  changes to …?", "Selects … first.", the tag filter): the texts already differ between board and phone, and a third
  asset would need its own versioned load (E-030) with fallbacks before it arrives, for three sentences; the library
  is the protocol, not the game's words. `expChanged` compares the target only, not the toe-switch mode (a mode is
  playing, E-027), so it does not use the three-key `pickExp`. Out of scope as behaviour or platform changes: chain
  values reported from what Save keeps, the race between taking a preset from its stored copy and a live read, the
  wait for the save's acknowledgement in the library, asset versioning, fullscreen after the chooser by the platform,
  room for the scrollbar, the north bar's coordinates. *Why:* less code to read and keep in step, fewer redraws and
  listeners. Check: `npm test`, `npm run typecheck`, the three browser checks.
- **E-034 · 2026-11-24 · Klaus** — **The code review that followed E-033.** No new pedal commands: the fixes change
  only what goes into a `C3` write, or whether one is sent at all. (1) **Save preset… keeps the preset's own volume
  range.** After a selection from the host the pedal keeps the previous preset's EXP target and volume range (E-030);
  the board puts back the target (`98`) but cannot set the range (it never sends `B3`), and Save took the whole live
  EXP setting, so it wrote the previous preset's range into the new slot. The board has no control for the range, so
  Save now takes only the target (`MODULE_CTRL`, `PARA_CTRL`) from the live setting and keeps the preset's own toe-switch
  mode and range. (2) **The phone's "Save and switch" saves only the preset it asked about.** The answer carries
  `saveIndex` and the queued save its `index`; the rules refuse an answer about a preset that no longer plays, and the
  board skips (with a notice) a queued save whose preset is not the one playing. An answer or save without the index
  (logs from before) means the current preset, as before. (3) **One question at a time.** The board and the phone open
  "Save the changes first?" only once the rules took their `confirm`; refused (the other screen asks), nothing opens
  and the platform shows the reason. (4) **Load all from file… cannot wipe the configurations by accident:** a
  replacement without a list is refused, and one of none says "The file holds no configurations". (5) `protocol.md`
  says the game sends `98` (EXP toggle, and after a selection from the host) and never `B3`. *Check:* `npm test`
  (the answer for another preset refused without a change, the save carrying its index, the empty and missing
  lists), `npm run typecheck`, the three browser checks; `scripts/e2e/ge150_pro_flows.py` saves 14C after selecting it
  from the banks and checks its own range (20–80 in the simulated pedal) in the `C3`.
- **E-035 · 2026-11-29 · Klaus** — **Timeouts on every job and on the long steps.** "Timeouts on the tests": a hung
  job now fails in reasonable time instead of running for GitHub's default six hours. Every job in
  `.github/workflows/` has a `timeout-minutes` of about 2–3 times its longest successful run, rounded up, at least 10
  minutes; test suites, soaks, browser checks, browser installs and builds have a step limit of about 2–3 times their
  longest, at least 5 minutes. Measured from up to the last 50 successful runs of each workflow (GitHub's API: job and step
  times, the wait for a runner not counted, as GitHub does not count it either).

  | Job | Longest run (min) | Job limit (min) | Long steps: longest → limit (min) |
  | --- | --- | --- | --- |
  | test | 0.4 | 10 | npm test → 5 |
  | e2e | 5.0 | 15 | run-all.sh 0.7 → 5; Chrome install 3.9 → 10 |
  | codeql-scan | 1.5 | 15 | analyze 0.7 → 10 |
  | codeql | 0.1 | 10 |  |

- **E-036 · 2026-11-30 · Klaus** — **The rules name the companion web editor.** Klaus: "mention under "Good to know" also
  that there is a companion web app that allows to configure the presets https://klaushofrichter.github.io/ge150pro-editor/".
  *Good to know* in `how-to-play.md` (the phone's Rules sheet and the website's game page) links the GE150 Pro editor
  and says to disconnect the pedal on the board first, since one program at a time can use it.

- **E-037 · 2026-11-30 · Klaus** — **Old logs are no longer replayed: their compatibility code goes.** Klaus: "I am
  OK to have breaking changes in the games logs, as long as these are homogeneous across all games", and "you can
  cut-over regarding the logs any time today". games-service D-355 records a log format number and refuses to replay or
  resume logs and saves from before the cut-over, for every game alike, so code kept only for them is dead.
  *Implementation (Claude):* `confirming` (E-021) is a required field of the state, read without a fallback. A phone's
  "Save and switch" answer must name the preset it asked about (`saveIndex`, E-034): one without it, which only logs
  from before E-034 had, is refused ("Which preset to save is missing") instead of saving the current preset, and a
  queued `save` command always carries its `index`, so the board no longer has a path for one without. The phone
  always sent the index since E-034, so play is unchanged. Nothing about the pedal or its protocol changes.

- **E-038 · 2026-12-02 · Klaus** — **Release PRs don't test the same code twice.** Klaus approved the proposal ("Do
  all except 4"): "the release PR's checks confirm that the exact same code (compared by Git tree, so squash merges
  count) already passed on main, and report green within a minute. They run the full suite only when the code
  differs", with the required check names unchanged and a summary saying "already tested on <sha> (run <link>)" so
  Cluster, who merges releases, can verify it. Cluster's condition: "'Already tested' only when all required checks
  passed on exactly the same code and test setup, otherwise the full suite runs."
  *Implementation (Claude):* `.github/scripts/already-tested.sh` is the step after checkout in `test` and `e2e`.
  Every run records, as a notice annotation on its check run, the Git tree it tests and its setup: the games-service
  commit, resolved from `games-service.ref` at the start of the job and handed to `scripts/games-service.sh`, so the
  run uses exactly the commit it records. On a release PR (a PR into `production`) the step looks at the PR head,
  main's commits with the release's tree and the heads of the PRs that produced them. When `test` and `e2e` both last
  passed there with the same tree and the same games-service commit, each job writes "already tested on <sha> with
  games-service <sha> (run <link>)" to its summary and skips its remaining steps; it still reports under its own name.
  Anything else runs the full suite: another tree; another games-service commit (games-service `main` moves several
  times a day, so a release after it moved is tested again); a run that recorded no setup; a check that failed or was
  cancelled last on that code; a check that branch protection requires on `production` and that the gate neither
  covers nor always runs; any API error. On an already-tested release the game-version check still runs, since it
  compares with `production`, not `main`. `codeql` always runs: the CodeQL version is not pinned. The same setup
  means the same tree (code, workflows, lockfiles, the pinned Playwright and Node) and games-service commit; the runner
  image, the browser's system packages (`playwright install --with-deps`), Google Chrome's stable channel and
  Playwright's own Python dependencies count as the runner's. PRs into `main` and the weekly run only record. Tests:
  `.github/scripts/already-tested.test.sh`, run by `test`.

- **E-039 · 2026-12-03 · Claude** — **The browser's system packages from apt are retried, as games-service's (D-363,
  D-375).** GitHub runners' Ubuntu mirrors sometimes time out while Playwright installs the browser's system packages,
  failing the e2e job in its setup before any check runs (it happened on another game repository's release PR). Now the
  e2e job installs Google Chrome stable (a .deb) and its system libraries and fonts in one step, both from apt, so the
  whole `python -m playwright install --with-deps chrome` is the retried step: the step "Google Chrome and its system
  dependencies" writes `/etc/apt/apt.conf.d/80-ci-retries` (`Acquire::Retries "5"`, http and https `Timeout "30"`,
  `DPkg::Lock::Timeout "300"`, so apt tries each file again and waits for dpkg's lock, which an earlier attempt's
  apt-get can still hold) and runs the install up to three times (`timeout 270` each, a warning and 15 or 30 seconds'
  wait between, 15 minutes in all). Only this setup is retried, never a check. The step keeps the job's existing
  conditions and order; no new cache. No game change, so no new version. *Implementation (Claude):*
  `.github/workflows/checks.yml`.

- **E-040 · 2026-12-03 · Claude** — **The pedal check waits for what the board draws in the next frame.** PR #82's
  `e2e` failed at "Connect pedal is offered in the bar" in `scripts/e2e/ge150_pro_pedal.py`, with the same Google
  Chrome (158.0.8127.107) that passed on main the same day; the same check on unchanged main failed once in three
  local runs, so neither the workflow change nor Chrome caused it. The board's `status()` writes the bar's text and
  the notice panel at once, but `drawAll()`, which shows the bar's Connect pedal and switches the chain's module
  power buttons on or off, runs with the next animation frame. The check waited for "No pedal" and then asked
  `is_visible()` once, which reads the page at that instant: when the frame had not been drawn yet, the button was
  still hidden. With animation frames delayed by 300 ms in the browser the old check failed every time.
  *Implementation (Claude):* those checks use Playwright's `expect(...).to_be_visible()` / `to_be_disabled()`, which
  wait for the condition (up to 5 s) instead of sampling it, and so does the board's off power button after an
  unplug, the same kind of check. The board is unchanged: one frame between the bar's text and its button is not
  visible to a player, and drawing once per frame keeps the pedal's module-by-module reports cheap.

- **E-041 · 2026-12-03 · Claude** — **The apt retry of the browser's system packages, hardened (E-039).** A review of
  E-039's step "Google Chrome and its system dependencies" found: apt waited up to 300 s for dpkg's lock, longer than a
  try (`timeout 270`), so a try waiting for the lock of the try before it could never succeed; a try ended mid-install
  left dpkg interrupted, which apt refuses until `dpkg --configure -a`; the loop also waited after its last try; it
  always used `sudo`, though a job on a self-hosted runner can run as root; and the `e2e` job's cap was below the step's
  worst case. Now apt waits at most 120 s for the lock (`DPkg::Lock::Timeout "120"`); each try is `timeout -k 10 270`
  (killed 10 s after its SIGTERM); before the second and third try the step waits 15, then 30 s and, as root, runs
  `dpkg --configure -a` and `apt-get -f install -y` (within `timeout -k 5 90`, failures ignored), so dpkg finishes what
  an ended try left, and the apt-get that try started as root, which `timeout` cannot end, is bounded by apt's own
  30-second time-outs while the next try waits for its lock; `sudo` is used only when not root
  (`SUDO=$([ "$(id -u)" = 0 ] || echo sudo)`). The worst case is 3 × 280 s + 45 s + 2 × 95 s, about 18 minutes: the
  step's cap goes from 15 to 20 minutes and the `e2e` job's from 15 to 35, enough for the setup, the browser, this step
  and the browser checks with their own caps. E-039 also said Google Chrome came from apt: Playwright's install script
  downloads Chrome's .deb with curl from dl.google.com, without retries of its own, and only installs it with apt. It
  downloads afresh into `/tmp` every time, so a copy fetched beforehand would not be used; a failed download fails the
  try, and the whole install is retried. The workflow's comment says so now. Only this setup is retried, never a check.
  No game change, so no new version. *Implementation (Claude):* `.github/workflows/checks.yml`.

- **E-042 · 2026-12-05 · Klaus** — **Every release to production gets a GitHub release, whose notes start with a
  summary of the commits.** Klaus: "yes, add GitHub releases to the game repos too", following the cluster's rule that
  games-service already follows (games-service D-386, after Tasker): the notes list the commits since the previous
  release, each subject in bold with its explanation (the commit message) below it, and a link comparing the two
  versions, at the top; then "Verified at release". Existing history stays as it is; there were no releases here
  before. *Implementation (Claude):* `.github/workflows/release.yml` runs on every push to `production` (a merged
  release PR; by hand too, for a production commit without a release), on GitHub's runner whatever `CI_RUNNER` says,
  since it needs only git, jq and gh. It checks out the whole history (`fetch-depth: 0`), tags production's commit
  `vYYYY.MM.DD.N` (UTC date; N one more than the highest of that day's releases and tags; a tag is never reused, and a
  commit that already has a release tag gets no second one) and titles the release with the tag and the game's version
  (`games/*/manifest.json`). `scripts/release-notes.sh` writes the notes with Tasker's `section`: "Changes to the
  game" (commits touching `games/`), then "Tests, documentation and development", oldest first; merge commits are left
  out, and so are the Co-Authored-By, Claude-Session and Signed-off-by lines, in any case (squash merges write
  "Co-authored-by"). Then the comparison with the previous release; the first release compares with production's
  commit before its push (`github.event.before`, else the merge's first parent), so it lists only its own commits.
  "Verified at release" holds what the workflow itself can see: whether production's files are exactly those of the
  merged release PR's head, and whether that head is still `main`; each game's version and whether it changed; the
  check runs of the release PR's head (name and conclusion, or "none found"); when, and by which run. The script runs
  locally with stub values (its header says how). Tested by rendering the notes of the last production merge (release
  PR #81) against the one before it. No release or tag is made by hand. No game change, so no new version.

- **E-043 · 2026-12-09 · Klaus** — **games-service is pinned to one of its production releases, and a daily workflow
  proposes the next one.** Klaus approved the CI proposal to cut release time ("do 2-4"). Release PRs reran the full
  suite partly because the gate's setup (E-038) holds the games-service commit, and `games-service.ref` named
  games-service's `main`, which moves several times a day: the commit a release PR resolved was rarely the one its
  feature PR had tested, and even two jobs of one run could resolve different commits. *Implementation (Claude):* the
  first line of `games-service.ref` is a full commit of a games-service production release, now v2026.12.08.1
  (`35179005e98380c3a0ac87e7b59238c787a1d82f`); from "#" on, a line is a comment (it names the tag).
  `scripts/games-service.sh` (local runs and CI) and `.github/scripts/already-tested.sh` read it the same way;
  `GAMES_SERVICE_REF=<ref>` still overrides it for one run, and the weekly run still tests against games-service `main`.
  Every run now records that commit as its setup, so a release PR whose tree and pin passed on its feature PR has the
  same setup. Cluster's condition is unchanged: "already tested" only when all required checks passed on exactly the
  same code and test setup; anything else runs the full suite. `.github/workflows/games-service-pin.yml` runs daily
  (04:37 UTC) and by hand: `.github/scripts/games-service-pin.sh` takes games-service's highest GitHub release
  `vYYYY.MM.DD.N` (games-service makes one for every push to its production branch; other releases, such as its
  local-table download, are passed over), checks that production contains it, and when it is ahead of the pin pushes the
  branch `ci/games-service-<tag>` and opens the pull request "ci: games-service <tag>" into `main` with the repository's
  `GITHUB_TOKEN` (contents, pull-requests and actions: write). It never merges, and does nothing when the pin is that
  commit already or newer, or when a pull request from that branch exists, open or closed. A pull request opened with
  that token starts no workflow, so the script starts `checks.yml` on the branch (workflow_dispatch); those checks
  report on the pull request's head under their usual names, and closing and reopening the pull request runs them as a
  pull request. Its setup is new, so it runs the full suite against the new games-service before a release carries it.
  Tests: `.github/scripts/games-service-pin.test.sh` (a stub API and a local origin: a newer release, pinned already, a
  pull request that exists, a newer pin, a release that is not on production, no versioned release, an API error, the
  old branch pin) and a case in `.github/scripts/already-tested.test.sh` for a pinned commit with a comment; `test` runs
  both. **Release PRs skip here once the pin is in (the gate enforces since E-038).** Evidence: the release PR of 8 Dec
  (run 47959778312) ran the full suite only because its feature PR (7 Dec, run 47818503463) had tested games-service
  `4b2871e` and the release resolved `e99a701`, on the same tree. With one pinned commit, a release whose tree passed
  `test` and `e2e` on its feature PR reports "already tested"; a pin pull request is itself such a feature PR. No game
  change, so no new version.

- **E-044 · 2026-12-28 · Klaus** — **The game brings its own poster for the table's new lobby** (games-service D-509): a wide picture for the lobby facing north or south, a square one for east or west, a small one for its card, and a line, in the manifest's `poster`. Klaus: "we want the games to provide their own artwork as part of the manifest". Made with Higgsfield from a description of the game's own world; in `assets/lobby/`. A table without the new lobby ignores them.

- **E-045 · 2027-01-01 · Claude** — **Fixes from a code review of the whole repository.** No command is new: where a fix
  touches what the pedal receives, it is left out, comes at another moment, or carries the right value.
  (1) **Sorting the phone's favorites while the pedal reports something** (an edit, a footswitch) drew the list anew
  under the finger: the dragged entry was then kept twice, and with 12 favorites the last one was lost. The list is not
  drawn while an entry is dragged; a favorite added or removed meanwhile with another finger stays so. (2) **The board
  stopped drawing when the seat came back to a player at the table** after a remote player had it: the faders had been
  taken away but still counted as drawn. They are built again. (3) **The phone shows the board's whole sentence about the
  pedal**: the rules cut it at 120 characters, in the middle of the web editor's address after Disconnect and before
  the end of the unsupported-firmware text; the limit is 300 now. (4) The move list names the tempo the click plays, the
  drum machine's while the click follows it, not the click's own. (5) **Configurations renamed or removed by a remote
  player are kept by the table**: the table's own board writes its copy whoever has the seat, and a remote board, which
  may only read, no longer tries. (6) "No pedal chosen" and "Pedal disconnected" stay until something changes; the next
  update replaced them with "No pedal". (7) The library does not decode an answer of another size than the supported
  firmware's: a shorter preset body threw 200 errors and was refused only after 8 seconds, without saying why; it is
  refused at once. (8) The daily games-service pin opens the pull request for a branch an earlier run pushed before it
  failed; it took such a branch as done until the next release. (9) `scripts/games-service.sh` installs games-service's
  dependencies again when its lockfile changed. (10) The README describes the phone's tabs as they are since E-031.
  What the board does with the pedal: (11) **Save preset… and Save and switch store only the preset they asked about**;
  a footswitch pressed while the window was open had the other preset's slot written. (12) **Save and switch switches
  only once the pedal has confirmed the save**, for the phone as well; else the board says so and the changes stay.
  (13) An edit right after a selection, or while a save is on its way, stays on the board and keeps its mark: the board
  takes as stored what it sent, and a read of the playing preset no longer puts the stored one back. (14) **On a board
  turned to a north player the faders follow the finger**; they moved against it. (15) A remote player's own board
  leaves a pedal on that computer alone (E-002). (16) A board whose game ended while the device chooser was open no
  longer connects, and the chooser closed without a choice after Disconnect does not take the pedal back. (17) **A
  configuration holds only models and values the pedal has** (the catalog's): one with an unknown model is refused, a
  value beyond its range is moved to the end of it. (18) Save configuration… keeps the preset and the sound its window
  was opened for. (19) Quick presses of the phone's ▶ all count, and a footswitch pressed while the table could not be
  reached is reported afterwards.
  *Checks:* `tests/ge150-pro.test.ts` (every sentence the board says, the click's description), `tests/compat.test.ts`
  (the short preset body), `.github/scripts/games-service-pin.test.sh` (the branch left behind),
  `scripts/e2e/ge150_pro.py` (an edit on the board during a drag, the whole sentence on the phone) and
  `ge150_pro_pedal.py` ("Pedal disconnected" stays); for (11) to (19) `scripts/e2e/ge150_pro_board.py`, new: the board
  alone with the simulated pedal, each of its steps failing with the board as it was, and `tests/ge150-pro.test.ts`.

- **E-046 · 2027-01-01 · Klaus** — **Simplified after the review.** Klaus: "Do a full repository /code-review and /simplify on the games-service and all games repositories". The pedal gets the same bytes and the screens show the same. The rules take the preset labels and the numbers of presets and modules from the protocol library (`assets/ge150.js`), as they do its catalog since E-045, instead of keeping copies that a test held equal; a report field nobody sent (`name`) is gone. The browser checks share how they start the browser and the game.

- **E-047 · 2027-01-02 · Klaus** — **The board asks in the place of a phone that is gone.** With unsaved changes the phone
  asks "save first?" before it switches, and the board waits for its answer. When that phone went away with the question
  open (an empty battery), the board could not switch presets any more. Asked whether the board should take the question
  over, Klaus: "Ok". After four seconds without the phone the board shows the same question; nothing is saved, lost or
  switched before the answer, and the phone closes its own question when it is back. The same in Smart Box E-023.
  *Implementation (Claude):* the phone says what its question is about (`wants`: a preset or a configuration), and the
  board's `confirm` may take over (`takeOver`) only from the phone. The pedal gets nothing new. Tests:
  `tests/`, `scripts/e2e/ge150_pro.py` (a phone that loses its connection), `scripts/e2e/ge150_pro_board.py`.
