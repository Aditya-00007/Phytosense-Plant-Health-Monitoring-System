import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import ResponsiveGrid from '../../components/ResponsiveGrid';
import DiagnosisHeader from '../../components/DiagnosisHeader';
import InfoList from '../../components/InfoList';
import CollapsibleSection from '../../components/CollapsibleSection';
import Button from '../../components/Button';
import { useLanguage } from '../../context/LanguageContext';
import { colors, spacing } from '../../theme';

const HEADS = [
  { key: 'disease', title: 'Disease Analysis', result: 'diseaseResult' },
  { key: 'pest', title: 'Pest Analysis', result: 'pestResult' },
  { key: 'nutrient', title: 'Nutrient Analysis', result: 'nutrientResult' },
];

function ResultSection({ diagnosis, section, anyIssueFound }) {
  const { t } = useLanguage();
  const result = diagnosis[section.result];
  if (!result) return null;
  const detail = diagnosis.explanations?.[section.key] || {};
  const confidence = Math.round((result.confidence || 0) * 100);
  const isHealthy = result.label === 'Healthy';
  const defaultOpen = !isHealthy || (!anyIssueFound && section.key === 'disease');

  return (
    <CollapsibleSection
      title={t(section.title)}
      subtitle={`${t(result.display_name || result.label)} · ${confidence}% ${t('confidence')}${result.is_ood ? ` · ${t('Low certainty')}` : ''}`}
      defaultOpen={defaultOpen}
    >
      {detail.text ? <Text style={s.explanation}>{detail.text}</Text> : null}
      {!!detail.symptoms?.length && <InfoList title="Signs to check" icon="eye" items={detail.symptoms} />}
      {!!detail.causes?.length && <InfoList title="Possible Causes" icon="help-circle" items={detail.causes} />}
      {!!detail.actions?.length && <InfoList title="Recommended Actions" icon="medkit" items={detail.actions} />}
    </CollapsibleSection>
  );
}

export default function ResultView({ route, navigation }) {
  const { diagnosis } = route.params;
  const { t } = useLanguage();

  const anyIssueFound = [diagnosis.diseaseResult, diagnosis.pestResult, diagnosis.nutrientResult].some(
    (h) => h && h.label !== 'Healthy',
  );

  return (
    <ScreenContainer>
      <DiagnosisHeader diagnosis={diagnosis} />
      {diagnosis.reviewRequired ? (
        <View style={s.reviewBox}>
          <Text style={s.reviewTitle}>{t('Please check this result')}</Text>
          <Text style={s.reviewText}>{t(diagnosis.reviewReason || 'The scan is uncertain. Check the image and scan again.')}</Text>
          <Button title={t('Retake photo')} variant="outline" onPress={() => navigation.navigate('Scan')} style={{ marginTop: spacing.sm }} />
        </View>
      ) : null}

      {HEADS.map((section) => (
        <ResultSection key={section.key} diagnosis={diagnosis} section={section} anyIssueFound={anyIssueFound} />
      ))}

      <ResponsiveGrid>
        <InfoList title="Treatment" icon="medkit" items={diagnosis.treatment} />
        <InfoList title="Prevention" icon="shield-checkmark" items={diagnosis.prevention} />
        <InfoList title="Suggested Fertilizers" icon="leaf" items={diagnosis.fertilizers} />
        <InfoList title="Irrigation Guidance" icon="water" items={diagnosis.irrigation} />
        <InfoList title="Weather & Soil Context" icon="analytics" items={diagnosis.riskNotes} />
      </ResponsiveGrid>
      <Button title={t('Scan another plant')} onPress={() => navigation.replace('Scan')} style={{ marginTop: spacing.md }} />
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  explanation: { color: colors.text, lineHeight: 21, marginBottom: spacing.sm },
  reviewBox: { backgroundColor: colors.infoBg, borderColor: colors.infoBorder, borderWidth: 1, borderRadius: 12, padding: spacing.md, marginBottom: spacing.md },
  reviewTitle: { color: colors.text, fontWeight: '700', fontSize: 16, marginBottom: spacing.xs },
  reviewText: { color: colors.text, lineHeight: 20 },
});
