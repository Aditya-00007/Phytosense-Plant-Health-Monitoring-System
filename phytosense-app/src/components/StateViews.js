import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '../theme';

export function LoadingView() {
  return (
    <View style={s.center}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function ErrorText({ message }) {
  const lastMessage = useRef(null);
  useEffect(() => {
    if (!message) {
      lastMessage.current = null;
      return;
    }
    if (lastMessage.current === message) return;
    lastMessage.current = message;
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(message);
    else Alert.alert('Something went wrong', message);
  }, [message]);
  return null;
}

export function EmptyText({ message }) {
  return <Text style={s.empty}>{message}</Text>;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  empty: { color: colors.muted, textAlign: 'center', padding: spacing.lg },
});
