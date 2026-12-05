import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setToken } from '../services/api';
import * as authService from '../services/authService';
import { User } from '../models/User';
import { supabase } from '../services/supabase';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const applySession = (session) => {
      setToken(session?.access_token || null);
      setUser(session?.user ? User.fromApi({
        id: session.user.id,
        phone: session.user.phone,
        profile_name: session.user.user_metadata?.profile_name,
        farm_location: session.user.user_metadata?.farm_location,
      }) : null);
      setLoading(false);
      if (session?.user) {
        Promise.resolve().then(() => authService.getProfile(session.user)).then((profile) => {
          if (active && profile) setUser(profile);
        }).catch(() => {});
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => applySession(session));
    supabase.auth.getSession().then(({ data, error }) => {
      if (active && !error) applySession(data.session);
      else if (active) setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback((phone, password) => authService.login(phone, password), []);

  const signUp = useCallback((name, username, phone, password, extra) =>
    authService.register(name, username, phone, password, extra), []);

  const verifyPhone = useCallback(async (phone, code, profile) => {
    const verifiedUser = await authService.verifyPhone(phone, code, profile);
    return verifiedUser;
  }, []);

  const resendPhoneCode = useCallback((phone) => authService.resendPhoneCode(phone), []);

  const updateProfile = useCallback(async (updates) => {
    const updatedUser = await authService.updateProfile(user?.id, updates);
    setUser(updatedUser);
    return updatedUser;
  }, [user?.id]);

  const signOut = useCallback(() => authService.signOut(), []);

  const value = useMemo(
    () => ({ user, loading, signIn, signUp, verifyPhone, resendPhoneCode, updateProfile, signOut }),
    [user, loading, signIn, signUp, verifyPhone, resendPhoneCode, updateProfile, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
