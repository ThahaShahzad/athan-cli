/**
 * scheduler.js
 * Schedules athan playback at prayer times.
 * (Port of scheduleAthan from athan-web/src/scripts/athan-player.js)
 *
 * Differences from the web version:
 *   - plays audio through player.js (spawned OS player) instead of <audio>
 *   - recalculates prayer times at midnight
 *   - persists a lastPlayed state file so a restarted process does not
 *     replay a prayer that already played today
 */
import { calculatePrayerTimes } from './prayer-times.js';
import { playSound } from './player.js';
import { loadState, saveState } from './config.js';

const ATHAN_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

let scheduledTimeout = null;
let checkInterval = null;
let midnightTimeout = null;
let running = false;

function todayKey(date = new Date()) {
  // Local YYYY-MM-DD
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Check whether a prayer was already played today (persisted).
 */
function alreadyPlayed(prayerKey) {
  const state = loadState();
  const played = state.lastPlayed[todayKey()];
  return Array.isArray(played) && played.includes(prayerKey);
}

/**
 * Record a prayer as played today (persisted). Prunes older days.
 */
function markPlayed(prayerKey) {
  const state = loadState();
  const key = todayKey();
  // Keep only today's record — previous days are irrelevant.
  state.lastPlayed = { [key]: [...new Set([...(state.lastPlayed[key] || []), prayerKey])] };
  saveState(state);
}

/**
 * Play the athan for a prayer (fajr uses fajrSound, others athanSound).
 */
function fireAthan(prayerKey, settings, onAthanStart) {
  if (alreadyPlayed(prayerKey)) return false;

  markPlayed(prayerKey);
  const isFajr = prayerKey === 'fajr';
  const soundKey = isFajr ? settings.fajrSound : settings.athanSound;
  if (onAthanStart) onAthanStart(prayerKey);
  playSound(soundKey).catch((err) => console.error(err.message));
  return true;
}

/**
 * Schedule athan playback for upcoming prayer times.
 * @param {object} prayerTimes - calculated prayer times object
 * @param {object} settings - user settings
 * @param {function} onAthanStart - callback when athan starts (prayer key)
 */
function scheduleAthan(prayerTimes, settings, onAthanStart) {
  // Clear previous schedule
  if (scheduledTimeout) clearTimeout(scheduledTimeout);
  if (checkInterval) clearInterval(checkInterval);

  if (!settings.athanEnabled) return;

  const now = new Date();

  // Find the next upcoming prayer
  let nextPrayer = null;
  let nextTime = null;

  for (const key of ATHAN_PRAYERS) {
    const time = prayerTimes[key];
    if (time && time > now) {
      nextPrayer = key;
      nextTime = time;
      break;
    }
  }

  if (!nextPrayer || !nextTime) return; // All prayers past for today

  const msUntil = nextTime.getTime() - now.getTime();

  // Don't schedule if more than 24 hours away
  if (msUntil > 86400000) return;

  scheduledTimeout = setTimeout(() => {
    fireAthan(nextPrayer, settings, onAthanStart);

    // After playing, reschedule for next prayer
    setTimeout(() => {
      scheduleAthan(prayerTimes, settings, onAthanStart);
    }, 2000);
  }, msUntil);

  // Periodic re-check every 30 seconds to guard against drift
  checkInterval = setInterval(() => {
    const checkNow = new Date();
    for (const key of ATHAN_PRAYERS) {
      const time = prayerTimes[key];
      if (!time) continue;
      const diff = Math.abs(time.getTime() - checkNow.getTime());
      // If within 2 seconds of a prayer time, play it
      if (diff < 2000) {
        clearInterval(checkInterval);
        fireAthan(key, settings, onAthanStart);
        break;
      }
    }
  }, 30000);
}

/**
 * Schedule a recalculation of prayer times at the next midnight.
 */
function scheduleMidnightRecalc(getSettings, onAthanStart) {
  if (midnightTimeout) clearTimeout(midnightTimeout);

  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);

  midnightTimeout = setTimeout(() => {
    const settings = getSettings();
    const times = calculatePrayerTimes(
      settings.latitude,
      settings.longitude,
      new Date(),
      settings.method,
      settings.madhab
    );
    scheduleAthan(times, settings, onAthanStart);
    scheduleMidnightRecalc(getSettings, onAthanStart);
  }, midnight.getTime() - now.getTime() + 1000);
}

/**
 * Start the scheduler. Recalculates today's times, arms the timers, and
 * re-arms at midnight.
 * @param {function} getSettings - returns current settings (fresh each time)
 * @param {function} onAthanStart - callback (prayerKey) when athan fires
 */
function startScheduler(getSettings, onAthanStart) {
  stopScheduler();
  running = true;

  const settings = getSettings();
  const times = calculatePrayerTimes(
    settings.latitude,
    settings.longitude,
    new Date(),
    settings.method,
    settings.madhab
  );
  scheduleAthan(times, settings, onAthanStart);
  scheduleMidnightRecalc(getSettings, onAthanStart);
}

/**
 * Clean up timers.
 */
function stopScheduler() {
  if (scheduledTimeout) clearTimeout(scheduledTimeout);
  if (checkInterval) clearInterval(checkInterval);
  if (midnightTimeout) clearTimeout(midnightTimeout);
  scheduledTimeout = null;
  checkInterval = null;
  midnightTimeout = null;
  running = false;
}

function isRunning() {
  return running;
}

export { startScheduler, stopScheduler, isRunning, scheduleAthan, alreadyPlayed, markPlayed };
