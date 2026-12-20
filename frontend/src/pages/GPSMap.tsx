/**
 * GPSMap — Geospatial evidence map
 * ──────────────────────────────────
 * Uses react-leaflet with the CartoDB Dark Matter tile layer.
 * Uses external tile services; previously visited Carto tiles may be cached.
 *
 * Displays only GPS coordinates extracted from the selected case's evidence.
 *
 * Pins are colour-coded by evidence type.
 * Clicking a pin shows a popup with full entity details.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
// Leaflet CSS must be imported before MapContainer
import 'leaflet/dist/leaflet.css';
import * as L from 'leaflet';
import 'leaflet.markercluster';
import { MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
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
  sourceFile?: string;
  associatedEntities: Array<{ type: string; value: string }>;
}

const PIN_COLOR = '#14b8a6';

function derivePins(entities: ExtractedEntity[]): MapPin[] {
  return entities.flatMap((entity) => {
    if (entity.type !== 'Location' || !entity.coordinates) return [];
    const { latitude, longitude } = entity.coordinates;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) return [];
    const associatedEntities = entity.sourceFile
      ? entities
        .filter((candidate) =>
          candidate.sourceFile === entity.sourceFile &&
          (candidate.type === 'Name' || candidate.type === 'IP Address'))
        .map(({ type, value }) => ({ type, value }))
      : [];
    return [{
      id: entity.id,
      lat: latitude,
      lng: longitude,
      label: entity.value,
      type: 'Location',
      details: `GPS coordinates parsed from evidence (${entity.occurrences} occurrence${entity.occurrences === 1 ? '' : 's'}).`,
      color: PIN_COLOR,
      sourceFile: entity.sourceFile,
      associatedEntities,
    }];
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function popupContent(pin: MapPin) {
  const associated = pin.associatedEntities.length
    ? `<ul class="vt-gps-popup__list">${pin.associatedEntities.map((entity) =>
      `<li><strong>${escapeHtml(entity.type)}:</strong> ${escapeHtml(entity.value)}</li>`,
    ).join('')}</ul><p class="vt-gps-popup__note">These values co-occur in the source file; this does not establish a direct relationship.</p>`
    : `<p class="vt-gps-popup__note">No person or IP entity from this location's source file was extracted.</p>`;

  return `
    <div class="vt-gps-popup">
      <div class="vt-gps-popup__eyebrow">Evidence location</div>
      <div class="vt-gps-popup__title">${escapeHtml(pin.label)}</div>
      <div class="vt-gps-popup__coords">${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}</div>
      <div class="vt-gps-popup__detail">${escapeHtml(pin.details)}</div>
      ${pin.sourceFile ? `<div class="vt-gps-popup__detail"><strong>Source:</strong> ${escapeHtml(pin.sourceFile)}</div>` : ''}
      ${associated}
    </div>
  `;
}

function ClusteredEvidenceMarkers({
  pins,
  onSelect,
}: {
  pins: MapPin[];
  onSelect: (pin: MapPin) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const cluster = L.markerClusterGroup({
      maxClusterRadius: 56,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      iconCreateFunction: (group) => L.divIcon({
        className: 'vt-gps-cluster',
        html: `<span class="vt-gps-cluster__count">${group.getChildCount()}</span>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      }),
    });

    const markers = pins.map((pin) => {
      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({
          className: 'vt-gps-marker',
          html: '<span class="vt-gps-marker__dot"></span>',
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
        title: pin.label,
      });
      marker.bindPopup(popupContent(pin), { maxWidth: 320, className: 'vt-gps-popup-container' });
      marker.on('click', () => onSelect(pin));
      return marker;
    });

    cluster.addLayers(markers);
    map.addLayer(cluster);
    return () => {
      map.removeLayer(cluster);
    };
  }, [map, onSelect, pins]);

  return null;
}

function MapResizer({ isFullscreen, pins }: { isFullscreen: boolean; pins: MapPin[] }) {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
      if (pins.length === 1) {
        map.setView([pins[0].lat, pins[0].lng], Math.max(map.getZoom(), 10));
      } else if (pins.length > 1) {
        map.fitBounds(
          pins.map((pin) => [pin.lat, pin.lng] as [number, number]),
          { padding: [36, 36], maxZoom: 12 },
        );
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isFullscreen, map, pins]);
  return null;
}

// ─── Main component ───────────────────────────────────────────────────────────

export function GPSMap() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { results } = useForensics();

  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = results[caseId] ?? null;

  const pins = useMemo(() => result ? derivePins(result.entities) : [], [result]);
  const [tileKey, setTileKey]     = useState<TileKey>('dark');
  const [tileError, setTileError] = useState(false);
  const [selectedPin, setSelectedPin] = useState<MapPin | null>(null);

  useEffect(() => {
    setSelectedPin(null);
  }, [result]);
  useEffect(() => {
    setTileError(false);
  }, [tileKey]);
  const selectPin = useCallback((pin: MapPin) => setSelectedPin(pin), []);

  const tileLayer = TILE_LAYERS[tileKey];

  const mapContent = (isFullscreen: boolean) => (
    <div className="relative w-full h-full">
      {pins.length === 0 ? (
        <div
          className="flex h-full items-center justify-center flex-col gap-4"
          style={{ background: '#080810' }}
        >
          <MapPin size={40} style={{ color: '#374151' }} />
          <p className="text-sm text-muted-foreground">No GPS coordinates parsed from this evidence.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>
            Process evidence on the Dashboard →
          </Link>
        </div>
      ) : (
        <MapContainer
          center={pins.length ? [pins[0].lat, pins[0].lng] : [20, 20]}
          zoom={2}
          style={{ height: '100%', width: '100%', background: '#080810' }}
          zoomControl={false}
          attributionControl
        >
          <TileLayer
            url={tileLayer.url}
            attribution={tileLayer.attribution}
            eventHandlers={{
              tileerror: () => setTileError(true),
            }}
          />
          <ZoomControl position="bottomright" />
          <MapResizer isFullscreen={isFullscreen} pins={pins} />
          <ClusteredEvidenceMarkers pins={pins} onSelect={selectPin} />
        </MapContainer>
      )}

      {tileError && pins.length > 0 && (
        <div
          role="status"
          className="absolute bottom-3 left-3 z-[1000] rounded-md border px-3 py-2 text-xs"
          style={{
            background: 'rgba(0,0,0,0.82)',
            borderColor: 'rgba(245,176,65,0.4)',
            color: '#f5b041',
          }}
        >
          Basemap tiles are unavailable. Coordinates and evidence pins remain available.
        </div>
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
              Up to 300 previously visited Carto Dark Matter tiles may be cached on this device;
              offline coverage is not guaranteed. Other basemaps require network access. Pins are
              shown only for valid GPS coordinates parsed from evidence.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
