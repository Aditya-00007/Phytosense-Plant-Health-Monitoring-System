// Single place to point the app at your Python FastAPI backend.
// Use http://localhost:8000 for local web, or http://<YOUR_LAN_IP>:8000 for a physical phone.
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000';
export const REQUEST_TIMEOUT_MS = 60000;

// false -> app calls phytosense-backend (auth, /predict, soil profiles, weather, market, translate)
// true  -> app runs on built-in sample data
export const USE_MOCK = false;

// Optional direct OpenWeather key fallback if needed.
export const OPENWEATHER_API_KEY =
  process.env.EXPO_PUBLIC_WEATHER_API_KEY || 'f4923cb2515212f8108721ed67014dc5';
