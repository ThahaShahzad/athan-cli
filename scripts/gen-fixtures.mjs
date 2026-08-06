/**
 * gen-fixtures.mjs
 * Dumps `adhan` prayer-time output to tests/fixtures.json over a grid of
 * calculation methods x madhabs x coordinates x dates. The fixtures are
 * shared with the Rust port for cross-verification.
 *
 * Usage: node scripts/gen-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { METHODS, calculatePrayerTimes } from '../src/prayer-times.js';

const COORDS = [
  { name: 'NYC', lat: 40.7128, lng: -74.006 },
  { name: 'Makkah', lat: 21.4225, lng: 39.8262 },
  { name: 'London', lat: 51.5074, lng: -0.1278 },
  { name: 'Tromso', lat: 69.6492, lng: 18.9553 }, // high-latitude
  { name: 'Sydney', lat: -33.8688, lng: 151.2093 },
];

const DATES = ['2026-01-15', '2026-03-20', '2026-06-21', '2026-09-22', '2026-12-21'];
const MADHABS = ['Shafi', 'Hanafi'];

/**
 * Serialize a Date to ISO string; null when the library returns an Invalid
 * Date (e.g. Tromsø at the summer solstice, where fajr/sunrise/maghrib/isha
 * do not occur and no high-latitude adjustment is applied — same behavior
 * as the web app).
 */
function toISO(d) {
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

const rows = [];

for (const method of Object.keys(METHODS)) {
  for (const madhab of MADHABS) {
    for (const coord of COORDS) {
      for (const date of DATES) {
        // Noon local time avoids any date-boundary ambiguity in the input.
        const times = calculatePrayerTimes(coord.lat, coord.lng, new Date(`${date}T12:00:00`), method, madhab);
        rows.push({
          method,
          madhab,
          lat: coord.lat,
          lng: coord.lng,
          date,
          fajr: toISO(times.fajr),
          sunrise: toISO(times.sunrise),
          dhuhr: toISO(times.dhuhr),
          asr: toISO(times.asr),
          maghrib: toISO(times.maghrib),
          isha: toISO(times.isha),
        });
      }
    }
  }
}

const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(rows, null, 2) + '\n');
console.log(`Wrote ${rows.length} fixture rows to ${outPath}`);
