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

function ResultSection({ diagnosis, section, anyIssueFound, primary = false }) {
  const { t, lang } = useLanguage();
  const result = diagnosis[section.result];
  if (!result) return null;
  const detail = diagnosis.explanations?.[section.key] || {};
  const confidence = Math.round((result.confidence || 0) * 100);
  const isHealthy = result.label === 'Healthy';
  const defaultOpen = primary && (!isHealthy || (!anyIssueFound && section.key === 'disease'));
  const detailAlreadyInLang =
    lang === 'en' || (diagnosis.summaryNative && lang === (diagnosis.language || 'en'));

  return (
    <CollapsibleSection
      title={t(section.title)}
      subtitle={`${t(result.display_name || result.label)} · ${confidence}% ${t('model score')}${result.is_ood ? ` · ${t('Low certainty')}` : ''}${result.requires_confirmation ? ` · ${t('Confirm signs before acting')}` : ''}`}
      defaultOpen={defaultOpen}
    >
      {detail.text ? <Text style={s.explanation}>{detailAlreadyInLang ? detail.text : t(detail.text)}</Text> : null}
      {result.requires_confirmation ? <Text style={s.confirmation}>{t('This class had lower precision or limited validation examples. Check the listed signs before taking action.')}</Text> : null}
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
  const primaryKey = ['disease', 'pest', 'nutrient'].includes(diagnosis.primaryHead) ? diagnosis.primaryHead : 'disease';
  const primarySection = HEADS.find((section) => section.key === primaryKey) || HEADS[0];
  const additionalSections = HEADS.filter((section) => section.key !== primarySection.key);
  const weather = diagnosis.weatherContext || {};
  const weatherItems = [
    weather.location_name,
    weather.condition ? t(weather.condition) : null,
    weather.temp != null ? `${weather.temp}°C` : null,
    weather.humidity != null ? `${t('Humidity')} ${weather.humidity}%` : null,
    weather.rain_1h != null && weather.rain_1h > 0 ? `${t('Rain last hour')} ${weather.rain_1h} mm` : null,
    weather.wind_speed != null ? `${t('Wind')} ${weather.wind_speed} ${t('m/s')}` : null,
  ].filter(Boolean);
  const soil = diagnosis.soilContext || {};
  const soilItems = [
    soil.soil_type ? `${t('Soil type')}: ${t(soil.soil_type)}` : null,
    soil.ph != null ? `${t('pH')} ${soil.ph}` : null,
    soil.moisture != null ? `${t('Soil moisture')}: ${soil.moisture}%` : null,
    soil.sand_percent != null ? `${t('Sand')}: ${soil.sand_percent}%` : null,
    soil.source === 'regional estimate' ? t('Regional estimate based on location, not a field measurement') : soil.source ? t('Based on farmer-provided field details') : null,
  ].filter(Boolean);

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

      <ResultSection diagnosis={diagnosis} section={primarySection} anyIssueFound={anyIssueFound} primary />
      {additionalSections.some((section) => diagnosis[section.result]) ? (
        <CollapsibleSection
          title={t('Additional model checks')}
          subtitle={t('These are separate predictions. Check the photo signs before acting.')}
          defaultOpen={false}
        >
          {additionalSections.map((section) => (
            <ResultSection key={section.key} diagnosis={diagnosis} section={section} anyIssueFound={anyIssueFound} />
          ))}
        </CollapsibleSection>
      ) : null}

      <ResponsiveGrid>
        <InfoList title="Treatment" icon="medkit" items={diagnosis.treatment} />
        <InfoList title="Prevention" icon="shield-checkmark" items={diagnosis.prevention} />
        <InfoList title="Suggested Fertilizers" icon="leaf" items={diagnosis.fertilizers} />
        <InfoList title="Irrigation Guidance" icon="water" items={diagnosis.irrigation} />
        <InfoList title="Weather used in diagnosis" icon="partly-sunny" items={weatherItems.length ? weatherItems : [t('Weather data was unavailable for this scan.')]} />
        <InfoList title="Soil used in diagnosis" icon="analytics" items={soilItems.length ? soilItems : [t('Soil data was unavailable for this scan.')]} />
        {diagnosis.riskNotes?.length ? <InfoList title="Weather and soil effects" icon="information-circle" items={diagnosis.riskNotes} /> : null}
      </ResponsiveGrid>
      <Button title={t('Scan another plant')} onPress={() => navigation.replace('Scan')} style={{ marginTop: spacing.md }} />
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  explanation: { color: colors.text, lineHeight: 21, marginBottom: spacing.sm },
  confirmation: { color: colors.warn, lineHeight: 19, marginBottom: spacing.sm, fontWeight: '600' },
  reviewBox: { backgroundColor: colors.infoBg, borderColor: colors.infoBorder, borderWidth: 1, borderRadius: 12, padding: spacing.md, marginBottom: spacing.md },
  reviewTitle: { color: colors.text, fontWeight: '700', fontSize: 16, marginBottom: spacing.xs },
  reviewText: { color: colors.text, lineHeight: 20 },
});
