import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenContainer from '../../components/ScreenContainer';
import Card from '../../components/Card';
import Badge from '../../components/Badge';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import CropChips from '../../components/CropChips';
import LanguageSelector from '../../components/LanguageSelector';
import { ErrorText } from '../../components/StateViews';
import { useLanguage } from '../../context/LanguageContext';
import { useProfileController } from '../../controllers/ProfileController';
import { FARMING_TYPES, IRRIGATION_METHODS, LANGUAGES, WATER_LEVELS } from '../../utils/profile';
import { colors, radius, spacing } from '../../theme';

function DetailRow({ label, value }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

export default function ProfileView() {
  const c = useProfileController();
  const { t } = useLanguage();
  const { user, form } = c;

  return (
    <ScreenContainer>
      <Card style={s.headerCard}>
        {user?.profilePhotoUrl ? <Image source={{ uri: user.profilePhotoUrl }} style={s.avatar} /> : <Ionicons name="person-circle" size={72} color={colors.primary} />}
        <Text style={s.name}>{user?.name}</Text>
        {user?.username ? <Text style={s.username}>@{user.username}</Text> : null}
        <Text style={s.email}>{user?.phone}</Text>
        <Button title={c.photoLoading ? t('Uploading photo...') : t('Change profile photo')} onPress={c.choosePhoto} loading={c.photoLoading} variant="outline" style={s.photoButton} />
        <ErrorText message={t(c.photoError)} />
        <View style={s.badges}>
          {c.region ? <Badge label={t(c.region)} color={colors.primary} /> : null}
          {c.sizeCategory !== 'Unknown' ? <Badge label={`${t(c.sizeCategory)} ${t('Farm')}`} color={colors.primaryMid} /> : null}
          {user?.farmingType ? <Badge label={t(user.farmingType)} color={colors.accent} /> : null}
        </View>
        <LanguageSelector style={{ marginTop: spacing.md, justifyContent: 'center' }} />
      </Card>

      {c.savedNotice ? (
        <View style={s.successBox}>
          <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
          <Text style={s.successText}>{t('Farmer profile updated successfully!')}</Text>
        </View>
      ) : null}

      {c.editing ? (
        <>
          <Card style={s.section}>
            <Text style={s.sectionTitle}>{t('Personal Information')}</Text>
            <TextField label={t('Full Name')} value={form.name} onChangeText={(v) => c.setField('name', v)} />
            <TextField label={t('Unique Username')} value={form.username} onChangeText={(v) => c.setField('username', v.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24))} autoCapitalize="none" placeholder={t('e.g., aditya_farms')} />
            <TextField label={t('Farm Location')} value={form.farmLocation} onChangeText={(v) => c.setField('farmLocation', v)} placeholder={t('e.g., Pune, Maharashtra')} />
          </Card>

          <Card style={s.section}>
            <Text style={s.sectionTitle}>{t('Farm Details')}</Text>
            <TextField label={t('Farm Size (acres)')} value={form.farmSize} onChangeText={(v) => c.setField('farmSize', v)} keyboardType="decimal-pad" placeholder={t('e.g., 4.5')} />
            <Text style={s.fieldLabel}>{t('Farming Type')}</Text>
            <CropChips options={FARMING_TYPES} value={form.farmingType} onChange={(v) => c.setField('farmingType', v)} />
            <Text style={s.fieldLabel}>{t('Irrigation Method')}</Text>
            <CropChips options={IRRIGATION_METHODS} value={form.irrigation} onChange={(v) => c.setField('irrigation', v)} />
            <Text style={s.fieldLabel}>{t('Water Availability')}</Text>
            <CropChips options={WATER_LEVELS} value={form.waterAvailability} onChange={(v) => c.setField('waterAvailability', v)} />
            <TextField label={t('Estimated Annual Income (₹)')} value={form.income} onChangeText={(v) => c.setField('income', v)} keyboardType="numeric" placeholder={t('e.g., 250000')} />
          </Card>

          <Card style={s.section}>
            <Text style={s.sectionTitle}>{t('Crops')}</Text>
            <TextField label={t('Primary Crops (comma-separated)')} value={form.primaryCrops} onChangeText={(v) => c.setField('primaryCrops', v)} placeholder={t('e.g., Tomato, Onion, Wheat')} />
            <TextField label={t('Secondary Crops (comma-separated)')} value={form.secondaryCrops} onChangeText={(v) => c.setField('secondaryCrops', v)} placeholder={t('e.g., Potato, Soybean')} />
          </Card>

          <Card style={s.section}>
            <Text style={s.sectionTitle}>{t('Preferences')}</Text>
            <View style={s.switchRow}>
              <Text style={s.switchLabel}>{t('Receive Weather Alerts')}</Text>
              <Switch
                value={form.receiveWeatherAlerts}
                onValueChange={(v) => c.setField('receiveWeatherAlerts', v)}
                trackColor={{ false: colors.border, true: colors.primaryMid }}
                thumbColor={colors.card}
              />
            </View>
            <Text style={s.fieldLabel}>{t('Preferred Language')}</Text>
            <CropChips options={LANGUAGES} value={form.preferredLanguage} onChange={(v) => c.setField('preferredLanguage', v)} />
          </Card>

          <ErrorText message={t(c.error)} />
          <View style={s.actions}>
            <Button title={t('Cancel')} variant="outline" onPress={c.cancel} style={s.half} />
            <Button title={t('Save Profile')} onPress={c.save} loading={c.saving} style={s.half} />
          </View>
        </>
      ) : (
        <>
          <Card style={s.section}>
            <Text style={s.sectionTitle}>{t('Farm Profile')}</Text>
            <DetailRow label={t('Phone')} value={user?.phone || t('Not set')} />
            <DetailRow label={t('Location')} value={user?.farmLocation || t('Not set')} />
            <DetailRow
              label={t('Farm Size')}
              value={user?.farmSize ? `${user.farmSize} ${t('acres')}${c.sizeCategory !== 'Unknown' ? ` (${t(c.sizeCategory)})` : ''}` : t('Not set')}
            />
            <DetailRow label={t('Farming Type')} value={user?.farmingType ? t(user.farmingType) : t('Not set')} />
            <DetailRow label={t('Irrigation')} value={user?.irrigation ? t(user.irrigation) : t('Not set')} />
            <DetailRow label={t('Water Availability')} value={user?.waterAvailability ? t(user.waterAvailability) : t('Not set')} />
            <DetailRow label={t('Annual Income')} value={user?.income ? `₹${user.income}` : t('Not set')} />
            <DetailRow label={t('Primary Crops')} value={user?.primaryCrops || t('Not set')} />
            <DetailRow label={t('Secondary Crops')} value={user?.secondaryCrops || t('Not set')} />
            <DetailRow label={t('Language')} value={user?.preferredLanguage ? t(user.preferredLanguage) : t('Not set')} />
            <DetailRow label={t('Weather Alerts')} value={user?.receiveWeatherAlerts ? t('Enabled') : t('Disabled')} />
          </Card>

          <Button title={t('Edit Farmer Profile')} onPress={c.startEdit} style={{ marginTop: spacing.md }} />
        </>
      )}

      <Button title={t('Sign out')} variant="outline" onPress={c.signOut} style={{ marginTop: spacing.sm }} />
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  headerCard: { alignItems: 'center', marginBottom: spacing.md },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.surfaceTint },
  name: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: spacing.xs },
  username: { color: colors.primary, fontWeight: '600', marginTop: 2 },
  photoButton: { marginTop: spacing.xs },
  email: { color: colors.muted, marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  successText: { color: colors.primary, fontWeight: '600' },
  section: { marginBottom: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.primary, marginBottom: spacing.sm },
  fieldLabel: { color: colors.text, fontWeight: '600', marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceTint,
    gap: spacing.md,
  },
  rowLabel: { color: colors.muted, fontWeight: '600' },
  rowValue: { color: colors.text, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  switchLabel: { color: colors.text, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
});
