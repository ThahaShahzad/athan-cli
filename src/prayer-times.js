/**
 * prayer-times.js
 * Wrapper around the adhan library for prayer time calculation.
 * Pure client-side math — zero network calls.
 * (Ported near-verbatim from athan-web/src/scripts/prayer-times.js)
 */
import {
  Coordinates,
  CalculationMethod,
  PrayerTimes,
  Madhab,
} from 'adhan';

// Calculation method map
const METHODS = {
  NorthAmerica: () => CalculationMethod.NorthAmerica(),
  MuslimWorldLeague: () => CalculationMethod.MuslimWorldLeague(),
  Egyptian: () => CalculationMethod.Egyptian(),
  UmmAlQura: () => CalculationMethod.UmmAlQura(),
  Karachi: () => CalculationMethod.Karachi(),
  Dubai: () => CalculationMethod.Dubai(),
  Kuwait: () => CalculationMethod.Kuwait(),
  Qatar: () => CalculationMethod.Qatar(),
  Singapore: () => CalculationMethod.Singapore(),
  Tehran: () => CalculationMethod.Tehran(),
  Turkey: () => CalculationMethod.Turkey(),
  MoonsightingCommittee: () => CalculationMethod.MoonsightingCommittee(),
};

const METHOD_LABELS = {
  NorthAmerica: 'ISNA (North America)',
  MuslimWorldLeague: 'Muslim World League',
  Egyptian: 'Egyptian General Authority',
  UmmAlQura: 'Umm Al-Qura (Saudi)',
  Karachi: 'University of Islamic Sciences, Karachi',
  Dubai: 'Dubai',
  Kuwait: 'Kuwait',
  Qatar: 'Qatar',
  Singapore: 'Singapore',
  Tehran: 'Institute of Geophysics, Tehran',
  Turkey: 'Diyanet (Turkey)',
  MoonsightingCommittee: 'Moonsighting Committee',
};

// Prayer names in English and Arabic
const PRAYER_INFO = [
  { key: 'fajr', en: 'Fajr', ar: 'الفجر' },
  { key: 'sunrise', en: 'Sunrise', ar: 'الشروق' },
  { key: 'dhuhr', en: 'Dhuhr', ar: 'الظهر' },
  { key: 'asr', en: 'Asr', ar: 'العصر' },
  { key: 'maghrib', en: 'Maghrib', ar: 'المغرب' },
  { key: 'isha', en: 'Isha', ar: 'العشاء' },
];

// Prayers that get athan (exclude sunrise)
const ATHAN_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/**
 * Calculate prayer times for a given location and date.
 * @param {number} lat
 * @param {number} lng
 * @param {Date} date
 * @param {string} method - key from METHODS
 * @param {string} madhab - 'Shafi' or 'Hanafi'
 * @returns {object}
 */
function calculatePrayerTimes(lat, lng, date, method = 'NorthAmerica', madhab = 'Shafi') {
  const coords = new Coordinates(lat, lng);
  const params = METHODS[method] ? METHODS[method]() : CalculationMethod.NorthAmerica();

  if (madhab === 'Hanafi') {
    params.madhab = Madhab.Hanafi;
  } else {
    params.madhab = Madhab.Shafi;
  }

  const pt = new PrayerTimes(coords, date, params);

  return {
    fajr: pt.fajr,
    sunrise: pt.sunrise,
    dhuhr: pt.dhuhr,
    asr: pt.asr,
    maghrib: pt.maghrib,
    isha: pt.isha,
    _raw: pt,
  };
}

/**
 * Get the current prayer and next prayer.
 */
function getCurrentAndNext(prayerTimes) {
  const raw = prayerTimes._raw;
  const current = raw.currentPrayer();
  const next = raw.nextPrayer();

  return { current, next };
}

/**
 * Get time until next prayer in milliseconds.
 */
function getTimeUntilNext(prayerTimes) {
  const raw = prayerTimes._raw;
  const now = new Date();
  const next = raw.nextPrayer();

  if (next === 'none') {
    // After isha — next is fajr tomorrow
    return null;
  }

  const nextTime = raw.timeForPrayer(next);
  return nextTime ? nextTime.getTime() - now.getTime() : null;
}

/**
 * Calculate the three thirds of the night for a given location/date.
 *
 * The "night" in Islamic tradition runs from Maghrib to the following
 * Fajr. We compute both yesterday's and tomorrow's prayer times so the
 * function can return the segment that contains `now`, or — if we are
 * currently during the day — the segment that will begin at today's
 * Maghrib.
 *
 * The LAST third is the recommended time for Qiyam (Tahajjud).
 */
function calculateNightThirds(lat, lng, date, method, madhab, now) {
  const ref = now || new Date();
  const today = new Date(date || ref);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const todayTimes = calculatePrayerTimes(lat, lng, today, method, madhab);
  const yesterdayTimes = calculatePrayerTimes(lat, lng, yesterday, method, madhab);
  const tomorrowTimes = calculatePrayerTimes(lat, lng, tomorrow, method, madhab);

  // Two possible night windows: yesterday-maghrib → today-fajr (early
  // morning) and today-maghrib → tomorrow-fajr (evening/night).
  const windowA = {
    start: yesterdayTimes.maghrib,
    end: todayTimes.fajr,
    label: 'past',
  };
  const windowB = {
    start: todayTimes.maghrib,
    end: tomorrowTimes.fajr,
    label: 'upcoming',
  };

  // Pick the window containing `ref`, otherwise the next-upcoming one.
  let win;
  if (ref >= windowA.start && ref < windowA.end) {
    win = windowA;
  } else if (ref >= windowB.start && ref < windowB.end) {
    win = windowB;
  } else {
    // Daytime — next night is windowB
    win = windowB;
  }

  const totalMs = win.end.getTime() - win.start.getTime();
  const thirdMs = totalMs / 3;

  const third1Start = win.start;
  const third1End = new Date(win.start.getTime() + thirdMs);
  const third2Start = third1End;
  const third2End = new Date(win.start.getTime() + thirdMs * 2);
  const third3Start = third2End; // Qiyam begins
  const third3End = win.end;

  // Active third (1, 2, 3) or null if outside the window.
  let active = null;
  if (ref >= third1Start && ref < third2Start) active = 1;
  else if (ref >= third2Start && ref < third3Start) active = 2;
  else if (ref >= third3Start && ref < third3End) active = 3;

  // Progress through the active third (0..1), 0 if none.
  let progress = 0;
  if (active === 1) progress = (ref - third1Start) / (third2Start - third1Start);
  else if (active === 2) progress = (ref - third2Start) / (third3Start - third2Start);
  else if (active === 3) progress = (ref - third3Start) / (third3End - third3Start);
  progress = Math.max(0, Math.min(1, progress));

  return {
    nightStart: win.start,
    nightEnd: win.end,
    totalMs,
    eachThirdMs: thirdMs,
    third1: { start: third1Start, end: third1End },
    third2: { start: third2Start, end: third2End },
    third3: { start: third3Start, end: third3End }, // Qiyam
    active,
    progress,
  };
}

/**
 * Format a Date object to a 12-hour time string.
 */
function formatTime(date) {
  if (!date) return '--:--';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Format milliseconds into a human-readable countdown.
 */
function formatCountdown(ms) {
  if (ms == null || ms < 0) return '';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export {
  METHODS,
  METHOD_LABELS,
  PRAYER_INFO,
  ATHAN_PRAYERS,
  calculatePrayerTimes,
  calculateNightThirds,
  getCurrentAndNext,
  getTimeUntilNext,
  formatTime,
  formatCountdown,
};
