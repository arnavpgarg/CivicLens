import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertCircle, ArrowUpRight, Crosshair, MapPin } from 'lucide-react';
import type { CivicTicket, TicketStatus } from '../types/civic';

type MarkerAnchor = ComponentProps<typeof InfoWindow>['anchor'];

interface CivicMapProps {
  tickets: CivicTicket[];
  center: { lat: number; lng: number };
  selectedTicketId: string | null;
  onSelectTicket: (ticket: CivicTicket | null) => void;
  onOpenTicketDetails?: (ticket: CivicTicket) => void;
  interactivePickMode?: boolean;
  pickedLocation?: { lat: number; lng: number } | null;
  onPickLocation?: (coords: { lat: number; lng: number }) => void;
  heightClass?: string;
}

function getPinColors(status: TicketStatus, priorityScore: number) {
  if (status === 'Resolved') {
    return { background: '#15803D', borderColor: '#14532D', glyphColor: '#FFFFFF' };
  }
  if (status === 'In Progress') {
    return { background: '#1D4ED8', borderColor: '#1E3A8A', glyphColor: '#FFFFFF' };
  }
  if (status === 'Dispatched') {
    return { background: '#D97706', borderColor: '#92400E', glyphColor: '#FFFFFF' };
  }
  if (priorityScore >= 80) {
    return { background: '#B91C1C', borderColor: '#7F1D1D', glyphColor: '#FFFFFF' };
  }
  return { background: '#DC2626', borderColor: '#991B1B', glyphColor: '#FFFFFF' };
}

function MapViewportSync({
  selectedTicket,
  pickedLocation,
  center,
}: {
  selectedTicket: CivicTicket | null;
  pickedLocation?: { lat: number; lng: number } | null;
  center: { lat: number; lng: number };
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (selectedTicket && Number.isFinite(selectedTicket.lat) && Number.isFinite(selectedTicket.lng)) {
      map.panTo({ lat: selectedTicket.lat, lng: selectedTicket.lng });
    } else if (pickedLocation && Number.isFinite(pickedLocation.lat) && Number.isFinite(pickedLocation.lng)) {
      map.panTo(pickedLocation);
    } else if (Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
      map.panTo(center);
    }
  }, [map, selectedTicket, pickedLocation, center]);

  return null;
}

function TicketMarker({
  ticket,
  isSelected,
  onSelect,
}: {
  ticket: CivicTicket;
  isSelected: boolean;
  onSelect: (ticket: CivicTicket, marker: MarkerAnchor) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const colors = getPinColors(ticket.status, ticket.priorityScore);

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: ticket.lat, lng: ticket.lng }}
      title={`${ticket.trackingId} · ${ticket.category} (${ticket.status})`}
      zIndex={isSelected ? 50 : ticket.priorityScore}
      onClick={() => onSelect(ticket, marker)}
    >
      <Pin
        background={colors.background}
        borderColor={colors.borderColor}
        glyphColor={colors.glyphColor}
        scale={isSelected ? 1.25 : 1.0}
      />
    </AdvancedMarker>
  );
}

export function CivicMap({
  tickets,
  center,
  selectedTicketId,
  onSelectTicket,
  onOpenTicketDetails,
  interactivePickMode = false,
  pickedLocation = null,
  onPickLocation,
  heightClass = 'h-[520px]',
}: CivicMapProps) {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();
  const [anchorMarker, setAnchorMarker] = useState<MarkerAnchor>(null);
  const [imageFailedById, setImageFailedById] = useState<Record<string, boolean>>({});

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) || null;
  const mapsFailed =
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE ||
    !import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  const handleMarkerSelect = useCallback(
    (ticket: CivicTicket, marker: MarkerAnchor) => {
      setAnchorMarker(marker);
      onSelectTicket(ticket);
    },
    [onSelectTicket]
  );

  if (mapsFailed) {
    return (
      <div
        className={`relative w-full ${heightClass} bg-slate-100 border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between p-5`}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Interactive Coordinate Grid (Google Maps tiles unavailable)</span>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500">
            {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
          </span>
        </div>

        <div className="my-4 flex-1 border border-slate-200 bg-white rounded-lg p-4 overflow-y-auto space-y-2">
          {tickets.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              No reported civic issues plotted yet.
            </div>
          ) : (
            tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTicket(t)}
                className={`w-full text-left p-3 rounded-lg border transition-colors flex items-center justify-between gap-4 ${
                  selectedTicketId === t.id
                    ? 'border-blue-700 bg-blue-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-mono-tabular text-xs text-slate-500">
                    {t.trackingId} · {t.category} · {t.status}
                  </div>
                  <div className="text-sm font-medium text-slate-900 truncate">{t.title}</div>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-slate-700 shrink-0">
                  {t.lat.toFixed(4)}, {t.lng.toFixed(4)}
                </span>
              </button>
            ))
          )}
        </div>

        {interactivePickMode && onPickLocation && (
          <button
            type="button"
            onClick={() => onPickLocation(center)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors self-start whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Use Center Coordinates
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100 text-sm text-slate-600">
          Loading interactive municipal map...
        </div>
      )}

      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={center}
        defaultZoom={interactivePickMode ? 16 : 13}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(e) => {
          if (interactivePickMode && onPickLocation && e.detail.latLng) {
            onPickLocation({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
          } else if (!interactivePickMode) {
            onSelectTicket(null);
          }
        }}
      >
        <MapViewportSync
          selectedTicket={selectedTicket}
          pickedLocation={pickedLocation}
          center={center}
        />

        {interactivePickMode && pickedLocation && (
          <AdvancedMarker position={pickedLocation} title="Selected incident location">
            <Pin background="#1D4ED8" borderColor="#1E3A8A" glyphColor="#FFFFFF" scale={1.2} />
          </AdvancedMarker>
        )}

        {!interactivePickMode &&
          tickets.map((ticket) => (
            <TicketMarker
              key={ticket.id}
              ticket={ticket}
              isSelected={selectedTicketId === ticket.id}
              onSelect={handleMarkerSelect}
            />
          ))}

        {!interactivePickMode && selectedTicket && (
          <InfoWindow
            anchor={anchorMarker ?? undefined}
            position={anchorMarker ? undefined : { lat: selectedTicket.lat, lng: selectedTicket.lng }}
            maxWidth={300}
            onCloseClick={() => {
              setAnchorMarker(null);
              onSelectTicket(null);
            }}
          >
            <div className="p-1 text-slate-900 min-w-[230px]">
              {selectedTicket.imageUrl && !imageFailedById[selectedTicket.id] ? (
                <img
                  src={selectedTicket.imageUrl}
                  alt={selectedTicket.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImageFailedById((prev) => ({ ...prev, [selectedTicket.id]: true }))
                  }
                  className="w-full h-28 object-cover rounded-md mb-2.5 bg-slate-100"
                />
              ) : (
                <div className="w-full h-24 rounded-md mb-2.5 bg-slate-100 flex items-center justify-center text-slate-400">
                  <MapPin className="w-5 h-5" />
                </div>
              )}
              <div className="font-mono-tabular text-[11px] text-slate-500">
                {selectedTicket.trackingId} · {selectedTicket.status}
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5 leading-snug">
                {selectedTicket.title}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {selectedTicket.category} · Priority {selectedTicket.priorityScore}/100
              </div>
              <div className="text-xs text-slate-500 mt-1 truncate">
                {selectedTicket.streetAddress}
              </div>
              {onOpenTicketDetails && (
                <button
                  type="button"
                  onClick={() => onOpenTicketDetails(selectedTicket)}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
                >
                  Inspect ticket status
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {!interactivePickMode && (
        <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center gap-3 shadow-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" aria-hidden="true" />
            Reported
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" aria-hidden="true" />
            Dispatched
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-700 inline-block" aria-hidden="true" />
            In Progress
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-700 inline-block" aria-hidden="true" />
            Resolved
          </span>
        </div>
      )}
    </div>
  );
}
