import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenContainer from '../../components/ScreenContainer';
import PostComposer from '../../components/PostComposer';
import PostCard from '../../components/PostCard';
import { EmptyText, ErrorText } from '../../components/StateViews';
import { useLanguage } from '../../context/LanguageContext';
import { useCommunityController } from '../../controllers/CommunityController';
import { colors, radius, shadows, spacing } from '../../theme';

export default function CommunityView() {
  const c = useCommunityController();
  const { t } = useLanguage();
  const [composerOpen, setComposerOpen] = useState(false);

  const submitPost = async () => {
    const post = await c.submit();
    if (post) setComposerOpen(false);
  };

  return (
    <ScreenContainer onRefresh={c.refresh} refreshing={c.refreshing}>
      <View style={s.topBar}>
        <View style={s.heading}>
          <Text style={s.title}>{t('Community')}</Text>
          <Text style={s.subtitle}>{t('Share farming tips and field updates')}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Create post')}
          onPress={() => setComposerOpen(true)}
          style={({ pressed }) => [s.createButton, pressed && s.pressed]}
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={s.createText}>{t('Create post')}</Text>
        </Pressable>
      </View>

      <ErrorText message={t(c.loadError)} />
      {c.posts.length ? (
        c.posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            currentUserId={c.userId}
            onLike={() => c.likePost(post)}
            onAddComment={(value) => c.commentOnPost(post.id, value)}
            onLoadComments={() => c.getComments(post.id)}
            onDelete={() => c.removePost(post.id)}
          />
        ))
      ) : (
        <EmptyText message={t('No posts yet. Be the first to share.')} />
      )}

      <Modal
        visible={composerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setComposerOpen(false)}
      >
        <View style={s.backdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={s.sheetPosition}
          >
            <View style={s.sheet}>
              <View style={s.sheetHeader}>
                <View>
                  <Text style={s.sheetTitle}>{t('Create a post')}</Text>
                  <Text style={s.sheetSubtitle}>{t('Share something useful with nearby farmers')}</Text>
                </View>
                <Pressable onPress={() => setComposerOpen(false)} hitSlop={10} accessibilityLabel={t('Close')}>
                  <Ionicons name="close-circle" size={28} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <PostComposer
                  text={c.text}
                  onChangeText={c.setText}
                  onSubmit={submitPost}
                  loading={c.posting}
                  error={t(c.postError)}
                  media={c.media}
                  onPickMedia={c.pickMedia}
                  onRemoveMedia={(index) => c.setMedia((prev) => prev.filter((_, i) => i !== index))}
                />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.md },
  heading: { flex: 1 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 2 },
  createButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, ...shadows.button },
  createText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  pressed: { opacity: 0.82 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 24, 16, 0.48)' },
  sheetPosition: { width: '100%', maxWidth: 680, alignSelf: 'center', maxHeight: '92%' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: spacing.md, paddingBottom: spacing.xl },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: colors.text },
  sheetSubtitle: { fontSize: 13, color: colors.muted, marginTop: 3 },
});
