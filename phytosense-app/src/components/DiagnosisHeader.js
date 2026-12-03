import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Card from './Card';
import Badge from './Badge';
import { useLanguage } from '../context/LanguageContext';
import { Diagnosis } from '../models/Diagnosis';
import { colors, radius, spacing } from '../theme';

function HeadSummaryPill({ title, head, t }) {
  if (!head) return null;
  const healthy = head.label === 'Healthy';
  const pct = Math.round((head.confidence || 0) * 100);
  const badgeColor = healthy ? colors.ok : head.is_ood ? colors.warn : colors.danger;
  return (
    <View style={s.headRow}>
      <Text style={s.headLabel}>{t(title)}</Text>
      <Badge label={`${t(head.display_name || head.label)} (${pct}%)`} color={badgeColor} />
    </View>
  );
}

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

        {diagnosis.diseaseResult || diagnosis.pestResult || diagnosis.nutrientResult ? (
          <View style={s.modelsBox}>
            <HeadSummaryPill title="Disease" head={diagnosis.diseaseResult} t={t} />
            <HeadSummaryPill title="Pest" head={diagnosis.pestResult} t={t} />
            <HeadSummaryPill title="Nutrient" head={diagnosis.nutrientResult} t={t} />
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
    gap: 6,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.xs },
  headLabel: { color: colors.text, fontSize: 13, fontWeight: '700' },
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
