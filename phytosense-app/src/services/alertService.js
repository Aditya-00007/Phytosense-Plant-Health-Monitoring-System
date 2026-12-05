import { USE_MOCK } from '../config/env';
import { request } from './api';
import { ENDPOINTS } from './endpoints';
import { mock } from './mock';
import { fetchLiveForecast, fetchLiveWeather } from './weatherService';
import { Alert, ForecastDay, Weather } from '../models/Alert';
import { storage } from '../utils/storage';

const WEATHER_CACHE_KEY = 'weather_bundle_recent_v1';
export const WEATHER_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

function locationKey({ coords, location } = {}) {
  if (coords?.lat != null && coords?.lon != null) {
    return `coords:${Number(coords.lat).toFixed(2)},${Number(coords.lon).toFixed(2)}`;
  }
  return `location:${String(location || 'Nashik, Maharashtra').trim().toLowerCase()}`;
}

async function readFreshWeatherCache(expectedLocationKey) {
  const raw = await storage.get(WEATHER_CACHE_KEY);
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw);
    const age = Date.now() - Number(entry?.savedAt);
    if (!entry?.savedAt || age < 0 || age >= WEATHER_CACHE_TTL_MS || !entry?.weather) {
      await storage.remove(WEATHER_CACHE_KEY);
      return null;
    }
    if (expectedLocationKey && entry.locationKey !== expectedLocationKey) return null;
    return entry.weather ? { weather: Weather.fromApi(entry.weather), alerts: [], forecast: [], isLive: false } : null;
  } catch {
    await storage.remove(WEATHER_CACHE_KEY);
    return null;
  }
}

async function saveWeatherBundle(bundle, key) {
  await storage.set(WEATHER_CACHE_KEY, JSON.stringify({
    savedAt: Date.now(),
    locationKey: key,
    weather: bundle.weather,
  }));
}

export async function clearExpiredWeatherCache() {
  await readFreshWeatherCache();
}

export async function getCachedWeatherForScan(options = {}) {
  const bundle = await readFreshWeatherCache();
  return bundle?.weather || null;
}

export async function getLatestWeatherCache() {
  const bundle = await readFreshWeatherCache();
  return bundle?.weather ? { weather: bundle.weather, locationKey: null } : null;
}

function normalizeBundle(weather, alerts, forecast, isLive) {
  return {
    weather: Weather.fromApi(weather),
    alerts: alerts.map(Alert.fromApi),
    forecast: forecast.map(ForecastDay.fromApi),
    isLive,
  };
}

async function fetchWeatherBundle({ coords, location } = {}) {
  if (USE_MOCK) {
    try {
      const [{ weather, alerts }, forecast] = await Promise.all([
        fetchLiveWeather({ coords, location }),
        fetchLiveForecast({ coords, location }).catch(() => []),
      ]);
      return normalizeBundle(weather, alerts, forecast, true);
    } catch {
      const [weather, alerts] = await Promise.all([mock.weather(), mock.alerts()]);
      return normalizeBundle({
        ...weather,
        tomatoAdvice: ["Today's weather is within optimal Tomato range (21-28°C): continue normal root-zone irrigation."],
      }, alerts, [], false);
    }
  }

  const params = new URLSearchParams();
  if (coords?.lat != null && coords?.lon != null) {
    params.set('lat', String(coords.lat));
    params.set('lon', String(coords.lon));
  } else if (location) {
    params.set('location', location);
  }
  const q = params.toString() ? `?${params.toString()}` : '';
  const [weather, alerts, forecast] = await Promise.all([
    request(ENDPOINTS.weather + q),
    request(ENDPOINTS.alerts + q),
    request(ENDPOINTS.forecast + q).catch(() => []),
  ]);
  return normalizeBundle(
    weather,
    Array.isArray(alerts) ? alerts : alerts?.alerts ?? [],
    Array.isArray(forecast) ? forecast : forecast?.forecast ?? [],
    true,
  );
}

export async function getWeatherBundle({ coords, location, forceRefresh = false } = {}) {
  const key = locationKey({ coords, location });
  const cached = await readFreshWeatherCache(key);
  if (cached && !forceRefresh) {
    const [alerts, forecast] = await Promise.all([
      request(ENDPOINTS.alerts + (coords?.lat != null ? `?lat=${coords.lat}&lon=${coords.lon}` : location ? `?location=${encodeURIComponent(location)}` : ''))
        .then((value) => Array.isArray(value) ? value : value?.alerts ?? []).catch(() => []),
      request(ENDPOINTS.forecast + (coords?.lat != null ? `?lat=${coords.lat}&lon=${coords.lon}` : location ? `?location=${encodeURIComponent(location)}` : ''))
        .then((value) => Array.isArray(value) ? value : value?.forecast ?? []).catch(() => []),
    ]);
    return { ...cached, alerts: alerts.map(Alert.fromApi), forecast: forecast.map(ForecastDay.fromApi), fromCache: true };
  }

  try {
    const bundle = await fetchWeatherBundle({ coords, location });
    await saveWeatherBundle(bundle, key);
    return { ...bundle, fromCache: false };
  } catch (error) {
    if (cached) return { ...cached, fromCache: true, refreshError: error.message };
    throw error;
  }
}

export async function getWeather(opts) {
  return (await getWeatherBundle(opts)).weather;
}

export async function getAlerts(opts) {
  return (await getWeatherBundle(opts)).alerts;
}
