export const Post = {
  fromApi(raw = {}) {
    return {
      id: String(raw.id ?? raw._id),
      authorId: String(raw.author_id ?? raw.authorId ?? ''),
      author: raw.author ?? raw.user ?? 'Farmer',
      authorUsername: raw.authorUsername ?? raw.author_username ?? '',
      authorPhotoUrl: raw.authorPhotoUrl ?? raw.author_photo_url ?? '',
      crop: raw.crop ?? '',
      text: raw.text ?? raw.content ?? '',
      likes: raw.likes ?? 0,
      comments: raw.comments ?? 0,
      isLiked: Boolean(raw.isLiked ?? raw.is_liked),
      media: Array.isArray(raw.media) ? raw.media : [],
      createdAt: raw.createdAt ?? raw.created_at ?? Date.now(),
    };
  },
};

export function timeAgo(ts, t = (v) => v) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  if (mins < 60) return `${mins} ${t('min ago')}`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs} ${t('hours ago')}` : `${Math.round(hrs / 24)} ${t('day(s) ago')}`;
}
