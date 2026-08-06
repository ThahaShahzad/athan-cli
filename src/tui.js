/**
 * tui.js
 * Blessed-based TUI dashboard: big clock + Hijri date, countdown to the
 * next prayer, 6 prayer rows (next highlighted), a night-thirds (Qiyam)
 * row, and a footer with location/method + key bindings.
 *
 * Keys:
 *   q  quit
 *   t  test athan sound
 *   d  toggle scheduler (athan playback at prayer times)
 */
import blessed from 'blessed';
import {
  PRAYER_INFO,
  METHOD_LABELS,
  calculatePrayerTimes,
  calculateNightThirds,
  getCurrentAndNext,
  getTimeUntilNext,
  formatTime,
  formatCountdown,
} from './prayer-times.js';
import { playSound } from './player.js';
import { startScheduler, stopScheduler, isRunning } from './scheduler.js';
import { loadConfig, saveConfig } from './config.js';

function getClockTime() {
  return new Date().toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function getDateString() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getHijriDate() {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return '';
  }
}

/**
 * Run the TUI dashboard.
 * @param {object} config - resolved config (must include latitude/longitude)
 */
function runTui(config) {
  const screen = blessed.screen({
    smartCSR: true,
    title: 'athan',
    fullUnicode: true,
  });

  const clock = blessed.box({
    parent: screen,
    top: 0,
    left: 0,
    width: '100%',
    height: 3,
    align: 'center',
    valign: 'middle',
    tags: true,
    style: { fg: 'white', bold: true },
  });

  const hijri = blessed.box({
    parent: screen,
    top: 3,
    left: 0,
    width: '100%',
    height: 1,
    align: 'center',
    tags: true,
    style: { fg: 'cyan' },
  });

  const countdown = blessed.box({
    parent: screen,
    top: 4,
    left: 0,
    width: '100%',
    height: 2,
    align: 'center',
    valign: 'middle',
    tags: true,
    style: { fg: 'green' },
  });

  const table = blessed.box({
    parent: screen,
    top: 7,
    left: 'center',
    width: '60%',
    height: 8,
    tags: true,
  });

  const qiyam = blessed.box({
    parent: screen,
    top: 15,
    left: 'center',
    width: '60%',
    height: 2,
    tags: true,
    style: { fg: 'magenta' },
  });

  const footer = blessed.box({
    parent: screen,
    bottom: 0,
    left: 0,
    width: '100%',
    height: 2,
    tags: true,
    style: { fg: 'gray' },
  });

  function render() {
    const cfg = loadConfig();
    const times = calculatePrayerTimes(cfg.latitude, cfg.longitude, new Date(), cfg.method, cfg.madhab);
    const { next } = getCurrentAndNext(times);
    const until = getTimeUntilNext(times);

    clock.setContent(`{bold}${getClockTime()}{/bold}`);
    hijri.setContent(`${getDateString()}  •  ${getHijriDate()}`);

    if (next !== 'none' && until != null) {
      const nextInfo = PRAYER_INFO.find((p) => p.key === next);
      countdown.setContent(`Next: {bold}${nextInfo ? nextInfo.en : next}{/bold} in ${formatCountdown(until)}`);
    } else {
      countdown.setContent('Next: Fajr tomorrow');
    }

    const lines = PRAYER_INFO.map((p) => {
      const isNext = p.key === next;
      const label = `${p.en.padEnd(9)} ${formatTime(times[p.key])}`;
      return isNext ? `{green-fg}{bold}▶ ${label}{/bold}{/green-fg}` : `  ${label}`;
    });
    table.setContent(lines.join('\n'));

    const thirds = calculateNightThirds(
      cfg.latitude,
      cfg.longitude,
      new Date(),
      cfg.method,
      cfg.madhab
    );
    const activeLabel = thirds.active ? ` (third ${thirds.active} of 3)` : '';
    qiyam.setContent(
      `Qiyam — last third of night${activeLabel}\n` +
        `  ${formatTime(thirds.third3.start)} → ${formatTime(thirds.third3.end)}`
    );

    const schedulerState = isRunning() ? '{green-fg}on{/green-fg}' : '{red-fg}off{/red-fg}';
    const methodLabel = METHOD_LABELS[cfg.method] || cfg.method;
    footer.setContent(
      ` ${cfg.latitude}, ${cfg.longitude} • ${methodLabel} • ${cfg.madhab} • scheduler: ${schedulerState}\n` +
        ' [q] quit   [t] test athan   [d] toggle scheduler'
    );

    screen.render();
  }

  screen.key(['q', 'C-c'], () => {
    stopScheduler();
    screen.destroy();
    process.exit(0);
  });

  screen.key(['t'], () => {
    const cfg = loadConfig();
    playSound(cfg.athanSound).catch(() => {});
  });

  screen.key(['d'], () => {
    const cfg = loadConfig();
    if (isRunning()) {
      stopScheduler();
    } else {
      startScheduler(
        () => loadConfig(),
        (prayerKey) => {
          render();
        }
      );
      // Persist the toggle so `athan start` and the TUI agree.
      saveConfig({ ...cfg, athanEnabled: true });
    }
    render();
  });

  const tick = setInterval(render, 1000);
  screen.on('destroy', () => clearInterval(tick));

  render();
}

export { runTui };
