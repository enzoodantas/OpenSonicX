# OpenSonicX · Matribox II (QME-100) + Matribox II Pro (QME-200)

[Português](README.pt-BR.md) · [Linux and protocol notes in Portuguese](qme100-linux/MATRIBOX-II.md)

This fork adds an experimental USB panel for the **Sonicake Matribox II QME-100**. Tested on Linux with a real unit and Chrome. Drag the 3D pedal or use the arrow keys to rotate it. The view resets after 15 seconds of inactivity or when you press Enter. Its display follows the saved preset you are previewing.

![Matribox II panel with a simulated preset library, 3D pedal and signal chain](docs/media/qme100.jpg)

## Run this fork on Linux

With Node.js 22.18 or later, run these commands from the repository root.

```sh
npm ci
npm run build:qme100 -w @pocket-master/web
```

Open **`dist/Matribox-II.html`** in Chrome and click **Conectar MIDI**. For the full web app, run `npm run dev` and visit [localhost:3000](http://localhost:3000). The hosted site and release buttons below belong to the upstream project.

### Matribox II Pro · QME-200

![Matribox II Pro 3D controls with a simulated preset](docs/media/matribox-ii-pro-3d.png)

Connect one Matribox at a time and grant MIDI access with SysEx. The web and portable editors select the 3D model from the USB MIDI port. The Pro opens its own editor with 240 preset slots, assignments, global EQ, drum controls, IRs and clones.

Use BANK −/+ and A–D to select presets. In Stomp mode, a short click runs the assigned tap function. Hold for 600 ms and release for the hold function. The buttons between footswitches run their assigned pairs. Select a block on the screen, or open CTRL, EXP, SAVE, DRUM or GLOBAL. Drag the chassis to rotate it. The view returns after 15 seconds.

The EXP indicator lights during movement. The Pro sends a motion notice without an angle, so the model estimates the resting angle from an assigned parameter after the buffer refreshes. MASTER is illustrative. Pro integration was tested with a simulated pedal. Online services and the first reference audio download for NAM conversion require a network connection.

### Matribox II · QME-100

1. Connect by USB. Set **GLOBAL → USB Audio → 6-in/4-out** and **MIDI In Source → USB Only** or **Mixed**. Allow MIDI with SysEx in the browser.
2. The panel reads **01A–66C** without switching sounds. Filter by name or slot. If you don't see model names under FX1, AMP, NR and the other blocks, click **Open algorithm.xml** and choose the Matribox II editor's catalog. The browser keeps a local copy for future sessions.
3. Export one `.prst` or download all 198 as a JSON archive. This experimental export excludes IR and NAM files. Keep a separate official backup until restore has been verified.
4. Select **Input Ch (USB)** to enable live MIDI controls for the current sound. Click once to preview. **Double-click** or press **Enter** to load and choose the USB MIDI channel in the confirmation dialog. Enable **Skip confirmation this session** for direct switching between presets. Save edits on the pedal first, as switching discards unsaved changes.
5. Click a block in the chain to see its knobs below. Drag a knob vertically, use the wheel or click the number to type. Hold Shift for precision. Double-click a knob to reset it. A dot marks presets with local drafts. **Export draft** includes edits. **Export preset** keeps the saved version. The On/Off buttons under **Effect switches** control the active preset on the pedal even while you preview a different one.
6. With firmware 1.3.0 and the preset active, **Listen live** reloads the saved sound and sends temporary adjustments. Start at low volume. **Save to pedal** writes the draft over the stored preset even when live preview is paused. Review the destination and changes before confirming. The editor downloads a backup, checks for external changes and verifies the write over USB. Unsaved pedal-only edits can be lost. Save or export drafts before disconnecting. Automatic restore is still pending.
7. Click **Rename** beside the preset name. Enter up to 15 printable ASCII characters. **Export copy** downloads a renamed `.prst` file without changing the pedal. To write the name on firmware 1.3.0, load the preset, save or reset any knob edits and choose **Save to** with the correct slot. The editor backs up the previous preset and verifies the new name over USB.

To preload the catalog on a personal development server, set `QME_CATALOG="/absolute/path/to/algorithm.xml"` in `apps/web/.env.development.local` and restart `npm run dev`. Anyone who can reach that server receives the catalog. Use this option only in a private environment. Production web builds exclude the file.

### QME-100 firmware on Linux

**Firmware · USB** reads the installed version. Tested on a Matribox II running 1.2.1 and 1.3.0. Open the panel and select [Sonicake’s official](https://www.sonicake.com/pages/matribox-ii-firmware-software-download) `QME-100_FW_USB_V1.3.0.bin`. The editor checks the model, sizes, CRCs and SHA-256 before simulating the transfer in memory. **Firmware · Offline** also works without a pedal in the portable HTML build.

Once all 198 slots are loaded, select your `Matribox-II-198.json` backup to check its contents against the pedal. Keep separate copies of IRs and NAM captures.

**The simulation does not install firmware.** The simulator uses the 180-byte payload size reported by bootloader V1.0.0, giving 30,264 data packets for 1.3.0. See the [Linux checks and replay notes](qme100-linux/MATRIBOX-II.md#verificação-local-e-simulação). To simulate on the command line, run `node qme100-linux/firmware.mts /path/to/QME-100_FW_USB_V1.3.0.bin`.

We ran Sonicake’s Windows editor 1.3.1 under Wine in an isolated Linux VM. All 30,279 commands it sent to a [virtual Matribox II](qme100-linux/virtual/README.md) matched our transfer model, including all four firmware sections and the restart request. The replies were simulated. Some runs stalled. This test does not establish that updating a physical pedal through Wine is safe.

The [native Linux CLI](qme100-linux/NATIVO.md) completed a physical upgrade from 1.2.1 to 1.3.0. After restart, both the CLI and the portable HTML editor reported 1.3.0 over USB and matched all 198 presets against the backup. Writing firmware remains experimental. Recovery from a partial write has not been tested.

### Global settings

On firmware 1.3.0, finish or cancel the preset scan and select **Global settings** below the MIDI channel. The editor reads 25 settings over USB, including input, per-output No CAB, USB audio and four-band global EQ. These settings affect every preset.

**Apply** sends only edited fields and reads each value back. **Refresh** discards local edits and reads the device again. If communication fails, some changes may already have taken effect. Use **Refresh** to check. Reads were verified on hardware and writes were tested in simulation.

### Live pedal feedback

**On pedal** shows the active slot and the last block change received over USB. Press CTRL to see the 3D switch move and the affected LEDs change. The 3D expression pedal follows incoming EXP 1 MIDI or changes to its VOL assignment over USB. The chain follows these changes only while previewing the active slot. Other previews and exports keep their saved values.

### Firmware highlights · 1.3.0

The panel groups new effects by firmware version. Version 1.3.0 adds **Digi Octa, Gate 3, Leslee, Auto Swell, Ice Delay and Haze**. Select a preset and an effect, then expand the parameter list to inspect its defaults. **Export copy** creates a new `.prst` with the block enabled and preserves the original. On older firmware, use local export only. The resulting file needs 1.3.0 to play.

**Try on pedal** is experimental. Both the USB version query and your check in **GLOBAL → About** must indicate 1.3.0. An unknown or different version keeps auditioning disabled. Auditioning reloads the preset, switches the model and sends an enable command. Unsaved changes are lost. Use SAVE on the pedal for permanent storage. Model switching has been tested in simulation. The panel does not install firmware.

Protocol work draws on [Phellipe Andrade’s MIT-licensed implementation](https://github.com/phellipeandrade/matribox-ii-mcp-server). See [third-party notices](THIRD_PARTY_NOTICES.md).

## Original OpenSonicX project

[![Project page](https://img.shields.io/badge/Project%20page-fgbona.github.io%2FOpenSonicX-FF8A00?logo=googlechrome&logoColor=white)](https://fgbona.github.io/OpenSonicX/about) [![Downloads](https://img.shields.io/endpoint?url=https%3A%2F%2Ffgbona.github.io%2FOpenSonicX%2Fdownloads.json)](https://github.com/fgbona/OpenSonicX/releases) [![Latest release](https://img.shields.io/github/v/release/fgbona/OpenSonicX?label=release)](https://github.com/fgbona/OpenSonicX/releases/latest) [![CI](https://github.com/fgbona/OpenSonicX/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/fgbona/OpenSonicX/actions/workflows/ci.yml) [![Stars](https://img.shields.io/github/stars/fgbona/OpenSonicX?style=flat)](https://github.com/fgbona/OpenSonicX/stargazers) [![License](https://img.shields.io/github/license/fgbona/OpenSonicX)](LICENSE) [![Sponsor](https://img.shields.io/badge/Sponsor-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/fgbona) [![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://www.buymeacoffee.com/fgbona)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB) ![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-5FA04E?logo=nodedotjs&logoColor=white) ![Electron](https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white) ![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white) ![Biome](https://img.shields.io/badge/Biome-60A5FA?logo=biome&logoColor=white) ![Turborepo](https://img.shields.io/badge/Turborepo-EF4444?logo=turborepo&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white) ![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?logo=githubactions&logoColor=white) ![MCP](https://img.shields.io/badge/MCP-000000?logo=modelcontextprotocol&logoColor=white)

**English** · [Português](README.pt-BR.md)

**[Project page](https://fgbona.github.io/OpenSonicX/about)** (opens in your browser's language)

Free, open-source editor for Sonicake guitar pedals, in the browser, as a desktop app, and as an
MCP server so an AI assistant can build the tone you describe on the pedal.

- **Sonicake Matribox II Pro**: the full workstation editor, with a signal chain, knobs, 240
  presets, a tone assistant, your own NAM clones, controls and backups ([docs/matribox.md](docs/matribox.md)).
- **Sonicake Pocket Master**: full editor over USB MIDI or Bluetooth.
- **Sonicake Smart Box**: officially supported since 2.0: live edits, presets, global settings,
  IR and capture slots (deleting one and the factory reset need the slot's label or RESET typed
  first), TONE3000 and the tone assistant ([docs/smart-box.md](docs/smart-box.md)).
- **Coming soon:** Sonicake Matribox.

## Quick start

- **Browser:** open https://fgbona.github.io/OpenSonicX/ in Chrome, Edge or Opera and plug the
  pedal in. No driver and no Connect button: the editor recognises which pedal it is and loads
  its presets.
- **Desktop app:** download it from the [latest release](https://github.com/fgbona/OpenSonicX/releases/latest)
  for macOS, Windows and Linux ([details](#desktop-app)).
- **AI assistant:** `claude mcp add opensonicx -- npx -y sonicake-opensonicx-mcp`
  ([details](#use-it-from-an-ai-assistant-mcp)).

![The Matribox II Pro in the workstation editor: preset list, signal chain and the selected block's knobs](docs/media/matribox.jpg)

Unofficial: not affiliated with or endorsed by Sonicake. Product names are
trademarks of their owners, used only to describe the modeled gear.

> **Status: 2.2.1.** The Pocket Master editor is stable: reading, live editing and saving are
> checked on a real pedal, on a computer and on an Android tablet (USB and Bluetooth). Every save
> backs up the slot it overwrites, unless you opt out for that save. The Matribox II Pro editor is
> stable too: every feature is checked on a real unit, reading, live editing, saving, backups,
> IRs, clones, controls and the AI assistant. The Smart Box is supported as of 2.0, including
> the slot delete and the factory reset. A pedal already plugged in when the app opens is
> read without a replug (2.0.3). The "without cab simulation" choice of the tone assistant is
> enforced: it never turns a CAB or IR on (2.0.4).
> The screenshots here are taken against simulated pedals.

### New in 2.2.1

- **Matribox II Pro: the EXP tabs say when each pedal mode plays** (mode A is the normal state, mode B turns on with the toe switch, EXP 2 is a second pedal).
- **The Matribox assistant lists and loads presets** (`list_presets`, `select_preset`; `matribox_select_preset` on the desktop AI connection).
- **Rename a CLONE capture in place**, in the editor and with the MCP tool `matribox_rename_clone`.
- **Move or swap CLONE captures between slots**, and the presets that play them follow; the editor keeps a local copy of each capture it writes.
- **A clone usage index**: the editor remembers which preset plays which CLONE, so the move sheet opens at once (with *Scan again*).
- **CLONE and User IR slots in sheets with two tables**, with a summary in the panels.
- **With every CLONE slot in use, you choose which one to overwrite.**
- **A built tone's wah is bound to the expression pedal**, in the assistants and the MCP connection.

### New in 2.2

- **A CRUNCH preset role**, in yellow, between CLEAN and RHY: a name ending in `-CRUNCH` shows the chip,
  and the save dialogs have a CRUNCH button, like the other roles.
- **Matribox II Pro: a "Preset settings…" window**, like the official editor's, opened from the preset header.
  It has the CTRL 1-4 and the Preset CTRL (the blocks each one toggles), EXP 1 mode A, EXP 1 mode B and EXP 2,
  the quick knobs and the footswitches (tap, hold, the A+B / B+C / C+D pairs and Reset). The Preset CTRL, the
  footswitch hold, the pairs and Reset are checked on a real unit.

### New in 2.1

- **My instruments** for the assistant: save your guitars and pick one; they are carried in the JSON backups.
- **A capture type per Matribox CLONE slot** (amp only, full rig, pedal): a full rig is refused into an amp's FX return.
- **The paid model selector** recommends the newest model, marks each as best for tones, balanced or light,
  and switches away from a model the provider has retired.
- **The Matribox assistant sees the Patch Volume, BPM and Global EQ** and can set the volume and the BPM
  (the BPM needs Global Tempo on).
- **The chat shows the current step** while the assistant works.
- **MCP:** `set_rig` and `matribox_set_capture_kind` tell the assistant how you play and what each capture holds.
- **The DeepSeek provider was removed.**

### New in 2.0

- **Smart Box is officially supported.** Deleting an IR or capture slot
  and the factory reset are enabled, each behind a typed confirmation (the slot's label, or `RESET`).
- **Backups say which pedal they came from**, with a "This pedal / All pedals" filter.
- **Restore shows "What changes"**: model changes plus the parameters the old and new models share.
- **List parameters are one menu** with a descriptive caption ("Voicing: Cool/Hot"), on every pedal.
- **Matribox CAB menus show real-gear references** ("Based on …").

## The workstation

One fixed screen, dark "stage" theme by default, like a multi-effects workstation (HX Edit,
Axe-Edit); the pedal stays the source of truth.

- A preset list with sync and edit markers, a signal chain of blocks (add, remove, move, change
  model, bypass) and knobs, all live on the pedal, with Undo and Redo. **Organize…** reorders the slots.
- Header actions: Read, Revert, Save…, Copy…, Export (the official Sonicake `.prst`, same on every
  pedal), Import (`.prst` or `.json`, even another pedal's file: it is converted in one step and
  the report says what was approximated), **Convert preset to…** (rebuilds a preset for the other pedal), Tuner and Global options.
- Footswitches A-D under the chain; one column on a phone.

All the details: [docs/features.md](docs/features.md#the-workstation).

On a phone the same editor stacks into one column:

![The Matribox editor on a phone](docs/media/matribox-phone.jpg)

## The dock (Matribox II Pro)

A tabbed dock at the bottom holds the rest of the editor:

### AI: describe a tone, get it on the pedal

Type "Black Album rhythm tone" or "warmer, less gain"; the assistant picks models by the real gear
and sets the knobs live. It runs on your own free or paid AI key, straight from the editor.
[More](docs/features.md#ai-describe-a-tone-get-it-on-the-pedal).

![The AI tab: a request, the assistant's answer and what changed in the chain above](docs/media/matribox-ai.jpg)

### Clones & IRs

Turn a NAM capture into a CLONE slot, search [TONE3000](https://www.tone3000.com) and manage user
IRs. Rename and move CLONE captures from the *CLONE slots…* sheet. [More](docs/features.md#clones--irs).

![The Clones & IRs tab](docs/media/matribox-clones.jpg)

### Controls

Tuner, tap tempo, looper and drums, and the **Preset settings…** window (from the preset header): CTRL and
Preset CTRL, expression pedal, quick knobs and footswitches.
[More](docs/features.md#controls).

![The Matribox Preset settings window, Footswitches tab](docs/media/matribox-controls.jpg)

### Backups, Global & EQ

Back up and restore all 240 presets (every save backs up its slot first). Backups are labelled
per pedal, with a "This pedal / All pedals" filter. Restoring shows what changes before you
confirm: model changes plus the parameters the old and new models share. Device-wide options and
global EQ. [More](docs/features.md#backups-global--eq).

## The Pocket Master

The same workstation look and dock (Controls stays disabled). It finds the pedal by itself, edits
live, saves to P01..P50 with a backup, imports and exports `.json` and Sonicake `.prst` files, loads
NAM captures and IRs, and has global options and a SysEx log.
[More](docs/features.md#the-pocket-master).

![The Pocket Master in the workstation editor](docs/media/pocket-master.jpg)

## More screens

| | |
|---|---|
| ![The Smart Box in the workstation editor, in sync with the pedal](docs/media/smart-box.jpg) | ![The Smart Box Controls tab: footswitch FS1 and FS2 blocks and the EXP / FS jack](docs/media/smart-box-controls.jpg) |
| **Smart Box**: the same workstation, with its own models. | **Smart Box Controls:** blocks on FS1 and FS2 (up to 3 each) and the EXP / FS jack. |
| ![The MIDI tab with Set up my controller filled in for a four-button controller: preset up, preset down, FX1 and FX2](docs/media/midi-controller.jpg) | ![The import dialog showing "Preset converted from Matribox II Pro to Pocket Master" with the list of what changes](docs/media/import-converted.jpg) |
| **MIDI tab:** tell it what your 4-button controller sends and it shows the CC and SysEx for each button. | **Import:** another pedal's file is converted in one step, with a report of what was approximated. |
| ![The toolbar with the Use Bluetooth button beside the USB status chip](docs/media/toolbar-bluetooth.jpg) | ![The Pocket Master editor on a phone](docs/media/pocket-master-phone.jpg) |
| **Use Bluetooth** appears beside the USB chip when the browser supports it. | **Phone:** the editor stacks into one column. |

## What works where

- **Firmware:** tested on **V1.3.3** (Pocket Master), **V1.0.6** (Smart Box) and **V1.2.2** (Matribox II Pro); the editor reads the version and warns on another one.
- **Browsers:** Chrome, Edge and Opera on a computer, over USB; Bluetooth in Chrome and Edge.
  Not supported: Safari and every browser on iPhone and iPad (no Web MIDI); Firefox is untested.
  The desktop app covers macOS, Windows and Linux without a browser.
- What is checked on real units, and the Pocket Master firmware limits:
  [docs/features.md](docs/features.md#what-works-where).

## Install it as an app

The web editor installs like an app and then opens offline, for example on an Android tablet on
the pedalboard: in Chrome on Android open https://fgbona.github.io/OpenSonicX/ and choose
*menu (⋮) > Install app*; on a computer, use the install icon in the address bar. USB and
Bluetooth work as in the browser; TONE3000, the AI assistant and the first NAM conversion still
need the network. When a new version is out the editor says so and reloads only when you choose
*Reload*.

## Run it locally with Docker

`docker compose up --build` serves the editor on http://localhost:3000 (localhost only; Web MIDI
needs localhost or https).

## Repository layout

| Path | What it is |
|---|---|
| `packages/core` | The SysEx protocol in TypeScript: framing, decoding, model catalog, the guarded link to the pedal and the save/backup flows. No browser or MIDI dependency, so the web app and the MCP server share it. |
| `apps/web` | The Next.js editor. Web MIDI runs in the visitor's browser. |
| `apps/mcp` | An MCP server: the same core over native USB MIDI, for AI assistants ([README](apps/mcp/README.md)). |
| `apps/desktop` | The editor as a desktop app (Electron) for Linux, Windows and macOS: works offline, updates itself. |
| `docs/` | Feature guide, per-pedal notes, design notes and plans. |

## Desktop app

Each [release](https://github.com/fgbona/OpenSonicX/releases/latest) attaches installers:

| System | File |
|---|---|
| macOS, Apple Silicon (M1 and later) | `OpenSonicX-<version>-mac-arm64.dmg` |
| macOS, Intel | `OpenSonicX-<version>-mac-x64.dmg` |
| Windows | `OpenSonicX-<version>-win-x64.exe` |
| Linux | `OpenSonicX-<version>-linux-x86_64.AppImage` |

It runs the same editor offline and updates itself; the window resizes and goes full screen. Windows may show a SmartScreen warning: *More
info > Run anyway*. Renaming from *Pocket Master Editor*, building from the repository and the rest:
[docs/desktop.md](docs/desktop.md).

### Opening the app on macOS the first time

The app is not signed with a paid Apple Developer ID (it is open source and built by GitHub Actions
from this repository), so macOS blocks it the first time:

1. Open the app once; macOS blocks it.
2. Right away, open *System Settings > Privacy & Security* and scroll to the bottom: the OpenSonicX notice shows there for a short while, with an *Open Anyway* button. Click it and confirm.
3. Or run `xattr -dr com.apple.quarantine /Applications/OpenSonicX.app` in Terminal.

### AI connection (desktop app only)

The desktop app can let an AI client on the same computer (Claude Code, or any MCP client) drive
**the editor you have open**: you see every change at once and Undo takes it back. It is off until
you turn it on in the **AI connection** panel, listens on 127.0.0.1 only and needs a bearer token.
Setup, tools and the security model: [docs/desktop.md](docs/desktop.md#ai-connection-desktop-app-only)
and [SECURITY.md](SECURITY.md).

## Use it from an AI assistant (MCP)

Talk to your pedal from Claude or another MCP client ("more gain on the amp", "build the Black
Album rhythm tone on P50 and save it"). It runs on your computer and talks over USB to a Pocket
Master, a Smart Box or a Matribox II Pro.

```sh
claude mcp add opensonicx -- npx -y sonicake-opensonicx-mcp
```

Full docs (tools, safety, other clients, TONE3000, files): [apps/mcp/README.md](apps/mcp/README.md).
To keep tones you care about safe, set `OPENSONICX_PROTECTED_SLOTS` (for example `P01-P04`): the
server then refuses to write those slots. It is opt-in; unset, no slot is protected.
The server cannot see the editor's Rig option, instruments or capture types: tell it with
`set_rig` and `matribox_set_capture_kind`, and into an amp's FX return it refuses a CAB/IR or a
full-rig capture like the editor's assistant. The desktop app's AI connection uses the editor's own.

## Protocol

The wire format follows [`docs/PROTOCOL.md`](https://github.com/voronkovd/pocket-master-mcp/blob/main/docs/PROTOCOL.md)
of pocket-master-mcp (MIT). The implementation here was written from scratch.
Real captures from a V1.3.3 unit live in `packages/core/test/fixtures` and are
the reference the tests check against.

## Releases

Each version is a git tag, a [GitHub release](https://github.com/fgbona/OpenSonicX/releases)
and a container image in the GitHub Container Registry. Changes are listed in
[CHANGELOG.md](CHANGELOG.md). From 1.0 the project follows semantic versioning: the MCP tool
contract and the preset file format only change in a major version; versions below 1.0 were
previews.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; the
most useful thing you can send is a SysEx capture from your own unit.

## Credits and license

MIT, see [LICENSE](LICENSE). The model catalog comes from pocket-master-mcp,
which derived it from [PocketEdit](https://github.com/suckyble/PocketEdit);
see [NOTICE](NOTICE). Not affiliated with Sonicake.

Based on: the names of real gear shown next to the Matribox models ("Based on …") and in their
descriptions are trademarks of their owners, used only to describe the sound each model aims at.
This project has no affiliation with them, and they do not endorse it.
