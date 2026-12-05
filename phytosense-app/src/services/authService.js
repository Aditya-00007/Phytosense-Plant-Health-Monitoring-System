import { supabase, requireSupabaseConfig } from './supabase';
import { User } from '../models/User';

const normalizePhone = (phone) => phone.replace(/[\s()-]/g, '');

function presentAuthError(error) {
  const message = error?.message || 'Authentication failed. Please try again.';
  if (/farmer_profiles_username_lower_uidx|username.*already exists|duplicate key.*username/i.test(message)) {
    return new Error('That username is already taken. Choose another one.');
  }
  if (/phone provider.*(not enabled|disabled)|phone.*provider.*disabled/i.test(message)) {
    return new Error('Phone sign-in is disabled in Supabase. Enable Authentication > Providers > Phone, then configure its SMS provider.');
  }
  if (/sms provider.*(not configured|missing|invalid)/i.test(message)) {
    return new Error('Supabase phone sign-in needs a working SMS provider. Check the Twilio settings under Authentication > Providers > Phone.');
  }
  return error || new Error(message);
}

function mapAuthUser(authUser, profile = {}) {
  const metadata = authUser?.user_metadata || {};
  return User.fromApi({
    id: authUser?.id,
    phone: authUser?.phone || '',
    profile_name: profile.profile_name || metadata.profile_name || 'Farmer',
    username: profile.username || metadata.username || '',
    profile_photo_path: profile.profile_photo_path || '',
    profile_photo_url: profile.profile_photo_url || '',
    farm_location: profile.farm_location || metadata.farm_location || '',
    farm_size: profile.farm_size || metadata.farm_size || '',
    farming_type: profile.farming_type || metadata.farming_type || 'Conventional',
    irrigation: profile.irrigation || metadata.irrigation || 'Drip',
    water_availability: profile.water_availability || metadata.water_availability || 'Medium',
    income: profile.income || metadata.income || '',
    primary_crops: profile.primary_crops || metadata.primary_crops || '',
    secondary_crops: profile.secondary_crops || metadata.secondary_crops || '',
    receive_weather_alerts: profile.receive_weather_alerts ?? metadata.receive_weather_alerts ?? true,
    preferred_language: profile.preferred_language || metadata.preferred_language || 'English',
    last_updated: profile.updated_at || null,
  });
}

async function userFromSession(authUser) {
  if (!authUser) return null;
  const { data, error } = await supabase
    .from('farmer_profiles')
    .select('*')
    .eq('user_id', authUser.id)
    .maybeSingle();
  if (error) throw presentAuthError(error);
  return mapAuthUser(authUser, data || {});
}

export async function getSession() {
  requireSupabaseConfig();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw presentAuthError(error);
  return data.session;
}

export async function getProfile(authUser) {
  requireSupabaseConfig();
  return userFromSession(authUser);
}

export async function login(phone, password) {
  requireSupabaseConfig();
  const { data, error } = await supabase.auth.signInWithPassword({
    phone: normalizePhone(phone),
    password,
  });
  if (error) throw presentAuthError(error);
  return userFromSession(data.user);
}

export async function register(name, username, phone, password, extra = {}) {
  requireSupabaseConfig();
  const { data, error } = await supabase.auth.signUp({
    phone: normalizePhone(phone),
    password,
    options: {
      data: {
        profile_name: name,
        username: username.toLowerCase(),
        farm_location: extra.farmLocation || '',
        farm_size: extra.farmSize || '',
        farming_type: extra.farmingType || 'Conventional',
        irrigation: extra.irrigation || 'Drip',
        water_availability: extra.waterAvailability || 'Medium',
        income: extra.income || '',
        primary_crops: extra.primaryCrops || '',
        secondary_crops: extra.secondaryCrops || '',
      },
    },
  });
  if (error) throw presentAuthError(error);
  if (data.session) {
    const user = await updateProfile(data.user.id, { name, username, ...extra });
    return { user, needsPhoneVerification: false };
  }
  return { user: null, needsPhoneVerification: true, phone: normalizePhone(phone) };
}

export async function verifyPhone(phone, token, profile = {}) {
  requireSupabaseConfig();
  const { data, error } = await supabase.auth.verifyOtp({
    phone: normalizePhone(phone),
    token: token.trim(),
    type: 'sms',
  });
  if (error) throw error;
  return updateProfile(data.user.id, profile);
}

export async function resendPhoneCode(phone) {
  requireSupabaseConfig();
  const { error } = await supabase.auth.resend({ type: 'sms', phone: normalizePhone(phone) });
  if (error) throw error;
}

export async function updateProfile(userId, updates) {
  requireSupabaseConfig();
  const row = {
    profile_name: updates.name?.trim() || 'Farmer',
    ...(updates.username !== undefined ? { username: updates.username.trim().toLowerCase() } : {}),
    farm_location: updates.farmLocation || '',
    farm_size: updates.farmSize || '',
    farming_type: updates.farmingType || 'Conventional',
    irrigation: updates.irrigation || 'Drip',
    water_availability: updates.waterAvailability || 'Medium',
    income: updates.income || '',
    primary_crops: updates.primaryCrops
      ? String(updates.primaryCrops).split(',').map((item) => item.trim()).filter(Boolean)
      : [],
    secondary_crops: updates.secondaryCrops
      ? String(updates.secondaryCrops).split(',').map((item) => item.trim()).filter(Boolean)
      : [],
    receive_weather_alerts: updates.receiveWeatherAlerts ?? true,
    preferred_language: updates.preferredLanguage || 'English',
  };
  if (updates.profilePhotoPath !== undefined) row.profile_photo_path = updates.profilePhotoPath;
  if (updates.profilePhotoUrl !== undefined) row.profile_photo_url = updates.profilePhotoUrl;
  const { data, error } = await supabase
    .from('farmer_profiles')
    .update(row)
    .eq('user_id', userId)
    .select('*')
    .single();
  if (error?.code === '23505') throw new Error('That username is already taken. Choose another one.');
  if (error) throw error;
  const { data: authData } = await supabase.auth.getUser();
  return mapAuthUser(authData.user, data);
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
