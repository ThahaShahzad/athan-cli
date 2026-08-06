/**
 * location.js
 * Location handling for the CLI: manual lat/lng input or IP geolocation
 * via https://ipapi.co/json/ (with user consent).
 * (Ported from athan-web/src/scripts/location.js)
 */
import readline from 'node:readline/promises';

/**
 * Get approximate location from IP address.
 * Uses ipapi.co (free, no API key required, ~city-level accuracy).
 * @returns {Promise<{ lat: number, lng: number }>}
 */
async function fetchLocationByIP() {
  const response = await fetch('https://ipapi.co/json/', {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('IP geolocation service unavailable.');
  }

  const data = await response.json();

  if (typeof data.latitude !== 'number' || typeof data.longitude !== 'number') {
    throw new Error('IP geolocation returned invalid data.');
  }

  return {
    lat: Math.round(data.latitude * 10000) / 10000,
    lng: Math.round(data.longitude * 10000) / 10000,
  };
}

function isValidLat(n) {
  return Number.isFinite(n) && Math.abs(n) <= 90;
}

function isValidLng(n) {
  return Number.isFinite(n) && Math.abs(n) <= 180;
}

/**
 * Interactively resolve the user's location on first run.
 * Offers manual lat/lng entry or IP-based geolocation (with consent).
 * @returns {Promise<{ lat: number, lng: number }>}
 */
async function promptForLocation() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  // Use the async iterator (which buffers lines) instead of rl.question so
  // piped stdin doesn't lose input lines between prompts.
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (prompt) => {
    process.stdout.write(prompt);
    const { value } = await lines.next();
    return value ?? '';
  };

  try {
    console.log('\nNo location configured yet.');

    for (;;) {
      const answer = await ask(
        'Enter coordinates manually (m) or detect from your IP address (i)? [m/i] '
      );
      const choice = answer.trim().toLowerCase();

      if (choice === 'i') {
        const consent = await ask(
          'This sends your IP address to https://ipapi.co to estimate your location. Continue? [y/N] '
        );
        if (consent.trim().toLowerCase() !== 'y') continue;
        try {
          const loc = await fetchLocationByIP();
          console.log(`Detected location: ${loc.lat}, ${loc.lng}`);
          const ok = await ask('Use this location? [Y/n] ');
          if (ok.trim().toLowerCase() === 'n') continue;
          return loc;
        } catch (err) {
          console.error(`IP geolocation failed: ${err.message}`);
          continue;
        }
      }

      if (choice === 'm' || choice === '') {
        const latStr = await ask('Latitude (e.g. 40.7128): ');
        const lngStr = await ask('Longitude (e.g. -74.0060): ');
        const lat = Number(latStr.trim());
        const lng = Number(lngStr.trim());
        if (!isValidLat(lat) || !isValidLng(lng)) {
          console.error('Invalid coordinates. Latitude must be -90..90, longitude -180..180.');
          continue;
        }
        return { lat, lng };
      }
    }
  } finally {
    rl.close();
  }
}

export { fetchLocationByIP, promptForLocation, isValidLat, isValidLng };
