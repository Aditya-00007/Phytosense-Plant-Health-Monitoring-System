import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useLanguage } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import ScanView from '../views/scan/ScanView';
import ResultView from '../views/result/ResultView';
import { colors, spacing } from '../theme';

const Stack = createNativeStackNavigator();

export default function DiagnosisStack() {
  const { t } = useLanguage();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.primary, fontWeight: '700' },
        headerRight: () => <LanguageSelector compact style={{ marginRight: spacing.sm }} />,
      }}
    >
      <Stack.Screen name="Scan" component={ScanView} options={{ title: t('Plant Diagnosis') }} />
      <Stack.Screen name="Result" component={ResultView} options={{ title: t('Diagnosis Result') }} />
    </Stack.Navigator>
  );
}
