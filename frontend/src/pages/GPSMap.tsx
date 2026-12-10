/**
 * GPSMap — Geospatial evidence map
 * ──────────────────────────────────
 * Uses react-leaflet with the CartoDB Dark Matter tile layer.
 * Completely offline-capable once tiles are cached by the browser.
 *
 * Displays only GPS coordinates extracted from the selected case's evidence.
 *
 * Pins are colour-coded by evidence type.
 * Clicking a pin shows a popup with full entity details.
 */

import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
// Leaflet CSS must be imported before MapContainer
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, CircleMarker, Popup, ZoomControl, useMap } from 'react-leaflet';
import { MapPin, Info, Globe, Layers } from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import { FullscreenWrapper } from '../components/common/FullscreenWrapper';
import type { ExtractedEntity } from '../lib/forensics';

// ─── Tile layers ──────────────────────────────────────────────────────────────

const TILE_LAYERS = {
  dark: {
    label: 'Dark Matter',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OSM</a> © <a href="https://carto.com/">CARTO</a>',
  },
  topo: {
    label: 'Topo',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '© <a href="https://opentopomap.org">OpenTopoMap</a>',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '© <a href="https://www.esri.com/">Esri</a>',
  },
} as const;

type TileKey = keyof typeof TILE_LAYERS;

// ─── Pin model ────────────────────────────────────────────────────────────────

interface MapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  type: string;
  details: string;
  color: string;
}

const PIN_COLOR = '#14b8a6';

function derivePins(entities: ExtractedEntity[]): MapPin[] {
  return entities.flatMap((entity) => {
    if (entity.type !== 'Location' || !entity.coordinates) return [];
    return [{
      id: entity.id,
      lat: entity.coordinates.latitude,
      lng: entity.coordinates.longitude,
      label: entity.value,
      type: 'Location',
      details: `GPS coordinates parsed from evidence (${entity.occurrences} occurrence${entity.occurrences === 1 ? '' : 's'}).`,
      color: PIN_COLOR,
    }];
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function MapResizer({ isFullscreen }: { isFullscreen: boolean }) {
  const map = useMap();
  useEffect(() => {
    setTimeout(() => { map.invalidateSize(); }, 50);
  }, [isFullscreen, map]);
  return null;
}

// ─── Main component ───────────────────────────────────────────────────────────

export function GPSMap() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { getResult }  = useForensics();

  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = getResult(caseId);

  const [pins, setPins]           = useState<MapPin[]>([]);
  const [tileKey, setTileKey]     = useState<TileKey>('dark');
  const [selectedPin, setSelectedPin] = useState<MapPin | null>(null);

  useEffect(() => {
    setPins(result ? derivePins(result.entities) : []);
  }, [result]);

  const tileLayer = TILE_LAYERS[tileKey];

  const mapContent = (isFullscreen: boolean) => (
    <div className="relative w-full h-full">
      {pins.length === 0 ? (
        <div
          className="flex h-full items-center justify-center flex-col gap-4"
          style={{ background: '#080810' }}
        >
          <MapPin size={40} style={{ color: '#374151' }} />
          <p className="text-sm text-muted-foreground">No location data yet.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>
            Process evidence on the Dashboard →
          </Link>
        </div>
      ) : (
        <MapContainer
          center={[20, 20]}
          zoom={2}
          style={{ height: '100%', width: '100%', background: '#080810' }}
          zoomControl={false}
          attributionControl
        >
          <TileLayer url={tileLayer.url} attribution={tileLayer.attribution} />
          <ZoomControl position="bottomright" />
          <MapResizer isFullscreen={isFullscreen} />

          {pins.map((pin) => (
            <CircleMarker
              key={pin.id}
              center={[pin.lat, pin.lng]}
              radius={8}
              pathOptions={{
                color: pin.color,
                fillColor: pin.color,
                fillOpacity: 0.85,
                weight: 2,
              }}
              eventHandlers={{ click: () => setSelectedPin(pin) }}
            >
              <Popup>
                <div style={{ minWidth: 180, fontFamily: 'Inter,sans-serif' }}>
                  <div
                    className="font-bold text-sm mb-1"
                    style={{ color: pin.color }}
                  >
                    {pin.type}
                  </div>
                  <div className="text-xs font-mono break-all mb-1" style={{ color: '#e5e7eb' }}>
                    {pin.label}
                  </div>
                  <div className="text-[11px]" style={{ color: '#9ca3af' }}>
                    {pin.details}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      )}

      {/* Tile switcher overlay */}
      {pins.length > 0 && (
        <div
          className="absolute top-3 left-3 z-[1000] flex gap-1"
          style={{ pointerEvents: 'auto' }}
        >
          {(Object.keys(TILE_LAYERS) as TileKey[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTileKey(k)}
              className="px-2.5 py-1 rounded text-[11px] font-semibold transition-opacity"
              style={{
                background: tileKey === k ? 'var(--color-gold)' : 'rgba(0,0,0,0.6)',
                color:      tileKey === k ? '#111' : '#9ca3af',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              {TILE_LAYERS[k].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6 animate-fadein">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">GPS Evidence Map</h1>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
            <Globe size={14} />
            Geospatial entity locations · Case #{caseId.slice(0, 8)}
            {pins.length > 0 && (
              <span className="text-muted-foreground">· {pins.length} pins</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Layers size={14} style={{ color: '#6b7280' }} />
          <span className="text-xs text-muted-foreground">Tile:</span>
          {(Object.keys(TILE_LAYERS) as TileKey[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTileKey(k)}
              className="px-2.5 py-1 rounded text-[11px] font-semibold border transition-opacity hover:opacity-80"
              style={{
                background: tileKey === k ? 'var(--color-gold)' : 'transparent',
                color:      tileKey === k ? '#111' : '#6b7280',
                borderColor: tileKey === k ? 'var(--color-gold)' : 'var(--color-border)',
              }}
            >
              {TILE_LAYERS[k].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Map (3 cols) */}
        <div className="lg:col-span-3">
          <FullscreenWrapper
            title="GPS Evidence Map"
            subtitle={`${pins.length} location pins · ${tileLayer.label}`}
            normalHeight={560}
          >
            {({ isFullscreen }) => mapContent(isFullscreen)}
          </FullscreenWrapper>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Selected pin detail */}
          {selectedPin && (
            <div
              className="rounded-xl border p-4"
              style={{
                background: 'var(--color-surface)',
                borderColor: selectedPin.color + '50',
              }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Selected Pin
                </span>
                <button type="button" onClick={() => setSelectedPin(null)} className="text-muted-foreground hover:text-foreground text-xs">×</button>
              </div>
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded mb-2 inline-block"
                style={{ background: selectedPin.color + '20', color: selectedPin.color }}
              >
                {selectedPin.type}
              </span>
              <p className="text-sm font-mono text-foreground break-all mt-1">{selectedPin.label}</p>
              <p className="text-xs text-muted-foreground mt-1.5">{selectedPin.details}</p>
              <p className="text-[10px] text-muted-foreground mt-2 font-mono">
                {selectedPin.lat.toFixed(4)}, {selectedPin.lng.toFixed(4)}
              </p>
            </div>
          )}

          {/* Pin type legend */}
          <div
            className="rounded-xl border p-4"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Pin Legend
            </p>
            <div className="space-y-2">
              {Object.entries({ 'GPS Location': PIN_COLOR }).map(([type, color]) => (
                <div key={type} className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0 border-2"
                    style={{ background: color + 'cc', borderColor: color }}
                  />
                  <span className="text-xs text-foreground">{type}</span>
                  <span className="text-[10px] text-muted-foreground ml-auto">
                    {pins.filter((p) => p.type === type).length} pin{pins.filter((p) => p.type === type).length !== 1 ? 's' : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Offline note */}
          <div
            className="rounded-xl border p-3 flex items-start gap-2 text-xs"
            style={{ background: 'rgba(232,184,75,0.05)', borderColor: 'rgba(232,184,75,0.2)', color: '#d1a73a' }}
          >
            <Info size={13} className="flex-shrink-0 mt-0.5" />
            <span>
              Map tiles require internet for first load, then cache offline.
              Pins are shown only for GPS coordinates parsed from evidence.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
