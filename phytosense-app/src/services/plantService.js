import { Platform } from 'react-native';
import { USE_MOCK } from '../config/env';
import { request } from './api';
import { ENDPOINTS } from './endpoints';
import { mock } from './mock';
import { Diagnosis } from '../models/Diagnosis';

const WEB_MAX_DIM = 768;

async function prepareWebImageBlob(imageUri) {
  const res = await fetch(imageUri);
  const rawBlob = await res.blob();
  if (typeof document === 'undefined' || typeof window === 'undefined') return rawBlob;

  try {
    const objectUrl = URL.createObjectURL(rawBlob);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });
      const maxEdge = Math.max(img.width || 0, img.height || 0);
      if (!maxEdge || (maxEdge <= WEB_MAX_DIM && rawBlob.size <= 250 * 1024)) {
        return rawBlob;
      }
      const scale = Math.min(1, WEB_MAX_DIM / maxEdge);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return rawBlob;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const resized = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
      return resized || rawBlob;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return rawBlob;
  }
}

// Sends the plant photo + crop + optional location, plant age, soil context, and language.
export async function diagnose({
  imageUri,
  crop,
  coords,
  location,
  plantAge,
  soilPayload,
  weather,
  language = 'en',
}) {
  if (USE_MOCK) return Diagnosis.fromApi(await mock.diagnose({ crop, language }), imageUri);

  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await prepareWebImageBlob(imageUri);
    form.append('image', blob, 'plant.jpg');
  } else {
    form.append('image', { uri: imageUri, name: 'plant.jpg', type: 'image/jpeg' });
  }
  form.append('crop', crop || 'Tomato');
  form.append('language', language || 'en');
  if (coords?.lat != null && coords?.lon != null) {
    form.append('lat', String(coords.lat));
    form.append('lon', String(coords.lon));
  }
  if (location) form.append('location', location);
  if (plantAge) form.append('plant_age', plantAge);
  if (soilPayload) form.append('soil_json', JSON.stringify(soilPayload));
  if (weather) {
    form.append('weather_json', JSON.stringify({
      temp: weather.temp,
      feels_like: weather.feelsLike,
      condition: weather.condition,
      humidity: weather.humidity,
      pressure: weather.pressure,
      wind_speed: weather.windSpeed,
      wind_dir: weather.windDir,
      rain_1h: weather.rain1h,
      clouds: weather.clouds,
      icon: weather.icon,
      location_name: weather.locationName,
      uv_index: weather.uvIndex,
      uv_risk: weather.uvRisk,
      solar_radiation: weather.solarRadiation,
      et0: weather.et0,
      tomato_advice: weather.tomatoAdvice,
    }));
  }

  const raw = await request(ENDPOINTS.diagnose, { method: 'POST', form });
  return Diagnosis.fromApi(raw, imageUri);
}
