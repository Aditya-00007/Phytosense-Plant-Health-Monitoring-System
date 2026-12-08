import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../context/LanguageContext';
import { colors, radius, shadows, spacing } from '../theme';

export function LoadingView() {
  return (
    <View style={s.center}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function ErrorText({ message }) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(Boolean(message));
  }, [message]);
  if (!message) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={s.backdrop}>
        <View style={s.errorCard} accessibilityRole="alert">
          <View style={s.errorIcon}><Ionicons name="alert-circle" size={24} color={colors.danger} /></View>
          <Text style={s.errorTitle}>{t('Something went wrong')}</Text>
          <Text style={s.errorMessage}>{message}</Text>
          <Pressable accessibilityRole="button" onPress={() => setVisible(false)} style={s.dismissButton}>
            <Text style={s.dismissText}>{t('Dismiss')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function EmptyText({ message }) {
  return <Text style={s.empty}>{message}</Text>;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.lg },
  backdrop: { flex: 1, backgroundColor: 'rgba(14, 28, 19, 0.42)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  errorCard: { width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, alignItems: 'center', ...shadows.card },
  errorIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FCE8E8', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  errorTitle: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: 'center' },
  errorMessage: { color: colors.muted, textAlign: 'center', lineHeight: 21, marginTop: spacing.xs },
  dismissButton: { backgroundColor: colors.primary, borderRadius: radius.pill, minWidth: 120, paddingVertical: 11, paddingHorizontal: spacing.lg, alignItems: 'center', marginTop: spacing.md },
  dismissText: { color: '#fff', fontWeight: '700' },
});
