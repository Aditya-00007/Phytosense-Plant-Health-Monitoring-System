import * as Location from 'expo-location';

// Returns { lat, lon } or null if permission is denied / unavailable.
export async function getCoords() {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const cached = await Location.getLastKnownPositionAsync({
      maxAge: 5 * 60 * 1000,
      requiredAccuracy: 5000,
    });
    if (cached) return { lat: cached.coords.latitude, lon: cached.coords.longitude };

    // Location only enriches the diagnosis; never block scan upload waiting on GPS.
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
      new Promise((resolve) => setTimeout(() => resolve(null), 350)),
    ]);
    if (!pos) return null;
    return { lat: pos.coords.latitude, lon: pos.coords.longitude };
  } catch {
    return null;
  }
}
