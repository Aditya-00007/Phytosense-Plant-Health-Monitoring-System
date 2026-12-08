import React from 'react';
import { Text } from 'react-native';
import Card from './Card';
import TextField from './TextField';
import Button from './Button';
import { ErrorText } from './StateViews';
import { useLanguage } from '../context/LanguageContext';
import { spacing } from '../theme';

export default function PostComposer({ text, onChangeText, onSubmit, loading, error, media = [], onPickMedia, onRemoveMedia }) {
  const { t } = useLanguage();
  return (
    <Card style={{ marginBottom: spacing.md }}>
      <TextField
        placeholder={t('Share your experience...')}
        value={text}
        onChangeText={onChangeText}
        multiline
        style={{ minHeight: 70, textAlignVertical: 'top' }}
      />
      {media.map((asset, index) => (
        <Text key={`${asset.uri}-${index}`} style={{ color: '#56616A', marginBottom: spacing.xs }}>
          {t(asset.type === 'video' ? 'Video' : 'Photo')}: {asset.fileName || `${t('Attachment')} ${index + 1}`}  ·
          <Text onPress={() => onRemoveMedia?.(index)} style={{ color: '#B23A48' }}> {t('Remove')}</Text>
        </Text>
      ))}
      <ErrorText message={error} />
      <Button title={t('Add photo or video')} onPress={onPickMedia} variant="outline" />
      <Button title={t('Post')} onPress={onSubmit} loading={loading} disabled={!text.trim()} />
    </Card>
  );
}
