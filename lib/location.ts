// Browser-only: runs the getUserLocation client-side tool.
import type { LocationOutput } from '@/app/components/LocationCard';

const GEO_ERRORS: Record<number, string> = {
  1: 'The user denied location permission.',
  2: 'The browser could not determine the location.',
  3: 'Timed out waiting for the location.',
};

function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser does not support geolocation.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (err) => reject(new Error(GEO_ERRORS[err.code] ?? err.message)), {
      enableHighAccuracy: false,
      timeout: 15_000,
      maximumAge: 5 * 60_000,
    });
  });
}

const round = (n: number) => Math.round(n * 1e4) / 1e4; // ~11 m, plenty for city-level lookups

export async function getBrowserLocation(): Promise<LocationOutput> {
  const { coords } = await currentPosition();
  const latitude = round(coords.latitude);
  const longitude = round(coords.longitude);
  const base = { latitude, longitude, accuracyMeters: Math.round(coords.accuracy) };

  // Coordinates → place name via BigDataCloud's free client-side reverse geocoder (no key).
  // If it fails we still return the coordinates; getWeather accepts "lat,lon".
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
    );
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    return {
      ...base,
      city: data.city || data.locality || null,
      region: data.principalSubdivision || null,
      country: data.countryName || null,
      countryCode: data.countryCode || null,
    };
  } catch {
    return { ...base, city: null, region: null, country: null, countryCode: null };
  }
}
