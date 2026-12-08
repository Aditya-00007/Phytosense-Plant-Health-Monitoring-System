import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import Card from './Card';
import TextField from './TextField';
import CropChips from './CropChips';
import { useLanguage } from '../context/LanguageContext';
import { inferSoilType } from '../services/soilService';
import { colors, radius, spacing } from '../theme';

const INDIAN_SOIL_COLORS = [
  { label: 'Black Cotton', value: 0.15, hex: '#2D2A26' },
  { label: 'Mountain Soil', value: 0.25, hex: '#4A3B2C' },
  { label: 'Red Soil', value: 0.38, hex: '#9E3B33' },
  { label: 'Lateritic', value: 0.48, hex: '#B85233' },
  { label: 'Alluvial', value: 0.60, hex: '#8C7A5B' },
  { label: 'Saline / Alkaline', value: 0.72, hex: '#B8B5A8' },
  { label: 'Desert Sandy', value: 0.88, hex: '#D2B48C' },
];

const COMPOST_OPTIONS = ['Within 15 days', '1-3 months ago', '3+ months ago', 'Never'];

function TouchSlider({ label, value, min = 0, max = 100, step = 1, unit = '%', onChange }) {
  const [width, setWidth] = useState(240);
  const startVal = useRef(value);

  const clampAndStep = (raw) => {
    const clamped = Math.max(min, Math.min(max, raw));
    return Math.round(clamped / step) * step;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          startVal.current = value;
          const x = evt.nativeEvent.locationX;
          if (width > 0 && x != null) {
            onChange(clampAndStep(min + (x / width) * (max - min)));
          }
        },
        onPanResponderMove: (_evt, gesture) => {
          if (width > 0) {
            const delta = (gesture.dx / width) * (max - min);
            onChange(clampAndStep(startVal.current + delta));
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, min, max, step, value],
  );

  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  return (
    <View style={s.sliderWrap}>
      <View style={s.sliderHead}>
        <Text style={s.label}>{label}</Text>
        <Text style={s.valText}>{`${Math.round(value)}${unit}`}</Text>
      </View>
      <View
        style={s.touchArea}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width || 240)}
        {...panResponder.panHandlers}
      >
        <View style={s.track}>
          <View style={[s.fill, { width: `${pct}%` }]} />
        </View>
        <View style={[s.thumb, { left: `${pct}%` }]} />
      </View>
    </View>
  );
}

export default function SoilContextPicker({
  enabled,
  onToggle,
  savedProfiles,
  selectedProfileId,
  onSelectProfile,
  soil,
  onChangeSoil,
  saveForReuse,
  onToggleSaveForReuse,
  profileName,
  onChangeProfileName,
}) {
  const { t } = useLanguage();
  const detectedType = soil.soilType || inferSoilType(soil.colorIndex, soil.sandPercent);

  return (
    <Card style={s.card}>
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{t('Optional Soil Context')}</Text>
          <Text style={s.sub}>{t('Reuse a saved soil profile or slide to enter field conditions')}</Text>
        </View>
        <Switch
          value={enabled}
          onValueChange={onToggle}
          trackColor={{ false: colors.border, true: colors.primaryMid }}
          thumbColor={colors.card}
        />
      </View>

      {enabled ? (
        <View style={s.body}>
          {savedProfiles.length > 0 ? (
            <View style={{ marginBottom: spacing.md }}>
              <Text style={s.label}>{t('Reuse Saved Soil Profile')}</Text>
              <View style={s.chips}>
                <Pressable
                  onPress={() => onSelectProfile(null)}
                  style={[s.chip, selectedProfileId == null && s.chipActive]}
                >
                  <Text style={[s.chipTxt, selectedProfileId == null && s.chipTxtActive]}>
                    {t('New / Custom')}
                  </Text>
                </Pressable>
                {savedProfiles.map((p) => {
                  const active = selectedProfileId === p.id;
                  return (
                    <Pressable key={p.id} onPress={() => onSelectProfile(p)} style={[s.chip, active && s.chipActive]}>
                      <Text style={[s.chipTxt, active && s.chipTxtActive]}>
                        {`${p.name} (${t(p.soilType)})`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <TouchSlider
            label={t('Soil Moisture')}
            value={soil.moisture}
            step={5}
            onChange={(v) => onChangeSoil({ ...soil, moisture: v })}
          />

          <Text style={s.label}>{`${t('Indian Soil Type / Color')}: ${t(detectedType)}`}</Text>
          <View style={s.colorRow}>
            {INDIAN_SOIL_COLORS.map((c) => {
              const active = Math.abs(soil.colorIndex - c.value) < 0.06;
              return (
                <Pressable
                  key={c.label}
                  onPress={() =>
                    onChangeSoil({
                      ...soil,
                      colorIndex: c.value,
                      soilType: inferSoilType(c.value, soil.sandPercent),
                    })
                  }
                  style={[s.colorPill, active && s.colorPillActive]}
                >
                  <View style={[s.swatch, { backgroundColor: c.hex }]} />
                  <Text style={[s.chipTxt, active && s.chipTxtActive]}>{t(c.label)}</Text>
                </Pressable>
              );
            })}
          </View>

          <TouchSlider
            label={t('Sand Content')}
            value={soil.sandPercent}
            step={5}
            onChange={(v) => onChangeSoil({ ...soil, sandPercent: v, soilType: inferSoilType(soil.colorIndex, v) })}
          />

          <TouchSlider
            label={t('Soil / Bed Age')}
            value={soil.soilAgeDays}
            min={0}
            max={180}
            step={15}
            unit={` ${t('days')}`}
            onChange={(v) => onChangeSoil({ ...soil, soilAgeDays: v })}
          />

          <TextField
            label={t('Soil pH (optional)')}
            value={soil.ph ?? ''}
            onChangeText={(v) => onChangeSoil({ ...soil, ph: v })}
            keyboardType="decimal-pad"
            placeholder={t('e.g., 6.5 (optimal 6.0-7.0)')}
          />

          <Text style={s.label}>{t('Last Compost / Manure Used')}</Text>
          <CropChips
            options={COMPOST_OPTIONS}
            value={soil.compostLastUsed || '1-3 months ago'}
            onChange={(v) => onChangeSoil({ ...soil, compostLastUsed: v })}
          />

          {selectedProfileId == null ? (
            <View style={s.saveWrap}>
              <View style={s.headerRow}>
                <Text style={s.label}>{t('Save soil profile for future reuse')}</Text>
                <Switch
                  value={saveForReuse}
                  onValueChange={onToggleSaveForReuse}
                  trackColor={{ false: colors.border, true: colors.primaryMid }}
                  thumbColor={colors.card}
                />
              </View>
              {saveForReuse ? (
                <TextField
                  label={t('Profile Name')}
                  value={profileName}
                  onChangeText={onChangeProfileName}
                  placeholder={t('e.g., North Plot Tomato')}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { marginBottom: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontWeight: '700', color: colors.text, fontSize: 15 },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  body: { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.surfaceTint },
  label: { color: colors.text, fontWeight: '600', fontSize: 13, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.primaryMid, borderColor: colors.primaryMid },
  chipTxt: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTxtActive: { color: '#fff' },
  sliderWrap: { marginBottom: spacing.md },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  valText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  touchArea: { height: 28, justifyContent: 'center', position: 'relative' },
  track: { height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primaryMid },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    marginLeft: -10,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: '#fff',
  },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md },
  colorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  colorPillActive: { backgroundColor: colors.primaryMid, borderColor: colors.primaryMid },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: '#fff' },
  saveWrap: { marginTop: spacing.xs, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.surfaceTint },
});
