# athan-cli

Cross-platform command-line app that calculates Islamic prayer times and plays the athan (call to prayer) at those times. A Node.js port of the [athan-web](../athan-web) PWA.

## Requirements

- Node.js >= 18
- An audio player for your platform:
  - **macOS**: `afplay` (built in)
  - **Linux**: `mpg123` or `ffplay` (from ffmpeg) — e.g. `sudo apt install mpg123`
  - **Windows**: PowerShell (built in, best-effort via presentationCore MediaPlayer)

## Install

One-liner (Linux/macOS) — installs into `~/.local/share/athan-cli` and links
`athan` into `~/.local/bin` (idempotent; re-running updates in place):

```sh
curl -fsSL https://raw.githubusercontent.com/ThahaShahzad/athan-cli/main/install.sh | bash
```

Or manually:

```sh
npm install
npm link        # makes the `athan` command available globally
```

## Usage

```
athan                  TUI dashboard (default)
athan start            foreground scheduler — plays athan at prayer times
athan times [date]     prayer times for today or a date (YYYY-MM-DD)
athan next             next prayer and countdown
athan config show      show current configuration
athan config set <key> <value>
athan autostart enable   run `athan start` automatically at login
athan autostart disable  remove the login autostart entry
athan autostart status   show autostart installed/running state
athan sounds           list available athan sounds
athan test <sound>     play a sound once
```

On first run (any command that needs a location) you'll be prompted to enter
latitude/longitude manually or to detect an approximate location from your IP
address via [ipapi.co](https://ipapi.co) (only with your consent).

### TUI keys

- `q` — quit
- `t` — test-play the configured athan sound
- `d` — toggle the athan scheduler on/off

The dashboard shows a live clock with the Hijri date, a countdown to the next
prayer, all six prayer times (next one highlighted), and the night-thirds
(Qiyam) window — the last third of the night, the recommended time for
Tahajjud.

## Configuration

Config lives at:

- Linux/macOS: `$XDG_CONFIG_HOME/athan/config.json` (or `~/.config/athan/config.json`)
- Windows: `%APPDATA%\athan\config.json`

```json
{
  "latitude": 40.7128,
  "longitude": -74.006,
  "method": "NorthAmerica",
  "madhab": "Shafi",
  "athanSound": "adhan-alaqsa",
  "fajrSound": "adhan-fajr",
  "athanEnabled": true
}
```

Calculation methods: `NorthAmerica`, `MuslimWorldLeague`, `Egyptian`,
`UmmAlQura`, `Karachi`, `Dubai`, `Kuwait`, `Qatar`, `Singapore`, `Tehran`,
`Turkey`, `MoonsightingCommittee`. Madhabs: `Shafi`, `Hanafi`.

A `state.json` in the same directory tracks which prayers already played
today, so restarting the scheduler doesn't replay a prayer.

## Autostart

`athan autostart enable` registers `athan start` to run automatically at user
login, so the athan plays at prayer times without you launching anything:

- **Linux**: a systemd *user* unit at `~/.config/systemd/user/athan.service`
  (requires `systemctl`; `systemctl --user enable --now athan.service`). If a
  global `athan` bin is on your PATH the unit uses it; otherwise it invokes
  your current `node` with the absolute path of this repo's `src/cli.js`.
- **macOS**: a launchd agent at `~/Library/LaunchAgents/org.athan.cli.plist`
  (`RunAtLoad` + `KeepAlive`), loaded with `launchctl load`.
- **Windows**: best-effort `athan.bat` in
  `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\`.

`athan autostart disable` stops and removes the entry; `athan autostart
status` reports whether it's installed, enabled, and (on Linux/macOS)
running.

## Scheduler

`athan start` arms a timer for the next prayer, runs a 30-second drift-guard
interval that fires within 2 seconds of any prayer time, and recalculates
times at midnight. Fajr plays `fajrSound`; the other four prayers (sunrise
excluded) play `athanSound`.

## Development

```sh
node src/cli.js times          # run without linking
node scripts/gen-fixtures.mjs  # regenerate tests/fixtures.json
```

`tests/fixtures.json` holds prayer-time output for a grid of all 12
calculation methods × 2 madhabs × 5 locations (NYC, Makkah, London, Tromsø,
Sydney) × 5 dates in 2026. It is shared with the Rust port of this project
for cross-verification.
