import { supabase, requireSupabaseConfig } from './supabase';
import { request } from './api';
import { Post } from '../models/Post';
import { Platform } from 'react-native';

function withPublicUrl(file) {
  return { ...file, url: file.public_url || '' };
}

export async function getPosts(userId) {
  requireSupabaseConfig();
  const { data, error } = await supabase
    .from('posts')
    .select('*, post_media(*), post_likes(count), post_comments(count)')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;

  const ids = (data || []).map((post) => post.id);
  const authorIds = [...new Set((data || []).map((post) => post.author_id))];
  let likedIds = new Set();
  let authors = new Map();
  if (authorIds.length) {
    const { data: profiles, error: profileError } = await supabase
      .from('public_farmer_profiles')
      .select('user_id, username, profile_name, profile_photo_url')
      .in('user_id', authorIds);
    if (profileError) throw profileError;
    authors = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
  }
  if (userId && ids.length) {
    const { data: likes, error: likeError } = await supabase
      .from('post_likes')
      .select('post_id')
      .eq('user_id', userId)
      .in('post_id', ids);
    if (likeError) throw likeError;
    likedIds = new Set((likes || []).map((like) => like.post_id));
  }

  return (data || []).map((row) => Post.fromApi({
    ...row,
    author: row.author_name,
    author_username: authors.get(row.author_id)?.username,
    author_photo_url: authors.get(row.author_id)?.profile_photo_url,
    likes: row.post_likes?.[0]?.count || 0,
    comments: row.post_comments?.[0]?.count || 0,
    isLiked: likedIds.has(row.id),
    media: (row.post_media || []).sort((a, b) => a.sort_order - b.sort_order).map(withPublicUrl),
  }));
}

function publicProfile(profile = {}) {
  return {
    id: profile.user_id,
    name: profile.profile_name || 'Farmer',
    username: profile.username || '',
    region: profile.region || '',
    primaryCrops: Array.isArray(profile.primary_crops) ? profile.primary_crops.join(', ') : profile.primary_crops || '',
    photoUrl: profile.profile_photo_url || '',
  };
}

export async function searchPublicProfiles(query, currentUserId) {
  requireSupabaseConfig();
  const term = query.trim().replace(/[%(),]/g, '').slice(0, 48);
  if (term.length < 2) return [];
  const { data, error } = await supabase
    .from('public_farmer_profiles')
    .select('user_id, username, profile_name, region, primary_crops, profile_photo_url')
    .or(`username.ilike.%${term}%,profile_name.ilike.%${term}%`)
    .neq('user_id', currentUserId)
    .order('username')
    .limit(15);
  if (error) throw error;
  return (data || []).map(publicProfile);
}

export async function getPublicProfile(userId) {
  requireSupabaseConfig();
  const { data, error } = await supabase
    .from('public_farmer_profiles')
    .select('user_id, username, profile_name, region, primary_crops, profile_photo_url')
    .eq('user_id', userId)
    .single();
  if (error) throw error;
  return publicProfile(data);
}

export async function getFriendStatus(userId, otherUserId) {
  requireSupabaseConfig();
  const { data, error } = await supabase.from('friend_requests')
    .select('id, sender_id, recipient_id, status')
    .or(`and(sender_id.eq.${userId},recipient_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},recipient_id.eq.${userId})`);
  if (error) throw error;
  const rows = data || [];
  if (rows.some((row) => row.status === 'accepted')) return { state: 'friends' };
  const outgoing = rows.find((row) => row.sender_id === userId && row.status === 'pending');
  if (outgoing) return { state: 'sent', requestId: outgoing.id };
  const incoming = rows.find((row) => row.recipient_id === userId && row.status === 'pending');
  if (incoming) return { state: 'received', requestId: incoming.id };
  return { state: 'none' };
}

export async function sendFriendRequest(userId, otherUserId) {
  requireSupabaseConfig();
  const { data: existing, error: lookupError } = await supabase.from('friend_requests')
    .select('id, status').eq('sender_id', userId).eq('recipient_id', otherUserId).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing?.status === 'pending' || existing?.status === 'accepted') return;
  const result = existing
    ? await supabase.from('friend_requests').update({ status: 'pending', responded_at: null }).eq('id', existing.id)
    : await supabase.from('friend_requests').insert({ sender_id: userId, recipient_id: otherUserId, status: 'pending' });
  if (result.error) throw result.error;
}

export async function respondToFriendRequest(requestId, accept) {
  requireSupabaseConfig();
  const { error } = await supabase.from('friend_requests')
    .update({ status: accept ? 'accepted' : 'declined', responded_at: new Date().toISOString() })
    .eq('id', requestId).eq('status', 'pending');
  if (error) throw error;
}

export async function getFriends(userId) {
  requireSupabaseConfig();
  const { data: rows, error } = await supabase.from('friend_requests')
    .select('sender_id, recipient_id').eq('status', 'accepted')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`).order('requested_at', { ascending: false }).limit(100);
  if (error) throw error;
  const ids = [...new Set((rows || []).map((row) => row.sender_id === userId ? row.recipient_id : row.sender_id))];
  if (!ids.length) return [];
  const { data, error: profilesError } = await supabase.from('public_farmer_profiles')
    .select('user_id, username, profile_name, region, primary_crops, profile_photo_url').in('user_id', ids);
  if (profilesError) throw profilesError;
  const byId = new Map((data || []).map((row) => [row.user_id, publicProfile(row)]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export async function getVisibleProfileFriends(userId) {
  requireSupabaseConfig();
  const { data, error } = await supabase.rpc('get_profile_friends', { target_user: userId });
  if (error) throw error;
  return (data || []).map(publicProfile);
}

export async function getIncomingFriendRequests(userId) {
  requireSupabaseConfig();
  const { data: requests, error } = await supabase.from('friend_requests')
    .select('id, sender_id, requested_at').eq('recipient_id', userId).eq('status', 'pending')
    .order('requested_at', { ascending: false }).limit(50);
  if (error) throw error;
  const ids = (requests || []).map((request) => request.sender_id);
  if (!ids.length) return [];
  const { data: profiles, error: profileError } = await supabase.from('public_farmer_profiles')
    .select('user_id, username, profile_name, region, primary_crops, profile_photo_url').in('user_id', ids);
  if (profileError) throw profileError;
  const byId = new Map((profiles || []).map((row) => [row.user_id, publicProfile(row)]));
  return (requests || []).map((request) => ({ ...request, profile: byId.get(request.sender_id) })).filter((request) => request.profile);
}

export async function getProfilePosts(authorId, viewerId) {
  requireSupabaseConfig();
  const { data, error } = await supabase.from('posts')
    .select('*, post_media(*), post_likes(count), post_comments(count)')
    .eq('author_id', authorId).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  const ids = (data || []).map((row) => row.id);
  let likedIds = new Set();
  if (viewerId && ids.length) {
    const { data: likes, error: likeError } = await supabase.from('post_likes').select('post_id')
      .eq('user_id', viewerId).in('post_id', ids);
    if (likeError) throw likeError;
    likedIds = new Set((likes || []).map((item) => item.post_id));
  }
  const profile = await getPublicProfile(authorId);
  return (data || []).map((row) => Post.fromApi({
    ...row, author: profile.name, author_username: profile.username, author_photo_url: profile.photoUrl,
    likes: row.post_likes?.[0]?.count || 0, comments: row.post_comments?.[0]?.count || 0,
    isLiked: likedIds.has(row.id), media: (row.post_media || []).sort((a, b) => a.sort_order - b.sort_order).map(withPublicUrl),
  }));
}

async function uploadMediaAsset(asset) {
  const mediaType = asset.type === 'video' ? 'video' : 'image';
  const contentType = asset.mimeType || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg');
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm']);
  if (!allowed.has(contentType.toLowerCase())) throw new Error('Use JPG, PNG, WEBP, MP4, MOV, or WEBM media');
  const blobResponse = await fetch(asset.uri);
  if (!blobResponse.ok) throw new Error('Could not read the selected media file');
  const blob = await blobResponse.blob();
  const sizeBytes = asset.fileSize || blob.size;
  const limit = mediaType === 'video' ? 40 * 1024 * 1024 : 15 * 1024 * 1024;
  if (!sizeBytes || sizeBytes > limit) throw new Error(mediaType === 'video' ? 'Videos must be 40 MB or smaller' : 'Images must be 15 MB or smaller');

  const signature = await request('/community/media/upload-signature', {
    method: 'POST',
    body: { media_type: mediaType, content_type: contentType, size_bytes: sizeBytes },
  });
  const form = new FormData();
  const fileName = asset.fileName || `upload.${contentType.split('/')[1]}`;
  if (Platform.OS === 'web') form.append('file', blob, fileName);
  else form.append('file', { uri: asset.uri, type: contentType, name: fileName });
  form.append('api_key', signature.api_key);
  form.append('timestamp', signature.timestamp);
  form.append('public_id', signature.public_id);
  form.append('signature', signature.signature);
  const cloudResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloud_name}/${signature.resource_type}/upload`, {
    method: 'POST',
    body: form,
  });
  const cloudResult = await cloudResponse.json().catch(() => null);
  if (!cloudResponse.ok || !cloudResult?.secure_url || !cloudResult?.public_id) {
    throw new Error(cloudResult?.error?.message || 'Cloudinary upload failed');
  }
  return {
    media_type: mediaType,
    storage_provider: 'cloudinary',
    object_key: cloudResult.public_id,
    public_url: cloudResult.secure_url,
    content_type: contentType,
    size_bytes: sizeBytes,
  };
}

async function removeMediaObjects(files) {
  for (const file of files || []) {
    if (!file.object_key || file.storage_provider !== 'cloudinary') continue;
    await request('/community/media/delete', {
      method: 'POST',
      body: { public_id: file.object_key, resource_type: file.media_type },
    });
  }
}

export async function createPost({ text, crop, userId, media = [] }) {
  requireSupabaseConfig();
  const uploadedMedia = [];
  let post = null;
  try {
    for (const asset of media) uploadedMedia.push(await uploadMediaAsset(asset));

    const { data: created, error } = await supabase
      .from('posts')
      .insert({ author_id: userId, crop: crop || 'Tomato', text: text.trim() })
      .select('*, post_media(*), post_likes(count), post_comments(count)')
      .single();
    if (error) throw error;
    post = created;

    if (uploadedMedia.length) {
      const rows = uploadedMedia.map((row, sort_order) => ({ ...row, post_id: post.id, sort_order }));
      const { error: mediaError } = await supabase.from('post_media').insert(rows);
      if (mediaError) throw mediaError;
      post.post_media = rows;
    }
    return Post.fromApi({
      ...post,
      author: post.author_name,
      likes: 0,
      comments: 0,
      isLiked: false,
      media: (post.post_media || []).map(withPublicUrl),
    });
  } catch (error) {
    if (post?.id) await supabase.from('posts').delete().eq('id', post.id);
    await removeMediaObjects(uploadedMedia).catch(() => {});
    throw error;
  }
}

export async function togglePostLike(postId, userId, liked) {
  requireSupabaseConfig();
  const result = liked
    ? await supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', userId)
    : await supabase.from('post_likes').insert({ post_id: postId, user_id: userId });
  if (result.error) throw result.error;
}

export async function getPostComments(postId) {
  requireSupabaseConfig();
  const { data, error } = await supabase
    .from('post_comments')
    .select('id, post_id, author_id, author_name, text, created_at')
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(100);
  if (error) throw error;
  return data || [];
}

export async function addPostComment(postId, text, userId) {
  requireSupabaseConfig();
  const { data, error } = await supabase
    .from('post_comments')
    .insert({ post_id: postId, author_id: userId, text: text.trim() })
    .select('id, post_id, author_id, author_name, text, created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function deletePost(postId) {
  requireSupabaseConfig();
  const { data: media, error: mediaError } = await supabase
    .from('post_media')
    .select('object_key, storage_provider, media_type')
    .eq('post_id', postId);
  if (mediaError) throw mediaError;
  await removeMediaObjects(media);
  const { error } = await supabase.from('posts').delete().eq('id', postId);
  if (error) throw error;
}
