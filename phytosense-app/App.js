import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { LanguageProvider } from './src/context/LanguageContext';
import RootNavigator from './src/navigation/RootNavigator';
import { clearExpiredWeatherCache } from './src/services/alertService';

export default function App() {
  useEffect(() => { clearExpiredWeatherCache(); }, []);
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <LanguageProvider>
          <RootNavigator />
          <StatusBar style="dark" />
        </LanguageProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
