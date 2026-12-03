import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { storage } from '../utils/storage';
import {
  AVAILABLE_LANGUAGES,
  LANGUAGE_NAME_TO_CODE,
  STATIC_TRANSLATIONS,
} from '../i18n/translations';
import {
  getCachedTranslation,
  preloadLangCache,
  translateBatchViaApi,
  translateViaApi,
} from '../i18n/translateApi';

const LanguageContext = createContext(null);
export const useLanguage = () => useContext(LanguageContext);

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [lang, setLangState] = useState('en');
  const [cacheVersion, setCacheVersion] = useState(0);
  const requestedKeys = useRef(new Set());
  const pendingBatch = useRef(new Set());
  const batchTimer = useRef(null);

  // Restore saved language preference on startup.
  useEffect(() => {
    (async () => {
      const saved = await storage.get('language');
      if (saved && AVAILABLE_LANGUAGES.some((l) => l.code === saved)) {
        await preloadLangCache(saved);
        setLangState(saved);
      }
    })();
  }, []);

  // Sync with farmer profile's preferredLanguage when user logs in or updates profile.
  useEffect(() => {
    const code = LANGUAGE_NAME_TO_CODE[user?.preferredLanguage];
    if (code) {
      preloadLangCache(code).then(() => {
        setLangState(code);
        storage.set('language', code);
      });
    }
  }, [user?.preferredLanguage]);

  const setLang = useCallback(async (code) => {
    if (!AVAILABLE_LANGUAGES.some((l) => l.code === code)) return;
    if (batchTimer.current) {
      clearTimeout(batchTimer.current);
      batchTimer.current = null;
    }
    pendingBatch.current.clear();
    await preloadLangCache(code);
    requestedKeys.current.clear();
    setLangState(code);
    await storage.set('language', code);
  }, []);

  const flushBatch = useCallback((targetLang) => {
    const keys = Array.from(pendingBatch.current);
    pendingBatch.current.clear();
    batchTimer.current = null;
    if (!keys.length || targetLang === 'en') return;

    translateBatchViaApi(keys, targetLang).then((map) => {
      const resolvedCount = Object.keys(map || {}).length;
      if (resolvedCount > 0) {
        setCacheVersion((v) => v + 1);
        return;
      }
      // Fallback for mock mode or individual retries.
      Promise.all(keys.map((k) => translateViaApi(k, targetLang))).then((results) => {
        if (results.some((r, idx) => r && r !== keys[idx])) {
          setCacheVersion((v) => v + 1);
        }
      });
    });
  }, []);

  const t = useCallback(
    (text) => {
      if (text == null) return '';
      if (typeof text === 'number') return text;
      const str = String(text);
      const trimmed = str.trim();
      if (!trimmed || lang === 'en') return str;

      const staticHit = STATIC_TRANSLATIONS[lang]?.[trimmed];
      if (staticHit) return staticHit;

      const dynamicHit = getCachedTranslation(trimmed, lang);
      if (dynamicHit) return dynamicHit;

      // Coalesce dynamic translation misses in a single render into one /translate/batch call.
      const reqKey = `${lang}:${trimmed}`;
      if (!requestedKeys.current.has(reqKey)) {
        requestedKeys.current.add(reqKey);
        pendingBatch.current.add(trimmed);
        if (!batchTimer.current) {
          batchTimer.current = setTimeout(() => flushBatch(lang), 25);
        }
      }
      return str;
    },
    // cacheVersion forces subscribers to re-render when async translations resolve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, cacheVersion, flushBatch],
  );

  const value = useMemo(
    () => ({ lang, setLang, t, languages: AVAILABLE_LANGUAGES }),
    [lang, setLang, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
