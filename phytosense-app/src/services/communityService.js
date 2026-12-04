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
  let likedIds = new Set();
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
    likes: row.post_likes?.[0]?.count || 0,
    comments: row.post_comments?.[0]?.count || 0,
    isLiked: likedIds.has(row.id),
    media: (row.post_media || []).sort((a, b) => a.sort_order - b.sort_order).map(withPublicUrl),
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
