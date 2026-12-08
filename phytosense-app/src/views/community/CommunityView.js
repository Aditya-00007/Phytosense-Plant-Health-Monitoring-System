import React, { useState } from 'react';
import {
  Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenContainer from '../../components/ScreenContainer';
import PostComposer from '../../components/PostComposer';
import PostCard from '../../components/PostCard';
import { EmptyText, ErrorText } from '../../components/StateViews';
import { useLanguage } from '../../context/LanguageContext';
import { useCommunityController } from '../../controllers/CommunityController';
import { colors, radius, shadows, spacing } from '../../theme';

function ProfileAvatar({ person, size = 54, onPress }) {
  return (
    <Pressable onPress={onPress} style={s.avatarItem}>
      <View style={[s.avatarRing, { width: size, height: size, borderRadius: size / 2 }]}>
        {person.photoUrl ? <Image source={{ uri: person.photoUrl }} style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }} />
          : <Ionicons name="person" size={size * 0.48} color={colors.primary} />}
      </View>
      <Text numberOfLines={1} style={[s.avatarName, { maxWidth: size + 24 }]}>{person.name}</Text>
      {person.username ? <Text numberOfLines={1} style={[s.avatarUsername, { maxWidth: size + 24 }]}>@{person.username}</Text> : null}
    </Pressable>
  );
}

export default function CommunityView() {
  const c = useCommunityController();
  const { t } = useLanguage();
  const [composerOpen, setComposerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const submitPost = async () => {
    const post = await c.submit();
    if (post) setComposerOpen(false);
  };
  const openProfile = (id) => c.openPublicProfile(id);

  return (
    <ScreenContainer onRefresh={c.refresh} refreshing={c.refreshing} safeAreaEdges={['top', 'bottom']}>
      <View style={s.header}>
        <View style={s.searchWrap}>
          <Ionicons name="search" size={19} color={colors.muted} />
          <TextInput
            value={c.searchText}
            onChangeText={c.setSearchText}
            placeholder={t('Search farmers by name or username')}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={s.searchInput}
            returnKeyType="search"
          />
          {c.searchText ? <Pressable onPress={() => c.setSearchText('')}><Ionicons name="close-circle" size={18} color={colors.muted} /></Pressable> : null}
        </View>
        <Pressable onPress={() => setNotificationsOpen(true)} style={s.headerIcon} accessibilityLabel={t('Friend requests')}>
          <Ionicons name="notifications-outline" size={22} color={colors.primary} />
          {c.friendRequests.length ? <View style={s.notificationDot}><Text style={s.notificationCount}>{c.friendRequests.length > 9 ? '9+' : c.friendRequests.length}</Text></View> : null}
        </Pressable>
        <Pressable onPress={() => setComposerOpen(true)} style={s.addButton} accessibilityLabel={t('Create post')}>
          <Ionicons name="add" size={22} color="#fff" />
        </Pressable>
      </View>

      {c.searchText.trim().length >= 2 ? (
        <View style={s.searchResults}>
          <Text style={s.sectionTitle}>{t('Farmers')}</Text>
          {c.searchResults.length ? c.searchResults.map((person) => (
            <Pressable key={person.id} style={s.resultRow} onPress={() => openProfile(person.id)}>
              <ProfileAvatar person={person} size={44} onPress={() => openProfile(person.id)} />
              <View style={s.resultInfo}>
                <Text style={s.resultName}>{person.name}</Text>
                <Text style={s.resultUsername}>@{person.username}</Text>
                {person.region ? <Text style={s.resultRegion}>{t(person.region)}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          )) : <EmptyText message={t('No farmers found')} />}
        </View>
      ) : null}

      <View style={s.friendsHeading}>
        <Text style={s.sectionTitle}>{t('Your friends')}</Text>
        <Text style={s.friendCount}>{c.friends.length}</Text>
      </View>
      {c.friends.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.peopleRow}>
          {c.friends.map((person) => <ProfileAvatar key={person.id} person={person} onPress={() => openProfile(person.id)} />)}
        </ScrollView>
      ) : <Text style={s.emptyFriends}>{t('Search for farmers to send a friend request.')}</Text>}

      <Text style={s.feedTitle}>{t('Community posts')}</Text>
      <ErrorText message={c.loadError ? t(c.loadError) : null} />
      {c.posts.length ? c.posts.map((post) => (
        <PostCard
          key={post.id} post={post} currentUserId={c.userId}
          onLike={() => c.likePost(post)}
          onAddComment={(value) => c.commentOnPost(post.id, value)}
          onLoadComments={() => c.getComments(post.id)}
          onDelete={() => c.removePost(post.id)}
          onAuthorPress={openProfile}
        />
      )) : <EmptyText message={t('No posts yet. Be the first to share.')} />}

      <Modal visible={composerOpen} transparent animationType="slide" onRequestClose={() => setComposerOpen(false)}>
        <View style={s.backdrop}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetPosition}>
            <View style={s.sheet}>
              <View style={s.sheetHeader}>
                <View><Text style={s.sheetTitle}>{t('Create a post')}</Text><Text style={s.sheetSubtitle}>{t('Share something useful with nearby farmers')}</Text></View>
                <Pressable onPress={() => setComposerOpen(false)} hitSlop={10} accessibilityLabel={t('Close')}><Ionicons name="close-circle" size={28} color={colors.muted} /></Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <PostComposer text={c.text} onChangeText={c.setText} onSubmit={submitPost} loading={c.posting} error={t(c.postError)} media={c.media} onPickMedia={c.pickMedia} onRemoveMedia={(index) => c.setMedia((prev) => prev.filter((_, i) => i !== index))} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal visible={notificationsOpen} transparent animationType="fade" onRequestClose={() => setNotificationsOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.dialog}>
            <View style={s.sheetHeader}>
              <View><Text style={s.sheetTitle}>{t('Friend requests')}</Text><Text style={s.sheetSubtitle}>{t('Choose who to accept')}</Text></View>
              <Pressable onPress={() => setNotificationsOpen(false)} accessibilityLabel={t('Close')}><Ionicons name="close-circle" size={28} color={colors.muted} /></Pressable>
            </View>
            <ScrollView style={s.dialogScroll}>
              {c.friendRequests.length ? c.friendRequests.map((item) => (
                <View key={item.id} style={s.requestRow}>
                  <ProfileAvatar person={item.profile} size={46} onPress={() => { setNotificationsOpen(false); openProfile(item.profile.id); }} />
                  <View style={s.requestInfo}><Text style={s.resultName}>{item.profile.name}</Text><Text style={s.resultUsername}>@{item.profile.username}</Text></View>
                  <Pressable style={s.acceptButton} onPress={() => c.handleFriendRequest(item.id, true)}><Ionicons name="checkmark" size={20} color="#fff" /></Pressable>
                  <Pressable style={s.declineButton} onPress={() => c.handleFriendRequest(item.id, false)}><Ionicons name="close" size={19} color={colors.danger} /></Pressable>
                </View>
              )) : <EmptyText message={t('No new friend requests')} />}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(c.selectedProfile)} transparent animationType="slide" onRequestClose={() => c.setSelectedProfile(null)}>
        <View style={s.backdrop}>
          <View style={s.profileDialog}>
            <View style={s.sheetHeader}>
              <Text style={s.sheetTitle}>{t('Public profile')}</Text>
              <Pressable onPress={() => c.setSelectedProfile(null)} accessibilityLabel={t('Close')}><Ionicons name="close-circle" size={28} color={colors.muted} /></Pressable>
            </View>
            {c.selectedProfile ? (
              <ScrollView style={s.profileScroll} showsVerticalScrollIndicator={false}>
                <View style={s.profileHeader}>
                  {c.selectedProfile.photoUrl ? <Image source={{ uri: c.selectedProfile.photoUrl }} style={s.largeAvatar} /> : <View style={s.largeAvatarFallback}><Ionicons name="person" size={42} color={colors.primary} /></View>}
                  <Text style={s.profileName}>{c.selectedProfile.name}</Text>
                  <Text style={s.profileUsername}>@{c.selectedProfile.username}</Text>
                  {c.selectedProfile.region ? <Text style={s.profileMeta}><Ionicons name="location-outline" size={14} color={colors.muted} /> {t(c.selectedProfile.region)}</Text> : null}
                  {c.selectedProfile.primaryCrops ? <Text style={s.profileMeta}><Ionicons name="leaf-outline" size={14} color={colors.primary} /> {c.selectedProfile.primaryCrops}</Text> : null}
                  {c.selectedProfile.id === c.userId ? <Text style={s.pendingLabel}>{t('Your profile')}</Text> : null}
                  {c.selectedProfile.id !== c.userId && c.selectedFriendState.state === 'none' ? <Pressable style={s.friendAction} onPress={c.requestFriendship}><Ionicons name="person-add" size={17} color="#fff" /><Text style={s.friendActionText}>{t('Send friend request')}</Text></Pressable> : null}
                  {c.selectedFriendState.state === 'sent' ? <Text style={s.pendingLabel}><Ionicons name="time-outline" size={16} /> {t('Request sent')}</Text> : null}
                  {c.selectedFriendState.state === 'received' ? <View style={s.profileRequestActions}><Pressable style={s.friendAction} onPress={() => c.handleFriendRequest(c.selectedFriendState.requestId, true)}><Ionicons name="checkmark" size={17} color="#fff" /><Text style={s.friendActionText}>{t('Accept request')}</Text></Pressable><Pressable style={s.declineButton} onPress={() => c.handleFriendRequest(c.selectedFriendState.requestId, false)}><Ionicons name="close" size={19} color={colors.danger} /></Pressable></View> : null}
                  {c.selectedFriendState.state === 'friends' ? <Text style={s.pendingLabel}><Ionicons name="people" size={16} /> {t('Friends')}</Text> : null}
                </View>
                {c.selectedFriendState.state === 'friends' && c.selectedProfileFriends.length ? <>
                  <Text style={s.profileSectionTitle}>{t('Friends')} · {c.selectedProfileFriends.length}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.peopleRow}>
                    {c.selectedProfileFriends.map((person) => <ProfileAvatar key={person.id} person={person} size={48} onPress={() => openProfile(person.id)} />)}
                  </ScrollView>
                </> : null}
                <Text style={s.profileSectionTitle}>{t('Posts')}</Text>
                {c.selectedProfilePosts.length ? c.selectedProfilePosts.map((post) => <PostCard key={post.id} post={post} currentUserId={c.userId} onLike={() => c.likePost(post)} onAddComment={(value) => c.commentOnPost(post.id, value)} onLoadComments={() => c.getComments(post.id)} onDelete={() => c.removePost(post.id)} onAuthorPress={openProfile} />) : <EmptyText message={t('No posts shared yet')} />}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md },
  searchWrap: { flexDirection: 'row', alignItems: 'center', flex: 1, minHeight: 44, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.sm, gap: spacing.xs },
  searchInput: { flex: 1, paddingVertical: 8, color: colors.text, fontSize: 14 },
  headerIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  notificationDot: { position: 'absolute', top: -3, right: -3, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  notificationCount: { color: '#fff', fontSize: 10, fontWeight: '800' },
  addButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...shadows.button },
  searchResults: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  resultRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, borderTopWidth: 1, borderTopColor: colors.surfaceTint },
  resultInfo: { flex: 1, marginLeft: spacing.sm },
  resultName: { color: colors.text, fontWeight: '700' },
  resultUsername: { color: colors.primary, fontSize: 12, fontWeight: '600', marginTop: 1 },
  resultRegion: { color: colors.muted, fontSize: 12, marginTop: 2 },
  avatarItem: { alignItems: 'center', width: 78, marginRight: spacing.xs },
  avatarRing: { borderWidth: 2, borderColor: colors.primaryLight, backgroundColor: colors.surfaceTint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarName: { color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 5 },
  avatarUsername: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: 1 },
  friendsHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  friendCount: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  peopleRow: { alignItems: 'flex-start', paddingVertical: spacing.sm },
  emptyFriends: { color: colors.muted, fontSize: 13, paddingVertical: spacing.sm },
  feedTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: spacing.xs, marginBottom: spacing.sm },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 24, 16, 0.48)' },
  sheetPosition: { width: '100%', maxWidth: 680, alignSelf: 'center', maxHeight: '92%' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: spacing.md, paddingBottom: spacing.xl },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: colors.text },
  sheetSubtitle: { fontSize: 13, color: colors.muted, marginTop: 3 },
  dialog: { width: '100%', maxWidth: 560, maxHeight: '78%', alignSelf: 'center', backgroundColor: colors.bg, borderRadius: radius.lg, padding: spacing.md },
  dialogScroll: { flexGrow: 0 },
  requestRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: spacing.xs },
  requestInfo: { flex: 1 },
  acceptButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.xs },
  declineButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.xs, borderWidth: 1, borderColor: colors.border },
  profileDialog: { width: '100%', maxWidth: 680, maxHeight: '94%', alignSelf: 'center', backgroundColor: colors.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: spacing.md, paddingBottom: spacing.xl },
  profileScroll: { flexGrow: 0 },
  profileHeader: { alignItems: 'center', paddingVertical: spacing.sm },
  largeAvatar: { width: 86, height: 86, borderRadius: 43, backgroundColor: colors.surfaceTint },
  largeAvatarFallback: { width: 86, height: 86, borderRadius: 43, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  profileName: { color: colors.text, fontSize: 21, fontWeight: '800', marginTop: spacing.xs },
  profileUsername: { color: colors.primary, fontWeight: '700', marginTop: 2 },
  profileMeta: { color: colors.muted, fontSize: 13, marginTop: spacing.xs, textAlign: 'center' },
  friendAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.primary, paddingVertical: 10, paddingHorizontal: spacing.md, marginTop: spacing.sm },
  friendActionText: { color: '#fff', fontWeight: '700' },
  pendingLabel: { color: colors.primary, fontWeight: '700', marginTop: spacing.sm },
  profileRequestActions: { flexDirection: 'row', alignItems: 'center' },
  profileSectionTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginTop: spacing.md },
});
