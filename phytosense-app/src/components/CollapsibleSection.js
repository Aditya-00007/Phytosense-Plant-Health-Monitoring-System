import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from './Card';
import { colors, spacing } from '../theme';

export default function CollapsibleSection({ title, subtitle, defaultOpen = false, children, style }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card style={[s.card, style]}>
      <Pressable onPress={() => setOpen((v) => !v)} style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{title}</Text>
          {subtitle ? <Text style={s.sub}>{subtitle}</Text> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.primary} />
      </Pressable>
      {open ? <View style={s.body}>{children}</View> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { marginTop: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontWeight: '700', color: colors.primary, fontSize: 15 },
  sub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  body: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.surfaceTint },
});
