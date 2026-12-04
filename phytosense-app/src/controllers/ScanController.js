import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { diagnose } from '../services/plantService';
import { getCachedWeatherForScan } from '../services/alertService';
import { getImplicitSoilDefaults, getSoilProfiles, saveSoilProfile } from '../services/soilService';
import { getCoords } from '../utils/location';
import { useAction } from '../utils/useAction';

export const PLANT_AGES = ['Seedling', 'Vegetative', 'Flowering', 'Fruiting', 'Mature'];
const CROP = 'Tomato';

export function useScanController(navigation) {
  const { user } = useAuth();
  const { lang } = useLanguage();

  const [imageUri, setImageUri] = useState(null);
  const [plantAge, setPlantAge] = useState('Vegetative');

  const [soilEnabled, setSoilEnabled] = useState(false);
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [soilLoadError, setSoilLoadError] = useState(null);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [soil, setSoil] = useState(() => getImplicitSoilDefaults(user?.farmLocation));
  const [saveForReuse, setSaveForReuse] = useState(false);
  const [profileName, setProfileName] = useState('');

  useEffect(() => {
    setSoil(getImplicitSoilDefaults(user?.farmLocation));
    if (!user?.id) {
      setSavedProfiles([]);
      return;
    }
    getSoilProfiles(user.id)
      .then((profiles) => { setSavedProfiles(profiles); setSoilLoadError(null); })
      .catch((error) => setSoilLoadError(error.message || 'Could not load saved soil profiles'));
  }, [user?.id, user?.farmLocation]);

  const selectProfile = (profile) => {
    if (!profile) {
      setSelectedProfileId(null);
      setSoil(getImplicitSoilDefaults(user?.farmLocation));
      return;
    }
    setSelectedProfileId(profile.id);
    setSoil(profile);
  };

  const analyzeAction = useAction(async () => {
    let soilPayload = null;
    let saveProfile = null;

    if (soilEnabled) {
      const parsedPh = parseFloat(soil.ph);
      soilPayload = {
        moisture: soil.moisture,
        color_index: soil.colorIndex,
        soil_type: soil.soilType,
        sand_percent: soil.sandPercent,
        soil_age_days: soil.soilAgeDays,
        ph: Number.isFinite(parsedPh) ? parsedPh : null,
        compost_last_used: soil.compostLastUsed || '1-3 months ago',
      };
      if (selectedProfileId == null && saveForReuse) {
        saveProfile = saveSoilProfile(user?.id || 'default', {
          ...soil,
          name: profileName.trim() || `${CROP} Plot`,
          location: user?.farmLocation || '',
          isImplicit: false,
        });
      }
    }

    const [coords, saved] = await Promise.all([
      getCoords(),
      saveProfile || Promise.resolve(null),
    ]);
    const cachedWeather = await getCachedWeatherForScan();
    if (saved) {
      setSavedProfiles((prev) => [saved, ...prev]);
      soilPayload = {
        moisture: saved.moisture,
        color_index: saved.colorIndex,
        soil_type: saved.soilType,
        sand_percent: saved.sandPercent,
        soil_age_days: saved.soilAgeDays,
        ph: saved.ph ? Number(saved.ph) : null,
        compost_last_used: saved.compostLastUsed,
      };
    }

    try {
      const diagnosis = await diagnose({
        imageUri,
        crop: CROP,
        coords,
        location: user?.farmLocation || '',
        plantAge,
        soilPayload,
        weather: cachedWeather,
        language: lang,
      });
      navigation.navigate('Result', { diagnosis });
    } catch (e) {
      const friendlyByCode = {
        BLURRY_IMAGE: 'Image is blurry. Hold the camera steady and capture the leaf clearly.',
        POOR_LIGHTING: 'Lighting is too dark or too bright. Retake the photo in natural light.',
        NOT_A_PLANT: 'No plant leaf detected. Please upload a close-up photo of a Tomato leaf.',
        UNSUPPORTED_PLANT: 'This does not look like a Tomato plant. Please upload a Tomato leaf or fruit photo.',
        LOW_CONFIDENCE: 'Confidence is too low to identify reliably. Please retake a clearer photo.',
      };
      const mapped = friendlyByCode[e?.code];
      if (mapped) {
        const wrapped = new Error(mapped);
        wrapped.code = e.code;
        throw wrapped;
      }
      throw e;
    }
  });

  const pickImage = async (useCamera) => {
    try {
      const ask = useCamera
        ? ImagePicker.requestCameraPermissionsAsync
        : ImagePicker.requestMediaLibraryPermissionsAsync;
      const perm = await ask();
      if (!perm.granted) return analyzeAction.setError('Permission is needed to select a photo');

      const launch = useCamera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const res = await launch({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        maxWidth: 1600,
        maxHeight: 1600,
        quality: 0.8,
        ...(Platform.OS !== 'web' ? { preferredAssetRepresentationMode: 'compatible' } : {}),
      });
      if (!res.canceled) {
        analyzeAction.setError(null);
        setImageUri(res.assets[0].uri);
      }
    } catch (error) {
      analyzeAction.setError(error.message || 'Could not select that image. Please try another photo.');
    }
  };

  return {
    imageUri,
    crop: CROP,
    plantAge,
    setPlantAge,
    soilEnabled,
    setSoilEnabled,
    savedProfiles,
    selectedProfileId,
    selectProfile,
    soil,
    setSoil,
    saveForReuse,
    setSaveForReuse,
    profileName,
    setProfileName,
    pickImage,
    analyze: () => analyzeAction.run(),
    loading: analyzeAction.loading,
    error: analyzeAction.error,
    soilLoadError,
  };
}
