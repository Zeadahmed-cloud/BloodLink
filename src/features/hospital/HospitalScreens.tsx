import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { BrandHeader, ScreenTitleBar } from '@/components/AppChrome';
import { Badge, BloodTypeMark, ChoiceChips, EmptyState, Field, HospitalCard, InventoryCard, MapPreview, Metric, Panel, RequestCard, Row, SectionTitle, ToggleRow } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { ProfileAvatar, ProfilePictureEditor } from '@/components/ProfilePicture';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { useAppData } from '@/context/AppDataContext';
import { useAuth } from '@/context/AuthContext';
import { useStoredPreferences } from '@/hooks/useStoredPreferences';
import { getHospitalVerification, listInventoryTransactions, listRequestHistory, type InventoryTransactionRow } from '@/services/bloodlinkApi';
import { colors, fontFamily, spacing } from '@/constants/theme';

const hospitalPreferenceDefaults = { criticalStockAlerts: true, quietHours: false };

export function HospitalDashboardScreen() {
  const router = useRouter();
  const { requests, inventory, hospitalProfile, loading, error, refresh } = useAppData();
  const active = requests.filter(item => ['Under review', 'Accepted'].includes(item.status));
  const pending = requests.filter(item => item.status === 'Under review').length;
  const fulfilled = requests.filter(item => item.status === 'Fulfilled').length;
  const critical = inventory.filter(item => item.status === 'Critical' || item.status === 'Low').length;
  return <Screen><BrandHeader role="hospital" /><View style={styles.dashWelcome}><View style={{ flex: 1 }}><Text style={styles.overline}>Hospital portal</Text><Text style={styles.pageTitle}>Dashboard</Text><Text style={styles.smallText}>{hospitalProfile.name}</Text></View><Badge tone="teal" dot>Approved facility</Badge></View>
    <Panel style={styles.triageCard}><View style={styles.rowBetween}><View style={styles.rowTitleWithIcon}><Icon name="pulse" color={colors.primary} /><Text style={styles.cardTitle}>Incoming queue</Text></View><Badge tone="teal">Routed</Badge></View><Text style={styles.bodyText}>Review requests routed to this facility. These actions do not make clinical compatibility decisions or arrange physical dispatch.</Text><Button label="Open incoming requests" onPress={() => router.push('/(hospital)/(tabs)/incoming')} /></Panel>
    {error ? <Panel><Text accessibilityRole="alert" style={styles.smallText}>{error}</Text><Button label="Refresh dashboard" variant="secondary" disabled={loading} onPress={() => { void refresh(); }} /></Panel> : null}
    <View style={styles.metrics}><Metric value={pending} label="Pending review" tone="red" /><Metric value={fulfilled} label="Fulfilled requests" tone="blue" /><Metric value={critical} label="Low stock groups" tone="red" /></View>
    <Panel><View style={styles.rowBetween}><SectionTitle title="Active blood requests" /><Pressable onPress={() => router.push('/(hospital)/(tabs)/incoming')} style={styles.linkAction}><Text style={styles.link}>View all</Text><Icon name="arrow-forward" size={13} color={colors.primary} /></Pressable></View>{active.length ? active.slice(0, 2).map(item => <View key={item.id} style={styles.requestPreview}><View style={styles.rowBetween}><Badge tone={item.urgency === 'Emergency' ? 'red' : item.urgency === 'Urgent' ? 'blue' : 'gray'} dot>{item.urgency}</Badge><Text style={styles.tinyStrong}>{item.elapsed}</Text></View><View style={styles.cardTop}><BloodTypeMark group={item.bloodGroup} size="small" /><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>{item.units} units · {item.id}</Text><Text style={styles.smallText}>{item.facility} · patient details private</Text></View></View></View>) : <Text style={styles.smallText}>No active requests are currently visible to this facility.</Text>}</Panel>
    <Panel><View style={styles.rowBetween}><SectionTitle title="Blood inventory" /><Pressable onPress={() => router.push('/(hospital)/(tabs)/inventory')} style={styles.linkAction}><Text style={styles.link}>Manage</Text><Icon name="arrow-forward" size={13} color={colors.primary} /></Pressable></View><View style={styles.stockSummary}>{inventory.slice(0, 4).map(item => <View key={item.group} style={styles.stockPill}><Text style={styles.stockGroup}>{item.group}</Text><Text style={styles.stockUnits}>{item.units} units</Text></View>)}</View><Badge tone="red" dot>{critical} groups need attention</Badge></Panel>
    <Panel><SectionTitle title="Dispatch capacity" /><Text style={styles.smallText}>Dispatch and courier status are not tracked by this app.</Text></Panel>
  </Screen>;
}

export function IncomingRequestsScreen() {
  const router = useRouter();
  const { requests, refresh, loading, error } = useAppData();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Open');
  const [group, setGroup] = useState('All');
  const filtered = useMemo(() => requests.filter(item =>
    (!query || `${item.id} ${item.facility}`.toLowerCase().includes(query.toLowerCase())) &&
    (group === 'All' || item.bloodGroup === group) &&
    (filter === 'All' ? true : filter === 'Open' ? ['Under review', 'Accepted'].includes(item.status) : item.status === filter),
  ), [filter, group, query, requests]);
  const openRequests = requests.filter(item => ['Under review', 'Accepted'].includes(item.status));
  return <Screen><BrandHeader role="hospital" /><View style={styles.rowBetween}><View><Text style={styles.overline}>Hospital dispatch</Text><Text style={styles.pageTitle}>Triage queue</Text></View><View style={styles.actionRow}><Badge tone="red" dot>{openRequests.filter(r => r.urgency === 'Emergency').length} emergency</Badge><Button label={loading ? '…' : 'Refresh'} variant="quiet" disabled={loading} onPress={() => { void refresh(); }} /></View></View>
    <View style={styles.metrics}><Metric value={openRequests.filter(x => x.urgency === 'Emergency').length} label="Emergency" tone="red" /><Metric value={openRequests.filter(x => x.urgency === 'Urgent').length} label="Urgent" tone="blue" /><Metric value={openRequests.length} label="Open requests" /></View>
    <Field label="" value={query} onChangeText={setQuery} placeholder="Search request code or facility" right={<Icon name="search" />} />
    <ChoiceChips label="Blood group" values={['All', 'A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'] as const} selected={group} onSelect={setGroup} />
    <ChoiceChips label="Request status" values={['Open', 'All', 'Under review', 'Accepted', 'Fulfilled', 'Declined', 'Cancelled'] as const} selected={filter} onSelect={setFilter} />
    {error ? <Panel><Text accessibilityRole="alert" style={styles.smallText}>{error}</Text><Button label="Retry" variant="secondary" disabled={loading} onPress={() => { void refresh(); }} /></Panel> : null}
    {filtered.length === 0 ? <EmptyState icon="search-outline" title={loading ? 'Loading requests' : 'No matching requests'} message={loading ? 'Checking requests visible to this approved facility.' : 'Adjust the status, blood group or search, or refresh.'} /> : filtered.map(item => <RequestCard key={item.id} urgency={item.urgency}>
      <View style={styles.rowBetween}><Badge tone={item.urgency === 'Emergency' ? 'red' : item.urgency === 'Urgent' ? 'blue' : 'gray'} dot>{item.urgency} {item.urgency === 'Emergency' ? '· ICU / STAT' : 'dispatch'}</Badge><Text style={styles.tinyStrong}>{item.elapsed}</Text></View>
      <View style={styles.cardTop}><BloodTypeMark group={item.bloodGroup} /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{item.units} unit{item.units > 1 ? 's' : ''} requested</Text><Text style={styles.bodyStrong}>{item.id}</Text><Text style={styles.smallText}>Patient identity and personal notes are private.</Text></View></View>
      <Text style={styles.smallText}><Icon name="business-outline" size={13} color={colors.primary} /> {item.facility}</Text>
      <Button label={item.status === 'Under review' ? 'Review request' : 'Open request details'} onPress={() => { router.push({ pathname: '/(hospital)/request/[id]', params: { id: item.requestKey ?? item.id } }); }} />
    </RequestCard>)}
    <Panel><Text style={styles.smallText}>Only approved staff at the selected facility can see these requests. Blood compatibility and physical dispatch remain clinical and operational decisions outside this app.</Text></Panel>
  </Screen>;
}

export function HospitalInventoryScreen() {
  const { inventory, adjustInventory, setInventoryUnits, addInventoryUnits, hospitalProfile, loading, error, refresh } = useAppData();
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [adjustGroup, setAdjustGroup] = useState('');
  const [adjustUnits, setAdjustUnits] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [transactions, setTransactions] = useState<InventoryTransactionRow[]>([]);
  const [transactionError, setTransactionError] = useState('');
  const [transactionsLoading, setTransactionsLoading] = useState(true);
  const [addGroup, setAddGroup] = useState('A+');
  const [addUnits, setAddUnits] = useState('');
  const [addingUnits, setAddingUnits] = useState(false);
  const [busyGroup, setBusyGroup] = useState<string | null>(null);
  const inventoryActionLock = useRef(false);
  function adjustStock(group: string, delta: number) {
    if (inventoryActionLock.current) return;
    inventoryActionLock.current = true;
    setBusyGroup(group);
    void adjustInventory(group, delta).catch(reason => Alert.alert('Inventory update failed', reason instanceof Error ? reason.message : 'Try again.'))
      .finally(() => { inventoryActionLock.current = false; setBusyGroup(null); });
  }
  const filtered = inventory.filter(item => (filter === 'All' || filter === item.status) && (!query || item.group.toLowerCase().includes(query.toLowerCase())));
  const total = inventory.reduce((sum, item) => sum + item.units, 0);
  useEffect(() => {
    if (!inventory.length) return;
    if (!inventory.some(item => item.group === adjustGroup)) setAdjustGroup(inventory[0].group);
  }, [inventory, adjustGroup]);
  useEffect(() => {
    const current = inventory.find(item => item.group === adjustGroup);
    if (current) setAdjustUnits(String(current.units));
  }, [inventory, adjustGroup]);
  useEffect(() => {
    let alive = true;
    setTransactionsLoading(true);
    void listInventoryTransactions().then(rows => { if (alive) { setTransactions(rows); setTransactionError(''); } })
      .catch(reason => { if (alive) setTransactionError(reason instanceof Error ? reason.message : 'Could not load inventory history.'); })
      .finally(() => { if (alive) setTransactionsLoading(false); });
    return () => { alive = false; };
  }, [inventory]);
  return <Screen><BrandHeader role="hospital" /><View style={styles.rowBetween}><View><Text style={styles.overline}>Hospital inventory</Text><Text style={styles.pageTitle}>Blood stock</Text></View><View style={styles.actionRow}><Badge tone="blue">Manual records</Badge><Button label={loading ? '…' : 'Refresh'} variant="quiet" disabled={loading} onPress={() => { void refresh(); }} /></View></View>
    {error ? <Panel><Text accessibilityRole="alert" style={styles.smallText}>{error}</Text><Button label="Retry" variant="secondary" disabled={loading} onPress={() => { void refresh(); }} /></Panel> : null}
    <Panel><View style={styles.rowBetween}><View><Text style={styles.tinyStrong}>Facility</Text><Text style={styles.cardTitle}>{hospitalProfile.name}</Text><Text style={styles.smallText}>Stock values maintained by authorized staff</Text></View><Icon name="business-outline" size={24} color={colors.primary} /></View><View style={styles.metrics}><Metric value={total} label="Total units" /><Metric value={inventory.filter(item => item.status === 'Critical').length} label="Critical" tone="red" /><Metric value={inventory.filter(item => item.status === 'Adequate').length} label="Adequate groups" tone="blue" /></View></Panel>
    <Field label="Search blood group" value={query} onChangeText={setQuery} placeholder="Search group" right={<Icon name="search" />} /><ChoiceChips label="Stock level" values={['All', 'Critical', 'Low', 'Adequate'] as const} selected={filter} onSelect={setFilter} />
    {!loading && inventory.length === 0 ? <EmptyState icon="water-outline" title="No inventory records" message="Select a blood group below and add units to create the first stock record." /> : null}
    {filtered.map(item => {
      const status = item.status;
      return <InventoryCard key={item.group} critical={status === 'Critical'}><View style={styles.cardTop}><BloodTypeMark group={item.group} size="small" /><View style={{ flex: 1 }}><View style={styles.rowBetween}><Text style={styles.cardTitle}>{item.group}</Text><Badge tone={status === 'Critical' ? 'red' : status === 'Low' ? 'amber' : 'blue'} dot>{status}</Badge></View><Text style={styles.smallText}>Staff-entered stock record</Text></View></View><View style={styles.stockBar}><View style={[styles.stockBarFill, { width: `${Math.max(8, Math.min(100, item.units * 5))}%`, backgroundColor: status === 'Critical' ? colors.emergency : colors.primary }]} /></View><View style={styles.rowBetween}><Text style={styles.bodyStrong}>{item.units} units</Text><View style={styles.inventoryActions}><Pressable accessibilityRole="button" accessibilityLabel={`Remove one ${item.group} unit`} disabled={Boolean(busyGroup) || item.units < 1} onPress={() => adjustStock(item.group, -1)} style={styles.qtyButton}><Icon name="remove" size={15} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Add one ${item.group} unit`} disabled={Boolean(busyGroup)} onPress={() => adjustStock(item.group, 1)} style={[styles.qtyButton, styles.qtyAdd]}><Icon name="add" size={15} color="#FFFFFF" /></Pressable></View></View></InventoryCard>;
    })}
    <Panel><SectionTitle title="Add units to a blood group" /><Text style={styles.smallText}>This adds the entered amount to the current stock. Existing units are not overwritten.</Text><ChoiceChips label="Blood group" values={['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'] as const} selected={addGroup} onSelect={setAddGroup} /><Field label="Units to add" value={addUnits} onChangeText={value => setAddUnits(value.replace(/[^0-9]/g, ''))} keyboardType="numeric" placeholder="Enter a positive whole number" /><Button label={addingUnits ? 'Adding units…' : 'Add units'} disabled={addingUnits || !addGroup || !addUnits || loading || Boolean(busyGroup)} onPress={() => { if (inventoryActionLock.current) return; const units = Number(addUnits); if (!Number.isSafeInteger(units) || units <= 0) { Alert.alert('Invalid quantity', 'Enter a positive whole number of units.'); return; } inventoryActionLock.current = true; setBusyGroup(addGroup); setAddingUnits(true); void addInventoryUnits(addGroup, units).then(() => { setAddUnits(''); }).catch(reason => Alert.alert('Could not add inventory', reason instanceof Error ? reason.message : 'Try again.')).finally(() => { inventoryActionLock.current = false; setBusyGroup(null); setAddingUnits(false); }); }} /></Panel>
    <Panel><SectionTitle title="Set stock quantity" /><Text style={styles.smallText}>Records the current unit count as entered by authorized facility staff.</Text>{inventory.length ? <ChoiceChips label="Blood group" values={inventory.map(item => item.group)} selected={adjustGroup || inventory[0].group} onSelect={setAdjustGroup} /> : <Text style={styles.smallText}>Inventory is loading or unavailable.</Text>}<Field label="Current units" value={adjustUnits} onChangeText={value => setAdjustUnits(value.replace(/[^0-9]/g, ''))} keyboardType="numeric" placeholder="0 or greater" /><Button label={adjusting ? 'Saving adjustment…' : 'Save stock adjustment'} disabled={adjusting || !inventory.length || Boolean(busyGroup)} onPress={() => { if (inventoryActionLock.current) return; const units = Number(adjustUnits); if (!Number.isSafeInteger(units) || units < 0) { Alert.alert('Invalid stock count', 'Enter a whole number of units, zero or greater.'); return; } inventoryActionLock.current = true; setBusyGroup(adjustGroup); setAdjusting(true); void setInventoryUnits(adjustGroup, units).catch(reason => Alert.alert('Stock adjustment failed', reason instanceof Error ? reason.message : 'Try again.')).finally(() => { inventoryActionLock.current = false; setBusyGroup(null); setAdjusting(false); }); }} /></Panel>
    <Panel><SectionTitle title="Recent stock activity" /><Text style={styles.smallText}>Authorized staff changes and reservations · newest 30</Text>{transactionsLoading ? <Text style={styles.smallText}>Loading inventory history…</Text> : null}{transactionError ? <Text accessibilityRole="alert" style={styles.smallText}>Could not load history: {transactionError}</Text> : null}{!transactionsLoading && !transactionError && transactions.length === 0 ? <Text style={styles.smallText}>No stock activity recorded yet.</Text> : null}{transactions.map(item => { const inventoryRow = Array.isArray(item.blood_inventory) ? item.blood_inventory[0] : item.blood_inventory; return <View key={item.id} style={styles.notificationRow}><Icon name={item.unit_delta < 0 ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'} color={item.unit_delta < 0 ? colors.amber : colors.primary} /><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>{inventoryRow?.blood_group?.replace(/-/g, '−') ?? 'Blood group'} · {item.action}</Text><Text style={styles.smallText}>{item.unit_delta > 0 ? '+' : ''}{item.unit_delta} units{item.note ? ` · ${item.note}` : ''}</Text><Text style={styles.tinyStrong}>{new Date(item.created_at).toLocaleString()}</Text></View></View>; })}</Panel>
    <Panel style={styles.safetyNotice}><Icon name="information-circle-outline" color={colors.primary} /><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>Manual inventory only</Text><Text style={styles.smallText}>No temperature sensors, RFID, donation batch sync, or cold-chain monitoring are connected.</Text></View></Panel>
  </Screen>;
}

export function HospitalMapScreen() {
  const router = useRouter();
  const { requests } = useAppData();
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const visible = requests.filter(item => ['Under review', 'Accepted'].includes(item.status) && (filter === 'All' || item.urgency === filter) && (!query || `${item.id} ${item.facility}`.toLowerCase().includes(query.toLowerCase())));
  return <Screen><BrandHeader role="hospital" /><View style={styles.rowBetween}><View><Text style={styles.overline}>Hospital operations</Text><Text style={styles.pageTitle}>Emergency radar</Text></View><Badge tone="red" dot>{visible.length} active STAT</Badge></View>
    <View style={styles.filterRow}><ChoiceChips values={['All', 'Emergency', 'Urgent'] as const} selected={filter} onSelect={setFilter} /><Badge tone="blue">Radius: 15 km</Badge></View><Field label="" value={query} onChangeText={setQuery} placeholder="Search requests or areas" right={<Icon name="search" />} />
    <MapPreview role="hospital" />
    <Panel><View style={styles.rowBetween}><SectionTitle title="Emergency requisitions" /><Badge tone="red">{visible.length} active</Badge></View><Text style={styles.smallText}>Map positions are illustrative; live location and geocoding are not connected.</Text></Panel>
    {visible.map(item => <Panel key={item.id}><View style={styles.rowBetween}><Badge tone={item.urgency === 'Emergency' ? 'red' : 'blue'} dot>{item.bloodGroup} · {item.urgency}</Badge><Text style={styles.tinyStrong}>{item.id}</Text></View><Text style={styles.cardTitle}>{item.units} unit{item.units > 1 ? 's' : ''} · {item.facility}</Text><Text style={styles.smallText}>Patient location is not shared in this directory view.</Text><View style={styles.cardTop}><BloodTypeMark group={item.bloodGroup} size="small" /><Text style={styles.bodyStrong}>Patient details private</Text></View><Button label="View request details" variant="secondary" onPress={() => router.push({ pathname: '/(hospital)/request/[id]', params: { id: item.requestKey ?? item.id } })} /></Panel>)}
  </Screen>;
}

export function HospitalProfileScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { requests, inventory, hospitalProfile } = useAppData();
  const [signingOut, setSigningOut] = useState(false);
  const signOutLock = useRef(false);
  async function handleSignOut() {
    if (signOutLock.current) return;
    signOutLock.current = true;
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/auth/hospital');
    } catch (reason) {
      Alert.alert('Could not sign out', reason instanceof Error ? reason.message : 'Try again.');
    } finally {
      signOutLock.current = false;
      setSigningOut(false);
    }
  }
  return <Screen><BrandHeader role="hospital" /><View><Text style={styles.overline}>Hospital account</Text><Text style={styles.pageTitle}>Hospital Profile</Text></View><Panel style={styles.profileHero}><ProfileAvatar name={hospitalProfile.name} size={58} hospital /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{hospitalProfile.name}</Text><Text style={styles.smallText}>{hospitalProfile.subtitle}</Text><Text style={styles.smallText}>{hospitalProfile.address}</Text></View><Badge tone="teal">Approved</Badge><View style={styles.metrics}><Metric value={requests.length} label="Requests listed" /><Metric value={inventory.reduce((s, item) => s + item.units, 0)} label="Inventory units" /><Metric value="Approved" label="Verification" tone="blue" /></View></Panel>
    <Panel><SectionTitle title="Hospital details" /><Row icon="business-outline" title="Facility profile" subtitle="Name, address, contact details" onPress={() => router.push('/(hospital)/edit-profile')} /><Row icon="document-text-outline" title="Verification documents" subtitle="Registration review status" onPress={() => router.push('/hospital/verification-pending')} /></Panel>
    <Panel><SectionTitle title="Operations" /><Row icon="notifications-outline" title="Notifications" subtitle="Request and inventory updates" onPress={() => router.push('/(hospital)/notifications')} /><Row icon="options-outline" title="Settings" subtitle="Alerts and staff preferences" onPress={() => router.push('/(hospital)/settings')} /></Panel>
    <Panel><Text style={styles.smallText}>Hospital data access requires an approved facility membership enforced by Supabase policies.</Text></Panel><Button label={signingOut ? 'Logging out…' : 'Log out'} variant="quiet" loading={signingOut} disabled={signingOut} onPress={() => { void handleSignOut(); }} />
  </Screen>;
}

export function EditHospitalProfileScreen() {
  const router = useRouter();
  const { hospitalProfile, updateHospitalProfile } = useAppData();
  const [name, setName] = useState(hospitalProfile.name);
  const [address, setAddress] = useState(hospitalProfile.address);
  const [phone, setPhone] = useState(hospitalProfile.phone);
  const [email, setEmail] = useState(hospitalProfile.email);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setName(hospitalProfile.name); setAddress(hospitalProfile.address); setPhone(hospitalProfile.phone); setEmail(hospitalProfile.email); }, [hospitalProfile]);
  async function save() {
    if (![name, address, phone, email].every(value => value.trim())) { setError('Complete all required facility details.'); return; }
    setSaving(true); setError('');
    try { await updateHospitalProfile({ ...hospitalProfile, name: name.trim(), address: address.trim(), phone: phone.trim(), email: email.trim() }); router.back(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save the facility profile.'); }
    finally { setSaving(false); }
  }
  return <Screen><ScreenTitleBar title="Edit Hospital Profile" onBack={() => router.back()} role="hospital" /><Panel><ProfilePictureEditor name={hospitalProfile.name || 'Hospital'} hospital /><Text style={styles.smallText}>Approved facility profile</Text><Badge tone="teal">Verified membership</Badge></Panel>
    <Field label="Hospital name *" value={name} onChangeText={setName} /><Field label="Registered address *" value={address} onChangeText={setAddress} /><Field label="Contact phone *" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /><Field label="Contact email *" value={email} onChangeText={setEmail} keyboardType="email-address" />
    <Panel><SectionTitle title="Verification documents" /><Text style={styles.smallText}>Document upload and registration review require secure storage and a real verification workflow.</Text><Button label="Add facility documents" variant="secondary" onPress={() => Alert.alert('Upload unavailable', 'File storage is not configured in this phase.')} /></Panel>
    {error ? <Text style={styles.error}>{error}</Text> : null}<Button label="Save changes" onPress={() => void save()} loading={saving} /><Button label="Cancel" variant="quiet" onPress={() => router.back()} />
  </Screen>;
}

export function HospitalNotificationsScreen() {
  const router = useRouter();
  const { notifications, markAllNotificationsRead, markNotificationRead, loading, error, refresh } = useAppData();
  async function openNotification(item: (typeof notifications)[number]) {
    try { await markNotificationRead(item.id); }
    catch (reason) { Alert.alert('Could not update notification', reason instanceof Error ? reason.message : 'Try again.'); return; }
    if (item.relatedRequestId) router.push({ pathname: '/(hospital)/request/[id]', params: { id: item.relatedRequestId } });
  }
  return <Screen><ScreenTitleBar title="Hospital notifications" eyebrow="Operations" onBack={() => router.back()} role="hospital" right={<Pressable onPress={() => { void markAllNotificationsRead().catch(reason => Alert.alert('Could not update notifications', reason instanceof Error ? reason.message : 'Try again.')); }}><Text style={styles.link}>Mark all read</Text></Pressable>} />{error ? <Panel><Text accessibilityRole="alert" style={styles.smallText}>{error}</Text><Button label="Refresh" variant="secondary" disabled={loading} onPress={() => { void refresh(); }} /></Panel> : null}<Panel>{loading && !notifications.length ? <Text style={styles.smallText}>Loading notifications…</Text> : notifications.length ? notifications.map(item => <Pressable key={item.id} style={styles.notificationRow} onPress={() => { void openNotification(item); }}><View style={[styles.notificationIcon, item.unread && { backgroundColor: colors.softTeal }]}><Icon name="notifications-outline" color={item.unread ? colors.primary : colors.muted} /></View><View style={{ flex: 1 }}><View style={styles.rowBetween}><Text style={styles.bodyStrong}>{item.title}</Text>{item.unread ? <View style={styles.dot} /> : null}</View><Text style={styles.smallText}>{item.body}</Text><Text style={styles.tinyStrong}>{item.time}{item.relatedRequestId ? ' · Open request' : ''}</Text></View></Pressable>) : <Text style={styles.smallText}>No notifications yet.</Text>}</Panel><Panel><Text style={styles.smallText}>Push alerts may be delayed by device permissions or connectivity. This inbox keeps the notification history available in the app.</Text></Panel></Screen>;
}

export function HospitalSettingsScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const preferences = useStoredPreferences(`bloodlink:hospital-preferences:${session?.user.id ?? 'signed-out'}`, hospitalPreferenceDefaults);
  return <Screen><ScreenTitleBar title="Hospital settings" eyebrow="Preferences" onBack={() => router.back()} role="hospital" />{preferences.error ? <Text accessibilityRole="alert" style={styles.smallText}>Preferences: {preferences.error}</Text> : null}<Panel><SectionTitle title="Operational alerts" /><Row icon="notifications-outline" title="Push request alerts" subtitle="Unavailable until device permission and push delivery are configured" right={<Badge tone="gray">Unavailable</Badge>} /><ToggleRow icon="alert-circle-outline" title="Critical stock alerts" subtitle="Saved on this device; no alert is sent or filtered by this preference yet" value={preferences.values.criticalStockAlerts} disabled={preferences.loading} onValueChange={value => { void preferences.setPreference('criticalStockAlerts', value); }} /><ToggleRow icon="moon-outline" title="Quiet hours" subtitle="Saved on this device; no notification schedule is currently applied" value={preferences.values.quietHours} disabled={preferences.loading} onValueChange={value => { void preferences.setPreference('quietHours', value); }} /></Panel><Panel><SectionTitle title="Staff access" /><Row icon="people-outline" title="Staff notifications" subtitle="Staff invitation management is not available in the app" right={<Badge tone="gray">Unavailable</Badge>} /><Row icon="shield-checkmark-outline" title="Verification status" subtitle="View the facility review decision" onPress={() => router.push('/hospital/verification-pending')} /></Panel><Panel><SectionTitle title="Support" /><Row icon="help-circle-outline" title="Contact support" subtitle="Support integration is not configured" onPress={() => Alert.alert('Support unavailable', 'Contact support needs an external service.')} /></Panel></Screen>;
}

export function HospitalRegistrationScreen() {
  const router = useRouter();
  const { configured, registerHospital, session } = useAuth();
  const [name, setName] = useState('');
  const [license, setLicense] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submissionLock = useRef(false);
  useEffect(() => { if (session?.user.email) setEmail(session.user.email); }, [session?.user.email]);
  async function submit() {
    if (submissionLock.current) return;
    if (![name, license, address, email, phone].every(value => value.trim())) { setError('Complete every required registration field.'); return; }
    if (name.trim().length < 3 || name.trim().length > 200 || license.trim().length < 3 || license.trim().length > 100 || address.trim().length < 5 || address.trim().length > 500 || phone.trim().length < 7 || phone.trim().length > 50) { setError('Check the facility name, license, address, and phone lengths, then try again.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid administrator email address.'); return; }
    if (!session && password.length < 8) { setError('Use an administrator password with at least 8 characters.'); return; }
    if (!session && password !== confirmPassword) { setError('The passwords do not match.'); return; }
    if (!configured) { setError('Supabase is not configured. Add the public project URL and publishable key to .env.'); return; }
    submissionLock.current = true; setError(''); setLoading(true);
    try {
      const result = await registerHospital({ name, licenseNumber: license, address, email, phone, password: session ? undefined : password });
      if (result.confirmationRequired) router.replace('/auth/hospital');
      else router.replace('/hospital/verification-pending');
      if (result.confirmationRequired) Alert.alert('Email confirmation may be required', 'If email confirmation is enabled, check the administrator inbox and follow its link. Then return to Hospital sign in; the facility application is submitted securely after sign-in. Delivery depends on your Supabase Auth email settings.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to submit registration. Please try again.'); }
    finally { submissionLock.current = false; setLoading(false); }
  }
  return <Screen><ScreenTitleBar title={session ? 'Complete hospital registration' : 'Hospital registration'} subtitle={session ? 'Submit facility details for your signed-in account' : 'Register a facility account'} onBack={() => router.back()} role="hospital" /><Panel style={styles.infoPanel}><Icon name="shield-checkmark" size={22} /><Text style={styles.bodyStrong}>Facility verification required</Text><Text style={styles.smallText}>{session ? 'This uses your current account and does not create another Auth user. Access remains locked until an administrator approves the application.' : 'This creates staff credentials and a pending facility verification request. It does not grant access until an administrator approves it.'}</Text></Panel>
    <Field label="Hospital / blood bank name *" value={name} onChangeText={setName} placeholder="Registered facility name" /><Field label="Facility license number *" value={license} onChangeText={setLicense} placeholder="License number" /><Field label="Registered address *" value={address} onChangeText={setAddress} placeholder="Address" /><Field label="Administrator email *" value={email} onChangeText={setEmail} editable={!session} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@example.org" /><Field label="Facility phone *" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Phone number" />{!session ? <><Field label="Administrator password *" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 8 characters" /><Field label="Confirm administrator password *" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Re-enter password" /></> : null}
    <Panel><SectionTitle title="Required documents" /><Row icon="document-attach-outline" title="Facility license" subtitle="Upload disabled until secure storage is configured" right={<Badge tone="gray">Not added</Badge>} /><Row icon="document-text-outline" title="Accreditation documents" subtitle="Upload disabled until secure storage is configured" right={<Badge tone="gray">Not added</Badge>} /><Button label="Add documents" variant="secondary" onPress={() => Alert.alert('Upload unavailable', 'Secure document storage is not configured.')} /></Panel>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}<Button label={session ? 'Submit hospital application' : 'Continue to verification'} onPress={() => void submit()} loading={loading} /><Text style={styles.smallText}>Facility access remains locked until a BloodLink administrator approves its verification request.</Text>
  </Screen>;
}

export function HospitalVerificationPendingScreen() {
  const router = useRouter();
  const { session, refreshProfile, signOut, role } = useAuth();
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | null>(null);
  const [reviewNote, setReviewNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const refreshStatus = useCallback(async (aliveCheck: () => boolean = () => true) => {
    if (!session) { setLoading(false); setStatus(null); return; }
    setLoading(true); setError('');
    try {
      const result = await getHospitalVerification(session.user.id);
      if (!aliveCheck()) return;
      setStatus(result?.status ?? null); setReviewNote(result?.review_note ?? null);
      if (result?.status === 'approved') {
        const currentRole = await refreshProfile();
        if (aliveCheck() && currentRole === 'hospital_staff') router.replace('/(hospital)/(tabs)/dashboard');
      }
    } catch (reason) {
      if (aliveCheck()) setError(reason instanceof Error ? reason.message : 'Unable to load verification status.');
    } finally { if (aliveCheck()) setLoading(false); }
  }, [session?.user.id, refreshProfile, router]);
  useFocusEffect(useCallback(() => {
    let alive = true;
    void refreshStatus(() => alive);
    const timer = setInterval(() => { void refreshStatus(() => alive); }, 20000);
    return () => { alive = false; clearInterval(timer); };
  }, [refreshStatus]));
  const title = !session ? 'Sign in to check verification' : loading ? 'Loading verification status' : status === 'approved' ? 'Facility approved' : status === 'rejected' ? 'Facility review declined' : status === 'pending' ? 'Facility review is pending' : 'No submitted request found';
  const description = status === 'approved' ? 'This facility membership has been approved.' : status === 'rejected' ? reviewNote || 'Contact the BloodLink administrator for next steps.' : status === 'pending' ? 'The facility account remains locked until an administrator completes review.' : session ? 'A facility registration request was not found for this account.' : 'Use the administrator email and password created during registration.';
  return <Screen><ScreenTitleBar title="Verification status" onBack={() => router.back()} role="hospital" /><Panel style={styles.pendingPanel}><View style={styles.pendingIcon}><Icon name={status === 'approved' ? 'checkmark-circle' : status === 'rejected' ? 'close-circle' : 'time-outline'} size={29} color={status === 'approved' ? colors.primary : status === 'rejected' ? colors.emergency : colors.amber} /></View><Text style={styles.cardTitle}>{title}</Text><Text accessibilityRole={error ? 'alert' : undefined} style={styles.smallText}>{error || description}</Text>{status ? <Badge tone={status === 'approved' ? 'teal' : status === 'rejected' ? 'red' : 'amber'}>{status}</Badge> : null}</Panel><Panel><SectionTitle title="Verification process" /><Text style={styles.smallText}>A BloodLink administrator reviews facility details and decides whether to approve staff access. This screen refreshes automatically while open. The app does not grant hospital privileges based on submitted form values.</Text></Panel>{session ? <>{status === null && role === 'pending' && !loading && !error ? <Button label="Complete hospital registration" onPress={() => router.push('/hospital/registration')} /> : null}<Button label={loading ? 'Checking status…' : 'Refresh verification status'} variant="secondary" disabled={loading} onPress={() => { void refreshStatus(); }} /><Button label="Sign out" variant="quiet" onPress={() => { void signOut().then(() => router.replace('/auth/hospital')).catch(reason => Alert.alert('Could not sign out', reason instanceof Error ? reason.message : 'Try again.')); }} /></> : <Button label="Return to hospital sign in" onPress={() => router.replace('/auth/hospital')} />}</Screen>;
}

export function HospitalRequestDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { requests, respondToRequest, reserveRequest, completeRequest, declineAcceptedRequest, loading } = useAppData();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const request = requests.find(item => item.id === id || item.requestKey === id);
  const key = request?.requestKey ?? request?.id ?? '';
  const [history, setHistory] = useState<{ id: string; to_status: string; note: string | null; created_at: string }[]>([]);
  const [historyError, setHistoryError] = useState('');
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void listRequestHistory(key).then(rows => { if (alive) { setHistory(rows); setHistoryError(''); } })
      .catch(reason => { if (alive) setHistoryError(reason instanceof Error ? reason.message : 'Unable to load request history.'); });
    return () => { alive = false; };
  }, [key, request?.status]);
  if (!request) return <Screen><ScreenTitleBar title="Incoming request" subtitle={id} onBack={() => router.back()} role="hospital" /><EmptyState title={loading ? 'Loading request' : 'Request unavailable'} message={loading ? 'Checking requests routed to this approved facility.' : 'This request is not available to this hospital account.'} /></Screen>;
  async function run(action: () => Promise<void>) {
    setWorking(true); setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'The request could not be updated.'); }
    finally { setWorking(false); }
  }
  return <Screen><ScreenTitleBar title="Incoming request details" subtitle={request.id} onBack={() => router.back()} role="hospital" /><Panel><View style={styles.rowBetween}><Badge tone={request.urgency === 'Emergency' ? 'red' : 'blue'} dot>{request.urgency} request</Badge><Badge tone={request.status === 'Accepted' ? 'teal' : request.status === 'Declined' ? 'red' : 'gray'}>{request.status}</Badge></View><View style={styles.cardTop}><BloodTypeMark group={request.bloodGroup} /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{request.units} unit{request.units > 1 ? 's' : ''} requested</Text><Text style={styles.smallText}>{request.id} · patient identity private</Text></View></View><Text style={styles.smallText}>{request.facility} · {request.elapsed}</Text></Panel>
    <Panel><SectionTitle title="Request information" /><Row icon="person-outline" title="Patient" subtitle="Identity details are not shared in the incoming queue" /><Row icon="water-outline" title="Requested blood group" subtitle={request.bloodGroup} /><Row icon="business-outline" title="Target facility" subtitle={request.facility} /><Row icon="time-outline" title="Required schedule" subtitle={request.neededAt ? new Date(request.neededAt).toLocaleString() : 'Not specified'} /><Row icon="document-text-outline" title="Patient notes" subtitle="Private; not available to the facility queue" /></Panel>
    <Panel><SectionTitle title="Request history" />{historyError ? <Text style={styles.error}>{historyError}</Text> : null}{history.map(item => <View key={item.id} style={styles.notificationRow}><Icon name="time-outline" color={colors.primary} /><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>{item.to_status === 'submitted' ? 'Submitted' : item.to_status === 'accepted' ? 'Accepted by facility' : item.to_status === 'declined' ? 'Declined by facility' : item.to_status === 'cancelled' ? 'Cancelled by patient' : 'Marked fulfilled'}</Text><Text style={styles.smallText}>{new Date(item.created_at).toLocaleString()}{item.note ? ` · ${item.note}` : ''}</Text></View></View>)}{!history.length && !historyError ? <Text style={styles.smallText}>No status history available.</Text> : null}</Panel>
    <Panel style={styles.infoPanel}><Icon name="information-circle" color={colors.blue} /><Text style={styles.smallText}>A facility response records an operational status only. It does not determine blood compatibility, approve treatment, or confirm physical dispatch.</Text></Panel>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {request.status === 'Under review' ? <><Button label="Accept request" onPress={() => void run(() => respondToRequest(key, true))} loading={working} /><Button label="Decline request" variant="secondary" disabled={working} onPress={() => void run(() => respondToRequest(key, false))} /></> : null}
    {request.status === 'Accepted' ? <><Button label={request.inventoryReserved ? 'Requested units reserved' : 'Reserve requested units'} disabled={working || request.inventoryReserved} onPress={() => void run(() => reserveRequest(key, request.units))} loading={working} /><Button label="Mark fulfilled" variant="secondary" disabled={working || !request.inventoryReserved} onPress={() => void run(() => completeRequest(key))} /><Button label="Decline and release reserved units" variant="quiet" disabled={working} onPress={() => Alert.alert('Decline this accepted request?', request.inventoryReserved ? 'The current reservation will be returned to available inventory and the patient notified.' : 'The patient will be notified that the facility cannot complete this request.', [{ text: 'Keep request', style: 'cancel' }, { text: 'Decline request', style: 'destructive', onPress: () => { void run(() => declineAcceptedRequest(key)); } }])} /></> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  overline: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 9, letterSpacing: 0.7, textTransform: 'uppercase' }, pageTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 21 }, smallText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, lineHeight: 16 }, tinyStrong: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 10 }, bodyText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 18 }, bodyStrong: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 }, cardTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 14 }, link: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 11 }, linkAction: { flexDirection: 'row', alignItems: 'center', gap: 3 }, rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, rowTitleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dashWelcome: { flexDirection: 'row', alignItems: 'center', gap: 8 }, triageCard: { backgroundColor: '#E9F8F6' }, metrics: { flexDirection: 'row', gap: 7 }, requestPreview: { gap: 8, padding: 10, borderRadius: 11, backgroundColor: colors.background }, cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, stockSummary: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' }, stockPill: { minWidth: 62, alignItems: 'center', padding: 8, borderRadius: 10, backgroundColor: colors.softBlue }, stockGroup: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 14 }, stockUnits: { color: colors.muted, fontFamily: fontFamily.medium, fontSize: 9 }, capacityBar: { height: 6, borderRadius: 3, backgroundColor: colors.paleLavender, overflow: 'hidden' }, capacityProgress: { width: '62%', height: 6, backgroundColor: colors.primary },
  requestCard: { gap: 10 }, requestEmergency: { borderLeftWidth: 4, borderLeftColor: colors.emergency }, requestUrgent: { borderLeftWidth: 4, borderLeftColor: colors.blue }, document: { padding: 10, borderRadius: 10, backgroundColor: colors.softBlue, borderWidth: 0 }, actionRow: { flexDirection: 'row', gap: 6 },
  inventoryCard: { gap: 10 }, inventoryCritical: { borderLeftWidth: 4, borderLeftColor: colors.emergency }, stockBar: { height: 5, borderRadius: 3, backgroundColor: colors.paleLavender, overflow: 'hidden' }, stockBarFill: { height: 5, borderRadius: 3 }, inventoryActions: { flexDirection: 'row', gap: 8 }, qtyButton: { width: 36, height: 34, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.softBlue }, qtyAdd: { backgroundColor: colors.primary, borderColor: colors.primary }, safetyNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, backgroundColor: '#F0F2FF' }, stockAlert: { backgroundColor: '#FFF0F0', borderColor: '#F6C1C1' },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, profileHero: { gap: 12 }, facilityAvatar: { width: 58, height: 58, borderRadius: 18, backgroundColor: colors.softTeal }, notificationRow: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, notificationIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#F1F2F5', alignItems: 'center', justifyContent: 'center' }, dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.emergency }, infoPanel: { backgroundColor: colors.softBlue, alignItems: 'flex-start' }, pendingPanel: { alignItems: 'center', paddingVertical: 24, backgroundColor: '#FFF9E9' }, pendingIcon: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FEF3C7' }, error: { color: colors.emergency, fontFamily: fontFamily.medium, fontSize: 12 },
});
