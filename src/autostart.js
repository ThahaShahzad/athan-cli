/**
 * autostart.js
 * Register/remove `athan start` to run automatically at user login.
 *
 * Mechanisms per platform:
 *   - Linux:   systemd user unit ~/.config/systemd/user/athan.service
 *   - macOS:   launchd agent ~/Library/LaunchAgents/org.athan.cli.plist
 *   - Windows: athan.bat in %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI_PATH = fileURLToPath(new URL('./cli.js', import.meta.url));
const SERVICE_NAME = 'athan.service';
const PLIST_LABEL = 'org.athan.cli';

/**
 * Absolute path of a command on PATH, or null if not found.
 */
function which(cmd) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const p = path.join(dir, cmd + ext);
      try {
        fs.accessSync(p, fs.constants.X_OK);
        return p;
      } catch {
        // keep looking
      }
    }
  }
  return null;
}

/**
 * The command the autostart entry should run.
 * Prefers a global `athan` bin on PATH; falls back to `node <abs path of cli.js> start`.
 */
function startCommand() {
  const athanBin = which('athan');
  if (athanBin) return { argv: [athanBin, 'start'], display: `${athanBin} start` };
  return { argv: [process.execPath, CLI_PATH, 'start'], display: `${process.execPath} ${CLI_PATH} start` };
}

function systemdDir() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'systemd', 'user');
}

function unitPath() {
  return path.join(systemdDir(), SERVICE_NAME);
}

function plistPath() {
  return path.join(os.homedir(), 'Library', 'LaunchAgents', `${PLIST_LABEL}.plist`);
}

function batPath() {
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'athan.bat');
}

/**
 * Run a command, returning trimmed stdout. Throws a clean error on failure.
 */
function run(cmd, args, { allowFailure = false } = {}) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    if (allowFailure) return null;
    const detail = (err.stderr || err.message || '').toString().trim();
    throw new Error(`"${cmd} ${args.join(' ')}" failed${detail ? `: ${detail.split('\n')[0]}` : ''}`);
  }
}

function requireSystemctl() {
  const bin = which('systemctl');
  if (!bin) {
    throw new Error('systemctl not found on PATH. Autostart on Linux requires systemd; set it up manually for your init system.');
  }
  return bin;
}

// --- Linux (systemd user unit) ---

function enableLinux() {
  const systemctl = requireSystemctl();
  const { argv } = startCommand();
  const unit = [
    '[Unit]',
    'Description=Athan prayer-time scheduler (athan-cli)',
    'After=default.target',
    '',
    '[Service]',
    `ExecStart=${argv.join(' ')}`,
    'Restart=on-failure',
    'RestartSec=10',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');

  fs.mkdirSync(systemdDir(), { recursive: true });
  fs.writeFileSync(unitPath(), unit);
  run(systemctl, ['--user', 'daemon-reload']);
  run(systemctl, ['--user', 'enable', '--now', SERVICE_NAME]);
  return unitPath();
}

function disableLinux() {
  const systemctl = requireSystemctl();
  run(systemctl, ['--user', 'disable', '--now', SERVICE_NAME], { allowFailure: true });
  try {
    fs.unlinkSync(unitPath());
  } catch {
    // not installed
  }
  run(systemctl, ['--user', 'daemon-reload'], { allowFailure: true });
  return unitPath();
}

function statusLinux() {
  const systemctl = requireSystemctl();
  const installed = fs.existsSync(unitPath());
  const enabled = run(systemctl, ['--user', 'is-enabled', SERVICE_NAME], { allowFailure: true });
  const active = run(systemctl, ['--user', 'is-active', SERVICE_NAME], { allowFailure: true });
  return {
    path: unitPath(),
    installed,
    enabled: enabled === 'enabled',
    running: active === 'active',
    detail: `enabled=${enabled || 'unknown'}, active=${active || 'unknown'}`,
  };
}

// --- macOS (launchd agent) ---

function enableDarwin() {
  const { argv } = startCommand();
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${argv.map((a) => `    <string>${a}</string>`).join('\n')}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
</dict>
</plist>
`;

  const p = plistPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (fs.existsSync(p)) run('launchctl', ['unload', p], { allowFailure: true });
  fs.writeFileSync(p, plist);
  run('launchctl', ['load', p]);
  return p;
}

function disableDarwin() {
  const p = plistPath();
  if (fs.existsSync(p)) {
    run('launchctl', ['unload', p], { allowFailure: true });
    fs.unlinkSync(p);
  }
  return p;
}

function statusDarwin() {
  const p = plistPath();
  const installed = fs.existsSync(p);
  const list = run('launchctl', ['list'], { allowFailure: true }) || '';
  const line = list.split('\n').find((l) => l.includes(PLIST_LABEL));
  const pid = line ? line.split('\t')[0] : null;
  return {
    path: p,
    installed,
    enabled: installed,
    running: Boolean(pid && pid !== '-'),
    detail: line ? `launchctl: ${line.trim()}` : 'not loaded in launchd',
  };
}

// --- Windows (Startup folder .bat) ---

function enableWindows() {
  const { argv } = startCommand();
  const bat = ['@echo off', ...argv.map((a) => `"${a}"`)].join('\r\n') + '\r\n';
  const p = batPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, bat);
  return p;
}

function disableWindows() {
  const p = batPath();
  try {
    fs.unlinkSync(p);
  } catch {
    // not installed
  }
  return p;
}

function statusWindows() {
  const p = batPath();
  const installed = fs.existsSync(p);
  return {
    path: p,
    installed,
    enabled: installed,
    running: null,
    detail: 'Windows Startup-folder entries cannot be queried for running state',
  };
}

// --- Public API ---

const PLATFORMS = {
  linux: { enable: enableLinux, disable: disableLinux, status: statusLinux },
  darwin: { enable: enableDarwin, disable: disableDarwin, status: statusDarwin },
  win32: { enable: enableWindows, disable: disableWindows, status: statusWindows },
};

function platformImpl() {
  const impl = PLATFORMS[process.platform];
  if (!impl) {
    throw new Error(`Autostart is not supported on this platform (${process.platform}).`);
  }
  return impl;
}

function enableAutostart() {
  return platformImpl().enable();
}

function disableAutostart() {
  return platformImpl().disable();
}

function autostartStatus() {
  return platformImpl().status();
}

export { enableAutostart, disableAutostart, autostartStatus };
