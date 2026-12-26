import React, { Suspense, lazy } from 'react';
import type { CourierLocation, PickupRequest } from '../types';

const LiveSalatigaMapChunk = lazy(() =>
  import('./LiveSalatigaMap').then((mod) => ({ default: mod.LiveSalatigaMap }))
);

interface LazySalatigaMapProps {
  pickups?: PickupRequest[];
  courierLocations?: CourierLocation[];
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number };
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  onSelectPickup?: (pickup: PickupRequest) => void;
  heightClass?: string;
}

export const LazySalatigaMap: React.FC<LazySalatigaMapProps> = (props) => {
  const heightClass = props.heightClass || 'h-[420px]';
  return (
    <Suspense
      fallback={
        <div
          className={`w-full ${heightClass} rounded-xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center gap-2 text-xs text-slate-500`}
          aria-busy="true"
        >
          <div className="ui-skeleton h-4 w-32 rounded-md" />
          <span>Memuat peta Salatiga...</span>
        </div>
      }
    >
      <LiveSalatigaMapChunk {...props} />
    </Suspense>
  );
};
