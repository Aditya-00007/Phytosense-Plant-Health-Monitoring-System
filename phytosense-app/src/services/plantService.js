import { Platform } from 'react-native';
import { USE_MOCK } from '../config/env';
import { request } from './api';
import { ENDPOINTS } from './endpoints';
import { mock } from './mock';
import { Diagnosis } from '../models/Diagnosis';

// Sends the plant photo + crop + optional location, plant age, soil context, and language.
export async function diagnose({
  imageUri,
  crop,
  coords,
  location,
  plantAge,
  soilProfileId,
  soilPayload,
  language = 'en',
}) {
  if (USE_MOCK) return Diagnosis.fromApi(await mock.diagnose({ crop, language }), imageUri);

  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(imageUri)).blob();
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
  if (soilProfileId != null) form.append('soil_profile_id', String(soilProfileId));
  if (soilPayload) form.append('soil_json', JSON.stringify(soilPayload));

  const raw = await request(ENDPOINTS.diagnose, { method: 'POST', form });
  return Diagnosis.fromApi(raw, imageUri);
}
