import React from 'react';
import ScreenContainer from '../../components/ScreenContainer';
import PostComposer from '../../components/PostComposer';
import PostCard from '../../components/PostCard';
import { EmptyText, ErrorText } from '../../components/StateViews';
import { useLanguage } from '../../context/LanguageContext';
import { useCommunityController } from '../../controllers/CommunityController';

export default function CommunityView() {
  const c = useCommunityController();
  const { t } = useLanguage();
  return (
    <ScreenContainer onRefresh={c.refresh} refreshing={c.refreshing}>
      <PostComposer
        text={c.text}
        onChangeText={c.setText}
        onSubmit={c.submit}
        loading={c.posting}
        error={t(c.postError)}
        media={c.media}
        onPickMedia={c.pickMedia}
        onRemoveMedia={(index) => c.setMedia((prev) => prev.filter((_, i) => i !== index))}
      />
      <ErrorText message={t(c.loadError)} />
      {c.posts.length ? (
        c.posts.map((p) => (
          <PostCard
            key={p.id}
            post={p}
            currentUserId={c.userId}
            onLike={() => c.likePost(p)}
            onAddComment={(value) => c.commentOnPost(p.id, value)}
            onLoadComments={() => c.getComments(p.id)}
            onDelete={() => c.removePost(p.id)}
          />
        ))
      ) : (
        <EmptyText message={t('No posts yet. Be the first to share.')} />
      )}
    </ScreenContainer>
  );
}
