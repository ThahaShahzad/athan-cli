/**
 * config.js
 * Config file persistence for the athan CLI.
 *
 * Config location:
 *   - Linux/macOS: $XDG_CONFIG_HOME/athan/config.json (fallback ~/.config/athan/config.json)
 *   - Windows:     %APPDATA%/athan/config.json
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DEFAULTS = {
  latitude: null,
  longitude: null,
  method: 'NorthAmerica',
  madhab: 'Shafi',
  athanSound: 'adhan-alaqsa',
  fajrSound: 'adhan-fajr',
  athanEnabled: true,
};

// Available athan sounds (ported from athan-web settings.js)
const ATHAN_SOUNDS = [
  { key: 'adhan-alaqsa', label: 'Al-Aqsa', bundled: true, size: '362 KB' },
  { key: 'adhan-makkah', label: 'Makkah', bundled: true, size: '3.4 MB' },
  { key: 'adhan-madinah', label: 'Madinah', bundled: true, size: '3.4 MB' },
  { key: 'adhan-mishary', label: 'Mishary Rashid', bundled: true, size: '1.9 MB' },
];

const FAJR_SOUNDS = [
  { key: 'adhan-fajr', label: 'Al-Aqsa Fajr', bundled: true, size: '484 KB' },
];

const VALID_KEYS = Object.keys(DEFAULTS);

/**
 * Resolve the config directory for the current platform.
 */
function configDir() {
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(base, 'athan');
  }
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'athan');
}

function configPath() {
  return path.join(configDir(), 'config.json');
}

function statePath() {
  return path.join(configDir(), 'state.json');
}

/**
 * Load config, merged with defaults.
 */
function loadConfig() {
  try {
    const data = fs.readFileSync(configPath(), 'utf8');
    return { ...DEFAULTS, ...JSON.parse(data) };
  } catch {
    return { ...DEFAULTS };
  }
}

/**
 * Save config (full object).
 */
function saveConfig(config) {
  const dir = configDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2) + '\n');
}

/**
 * Set a single config key with basic type coercion/validation.
 */
function setConfigValue(key, value) {
  if (!VALID_KEYS.includes(key)) {
    throw new Error(`Unknown config key "${key}". Valid keys: ${VALID_KEYS.join(', ')}`);
  }

  const config = loadConfig();
  let coerced = value;

  if (key === 'latitude' || key === 'longitude') {
    coerced = Number(value);
    if (!Number.isFinite(coerced) || Math.abs(coerced) > (key === 'latitude' ? 90 : 180)) {
      throw new Error(`Invalid ${key}: "${value}"`);
    }
  } else if (key === 'athanEnabled') {
    if (!['true', 'false'].includes(String(value))) {
      throw new Error('athanEnabled must be "true" or "false"');
    }
    coerced = value === 'true' || value === true;
  }

  config[key] = coerced;
  saveConfig(config);
  return config;
}

/**
 * Load scheduler state (lastPlayed tracking).
 * Shape: { lastPlayed: { "2026-08-06": ["fajr", "dhuhr"] } }
 */
function loadState() {
  try {
    const data = fs.readFileSync(statePath(), 'utf8');
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === 'object') return { lastPlayed: {}, ...parsed };
  } catch {
    // ignore
  }
  return { lastPlayed: {} };
}

function saveState(state) {
  const dir = configDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(statePath(), JSON.stringify(state, null, 2) + '\n');
}

export {
  DEFAULTS,
  ATHAN_SOUNDS,
  FAJR_SOUNDS,
  VALID_KEYS,
  configDir,
  configPath,
  loadConfig,
  saveConfig,
  setConfigValue,
  loadState,
  saveState,
};
