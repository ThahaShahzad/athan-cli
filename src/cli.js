#!/usr/bin/env node
/**
 * cli.js
 * Entry point for the athan CLI.
 *
 * Commands:
 *   athan                  TUI dashboard (default)
 *   athan start            foreground scheduler — plays athan at prayer times
 *   athan times [date]     print today's (or a given date's) prayer times
 *   athan next             print the next prayer and countdown
 *   athan config show      print current config
 *   athan config set <key> <value>
 *   athan autostart enable|disable|status
 *   athan sounds           list available athan sounds
 *   athan test <sound>     play a sound once
 */
import { Command } from 'commander';
import {
  DEFAULTS,
  ATHAN_SOUNDS,
  FAJR_SOUNDS,
  loadConfig,
  saveConfig,
  setConfigValue,
  configPath,
} from './config.js';
import { promptForLocation } from './location.js';
import {
  PRAYER_INFO,
  METHODS,
  METHOD_LABELS,
  calculatePrayerTimes,
  getCurrentAndNext,
  getTimeUntilNext,
  formatTime,
  formatCountdown,
} from './prayer-times.js';
import { startScheduler } from './scheduler.js';
import { playSound } from './player.js';
import { runTui } from './tui.js';
import { enableAutostart, disableAutostart, autostartStatus } from './autostart.js';

const ALL_SOUNDS = [...ATHAN_SOUNDS, ...FAJR_SOUNDS];

/**
 * Ensure config has a location; prompt on first run otherwise.
 */
async function ensureLocation() {
  const config = loadConfig();
  if (typeof config.latitude === 'number' && typeof config.longitude === 'number') {
    return config;
  }
  const loc = await promptForLocation();
  const updated = { ...config, latitude: loc.lat, longitude: loc.lng };
  saveConfig(updated);
  console.log(`Location saved to ${configPath()}\n`);
  return updated;
}

function parseDateArg(dateStr) {
  if (!dateStr) return new Date();
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    console.error(`Invalid date: "${dateStr}". Use YYYY-MM-DD.`);
    process.exit(1);
  }
  return d;
}

const program = new Command();

program
  .name('athan')
  .description('Islamic prayer times CLI with athan audio playback')
  .version('1.0.0');

// Default command: TUI dashboard
program
  .command('tui', { isDefault: true, hidden: true })
  .description('Open the TUI dashboard (default)')
  .action(async () => {
    const config = await ensureLocation();
    runTui(config);
  });

program
  .command('start')
  .description('Run the athan scheduler in the foreground (plays athan at prayer times)')
  .action(async () => {
    const config = await ensureLocation();
    if (!config.athanEnabled) {
      console.log('Athan is disabled (athanEnabled=false). Enable it with: athan config set athanEnabled true');
      process.exit(1);
    }
    console.log(
      `Athan scheduler running for ${config.latitude}, ${config.longitude} ` +
        `(${METHOD_LABELS[config.method] || config.method}, ${config.madhab}).`
    );
    console.log('Press Ctrl+C to stop.\n');

    startScheduler(
      () => loadConfig(),
      (prayerKey) => {
        const stamp = new Date().toLocaleTimeString('en-US', { hour12: true });
        console.log(`[${stamp}] Playing athan for ${prayerKey}`);
      }
    );

    // Keep the process alive; exit cleanly on signals.
    const shutdown = () => {
      console.log('\nScheduler stopped.');
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });

program
  .command('times [date]')
  .description('Show prayer times for today or a given date (YYYY-MM-DD)')
  .action(async (dateStr) => {
    const config = await ensureLocation();
    const date = parseDateArg(dateStr);
    const times = calculatePrayerTimes(config.latitude, config.longitude, date, config.method, config.madhab);

    console.log(
      `Prayer times for ${date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`
    );
    console.log(`Location: ${config.latitude}, ${config.longitude} • ${METHOD_LABELS[config.method] || config.method} • ${config.madhab}\n`);
    for (const p of PRAYER_INFO) {
      console.log(`  ${p.en.padEnd(9)} ${formatTime(times[p.key])}`);
    }
  });

program
  .command('next')
  .description('Show the next prayer and time until it')
  .action(async () => {
    const config = await ensureLocation();
    const times = calculatePrayerTimes(config.latitude, config.longitude, new Date(), config.method, config.madhab);
    const { current, next } = getCurrentAndNext(times);
    const until = getTimeUntilNext(times);

    const nameOf = (key) => (PRAYER_INFO.find((p) => p.key === key) || { en: key }).en;

    console.log(`Current prayer: ${current === 'none' ? '—' : nameOf(current)}`);
    if (next === 'none' || until == null) {
      console.log('Next prayer:     Fajr (tomorrow)');
    } else {
      console.log(`Next prayer:     ${nameOf(next)} at ${formatTime(times[next])} (in ${formatCountdown(until)})`);
    }
  });

const configCmd = program.command('config').description('View or edit configuration');

configCmd
  .command('show')
  .description('Show current configuration')
  .action(() => {
    const config = loadConfig();
    console.log(`Config file: ${configPath()}\n`);
    for (const key of Object.keys(DEFAULTS)) {
      const val = config[key] === null ? '(not set)' : config[key];
      console.log(`  ${key.padEnd(14)} ${val}`);
    }
  });

configCmd
  .command('set <key> <value>')
  .description(`Set a config value. Keys: ${Object.keys(DEFAULTS).join(', ')}`)
  .action((key, value) => {
    try {
      if (key === 'method' && !METHODS[value]) {
        console.error(`Unknown method "${value}". Valid methods: ${Object.keys(METHODS).join(', ')}`);
        process.exit(1);
      }
      if (key === 'madhab' && !['Shafi', 'Hanafi'].includes(value)) {
        console.error('madhab must be "Shafi" or "Hanafi"');
        process.exit(1);
      }
      if ((key === 'athanSound' || key === 'fajrSound') && !ALL_SOUNDS.some((s) => s.key === value)) {
        console.error(`Unknown sound "${value}". Run \`athan sounds\` to list valid sounds.`);
        process.exit(1);
      }
      const updated = setConfigValue(key, value);
      console.log(`Set ${key} = ${updated[key]}`);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  });

const autostartCmd = program
  .command('autostart')
  .description('Manage starting `athan start` automatically at login');

autostartCmd
  .command('enable')
  .description('Run `athan start` at user login (systemd/launchd/Startup folder)')
  .action(() => {
    try {
      const p = enableAutostart();
      console.log(`Autostart enabled. Entry created at:\n  ${p}`);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  });

autostartCmd
  .command('disable')
  .description('Remove the login autostart entry and stop the service')
  .action(() => {
    try {
      const p = disableAutostart();
      console.log(`Autostart disabled. Removed entry at:\n  ${p}`);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  });

autostartCmd
  .command('status')
  .description('Show whether the autostart entry is installed and running')
  .action(() => {
    try {
      const s = autostartStatus();
      console.log(`Autostart entry: ${s.path}`);
      console.log(`  installed ${s.installed ? 'yes' : 'no'}`);
      console.log(`  enabled   ${s.enabled ? 'yes' : 'no'}`);
      if (s.running !== null) console.log(`  running   ${s.running ? 'yes' : 'no'}`);
      console.log(`  ${s.detail}`);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  });

program
  .command('sounds')
  .description('List available athan sounds')
  .action(() => {
    const config = loadConfig();
    console.log('Athan sounds (dhuhr/asr/maghrib/isha):');
    for (const s of ATHAN_SOUNDS) {
      const marker = s.key === config.athanSound ? ' (selected)' : '';
      console.log(`  ${s.key.padEnd(16)} ${s.label.padEnd(16)} ${s.size}${marker}`);
    }
    console.log('\nFajr sounds:');
    for (const s of FAJR_SOUNDS) {
      const marker = s.key === config.fajrSound ? ' (selected)' : '';
      console.log(`  ${s.key.padEnd(16)} ${s.label.padEnd(16)} ${s.size}${marker}`);
    }
  });

program
  .command('test <sound>')
  .description('Play a sound once (see `athan sounds`)')
  .action(async (sound) => {
    if (!ALL_SOUNDS.some((s) => s.key === sound)) {
      console.error(`Unknown sound "${sound}". Run \`athan sounds\` to list valid sounds.`);
      process.exit(1);
    }
    try {
      console.log(`Playing ${sound}... (Ctrl+C to stop)`);
      await playSound(sound);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
