import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CourierLocation,
  PickupRequest,
  SALATIGA_HUB,
  STATUS_META,
} from '../types';

interface LiveSalatigaMapProps {
  pickups?: PickupRequest[];
  courierLocations?: CourierLocation[];
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number };
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  onSelectPickup?: (pickup: PickupRequest) => void;
  heightClass?: string;
}

function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function createHubPopup(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'p-0.5 text-slate-900 min-w-[160px]';

  const title = document.createElement('p');
  title.className = 'text-xs font-bold text-[#0B2265] m-0';
  title.textContent = SALATIGA_HUB.name;

  const addr = document.createElement('p');
  addr.className = 'text-[11px] text-slate-600 mt-1 mb-0';
  addr.textContent = SALATIGA_HUB.address;

  wrap.append(title, addr);
  return wrap;
}

function createCourierPopup(loc: CourierLocation): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'p-0.5 text-slate-900 min-w-[160px]';

  const name = document.createElement('p');
  name.className = 'text-xs font-bold text-slate-900 m-0';
  name.textContent = loc.courierName;

  const status = document.createElement('p');
  status.className = 'text-[11px] text-slate-600 mt-1 mb-0';
  status.textContent = loc.isSharing ? 'GPS Live Aktif' : 'GPS Terakhir';

  wrap.append(name, status);

  if (loc.updatedAt) {
    const time = document.createElement('p');
    time.className = 'text-[10px] text-slate-400 mt-1 mb-0 font-mono tabular-nums';
    time.textContent = `Update: ${loc.updatedAt.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })}`;
    wrap.append(time);
  }

  return wrap;
}

function createPickupPopup(
  pickup: PickupRequest,
  onSelect?: (p: PickupRequest) => void
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'p-0.5 text-slate-900 max-w-[220px]';

  const code = document.createElement('p');
  code.className = 'text-[11px] font-mono font-semibold text-[#0B2265] tabular-nums m-0';
  code.textContent = pickup.ticketCode;

  const customer = document.createElement('p');
  customer.className = 'text-xs font-bold text-slate-900 mt-0.5 mb-0';
  customer.textContent = pickup.customerName;

  const addr = document.createElement('p');
  addr.className = 'text-[11px] text-slate-600 mt-0.5 mb-0';
  addr.textContent = pickup.address;

  const status = document.createElement('p');
  status.className = 'text-[11px] text-slate-700 mt-1 mb-0';
  status.textContent = `Status: ${STATUS_META[pickup.status].label}`;

  const courier = document.createElement('p');
  courier.className = 'text-[11px] text-slate-500 mt-0.5 mb-0';
  courier.textContent = `Kurir: ${pickup.assignedCourierName}`;

  wrap.append(code, customer, addr, status, courier);

  if (onSelect) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'mt-2 w-full rounded bg-[#0B2265] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#071747] cursor-pointer';
    btn.textContent = 'Buka Detail Tiket';
    btn.addEventListener('click', () => onSelect(pickup));
    wrap.append(btn);
  }

  return wrap;
}

export const LiveSalatigaMap: React.FC<LiveSalatigaMapProps> = ({
  pickups = [],
  courierLocations = [],
  pickerMode = false,
  pickedCoords,
  onPickCoords,
  onSelectPickup,
  heightClass = 'h-[420px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onPickCoordsRef = useRef(onPickCoords);
  const onSelectPickupRef = useRef(onSelectPickup);

  onPickCoordsRef.current = onPickCoords;
  onSelectPickupRef.current = onSelectPickup;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialCenter =
      pickerMode && pickedCoords
        ? pickedCoords
        : { lat: SALATIGA_HUB.lat, lng: SALATIGA_HUB.lng };

    const map = L.map(el, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: pickerMode ? 14 : 13,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layerGroup;

    if (pickerMode) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickCoordsRef.current?.({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        });
      });
    }

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(el);

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [pickerMode]);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    layer.clearLayers();

    // 1. JNE Salatiga Branch Marker
    const hubIcon = L.divIcon({
      className: '',
      html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#0B2265;color:#fff;padding:4px 8px;border-radius:8px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.28);white-space:nowrap;"><span>JNE</span><span style="color:#FCA5A5;">HUB</span></div>`,
      iconSize: [72, 26],
      iconAnchor: [36, 13],
    });
    L.marker([SALATIGA_HUB.lat, SALATIGA_HUB.lng], {
      icon: hubIcon,
      zIndexOffset: 100,
    })
      .bindPopup(createHubPopup())
      .addTo(layer);

    // 2. Picker pin in CS Form
    if (pickerMode && pickedCoords) {
      const pickerIcon = L.divIcon({
        className: '',
        html: `<div style="width:22px;height:22px;border-radius:9999px;background:#E31E24;border:3px solid #fff;box-shadow:0 2px 10px rgba(227,30,36,0.45);"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const pickerMarker = L.marker([pickedCoords.lat, pickedCoords.lng], {
        icon: pickerIcon,
        draggable: true,
        zIndexOffset: 500,
      }).addTo(layer);

      pickerMarker.on('dragend', () => {
        const pos = pickerMarker.getLatLng();
        onPickCoordsRef.current?.({
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        });
      });
    }

    // 3. Pickup Request Markers
    if (!pickerMode) {
      pickups.forEach((p, idx) => {
        const meta = STATUS_META[p.status];
        const shortCode = escapeText(p.ticketCode.slice(-3));
        const pickupIcon = L.divIcon({
          className: '',
          html: `<div style="display:inline-flex;align-items:center;gap:4px;background:${meta.mapColor};color:#fff;padding:3px 7px;border-radius:6px;font-size:10px;font-weight:700;border:1.5px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.22);font-family:monospace;white-space:nowrap;">#${shortCode}</div>`,
          iconSize: [44, 22],
          iconAnchor: [22, 11],
        });
        L.marker([p.lat, p.lng], {
          icon: pickupIcon,
          zIndexOffset: 200 + idx,
        })
          .bindPopup(createPickupPopup(p, onSelectPickupRef.current))
          .addTo(layer);
      });

      // 4. Live Courier Markers
      courierLocations.forEach((loc) => {
        const firstName = escapeText(loc.courierName.split(' ')[0] || 'Kurir');
        const bg = loc.isSharing ? '#E31E24' : '#334155';
        const courierIcon = L.divIcon({
          className: '',
          html: `<div style="display:inline-flex;align-items:center;gap:5px;background:${bg};color:#fff;padding:4px 9px;border-radius:9999px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 3px 10px rgba(15,23,42,0.3);white-space:nowrap;"><span style="width:7px;height:7px;border-radius:9999px;background:${loc.isSharing ? '#86EFAC' : '#CBD5E1'};display:inline-block;"></span><span>${firstName}</span></div>`,
          iconSize: [86, 26],
          iconAnchor: [43, 13],
        });
        L.marker([loc.lat, loc.lng], {
          icon: courierIcon,
          zIndexOffset: 700,
        })
          .bindPopup(createCourierPopup(loc))
          .addTo(layer);
      });
    }
  }, [pickups, courierLocations, pickerMode, pickedCoords]);

  return (
    <div
      className={`${heightClass} w-full rounded-xl overflow-hidden border border-slate-200 relative z-0 bg-slate-100`}
    >
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};
