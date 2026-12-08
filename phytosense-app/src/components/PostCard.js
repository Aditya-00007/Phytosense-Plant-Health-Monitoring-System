import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import Card from './Card';
import { ErrorText } from './StateViews';
import { timeAgo } from '../models/Post';
import { useLanguage } from '../context/LanguageContext';
import { colors, spacing } from '../theme';

export default function PostCard({ post, currentUserId, onLike, onAddComment, onLoadComments, onDelete, onAuthorPress }) {
  const { t } = useLanguage();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [error, setError] = useState(null);

  const toggleComments = async () => {
    const next = !commentsOpen;
    setCommentsOpen(next);
    setError(null);
    if (next) {
      try { setComments(await onLoadComments()); } catch (e) { setError(e.message); }
    }
  };

  const submitComment = async () => {
    const value = commentText.trim();
    if (!value) return;
    setCommentBusy(true);
    setError(null);
    try {
      const created = await onAddComment(value);
      setComments((prev) => [...prev, created]);
      setCommentText('');
    } catch (e) { setError(e.message); }
    finally { setCommentBusy(false); }
  };

  const handleLike = async () => {
    setError(null);
    try { await onLike(); } catch (e) { setError(e.message); }
  };

  const handleDelete = async () => {
    setDeleteBusy(true);
    setError(null);
    try { await onDelete(); } catch (e) { setError(e.message); }
    finally { setDeleteBusy(false); }
  };

  return (
    <Card style={{ marginBottom: spacing.sm }}>
      <View style={s.head}>
        <Pressable style={s.authorButton} onPress={() => onAuthorPress?.(post.authorId)} accessibilityRole={onAuthorPress ? 'button' : undefined}>
          {post.authorPhotoUrl ? <Image source={{ uri: post.authorPhotoUrl }} style={s.authorAvatar} /> : <Ionicons name="person-circle" size={34} color={colors.muted} />}
          <View style={{ marginLeft: spacing.sm, flex: 1 }}>
            <Text style={s.author}>{post.author}</Text>
            <Text style={s.time}>{post.authorUsername ? `@${post.authorUsername} · ` : ''}{timeAgo(post.createdAt, t)}{post.crop ? ` • ${t(post.crop)}` : ''}</Text>
          </View>
        </Pressable>
        {post.authorId === currentUserId ? (
          <Pressable accessibilityLabel={t('Delete post')} disabled={deleteBusy} onPress={() => Alert.alert(
            t('Delete post'),
            t('This will delete the post and its media.'),
            [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: handleDelete }],
          )} hitSlop={8}>
            <Ionicons name="trash-outline" size={19} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <Text style={s.text}>{post.text}</Text>
      {post.media?.map((media) => (
        media.url ? (media.media_type === 'video' ? (
          <Video key={media.id} source={{ uri: media.url }} useNativeControls resizeMode={ResizeMode.CONTAIN} style={s.media} />
        ) : (
          <Image key={media.id} source={{ uri: media.url }} style={s.media} resizeMode="cover" />
        )) : null
      ))}
      <View style={s.actions}>
        <Pressable onPress={handleLike} style={s.action} accessibilityLabel={t(post.isLiked ? 'Unlike post' : 'Like post')}>
          <Ionicons name={post.isLiked ? 'heart' : 'heart-outline'} size={19} color={post.isLiked ? colors.danger : colors.muted} />
          <Text style={s.stat}>{post.likes}</Text>
        </Pressable>
        <Pressable onPress={toggleComments} style={s.action} accessibilityLabel={t('Comments')}>
          <Ionicons name="chatbubble-outline" size={17} color={colors.muted} />
          <Text style={s.stat}>{post.comments}</Text>
        </Pressable>
      </View>
      {commentsOpen ? (
        <View style={s.commentPanel}>
          {comments.map((comment) => (
            <View key={comment.id} style={s.comment}>
              <Text style={s.commentAuthor}>{comment.author_name || t('Farmer')}</Text>
              <Text style={s.commentText}>{comment.text}</Text>
            </View>
          ))}
          {currentUserId ? (
            <View style={s.commentInput}>
              <TextInput value={commentText} onChangeText={setCommentText} placeholder={t('Write a comment...')} placeholderTextColor={colors.muted} style={s.commentField} />
              <Pressable onPress={submitComment} disabled={commentBusy || !commentText.trim()} style={s.send}>
                <Ionicons name="send" size={18} color={colors.primaryMid} />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
      <ErrorText message={error ? t(error) : null} />
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  authorButton: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  authorAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceTint },
  author: { fontWeight: '700', color: colors.text },
  time: { color: colors.muted, fontSize: 12 },
  text: { color: colors.text, lineHeight: 20 },
  media: { width: '100%', height: 250, marginTop: spacing.sm, borderRadius: 10, backgroundColor: '#111' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginTop: spacing.sm },
  action: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs },
  stat: { marginLeft: 5, color: colors.muted },
  commentPanel: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.sm },
  comment: { marginBottom: spacing.sm },
  commentAuthor: { fontWeight: '600', color: colors.text, fontSize: 13 },
  commentText: { color: colors.text, marginTop: 2 },
  commentInput: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  commentField: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: spacing.sm, paddingVertical: 9, color: colors.text },
  send: { padding: spacing.sm },
});
