import { useCallback, useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import type { LatLngLiteral } from 'leaflet'
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { api, getApiErrorMessage } from '../auth/api'
import { LoadingState } from '../components/LoadingState'
import './village-map.css'

type PaymentStatus = 'PAID' | 'UNPAID' | 'PENDING' | 'OVERDUE' | 'NO_BILL'

interface MapMarkerRecord {
  id: string
  householdId?: string
  label: string
  houseNumber: string
  latitude: number
  longitude: number
  isOwnHouse: boolean
  ownerName?: string | null
  ownerEmail?: string | null
  ownerPhone?: string | null
  paymentStatus?: PaymentStatus
}

interface HouseholdRecord {
  id: string
  houseNumber: string
  resident: {
    fullName: string
    email: string | null
    phone: string | null
  }
  mapMarker: {
    label: string
    latitude: number
    longitude: number
  } | null
}

type MapMode = 'viewer' | 'editor'

const initialCenter: LatLngLiteral = { lat: 14.3357352, lng: 120.9297616 }

const markerIcons = {
  standard: L.divIcon({
    className: 'wev-map-marker',
    html: '',
    iconSize: [34, 44],
    iconAnchor: [17, 42],
    popupAnchor: [0, -38],
  }),
  own: L.divIcon({
    className: 'wev-map-marker is-own',
    html: '',
    iconSize: [34, 44],
    iconAnchor: [17, 42],
    popupAnchor: [0, -38],
  }),
  selected: L.divIcon({
    className: 'wev-map-marker is-selected',
    html: '',
    iconSize: [34, 44],
    iconAnchor: [17, 42],
    popupAnchor: [0, -38],
  }),
  selectedOwn: L.divIcon({
    className: 'wev-map-marker is-own is-selected',
    html: '',
    iconSize: [34, 44],
    iconAnchor: [17, 42],
    popupAnchor: [0, -38],
  }),
}

function paymentStatusLabel(status: PaymentStatus | undefined) {
  if (!status || status === 'NO_BILL') return 'No bill'
  return status.charAt(0) + status.slice(1).toLowerCase()
}

function FlyToMarker({ position }: { position: LatLngLiteral | null }) {
  const map = useMap()

  useEffect(() => {
    if (position) map.flyTo(position, Math.max(map.getZoom(), 16), { duration: 0.55 })
  }, [map, position])

  return null
}

function MapClickHandler({
  enabled,
  onMapClick,
}: {
  enabled: boolean
  onMapClick: (point: LatLngLiteral) => void
}) {
  useMapEvents({
    click(event) {
      const target = event.originalEvent.target
      if (
        enabled
        && !(target instanceof HTMLElement && target.closest('.leaflet-marker-icon'))
      ) {
        onMapClick(event.latlng)
      }
    },
  })

  return null
}

function MapMarkerPin({
  marker,
  editor,
  selected,
  onSelect,
  onMove,
}: {
  marker: MapMarkerRecord
  editor: boolean
  selected: boolean
  onSelect: (marker: MapMarkerRecord) => void
  onMove: (marker: MapMarkerRecord, position: LatLngLiteral) => void
}) {
  const icon = marker.isOwnHouse
    ? selected ? markerIcons.selectedOwn : markerIcons.own
    : selected ? markerIcons.selected : markerIcons.standard
  const eventHandlers = {
    click() {
      if (editor) onSelect(marker)
    },
    dragend(event: L.LeafletEvent) {
      if (!editor) return
      const position = (event.target as L.Marker).getLatLng()
      onMove(marker, { lat: position.lat, lng: position.lng })
    },
  }

  return (
    <Marker
      draggable={editor}
      eventHandlers={eventHandlers}
      icon={icon}
      position={{ lat: marker.latitude, lng: marker.longitude }}
      title={marker.houseNumber}
    >
      <Tooltip className="wev-map-tooltip">{editor ? marker.label : marker.houseNumber}</Tooltip>
      <Popup>
        <div className="map-popup">
          <strong>{editor ? marker.label : marker.houseNumber}</strong>
          {editor && marker.label !== marker.houseNumber && <span>House {marker.houseNumber}</span>}
          {marker.isOwnHouse && <span className="map-own-label">Your household</span>}
          {editor && marker.ownerName && <span>Resident: {marker.ownerName}</span>}
          {editor && marker.ownerEmail && <span>Email: {marker.ownerEmail}</span>}
          {editor && marker.ownerPhone && <span>Contact: {marker.ownerPhone}</span>}
          {editor && (
            <span className={`map-status-chip status-${marker.paymentStatus?.toLowerCase() ?? 'no-bill'}`}>
              {paymentStatusLabel(marker.paymentStatus)}
            </span>
          )}
          {editor && <small>Drag the marker to update its location.</small>}
        </div>
      </Popup>
    </Marker>
  )
}

export function VillageMap({ mode = 'viewer' }: { mode?: MapMode }) {
  const editor = mode === 'editor'
  const [markers, setMarkers] = useState<MapMarkerRecord[]>([])
  const [households, setHouseholds] = useState<HouseholdRecord[]>([])
  const [search, setSearch] = useState('')
  const [satellite, setSatellite] = useState(false)
  const [selectedHouseholdId, setSelectedHouseholdId] = useState('')
  const [selectedMarkerId, setSelectedMarkerId] = useState('')
  const [draftLabel, setDraftLabel] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const selectedHousehold = households.find((household) => household.id === selectedHouseholdId) ?? null

  const loadData = useCallback(async (signal?: AbortSignal) => {
    const markerRequest = api.get<{ markers: MapMarkerRecord[] }>('/map/markers', { signal })
    if (editor) {
      const [markerResponse, householdResponse] = await Promise.all([
        markerRequest,
        api.get<{ households: HouseholdRecord[] }>('/map/households', { signal }),
      ])
      return {
        markers: markerResponse.data.markers,
        households: householdResponse.data.households,
      }
    }
    const markerResponse = await markerRequest
    return { markers: markerResponse.data.markers, households: [] }
  }, [editor])

  useEffect(() => {
    const controller = new AbortController()
    void loadData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setMarkers(data.markers)
        setHouseholds(data.households)
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [loadData])

  const filteredMarkers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return markers
    return markers.filter((marker) => (
      marker.houseNumber.toLocaleLowerCase().includes(query)
      || marker.label.toLocaleLowerCase().includes(query)
    ))
  }, [markers, search])

  const focusedMarker = filteredMarkers.length === 1
    ? filteredMarkers[0]
    : markers.find((marker) => marker.id === selectedMarkerId) ?? null
  const focusPosition = useMemo(
    () => focusedMarker
      ? { lat: focusedMarker.latitude, lng: focusedMarker.longitude }
      : null,
    [focusedMarker],
  )

  const selectMarker = useCallback((marker: MapMarkerRecord) => {
    setSelectedMarkerId(marker.id)
    if (marker.householdId) {
      setSelectedHouseholdId(marker.householdId)
      const household = households.find((entry) => entry.id === marker.householdId)
      setDraftLabel(household?.mapMarker?.label ?? marker.label)
    }
  }, [households])

  const saveMarker = useCallback(async (
    householdId: string,
    label: string,
    latitude: number,
    longitude: number,
  ) => {
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const response = await api.put<{ marker: {
        id: string
        householdId: string
        label: string
        latitude: number
        longitude: number
      } }>(`/map/markers/${encodeURIComponent(householdId)}`, {
        label,
        latitude,
        longitude,
      })
      const savedMarker = response.data.marker
      setMarkers((current) => {
        const next = current.filter((marker) => marker.householdId !== householdId)
        return [...next, {
          ...savedMarker,
          houseNumber: households.find((household) => household.id === householdId)?.houseNumber ?? label,
          isOwnHouse: false,
        }]
      })
      setHouseholds((current) => current.map((household) => (
        household.id === householdId
          ? {
            ...household,
            mapMarker: { label: savedMarker.label, latitude, longitude },
          }
          : household
      )))
      setSelectedHouseholdId(householdId)
      setSelectedMarkerId(savedMarker.id)
      const data = await loadData()
      setMarkers(data.markers)
      setHouseholds(data.households)
      setMessage('Map marker saved.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }, [households, loadData, saving])

  const handleMapClick = useCallback((point: LatLngLiteral) => {
    if (!editor || !selectedHousehold || selectedHousehold.mapMarker || saving) return
    const label = draftLabel.trim() || selectedHousehold.houseNumber
    void saveMarker(selectedHousehold.id, label, point.lat, point.lng)
  }, [draftLabel, editor, saveMarker, saving, selectedHousehold])

  const handleMarkerMove = useCallback((marker: MapMarkerRecord, point: LatLngLiteral) => {
    if (!marker.householdId) return
    const household = households.find((entry) => entry.id === marker.householdId)
    const label = marker.householdId === selectedHouseholdId
      ? draftLabel.trim()
      : marker.label
    void saveMarker(marker.householdId, label || household?.houseNumber || marker.houseNumber, point.lat, point.lng)
  }, [draftLabel, households, saveMarker, selectedHouseholdId])

  async function saveLabel() {
    if (!selectedHousehold || !selectedHousehold.mapMarker) return
    await saveMarker(
      selectedHousehold.id,
      draftLabel.trim(),
      selectedHousehold.mapMarker.latitude,
      selectedHousehold.mapMarker.longitude,
    )
  }

  async function deleteMarker() {
    if (!selectedHousehold?.mapMarker || saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await api.delete(`/map/markers/${encodeURIComponent(selectedHousehold.id)}`)
      setMarkers((current) => current.filter((marker) => marker.householdId !== selectedHousehold.id))
      setHouseholds((current) => current.map((household) => (
        household.id === selectedHousehold.id
          ? { ...household, mapMarker: null }
          : household
      )))
      setSelectedMarkerId('')
      setDraftLabel(selectedHousehold.houseNumber)
      setMessage('Map marker deleted.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className={`village-map-panel${editor ? ' is-editor' : ''}`} aria-label={editor ? 'Village map editor' : 'Village map'}>
      {editor && (
        <div className="map-editor-controls">
          <div className="map-editor-intro">
            <strong>Place and maintain house markers</strong>
            <p>Choose an unplaced household, then click the map. Drag a saved marker to move it.</p>
          </div>
          <div className="map-editor-fields">
            <div className="map-field">
              <label htmlFor="map-household">Household</label>
              <select
                id="map-household"
                onChange={(event) => {
                  const household = households.find((entry) => entry.id === event.target.value)
                  const marker = markers.find((entry) => entry.householdId === event.target.value)
                  setSelectedHouseholdId(event.target.value)
                  setSelectedMarkerId(marker?.id ?? '')
                  setDraftLabel(household?.mapMarker?.label ?? household?.resident.fullName ?? '')
                  setMessage('')
                }}
                value={selectedHouseholdId}
              >
                <option value="">Select a household</option>
                {households.map((household) => (
                  <option key={household.id} value={household.id}>
                    {household.resident.fullName} · {household.houseNumber}
                    {household.mapMarker ? ' - placed' : ' - needs a marker'}
                  </option>
                ))}
              </select>
            </div>
            {selectedHousehold && (
              <div className="map-selected-resident">
                <strong>{selectedHousehold.resident.fullName}</strong>
                {selectedHousehold.resident.email && <span>{selectedHousehold.resident.email}</span>}
                {selectedHousehold.resident.phone && <span>{selectedHousehold.resident.phone}</span>}
              </div>
            )}
            <div className="map-field">
              <label htmlFor="map-label">Marker label (resident name, email, or contact)</label>
              <input
                id="map-label"
                maxLength={80}
                onChange={(event) => setDraftLabel(event.target.value)}
                value={draftLabel}
              />
            </div>
            <div className="map-editor-actions">
              <button
                className="button button-primary"
                disabled={!selectedHousehold?.mapMarker || !draftLabel.trim() || saving}
                onClick={() => void saveLabel()}
                type="button"
              >
                {saving ? 'Saving…' : 'Save label'}
              </button>
              <button
                className="button button-outline"
                disabled={!selectedHousehold?.mapMarker || saving}
                onClick={() => void deleteMarker()}
                type="button"
              >
                Delete marker
              </button>
            </div>
          </div>
          <p className="map-editor-hint" role="status">
            {saving
              ? 'Saving map changes…'
              : selectedHousehold?.mapMarker
                ? `Selected: ${selectedHousehold.houseNumber}. Drag its pin to move it.`
                : selectedHousehold
                  ? `Click the map to place ${selectedHousehold.houseNumber}.`
                  : 'Select a household to add or edit its marker.'}
          </p>
        </div>
      )}

      <div className="map-search-row">
        <label className="map-search-field" htmlFor={editor ? 'editor-map-search' : 'map-search'}>
          <span>Search by house number</span>
          <input
            autoComplete="off"
            id={editor ? 'editor-map-search' : 'map-search'}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="For example, House No. 1"
            type="search"
            value={search}
          />
        </label>
        <div className="map-layer-toggle" aria-label="Map style">
          <button
            aria-pressed={!satellite}
            className={!satellite ? 'is-active' : ''}
            onClick={() => setSatellite(false)}
            type="button"
          >
            Street
          </button>
          <button
            aria-pressed={satellite}
            className={satellite ? 'is-active' : ''}
            onClick={() => setSatellite(true)}
            type="button"
          >
            Satellite
          </button>
        </div>
      </div>

      {error && <p className="map-alert" role="alert">{error}</p>}
      {message && <p className="map-success" role="status">{message}</p>}
      {loading && (
        <LoadingState className="map-loading" label="Loading village map" />
      )}
      {!loading && !error && markers.length === 0 && (
        <div className="map-empty" role="status">
          <strong>No map markers yet.</strong>
          <span>{editor ? 'Choose a household and click the map to add its first marker.' : 'The village map will be available once house locations are added.'}</span>
        </div>
      )}

      <div className="village-map-canvas" aria-label="Interactive map of village houses">
        <MapContainer
          center={initialCenter}
          scrollWheelZoom
          zoom={16}
        >
          <TileLayer
            attribution={satellite
              ? '&copy; Esri, Maxar, Earthstar Geographics'
              : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}
            key={satellite ? 'satellite' : 'street'}
            url={satellite
              ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
              : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'}
          />
          <FlyToMarker position={focusPosition} />
          <MapClickHandler
            enabled={editor && Boolean(selectedHousehold) && !selectedHousehold?.mapMarker && !saving}
            onMapClick={handleMapClick}
          />
          {filteredMarkers.map((marker) => (
            <MapMarkerPin
              editor={editor}
              key={marker.id}
              marker={marker}
              onMove={handleMarkerMove}
              onSelect={selectMarker}
              selected={marker.id === selectedMarkerId}
            />
          ))}
        </MapContainer>
      </div>

      <div className="map-results-bar" aria-live="polite">
        <span>{filteredMarkers.length} {filteredMarkers.length === 1 ? 'house' : 'houses'} shown</span>
        <span>{satellite ? 'Satellite imagery' : 'OpenStreetMap'}</span>
      </div>
      {search.trim() && filteredMarkers.length > 0 && (
        <ul className="map-search-results" aria-label="Matching houses">
          {filteredMarkers.slice(0, 12).map((marker) => (
            <li key={marker.id}>
              <button
                aria-current={marker.id === selectedMarkerId ? 'true' : undefined}
                onClick={() => selectMarker(marker)}
                type="button"
              >
                <span>{marker.houseNumber}</span>
                {marker.isOwnHouse && <small>Your home</small>}
              </button>
            </li>
          ))}
          {filteredMarkers.length > 12 && <li className="map-results-more">Showing first 12 matches.</li>}
        </ul>
      )}
      {!loading && !error && markers.length > 0 && filteredMarkers.length === 0 && (
        <div className="map-empty map-empty-search" role="status">
          <strong>No matching house found.</strong>
          <span>Try another house number, such as House No. 1.</span>
        </div>
      )}
    </section>
  )
}
