import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../context/LanguageContext';
import { colors, spacing } from '../theme';

export default function Brand({ subtitle }) {
  const { t } = useLanguage();
  return (
    <View style={s.wrap}>
      <Image source={require('../../assets/phytosense-logo.png')} style={s.logo} resizeMode="contain" accessibilityLabel="PhytoSense" />
      {subtitle ? <Text style={s.sub}>{t(subtitle)}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', marginVertical: spacing.lg },
  logo: { width: 260, height: 88 },
  sub: { color: colors.muted, marginTop: spacing.xs, textAlign: 'center' },
});
