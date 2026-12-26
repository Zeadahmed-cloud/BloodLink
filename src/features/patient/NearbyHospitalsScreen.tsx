import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandHeader } from '@/components/AppChrome';
import { Badge } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { useAppData } from '@/context/AppDataContext';
import { colors, fontFamily, radius, spacing } from '@/constants/theme';
import { findNearbyHospitals, type NearbyHospital } from '@/services/nearbyHospitals';

type Coordinate = { latitude: number; longitude: number };
type MapFacility = {
  key: string;
  kind: 'partner' | 'external';
  name: string;
  searchNames?: string[];
  address: string;
  phone: string | null;
  coordinate?: Coordinate;
  hospitalId?: string;
  distanceMeters?: number;
};
type LocationState = 'loading' | 'ready' | 'permission' | 'error';

const LEAFLET_MAP_HTML = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=3,user-scalable=yes" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>html,body,#map{height:100%;width:100%;padding:0;margin:0;background:#eaf0f2}.leaflet-container{font-family:Arial,sans-serif}.leaflet-control-attribution{font-size:10px!important}.bl-pin{width:20px;height:20px;border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px #2238}.bl-pin.partner{background:#087f79}.bl-pin.external{background:#3478c5}.bl-pin.selected{width:25px;height:25px;box-shadow:0 0 0 5px #fff8,0 2px 8px #2238}.bl-user{width:16px;height:16px;background:#2879ed;border:3px solid #fff;border-radius:50%;box-shadow:0 1px 7px #3458}</style></head>
<body><div id="map"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" onerror="window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'loadError'}))"></script>
<script>
const map=L.map('map',{zoomControl:true,attributionControl:true}).setView(INITIAL_LOCATION,12);
const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
map.attributionControl.setPosition('topleft');
let markerLayer=L.layerGroup().addTo(map);let radiusCircle=null;let firstUpdate=true;
let loadedTiles=0;tiles.on('tileload',function(){loadedTiles++});tiles.on('tileerror',function(){if(loadedTiles===0)setTimeout(function(){if(loadedTiles===0&&window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'loadError'}))},8000)});
function markerIcon(kind,selected){return L.divIcon({className:'',html:'<div class="bl-pin '+(kind==='partner'?'partner':'external')+(selected?' selected':'')+'"></div>',iconSize:[26,30],iconAnchor:[13,29]})}
window.bloodLinkMapUpdate=function(data){
 if(!data||!Number.isFinite(data.latitude)||!Number.isFinite(data.longitude))return;
 markerLayer.clearLayers();
 const user=L.divIcon({className:'',html:'<div class="bl-user"></div>',iconSize:[20,20],iconAnchor:[10,10]});
 L.marker([data.latitude,data.longitude],{icon:user,interactive:false,zIndexOffset:1000}).addTo(markerLayer);
 (Array.isArray(data.facilities)?data.facilities:[]).forEach(function(item){if(!Number.isFinite(item.latitude)||!Number.isFinite(item.longitude))return;const marker=L.marker([item.latitude,item.longitude],{icon:markerIcon(item.kind,item.key===data.selectedKey)}).addTo(markerLayer);marker.on('click',function(){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'select',key:item.key}));});});
 if(radiusCircle)map.removeLayer(radiusCircle);
 radiusCircle=L.circle([data.latitude,data.longitude],{radius:data.radiusMeters,color:'#087f79',weight:1,opacity:.7,fillColor:'#16a99b',fillOpacity:.08,interactive:false}).addTo(map);
 if(firstUpdate||data.recenter){map.setView([data.latitude,data.longitude],data.radiusMeters>5000?11:12);firstUpdate=false;}
};
</script></body></html>`;

function buildLeafletHtml(location: Coordinate | null) {
  if (!location) return LEAFLET_MAP_HTML;
  return LEAFLET_MAP_HTML.replace('INITIAL_LOCATION', JSON.stringify([location.latitude, location.longitude]));
}

function normalizeSearchText(value: string) {
  return value.normalize('NFKC').replace(/[ـ\u064B-\u065F\u0670\u06D6-\u06ED]/gu, '')
    .toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function makeFacilities(hospitals: NearbyHospital[]): MapFacility[] {
  return hospitals.map(hospital => ({
    key: `osm:${hospital.externalId}`,
    kind: 'external',
    name: hospital.name || hospital.nameEnglish || hospital.nameArabic || 'Unnamed OSM hospital',
    searchNames: [hospital.name, hospital.nameEnglish, hospital.nameArabic].filter((name): name is string => Boolean(name)),
    address: hospital.address,
    phone: hospital.phone,
    coordinate: { latitude: hospital.latitude, longitude: hospital.longitude },
    distanceMeters: hospital.distanceMeters,
  }));
}

export function NearbyHospitalsScreen() {
  const router = useRouter();
  const { hospitals, refresh } = useAppData();
  const [location, setLocation] = useState<Coordinate | null>(null);
  const [nearbyHospitals, setNearbyHospitals] = useState<NearbyHospital[]>([]);
  const [datasetSnapshotAt, setDatasetSnapshotAt] = useState<string | null>(null);
  const [locationState, setLocationState] = useState<LocationState>('loading');
  const [searchLoading, setSearchLoading] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [locationError, setLocationError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [query, setQuery] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(5000);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const lastSearch = useRef({ at: 0, radiusMeters: 0 });
  const mapRef = useRef<WebView<{}>>(null);
  const mapReady = useRef(false);
  const mapHtml = useMemo(() => buildLeafletHtml(location), [location]);
  const mapSource = useMemo(() => ({ html: mapHtml }), [mapHtml]);
  const facilities = useMemo(() => makeFacilities(nearbyHospitals), [nearbyHospitals]);
  const normalizedQuery = normalizeSearchText(query);
  const visibleFacilities = useMemo(() => facilities.filter(item => !normalizedQuery
    || normalizeSearchText(`${item.name} ${item.searchNames?.join(' ') ?? ''} ${item.address}`).includes(normalizedQuery)), [facilities, normalizedQuery]);
  const visiblePartners = useMemo(() => hospitals.filter(item => !normalizedQuery
    || normalizeSearchText(`${item.name} ${item.address}`).includes(normalizedQuery)), [hospitals, normalizedQuery]);
  const selected = visibleFacilities.find(item => item.key === selectedKey) ?? visibleFacilities[0] ?? null;

  const sendMapUpdate = useCallback((recenter = false) => {
    if (!location || !mapReady.current) return;
    const payload = {
      latitude: location.latitude, longitude: location.longitude, radiusMeters, selectedKey, recenter,
      facilities: visibleFacilities.flatMap(item => item.coordinate ? [{ key: item.key, kind: item.kind, latitude: item.coordinate.latitude, longitude: item.coordinate.longitude }] : []),
    };
    mapRef.current?.injectJavaScript(`window.bloodLinkMapUpdate(${JSON.stringify(payload)});true;`);
  }, [location, radiusMeters, selectedKey, visibleFacilities]);

  const loadNearby = useCallback(async (explicitRetry = false) => {
    setLocationError('');
    setSearchError('');
    setNearbyHospitals([]);
    setDatasetSnapshotAt(null);
    setLocationState('loading');
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationState('permission');
        setLocationError(permission.canAskAgain
          ? 'Location permission is needed to find nearby hospitals.'
          : 'Location permission is disabled for BloodLink. Enable it in Android settings, then retry.');
        return;
      }
      if (!await Location.hasServicesEnabledAsync()) {
        setLocationState('error');
        setLocationError('Location services are turned off. Enable device location and retry.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const current = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setLocation(current);
      setLocationState('ready');
      const now = Date.now();
      if (!explicitRetry && lastSearch.current.radiusMeters === radiusMeters && now - lastSearch.current.at < 15_000) return;
      lastSearch.current = { at: now, radiusMeters };
      setSearchLoading(true);
      try {
        const result = await findNearbyHospitals({ ...current, radiusMeters });
        setNearbyHospitals(result.hospitals);
        setDatasetSnapshotAt(result.snapshotAt);
      } catch (reason) {
        setSearchError(reason instanceof Error ? reason.message : 'Nearby hospital data could not be loaded.');
      } finally {
        setSearchLoading(false);
      }
    } catch (reason) {
      setLocationState('error');
      setLocationError(reason instanceof Error ? reason.message : 'Could not read your current location. Check permissions and retry.');
    }
  }, [radiusMeters]);

  useEffect(() => { void loadNearby(); }, [loadNearby]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  useEffect(() => {
    if (!selectedKey || !visibleFacilities.some(item => item.key === selectedKey)) setSelectedKey(visibleFacilities[0]?.key ?? null);
  }, [selectedKey, visibleFacilities]);
  useEffect(() => { sendMapUpdate(); }, [sendMapUpdate]);

  function handleMapMessage(event: WebViewMessageEvent) {
    try {
      const message = JSON.parse(event.nativeEvent.data) as { type?: unknown; key?: unknown };
      if (message.type === 'loadError') setMapError(true);
      if (message.type === 'select' && typeof message.key === 'string' && visibleFacilities.some(item => item.key === message.key)) setSelectedKey(message.key);
    } catch { /* Ignore malformed messages from the embedded map. */ }
  }

  async function openDirections(item: MapFacility) {
    const destination = item.coordinate
      ? `${item.coordinate.latitude},${item.coordinate.longitude}`
      : item.address;
    if (!destination.trim()) {
      Alert.alert('Directions unavailable', 'This facility has no mapped location or address.');
      return;
    }
    const route = location && item.coordinate
      ? `&route=${location.latitude},${location.longitude};${item.coordinate.latitude},${item.coordinate.longitude}`
      : `&to=${encodeURIComponent(destination)}`;
    const url = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car${route}`;
    try { await Linking.openURL(url); }
    catch { Alert.alert('Could not open directions', 'Check that a browser is available on this device.'); }
  }

  async function callFacility(phone: string | null) {
    const number = phone?.trim();
    if (!number || !/[0-9]/.test(number)) return;
    try { await Linking.openURL(`tel:${number}`); }
    catch { Alert.alert('Could not open phone', 'Calling is not available on this device.'); }
  }

  function startRequest(item: MapFacility) {
    if (item.kind !== 'partner' || !item.hospitalId || !hospitals.some(hospital => hospital.id === item.hospitalId)) return;
    router.push({ pathname: '/(patient)/create-request', params: { hospitalId: item.hospitalId } });
  }

  return <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
    <BrandHeader location="Nearby hospitals" />
    <View style={styles.searchBar}>
      <Icon name="search" size={17} color={colors.muted} />
      <TextInput accessibilityLabel="Search nearby hospitals" value={query} onChangeText={setQuery}
        placeholder="Search hospitals or addresses" placeholderTextColor={colors.muted} style={styles.searchInput} returnKeyType="search" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')}><Icon name="close-circle" color={colors.muted} /></Pressable> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh nearby hospitals" disabled={locationState === 'loading' || searchLoading}
        onPress={() => { void loadNearby(true); }} style={styles.refreshButton}>
        {locationState === 'loading' || searchLoading ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="refresh" size={18} />}
      </Pressable>
    </View>
    <View style={styles.radiusRow}>
      <Text style={styles.radiusLabel}>Search radius</Text>
      {[5000, 10000].map(value => <Pressable key={value} disabled={locationState === 'loading' || searchLoading} accessibilityRole="button" accessibilityState={{ selected: radiusMeters === value, disabled: locationState === 'loading' || searchLoading }}
        onPress={() => setRadiusMeters(value)} style={[styles.radiusChip, radiusMeters === value && styles.radiusChipActive]}>
        <Text style={[styles.radiusText, radiusMeters === value && styles.radiusTextActive]}>{value / 1000} km</Text>
      </Pressable>)}
      <View style={styles.categoryLegend}><View style={[styles.legendDot, { backgroundColor: colors.blue }]} /><Text style={styles.legendText}>OSM hospitals</Text></View>
    </View>
    <View style={styles.mapArea}>
      {location && locationState === 'ready' && !mapError ? <WebView<{}> key={mapAttempt} ref={mapRef} source={mapSource} originWhitelist={['*']}
        javaScriptEnabled domStorageEnabled setSupportMultipleWindows={false} cacheEnabled userAgent="BloodLink/1.0 (OpenStreetMap mobile app)"
        accessibilityLabel="Interactive OpenStreetMap showing nearby hospitals" style={StyleSheet.absoluteFill}
        onLoadStart={() => { mapReady.current = false; setMapLoaded(false); }}
        onLoadEnd={() => { mapReady.current = true; setMapLoaded(true); sendMapUpdate(true); }}
        onError={() => { setMapError(true); setMapLoaded(false); }} onHttpError={event => { if (event.nativeEvent.statusCode >= 400) setMapError(true); }}
        onMessage={handleMapMessage} onShouldStartLoadWithRequest={request => {
          if (request.url === 'about:blank' || request.url.startsWith('data:')) return true;
          try { const host = new URL(request.url).hostname; return ['unpkg.com', 'tile.openstreetmap.org', 'www.openstreetmap.org', 'openstreetmap.org'].includes(host); }
          catch { return false; }
        }} /> : <View style={styles.locationState}>
        {locationState === 'loading' || (location && !mapError) ? <ActivityIndicator size="large" color={colors.primary} /> : <View style={styles.locationIcon}><Icon name="location-outline" size={25} /></View>}
        <Text style={styles.stateTitle}>{mapError ? 'Map could not load' : locationState === 'loading' ? 'Finding your location' : locationState === 'permission' ? 'Location permission needed' : 'Location unavailable'}</Text>
        <Text accessibilityRole="alert" style={styles.stateMessage}>{mapError ? 'Check your connection and reload the map.' : locationError || 'BloodLink uses your foreground location only to search nearby hospitals.'}</Text>
        {!location || locationState !== 'loading' ? <Button label={mapError ? 'Reload map' : 'Try again'} variant="secondary" onPress={() => {
          if (mapError && location) { setMapError(false); setMapAttempt(value => value + 1); }
          void loadNearby(true);
        }} /> : null}
        {locationState === 'permission' && !locationError.includes('Enable it in Android settings') ? <Pressable accessibilityRole="button" onPress={() => { void Linking.openSettings(); }}><Text style={styles.settingsLink}>Open app settings</Text></Pressable> : null}
      </View>}
      {location ? <Pressable accessibilityRole="button" accessibilityLabel="Open medical report assistant" onPress={() => router.push('/(patient)/assistant')} style={styles.assistantButton}><Icon name="sparkles" size={21} color="#FFFFFF" /></Pressable> : null}
      {location && mapLoaded && !mapError ? <Pressable accessibilityRole="button" accessibilityLabel="Center map on current location" onPress={() => sendMapUpdate(true)} style={styles.centerButton}><Icon name="locate" size={20} color="#FFFFFF" /></Pressable> : null}
      {!mapLoaded && location && !mapError ? <View pointerEvents="none" style={styles.mapLoading}><ActivityIndicator size="small" color={colors.primary} /></View> : null}
      <View style={styles.resultsPanel}>
        <View style={styles.panelHandle} />
        <ScrollView style={styles.resultsScroll} contentContainerStyle={styles.resultsContent} showsVerticalScrollIndicator={false} nestedScrollEnabled>
        <View style={styles.resultsHeader}><View style={{ flex: 1 }}><Text style={styles.panelTitle}>Nearby facilities</Text><Text style={styles.panelSubtitle}>{visibleFacilities.length} OSM map results · Listings do not verify blood availability or hospital services</Text>
          {datasetSnapshotAt ? <Text style={styles.panelSubtitle}>OSM snapshot: {new Date(datasetSnapshotAt).toLocaleDateString()}</Text> : null}</View>
          <Badge tone="gray">{searchLoading ? 'Searching' : location ? 'Updated' : 'Partners'}</Badge>
        </View>
        {searchError ? <Text accessibilityRole="alert" style={styles.inlineError}>{searchError}</Text> : null}
        {visibleFacilities.length === 0 ? <Text style={styles.emptyText}>{locationState === 'loading' ? 'Loading BloodLink partners…' : 'No nearby results. Try another search or increase the radius.'}</Text> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.facilityRail}>
          {visibleFacilities.map(item => {
            const isSelected = item.key === selected?.key;
            const distance = typeof item.distanceMeters === 'number' ? `${(item.distanceMeters / 1000).toFixed(1)} km` : null;
            return <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => setSelectedKey(item.key)} style={[styles.facilityPill, isSelected && styles.facilityPillSelected]}>
              <Text numberOfLines={1} style={[styles.facilityName, isSelected && styles.facilityNameSelected]}>{item.name}</Text>
              <Text style={[styles.facilityMeta, isSelected && styles.facilityMetaSelected]}>{item.kind === 'partner' ? 'BloodLink Partner' : 'Not registered'}{distance ? ` · ${distance}` : ' · location unknown'}</Text>
            </Pressable>;
          })}
        </ScrollView>}
        {selected ? <View style={styles.selectedCard}>
          <View style={styles.selectedHeading}><View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.selectedName}>{selected.name}</Text><Text numberOfLines={2} style={styles.selectedAddress}>{selected.address || 'Address not available'}</Text></View>
            <Badge tone={selected.kind === 'partner' ? 'teal' : 'blue'}>{selected.kind === 'partner' ? 'BloodLink Partner' : 'Not registered'}</Badge></View>
          {selected.kind === 'external' ? <Text style={styles.disclaimer}>OpenStreetMap lists this as a hospital; BloodLink has not verified blood services.</Text> : null}
          <View style={styles.actionRow}>
            {selected.kind === 'partner' ? <View style={styles.actionCell}><Button label="Create blood request" onPress={() => startRequest(selected)} icon={<Icon name="water" size={16} color="#FFFFFF" />} /></View> : null}
            <View style={styles.secondaryActions}><Pressable accessibilityRole="button" onPress={() => { void openDirections(selected); }} style={styles.actionButton}><Icon name="navigate" size={17} /><Text style={styles.actionText}>Directions</Text></Pressable>
              {selected.phone ? <Pressable accessibilityRole="button" onPress={() => { void callFacility(selected.phone); }} style={styles.actionButton}><Icon name="call" size={17} /><Text style={styles.actionText}>Call</Text></Pressable> : null}</View>
          </View>
        </View> : null}
        {visiblePartners.length ? <View style={styles.unmappedSection}>
          <Text style={styles.unmappedTitle}>Verified BloodLink partners</Text>
          <Text style={styles.panelSubtitle}>Shown separately from OpenStreetMap listings. Only these active approved partners can receive BloodLink requests.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.facilityRail}>
            {visiblePartners.map(partner => <View key={partner.id} style={styles.unmappedCard}>
              <Text numberOfLines={1} style={styles.facilityName}>{partner.name}</Text>
              <Text numberOfLines={1} style={styles.facilityMeta}>{partner.address} · distance unknown</Text>
              <Pressable accessibilityRole="button" onPress={() => startRequest({ key: `partner:${partner.id}`, kind: 'partner', hospitalId: partner.id, name: partner.name, address: partner.address, phone: partner.phone || null })}>
                <Text style={styles.unmappedAction}>Create blood request</Text>
              </Pressable>
            </View>)}
          </ScrollView>
        </View> : null}
        <Pressable accessibilityRole="link" accessibilityLabel="OpenStreetMap attribution and license" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright'); }}>
          <Text accessibilityLabel="OpenStreetMap attribution">© OpenStreetMap contributors · ODbL</Text>
        </Pressable>
        </ScrollView>
      </View>
    </View>
  </SafeAreaView>;
}





const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  searchBar: { minHeight: 48, marginHorizontal: spacing.md, marginTop: 7, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minHeight: 44, padding: 0, color: colors.text, fontFamily: fontFamily.regular, fontSize: 13 },
  refreshButton: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.softTeal, alignItems: 'center', justifyContent: 'center' },
  radiusRow: { minHeight: 42, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: 7 },
  radiusLabel: { color: colors.muted, fontFamily: fontFamily.medium, fontSize: 10, marginRight: 2 },
  radiusChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  radiusChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  radiusText: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 10 },
  radiusTextActive: { color: '#FFFFFF' },
  categoryLegend: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 4, marginLeft: 3 },
  legendText: { color: colors.muted, fontFamily: fontFamily.medium, fontSize: 9 },
  mapArea: { flex: 1, minHeight: 300, backgroundColor: '#EAF0F2', overflow: 'hidden' },
  locationState: { flex: 1, paddingHorizontal: 30, paddingBottom: 210, alignItems: 'center', justifyContent: 'center', gap: 11 },
  locationIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: colors.softTeal, alignItems: 'center', justifyContent: 'center' },
  stateTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 17, textAlign: 'center' },
  stateMessage: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 18, textAlign: 'center', maxWidth: 330 },
  settingsLink: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 12, padding: 6 },
  assistantButton: { position: 'absolute', top: 12, right: 14, zIndex: 2, width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: '#D9F6F1', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, elevation: 5 },
  centerButton: { position: 'absolute', top: 64, right: 14, zIndex: 2, width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: '#D9F6F1', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, elevation: 5 },
  mapLoading: { position: 'absolute', top: 12, left: 12, zIndex: 3, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  resultsPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '58%', paddingHorizontal: spacing.md, paddingTop: 8, paddingBottom: 9, backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, elevation: 8 },
  resultsScroll: { flex: 1 },
  resultsContent: { gap: 8, paddingBottom: 3 },
  panelHandle: { width: 35, height: 4, borderRadius: 3, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 1 },
  resultsHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  panelTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 14 },
  panelSubtitle: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 9, marginTop: 2 },
  inlineError: { color: colors.emergency, fontFamily: fontFamily.medium, fontSize: 10 },
  emptyText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, paddingVertical: 8 },
  facilityRail: { gap: 7, paddingVertical: 2 },
  facilityPill: { width: 160, minHeight: 49, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: colors.softBlue, borderWidth: 1, borderColor: colors.border },
  facilityPillSelected: { backgroundColor: colors.softTeal, borderColor: colors.primary },
  facilityName: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 10 },
  facilityNameSelected: { color: colors.primary },
  facilityMeta: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 9, marginTop: 2 },
  facilityMetaSelected: { color: colors.deepTeal },
  unmappedSection: { gap: 4 },
  unmappedTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 10 },
  unmappedCard: { width: 175, minHeight: 70, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 7, gap: 3, borderRadius: 11, backgroundColor: colors.softTeal, borderWidth: 1, borderColor: '#B9E8E1' },
  unmappedAction: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 9, paddingVertical: 2 },
  selectedCard: { gap: 6, padding: 9, borderRadius: 13, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  selectedHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  selectedName: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 12 },
  selectedAddress: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 10, lineHeight: 14, marginTop: 2 },
  disclaimer: { color: colors.amber, fontFamily: fontFamily.medium, fontSize: 9, lineHeight: 13 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  actionCell: { flex: 1 },
  secondaryActions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionButton: { minHeight: 39, paddingHorizontal: 9, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  actionText: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 10 },
});
