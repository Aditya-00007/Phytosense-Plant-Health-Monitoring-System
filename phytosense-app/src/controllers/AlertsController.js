import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getLatestWeatherCache, getWeatherBundle } from '../services/alertService';
import { getTomatoMarketPrices } from '../services/marketService';

// Shared by Home (summary) and Alerts (full weather + forecast + market prices + alerts).
export function useAlertsController() {
  const { user } = useAuth();
  const [weather, setWeather] = useState(null);
  const [forecast, setForecast] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [marketPrices, setMarketPrices] = useState([]);
  const [isLive, setIsLive] = useState(false);
  const [customLocation, setCustomLocation] = useState('');
  const [activeLocation, setActiveLocation] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    async (overrideLocation, forceRefresh = false) => {
      try {
        setError(null);
        const manualLoc = (overrideLocation ?? activeLocation).trim();
        const profileLoc = (user?.farmLocation || '').trim();
        const location = manualLoc || profileLoc || 'Nashik, Maharashtra';
        const coords = null;
        const pricesPromise = getTomatoMarketPrices(location);
        const bundle = await getWeatherBundle({ coords, location, forceRefresh });
        setWeather(bundle.weather);
        setForecast(bundle.forecast);
        setAlerts(bundle.alerts);
        setIsLive(bundle.isLive);
        pricesPromise.then(setMarketPrices).catch(() => {});
      } catch (e) {
        setError(e.message);
      }
    },
    [user?.farmLocation, activeLocation],
  );

  useEffect(() => {
    let active = true;
    getLatestWeatherCache().then((cached) => {
      if (active && cached?.weather) setWeather(cached.weather);
    }).finally(() => { if (active) load(); });
    return () => { active = false; };
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load(undefined, true);
    setRefreshing(false);
  };

  const applyLocation = async () => {
    const loc = customLocation.trim();
    setActiveLocation(loc);
    setRefreshing(true);
    await load(loc, true);
    setRefreshing(false);
  };

  return {
    weather,
    forecast,
    alerts,
    marketPrices,
    isLive,
    customLocation,
    setCustomLocation,
    applyLocation,
    refreshing,
    refresh,
    error,
  };
}
