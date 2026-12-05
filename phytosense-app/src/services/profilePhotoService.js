import { Platform } from 'react-native';
import { request } from './api';

export async function uploadProfilePhoto(asset) {
  const type = (asset.mimeType || (/\.png$/i.test(asset.fileName || asset.uri) ? 'image/png' : 'image/jpeg')).toLowerCase();
  if (!['image/jpeg', 'image/png'].includes(type)) throw new Error('Profile photos must be JPG or PNG');
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error('Could not read the selected profile photo');
  const blob = await response.blob();
  const sizeBytes = asset.fileSize || blob.size;
  if (!sizeBytes || sizeBytes > 5 * 1024 * 1024) throw new Error('Profile photos must be 5 MB or smaller');

  const signature = await request('/community/media/profile-photo/upload-signature', {
    method: 'POST', body: { content_type: type, size_bytes: sizeBytes },
  });
  const form = new FormData();
  const fileName = asset.fileName || `profile.${type === 'image/png' ? 'png' : 'jpg'}`;
  if (Platform.OS === 'web') form.append('file', blob, fileName);
  else form.append('file', { uri: asset.uri, type, name: fileName });
  form.append('api_key', signature.api_key);
  form.append('timestamp', signature.timestamp);
  form.append('public_id', signature.public_id);
  form.append('signature', signature.signature);

  const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloud_name}/image/upload`, { method: 'POST', body: form });
  const result = await uploadResponse.json().catch(() => null);
  if (!uploadResponse.ok || !result?.secure_url || !result?.public_id) {
    throw new Error(result?.error?.message || 'Cloudinary profile photo upload failed');
  }
  return { path: result.public_id, url: result.secure_url };
}

export async function deleteProfilePhoto(path) {
  if (!path) return;
  await request('/community/media/profile-photo/delete', { method: 'POST', body: { public_id: path } });
}
