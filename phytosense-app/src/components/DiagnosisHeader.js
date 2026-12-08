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
  const badgeColor = healthy ? colors.ok : (head.is_ood || head.requires_confirmation) ? colors.warn : colors.danger;
  return (
    <View style={s.headRow}>
      <Text style={s.headLabel}>{t(title)} · {t(head.display_name || head.label)}</Text>
      <Badge label={`${pct}% ${t('model score')}`} color={badgeColor} />
    </View>
  );
}

export default function DiagnosisHeader({ diagnosis }) {
  const { t, lang } = useLanguage();
  const primaryResult = diagnosis[`${diagnosis.primaryHead}Result`];
  const low = diagnosis.reviewRequired || Diagnosis.isLowConfidence(diagnosis) || primaryResult?.requires_confirmation;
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
          <Badge label={`${Diagnosis.percent(diagnosis)} ${t('model score')}`} color={low ? colors.warn : colors.ok} />
          {diagnosis.overallStatus ? <Badge label={t(diagnosis.overallStatus)} color={statusColor} /> : null}
        </View>
        <Text style={s.disease}>{t(diagnosis.disease)}</Text>
        <Text style={s.crop}>({t(diagnosis.crop)})</Text>

        {diagnosis.primaryHead && (diagnosis.diseaseResult || diagnosis.pestResult || diagnosis.nutrientResult) ? (
          <View style={s.modelsBox}>
            <HeadSummaryPill
              title="Primary finding"
              head={diagnosis[`${diagnosis.primaryHead}Result`]}
              t={t}
            />
            {primaryResult?.requires_confirmation ? <Text style={s.scoreNote}>{t('Check the listed signs before acting on this class.')}</Text> : null}
          </View>
        ) : null}

        {diagnosis.imageType ? (
          <Text style={s.photoType}>{t('Photo identified as')}: {t(diagnosis.majorPart || diagnosis.imageType)}</Text>
        ) : null}

        {diagnosis.advisorSummary ? (
          <View style={s.advisoryBox}>
            <Text style={s.advisoryTitle}>{t('Explainable Advisory')}</Text>
            <Text style={s.text}>
              {(diagnosis.summaryNative && lang === (diagnosis.language || 'en')) || lang === 'en'
                ? diagnosis.advisorSummary
                : t(diagnosis.advisorSummary)}
            </Text>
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
  scoreNote: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  photoType: { color: colors.muted, fontSize: 13, marginBottom: spacing.sm },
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
