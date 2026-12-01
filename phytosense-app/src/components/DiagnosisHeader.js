import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Card from './Card';
import Badge from './Badge';
import { useLanguage } from '../context/LanguageContext';
import { Diagnosis } from '../models/Diagnosis';
import { colors, radius, spacing } from '../theme';

export default function DiagnosisHeader({ diagnosis }) {
  const { t } = useLanguage();
  const low = diagnosis.reviewRequired || Diagnosis.isLowConfidence(diagnosis);
  const statusColor =
    diagnosis.overallStatus === 'Healthy'
      ? colors.ok
      : diagnosis.overallStatus === 'Critical'
        ? colors.danger
        : colors.warn;

  return (
    <Card style={s.card}>
      {diagnosis.imageUri ? <Image source={{ uri: diagnosis.imageUri }} style={s.image} /> : null}
      <View style={s.body}>
        <View style={s.badgeRow}>
          <Badge label={`${Diagnosis.percent(diagnosis)} ${t('confidence')}`} color={low ? colors.warn : colors.ok} />
          {diagnosis.overallStatus ? <Badge label={t(diagnosis.overallStatus)} color={statusColor} /> : null}
        </View>
        <Text style={s.disease}>{t(diagnosis.disease)}</Text>
        <Text style={s.crop}>({t(diagnosis.crop)})</Text>

        {diagnosis.pestResult || diagnosis.nutrientResult ? (
          <View style={s.modelsBox}>
            {diagnosis.pestResult ? (
              <Text style={s.modelLine}>
                {`${t('Pest')}: ${t(diagnosis.pestResult.display_name || diagnosis.pestResult.label)} (${Math.round((diagnosis.pestResult.confidence || 0) * 100)}%)`}
              </Text>
            ) : null}
            {diagnosis.nutrientResult ? (
              <Text style={s.modelLine}>
                {`${t('Nutrient')}: ${t(diagnosis.nutrientResult.display_name || diagnosis.nutrientResult.label)} (${Math.round((diagnosis.nutrientResult.confidence || 0) * 100)}%)`}
              </Text>
            ) : null}
          </View>
        ) : null}

        {diagnosis.advisorSummary ? (
          <View style={s.advisoryBox}>
            <Text style={s.advisoryTitle}>{t('Explainable Advisory')}</Text>
            <Text style={s.text}>{diagnosis.advisorSummary}</Text>
          </View>
        ) : null}

        {low ? (
          <Text style={s.warn}>{t('Some results are uncertain. Please check the photo before acting.')}</Text>
        ) : null}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden', marginBottom: spacing.md },
  image: { width: '100%', height: 220, backgroundColor: colors.primaryLight },
  body: { padding: spacing.md },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  disease: { fontSize: 24, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  crop: { color: colors.muted, marginBottom: spacing.sm },
  modelsBox: {
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modelLine: { color: colors.text, fontSize: 13, fontWeight: '600', marginBottom: 2 },
  advisoryBox: {
    backgroundColor: colors.infoBg,
    borderLeftWidth: 4,
    borderLeftColor: colors.infoBorder,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  advisoryTitle: { fontSize: 12, fontWeight: '700', color: colors.primary, marginBottom: 2 },
  text: { color: colors.text, lineHeight: 20 },
  warn: { color: colors.warn, marginTop: spacing.sm, fontWeight: '600', borderRadius: radius.sm },
});
