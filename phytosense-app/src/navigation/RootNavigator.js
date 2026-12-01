import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LoadingView } from '../components/StateViews';
import { colors } from '../theme';
import MainTabs from './MainTabs';
import LoginView from '../views/auth/LoginView';
import RegisterView from '../views/auth/RegisterView';

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  if (loading) return <LoadingView />;

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.primary, fontWeight: '700' },
        }}
      >
        {user ? (
          <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Login" component={LoginView} options={{ headerShown: false }} />
            <Stack.Screen name="Register" component={RegisterView} options={{ title: t('Create account') }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
