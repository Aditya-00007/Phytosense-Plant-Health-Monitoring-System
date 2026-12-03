import { USE_MOCK } from '../config/env';
import { request } from '../services/api';
import { ENDPOINTS } from '../services/endpoints';
import { storage } from '../utils/storage';

const MAX_CHARS = 450;
const memCache = {};
const loadedLangs = new Set();
const inFlight = new Map();

function storageKey(langCode) {
  return `i18n_cache_${langCode}`;
}

export async function preloadLangCache(langCode) {
  if (!langCode || langCode === 'en' || loadedLangs.has(langCode)) return memCache[langCode] || {};
  loadedLangs.add(langCode);
  const raw = await storage.get(storageKey(langCode));
  if (raw) {
    try {
      memCache[langCode] = { ...JSON.parse(raw), ...(memCache[langCode] || {}) };
    } catch {}
  }
  if (!memCache[langCode]) memCache[langCode] = {};
  return memCache[langCode];
}

export function getCachedTranslation(text, langCode) {
  if (!text || !langCode || langCode === 'en') return null;
  return memCache[langCode]?.[text] ?? null;
}

async function persistCache(langCode) {
  try {
    await storage.set(storageKey(langCode), JSON.stringify(memCache[langCode] || {}));
  } catch {}
}

async function fetchBackendSarvam(text, targetLang) {
  const apiLang = targetLang === 'hinglish' ? 'hi' : targetLang === 'mr-hi-en' ? 'mr' : targetLang;
  const res = await request(ENDPOINTS.translate, {
    method: 'POST',
    body: { text, target_lang: apiLang, source_lang: 'en' },
  });
  return res?.translated_text || text;
}

async function fetchMyMemory(chunk, targetLang) {
  const apiLang = targetLang === 'hinglish' ? 'hi' : targetLang === 'mr-hi-en' ? 'mr' : targetLang;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${encodeURIComponent(`en|${apiLang}`)}`;
  const res = await fetch(url);
  if (!res.ok) return chunk;
  const json = await res.json();
  return json?.responseData?.translatedText || chunk;
}

export async function translateViaApi(text, targetLang) {
  const key = String(text ?? '').trim();
  if (!key || !targetLang || targetLang === 'en') return key;
  // Mixed modes keep UI crisp in English/dictionary while backend LLM generates Hinglish / Marathi+Hindi+English advisories.
  if (targetLang === 'hinglish' || targetLang === 'mr-hi-en') return key;

  await preloadLangCache(targetLang);
  if (memCache[targetLang]?.[key]) return memCache[targetLang][key];

  const flightKey = `${targetLang}:${key}`;
  if (inFlight.has(flightKey)) return inFlight.get(flightKey);

  const job = (async () => {
    try {
      let translated;
      if (!USE_MOCK) {
        translated = await fetchBackendSarvam(key, targetLang).catch(() => fetchMyMemory(key.slice(0, MAX_CHARS), targetLang));
      } else if (key.length > MAX_CHARS) {
        const chunks = [];
        for (let i = 0; i < key.length; i += MAX_CHARS) {
          chunks.push(key.slice(i, i + MAX_CHARS));
        }
        const parts = await Promise.all(chunks.map((c) => fetchMyMemory(c, targetLang)));
        translated = parts.join(' ');
      } else {
        translated = await fetchMyMemory(key, targetLang);
      }
      if (!memCache[targetLang]) memCache[targetLang] = {};
      memCache[targetLang][key] = translated || key;
      await persistCache(targetLang);
      return memCache[targetLang][key];
    } catch {
      return key;
    } finally {
      inFlight.delete(flightKey);
    }
  })();

  inFlight.set(flightKey, job);
  return job;
}

export async function translateBatchViaApi(texts, targetLang) {
  if (!Array.isArray(texts) || !texts.length || !targetLang || targetLang === 'en') return {};
  if (targetLang === 'hinglish' || targetLang === 'mr-hi-en' || USE_MOCK) return {};

  await preloadLangCache(targetLang);
  if (!memCache[targetLang]) memCache[targetLang] = {};

  const missing = [];
  for (const raw of texts) {
    const key = String(raw ?? '').trim();
    if (key && !memCache[targetLang][key] && !missing.includes(key)) {
      missing.push(key);
    }
  }
  if (!missing.length) return memCache[targetLang];

  try {
    const res = await request(ENDPOINTS.translateBatch, {
      method: 'POST',
      body: { texts: missing.slice(0, 30), target_lang: targetLang, source_lang: 'en' },
    });
    const map = res?.translations || {};
    let updated = false;
    for (const [k, v] of Object.entries(map)) {
      if (k && v) {
        memCache[targetLang][k] = v;
        updated = true;
      }
    }
    if (updated) await persistCache(targetLang);
    return map;
  } catch {
    return {};
  }
}
