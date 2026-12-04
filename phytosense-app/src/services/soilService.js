import { USE_MOCK } from '../config/env';
import { supabase, requireSupabaseConfig } from './supabase';
import { getRegionFromLocation } from '../utils/profile';
import { storage } from '../utils/storage';

const REGION_DEFAULTS = {
  Konkan: { soilType: 'Lateritic Soil', colorIndex: 0.48, sandPercent: 52, moisture: 65, soilAgeDays: 30, ph: '5.8' },
  Marathwada: { soilType: 'Black Cotton (Regur)', colorIndex: 0.15, sandPercent: 22, moisture: 45, soilAgeDays: 30, ph: '7.6' },
  Vidarbha: { soilType: 'Black Cotton (Regur)', colorIndex: 0.15, sandPercent: 24, moisture: 46, soilAgeDays: 30, ph: '7.5' },
  Khandesh: { soilType: 'Black Cotton (Regur)', colorIndex: 0.2, sandPercent: 32, moisture: 48, soilAgeDays: 30, ph: '7.2' },
  'Western Maharashtra': { soilType: 'Red Soil', colorIndex: 0.38, sandPercent: 38, moisture: 52, soilAgeDays: 30, ph: '6.8' },
};

export function inferSoilType(colorIndex, sandPercent) {
  if (sandPercent >= 75 || colorIndex >= 0.82) return 'Desert / Arid Sandy';
  if (colorIndex <= 0.2) return 'Black Cotton (Regur)';
  if (colorIndex <= 0.3) return 'Mountain / Forest Soil';
  if (colorIndex <= 0.43) return 'Red Soil';
  if (colorIndex <= 0.54) return 'Lateritic Soil';
  if (colorIndex <= 0.66) return 'Alluvial Soil';
  return 'Saline / Alkaline';
}

export function getImplicitSoilDefaults(location = '') {
  const region = getRegionFromLocation(location);
  const base = REGION_DEFAULTS[region] || {
    soilType: 'Alluvial Soil',
    colorIndex: 0.6,
    sandPercent: 40,
    moisture: 50,
    soilAgeDays: 30,
    ph: '',
  };
  return { ...base, compostLastUsed: '1-3 months ago', location, isImplicit: true };
}

function normalizeProfile(raw = {}) {
  return {
    id: raw.id ?? String(Date.now()),
    name: raw.name ?? 'Saved Soil',
    moisture: Number(raw.moisture ?? 50),
    colorIndex: Number(raw.colorIndex ?? raw.color_index ?? 0.38),
    soilType: raw.soilType ?? raw.soil_type ?? 'Alluvial Soil',
    sandPercent: Number(raw.sandPercent ?? raw.sand_percent ?? 40),
    soilAgeDays: Number(raw.soilAgeDays ?? raw.soil_age_days ?? 30),
    ph: raw.ph != null && raw.ph !== '' ? String(raw.ph) : '',
    compostLastUsed: raw.compostLastUsed ?? raw.compost_last_used ?? '1-3 months ago',
    location: raw.location ?? '',
    isImplicit: Boolean(raw.isImplicit ?? raw.is_implicit ?? false),
  };
}

export async function getSoilProfiles(userId = 'default') {
  if (USE_MOCK) {
    const raw = await storage.get(`soil_profiles_${userId}`);
    if (!raw) return [];
    try {
      return JSON.parse(raw).map(normalizeProfile);
    } catch {
      return [];
    }
  }
  if (!userId || userId === 'default') return [];
  requireSupabaseConfig();
  const { data: rows, error } = await supabase
    .from('soil_profiles')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (Array.isArray(rows) ? rows : []).map(normalizeProfile);
}

export async function saveSoilProfile(userId = 'default', profile) {
  const parsedPh = parseFloat(profile.ph);
  const payload = {
    name: profile.name?.trim() || 'My Field Soil',
    moisture: Number(profile.moisture ?? 50),
    color_index: Number(profile.colorIndex ?? 0.38),
    soil_type: profile.soilType || inferSoilType(profile.colorIndex, profile.sandPercent),
    sand_percent: Number(profile.sandPercent ?? 40),
    soil_age_days: Number(profile.soilAgeDays ?? 30),
    ph: Number.isFinite(parsedPh) ? parsedPh : null,
    compost_last_used: profile.compostLastUsed || '1-3 months ago',
    location: profile.location || '',
    is_implicit: Boolean(profile.isImplicit),
  };

  if (USE_MOCK) {
    const existing = await getSoilProfiles(userId);
    const saved = normalizeProfile({ ...payload, id: Date.now() });
    await storage.set(`soil_profiles_${userId}`, JSON.stringify([saved, ...existing].slice(0, 20)));
    return saved;
  }
  if (!userId || userId === 'default') throw new Error('Sign in to save a soil profile');
  requireSupabaseConfig();
  const { data: created, error } = await supabase
    .from('soil_profiles')
    .insert({ ...payload, user_id: userId })
    .select('*')
    .single();
  if (error) throw error;
  return normalizeProfile(created);
}
