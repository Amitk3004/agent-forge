import { MapPin } from 'lucide-react';

export type LocationOutput = {
  city: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
};

const formatAccuracy = (m: number) => (m >= 1000 ? `±${(m / 1000).toFixed(1)} km` : `±${m} m`);

export function LocationCard({ output }: { output: LocationOutput }) {
  const area = [output.region, output.country].filter(Boolean).join(', ');

  return (
    <div className="bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl overflow-hidden w-64 shadow-md">
      <div className="px-5 pt-5 pb-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-100 flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5" />
          Your location
        </p>
        <p className="text-3xl font-bold text-white leading-tight mt-2">
          {output.city ?? `${output.latitude}, ${output.longitude}`}
        </p>
        {area && <p className="text-sm text-emerald-100 mt-1">{area}</p>}
        <div className="flex items-center gap-2 mt-3">
          <span className="bg-white/20 text-white text-xs font-medium rounded-full px-2 py-0.5">
            {formatAccuracy(output.accuracyMeters)}
          </span>
          <span className="text-emerald-100 text-xs">From your browser</span>
        </div>
      </div>
    </div>
  );
}
