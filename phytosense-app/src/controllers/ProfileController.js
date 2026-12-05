import { useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../context/AuthContext';
import { useAction } from '../utils/useAction';
import { getFarmSizeCategory, getRegionFromLocation } from '../utils/profile';
import { deleteProfilePhoto, uploadProfilePhoto } from '../services/profilePhotoService';

function toForm(user) {
  return {
    name: user?.name ?? '',
    username: user?.username ?? '',
    farmLocation: user?.farmLocation ?? '',
    farmSize: user?.farmSize ?? '',
    farmingType: user?.farmingType ?? 'Conventional',
    irrigation: user?.irrigation ?? 'Drip',
    waterAvailability: user?.waterAvailability ?? 'Medium',
    income: user?.income ?? '',
    primaryCrops: user?.primaryCrops ?? '',
    secondaryCrops: user?.secondaryCrops ?? '',
    receiveWeatherAlerts: user?.receiveWeatherAlerts ?? true,
    preferredLanguage: user?.preferredLanguage ?? 'English',
  };
}

export function useProfileController() {
  const { user, updateProfile, signOut } = useAuth();
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [form, setForm] = useState(() => toForm(user));

  useEffect(() => {
    setForm(toForm(user));
  }, [user]);

  const setField = (key, value) => {
    setSavedNotice(false);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const saveAction = useAction(async () => {
    await updateProfile(form);
    setEditing(false);
    setSavedNotice(true);
  });

  const photoAction = useAction(async (asset) => {
    const previousPath = user?.profilePhotoPath;
    const uploaded = await uploadProfilePhoto(asset);
    try {
      await updateProfile({ profilePhotoPath: uploaded.path, profilePhotoUrl: uploaded.url });
    } catch (error) {
      await deleteProfilePhoto(uploaded.path).catch(() => {});
      throw error;
    }
    if (previousPath && previousPath !== uploaded.path) await deleteProfilePhoto(previousPath);
  });

  const choosePhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return photoAction.setError('Photo library permission is needed to select a profile photo');
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.88,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return photoAction.setError('Choose a JPG or PNG image');
      const contentType = asset.mimeType || (/\.png$/i.test(asset.fileName || asset.uri) ? 'image/png' : 'image/jpeg');
      if (!['image/jpeg', 'image/png'].includes(contentType.toLowerCase())) return photoAction.setError('Profile photos must be JPG or PNG');
      photoAction.run(asset);
    } catch (error) {
      photoAction.setError(error.message || 'Could not select that profile photo');
    }
  };

  const save = () => {
    if (!form.name.trim()) return saveAction.setError('Full name is required');
    if (!/^[a-z0-9_]{3,24}$/i.test(form.username.trim())) return saveAction.setError('Username must be 3–24 letters, numbers, or underscores');
    saveAction.run();
  };

  const cancel = () => {
    setForm(toForm(user));
    saveAction.setError(null);
    setEditing(false);
  };

  return {
    user,
    form,
    setField,
    editing,
    startEdit: () => {
      setSavedNotice(false);
      setEditing(true);
    },
    cancel,
    save,
    saving: saveAction.loading,
    error: saveAction.error,
    photoError: photoAction.error,
    photoLoading: photoAction.loading,
    choosePhoto,
    savedNotice,
    signOut,
    sizeCategory: getFarmSizeCategory(user?.farmSize),
    region: getRegionFromLocation(user?.farmLocation),
  };
}

