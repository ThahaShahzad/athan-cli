/**
 * player.js
 * Audio playback for the athan CLI by spawning a per-OS player:
 *   - macOS:   afplay
 *   - Linux:   mpg123, then ffplay (-nodisp -autoexit)
 *   - Windows: PowerShell presentationCore MediaPlayer (best-effort)
 * The first available player is probed once and cached.
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AUDIO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'audio');

const INSTALL_HINTS = {
  darwin: 'afplay should be built into macOS; if it is missing your system is broken.',
  linux:
    'No audio player found. Install one, e.g.:\n' +
    '  Debian/Ubuntu: sudo apt install mpg123   (or ffmpeg for ffplay)\n' +
    '  Fedora:        sudo dnf install mpg123   (or ffmpeg)\n' +
    '  Arch:          sudo pacman -S mpg123     (or ffmpeg)',
  win32: 'No audio player found. Windows playback uses PowerShell presentationCore; make sure powershell.exe is available.',
};

let cachedPlayer = undefined; // undefined = not probed yet, null = none found

function commandExists(cmd) {
  const result = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
    stdio: 'ignore',
  });
  return result.status === 0;
}

/**
 * Probe for an available player once. Returns a descriptor
 * { name, buildArgs(file) } or null if none found.
 */
function probePlayer() {
  if (cachedPlayer !== undefined) return cachedPlayer;

  let player = null;

  if (process.platform === 'darwin') {
    if (commandExists('afplay')) {
      player = { name: 'afplay', buildArgs: (file) => ({ cmd: 'afplay', args: [file] }) };
    }
  } else if (process.platform === 'win32') {
    if (commandExists('powershell.exe') || commandExists('powershell')) {
      const cmd = commandExists('powershell.exe') ? 'powershell.exe' : 'powershell';
      player = {
        name: 'powershell',
        buildArgs: (file) => ({
          cmd,
          args: [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            'Add-Type -AssemblyName presentationCore; ' +
              `$player = New-Object System.Windows.Media.MediaPlayer; ` +
              `$player.Open([uri]'${file.replace(/'/g, "''")}'); ` +
              '$player.Play(); ' +
              'Start-Sleep -Milliseconds 500; ' +
              'while ($player.NaturalDuration.HasTimeSpan -eq $false) { Start-Sleep -Milliseconds 200 }; ' +
              'Start-Sleep -Seconds ([int]$player.NaturalDuration.TimeSpan.TotalSeconds + 1)',
          ],
        }),
      };
    }
  } else {
    // Linux and other unix-likes
    if (commandExists('mpg123')) {
      player = { name: 'mpg123', buildArgs: (file) => ({ cmd: 'mpg123', args: ['-q', file] }) };
    } else if (commandExists('ffplay')) {
      player = {
        name: 'ffplay',
        buildArgs: (file) => ({ cmd: 'ffplay', args: ['-nodisp', '-autoexit', '-loglevel', 'quiet', file] }),
      };
    }
  }

  cachedPlayer = player;
  return player;
}

/**
 * Get the resolved path of a bundled sound file.
 * @param {string} soundKey - e.g. 'adhan-alaqsa'
 */
function soundPath(soundKey) {
  // Guard against path traversal — sound keys are simple identifiers.
  if (!/^[\w-]+$/.test(soundKey)) {
    throw new Error(`Invalid sound key: "${soundKey}"`);
  }
  return path.join(AUDIO_DIR, `${soundKey}.mp3`);
}

/**
 * Play an athan sound file. Resolves when playback finishes.
 * @param {string} soundKey - e.g. 'adhan-fajr'
 * @returns {Promise<void>}
 */
function playSound(soundKey) {
  return new Promise((resolve, reject) => {
    const player = probePlayer();
    if (!player) {
      const hint = INSTALL_HINTS[process.platform] || INSTALL_HINTS.linux;
      reject(new Error(`Cannot play athan audio: ${hint}`));
      return;
    }

    let file;
    try {
      file = soundPath(soundKey);
    } catch (err) {
      reject(err);
      return;
    }

    const { cmd, args } = player.buildArgs(file);
    const child = spawn(cmd, args, { stdio: 'ignore' });

    child.on('error', (err) => {
      reject(new Error(`Failed to start ${player.name}: ${err.message}`));
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${player.name} exited with code ${code}`));
    });
  });
}

export { playSound, probePlayer, soundPath, AUDIO_DIR };
