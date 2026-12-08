import React from 'react';
import { Text } from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import Brand from '../../components/Brand';
import Card from '../../components/Card';
import TextField from '../../components/TextField';
import Button from '../../components/Button';
import LanguageSelector from '../../components/LanguageSelector';
import { ErrorText } from '../../components/StateViews';
import { useLanguage } from '../../context/LanguageContext';
import { useRegisterController } from '../../controllers/AuthController';
import { spacing } from '../../theme';

export default function RegisterView({ navigation }) {
  const c = useRegisterController();
  const { t } = useLanguage();
  return (
    <ScreenContainer>
      <LanguageSelector style={{ justifyContent: 'flex-end', marginBottom: spacing.xs }} />
      <Brand subtitle="Create your farmer account" />
      <Card>
        {c.pendingPhone ? (
          <>
            <TextField label={t('SMS verification code')} value={c.verificationCode} onChangeText={c.setVerificationCode} keyboardType="number-pad" />
            <ErrorText message={t(c.error)} />
            <Button title={t('Verify phone')} onPress={c.verify} loading={c.loading} disabled={!c.verificationCode.trim()} />
            <Button title={t('Resend code')} variant="outline" onPress={c.resendCode} loading={c.resending} />
          </>
        ) : (
          <>
            <TextField label={t('Full Name*')} value={c.name} onChangeText={c.setName} placeholder={t('Enter your full name')} />
            <TextField label={t('Unique username*')} value={c.username} onChangeText={(v) => c.setUsername(v.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24))} autoCapitalize="none" placeholder={t('e.g., aditya_farms')} />
            <Text style={{ color: '#5F6F65', fontSize: 12, marginTop: -12, marginBottom: 12 }}>{t('3–24 letters, numbers, or underscores')}</Text>
            <TextField label={t('Mobile Number*')} value={c.phone} onChangeText={c.setPhone} keyboardType="phone-pad" placeholder="+919876543210" />
            <TextField label={t('Password*')} value={c.password} onChangeText={c.setPassword} secureTextEntry placeholder={t('Minimum 8 characters')} />
            <TextField label={t('Farm Location (optional)')} value={c.farmLocation} onChangeText={c.setFarmLocation} placeholder={t('e.g., Pune, Maharashtra')} />
            <ErrorText message={t(c.error)} />
            <Button title={t('Sign up')} onPress={c.submit} loading={c.loading} />
          </>
        )}
        <Button title={t('I already have an account')} variant="outline" onPress={() => navigation.goBack()} />
      </Card>
    </ScreenContainer>
  );
}
