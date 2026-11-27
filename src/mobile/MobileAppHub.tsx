import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  Globe,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  Search,
  Smartphone,
  Truck,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ApiError, apiRequest, useNocRealtime } from '../shared/api.ts';
import type { RealtimeStatus } from '../shared/api.ts';
import { ETHIOPIA_REGIONS } from '../shared/ethiopiaLocations.ts';
import { t } from '../shared/i18n.ts';
import type {
  CargoRequest,
  GpsLog,
  Language,
  PaymentRecord,
  TransportOrder,
  UserBundle,
} from '../shared/types.ts';
import { EthiopiaCorridorMap } from '../website/EthiopiaCorridorMap.tsx';
import {
  CargoDetailModal,
  EthiopianPaymentModal,
  PostCargoModal,
} from '../website/AuthAndCargoModals.tsx';
import { PWAInstallButton } from './PWAInstallControls.tsx';
import { useOnlineStatus, usePWAInstall } from './usePWAInstall.ts';

interface OfflineGpsQueueItem {
  orderId: string;
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  accuracyMeters: number;
  locationLabel: string;
  source: 'device_gps' | 'fused_background';
  isOfflineQueued: boolean;
  recordedAt: string;
}

const OFFLINE_GPS_STORAGE_KEY = 'noc_mobile_offline_gps_v1';

function loadOfflineGpsQueue(): OfflineGpsQueueItem[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_GPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineGpsQueue(items: OfflineGpsQueueItem[]) {
  try {
    window.localStorage.setItem(OFFLINE_GPS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

interface MobileAppHubProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  user: UserBundle | null;
  onRequireAuth: () => void;
  onLogout: () => Promise<void>;
  onOpenAdmin: () => void;
}

type MobileTab = 'loads' | 'trips' | 'gps' | 'account';

export const MobileAppHub: React.FC<MobileAppHubProps> = ({
  lang,
  onChangeLang,
  user,
  onRequireAuth,
  onLogout,
  onOpenAdmin,
}) => {
  const copy = t(lang);
  const isOnline = useOnlineStatus();
  const { isInstalled } = usePWAInstall();

  const [activeTab, setActiveTab] = useState<MobileTab>('loads');
  const [cargoList, setCargoList] = useState<CargoRequest[]>([]);
  const [orders, setOrders] = useState<TransportOrder[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');

  // Modals
  const [selectedCargoId, setSelectedCargoId] = useState<string | null>(null);
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<TransportOrder | null>(null);

  // Delivery confirmation form
  const [deliverOrderId, setDeliverOrderId] = useState<string | null>(null);
  const [receiverName, setReceiverName] = useState('');

  // GPS & Offline Queue State
  const [selectedGpsOrderId, setSelectedGpsOrderId] = useState<string>('');
  const [gpsTrail, setGpsTrail] = useState<GpsLog[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineGpsQueueItem[]>(() => loadOfflineGpsQueue());
  const [autoTrackingActive, setAutoTrackingActive] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const watchTimerRef = useRef<number | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (regionFilter !== 'all') qs.set('region', regionFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      const cargoRes = await apiRequest<{ cargo: CargoRequest[] }>(`/cargo?${qs.toString()}`);
      setCargoList(cargoRes.cargo);

      if (user) {
        const [ordersRes, payRes] = await Promise.all([
          apiRequest<{ orders: TransportOrder[] }>('/orders'),
          apiRequest<{ payments: PaymentRecord[] }>('/payments'),
        ]);
        setOrders(ordersRes.orders);
        setPayments(payRes.payments);
        if (!selectedGpsOrderId && ordersRes.orders.length > 0) {
          setSelectedGpsOrderId(ordersRes.orders[0].id);
        }
      } else {
        setOrders([]);
        setPayments([]);
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to refresh mobile feed.',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadGpsTrail = async (orderId: string) => {
    if (!user || !orderId) return;
    try {
      const res = await apiRequest<{ gpsTrail: GpsLog[] }>(`/tracking/order/${orderId}`);
      setGpsTrail(res.gpsTrail);
    } catch {
      setGpsTrail([]);
    }
  };

  useEffect(() => {
    loadData();
  }, [regionFilter, user?.id]);

  useEffect(() => {
    if (selectedGpsOrderId && user) {
      loadGpsTrail(selectedGpsOrderId);
    }
  }, [selectedGpsOrderId, user?.id]);

  useNocRealtime(
    user,
    (event) => {
      if (
        event.type === 'cargo:created' ||
        event.type === 'bid:created' ||
        event.type === 'bid:accepted' ||
        event.type === 'order:updated' ||
        event.type === 'payment:updated'
      ) {
        loadData();
      }
      if (event.type === 'gps:updated') {
        const ping = event.payload.ping as GpsLog | undefined;
        if (ping && ping.order_id === selectedGpsOrderId) {
          setGpsTrail((prev) => [...prev, ping]);
        }
      }
    },
    (status) => setRealtimeStatus(status)
  );

  const enqueueOfflinePing = (item: OfflineGpsQueueItem) => {
    setOfflineQueue((prev) => {
      const next = [...prev, item].slice(-100);
      saveOfflineGpsQueue(next);
      return next;
    });
  };

  const handleFlushOfflineQueue = async () => {
    if (offlineQueue.length === 0) return;
    setGpsBusy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ syncedCount: number }>('/tracking/ping/batch', {
        method: 'POST',
        body: JSON.stringify({ pings: offlineQueue }),
      });
      setOfflineQueue([]);
      saveOfflineGpsQueue([]);
      setNotice({
        kind: 'success',
        text: `Synced ${res.syncedCount} offline GPS coordinate(s) to the central database.`,
      });
      if (selectedGpsOrderId) await loadGpsTrail(selectedGpsOrderId);
      await loadData();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Batch GPS sync failed. Queue preserved.',
      });
    } finally {
      setGpsBusy(false);
    }
  };

  const captureAndSendMobileGps = (backgroundTick = false) => {
    const order = orders.find((o) => o.id === selectedGpsOrderId) || orders[0];
    if (!order) {
      setNotice({ kind: 'error', text: 'Select an active transport order first.' });
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setNotice({ kind: 'error', text: 'Device GPS geolocation is unavailable in this browser.' });
      return;
    }

    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const payload: OfflineGpsQueueItem = {
          orderId: order.id,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          speedKmh:
            typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : 0,
          headingDeg:
            typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
              ? Math.round(pos.coords.heading)
              : 0,
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          locationLabel: `Mobile App GPS (±${Math.round(pos.coords.accuracy || 0)}m)`,
          source: backgroundTick ? 'fused_background' : 'device_gps',
          isOfflineQueued: !isOnline,
          recordedAt: new Date().toISOString(),
        };

        if (!isOnline) {
          enqueueOfflinePing(payload);
          setGpsBusy(false);
          setNotice({
            kind: 'info',
            text: `Offline: queued GPS (${payload.lat}, ${payload.lng}). Tap Sync when online.`,
          });
          return;
        }

        try {
          await apiRequest('/tracking/ping', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          setNotice({
            kind: 'success',
            text: `GPS synced (${payload.lat.toFixed(4)}, ${payload.lng.toFixed(4)}) for ${order.tracking_code}.`,
          });
          await loadGpsTrail(order.id);
        } catch (err) {
          enqueueOfflinePing({ ...payload, isOfflineQueued: true });
          setNotice({
            kind: 'error',
            text: `${err instanceof Error ? err.message : 'Upload failed'} — saved to offline queue.`,
          });
        } finally {
          setGpsBusy(false);
        }
      },
      (geoErr) => {
        setGpsBusy(false);
        setNotice({
          kind: 'error',
          text:
            geoErr.code === geoErr.PERMISSION_DENIED
              ? 'Location permission denied. Enable location access in your phone browser.'
              : 'Could not lock GPS signal. Step outdoors or check phone Location settings.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  };

  useEffect(() => {
    if (!autoTrackingActive) {
      if (watchTimerRef.current) {
        window.clearInterval(watchTimerRef.current);
        watchTimerRef.current = null;
      }
      return;
    }
    captureAndSendMobileGps(true);
    watchTimerRef.current = window.setInterval(() => {
      captureAndSendMobileGps(true);
    }, 15000);
    return () => {
      if (watchTimerRef.current) {
        window.clearInterval(watchTimerRef.current);
        watchTimerRef.current = null;
      }
    };
  }, [autoTrackingActive, selectedGpsOrderId, isOnline]);

  const handleConfirmPickup = async (orderId: string) => {
    setNotice(null);
    try {
      await apiRequest(`/orders/${orderId}/pickup`, { method: 'POST' });
      setNotice({ kind: 'success', text: 'Pickup confirmed. Trip is now In Transit.' });
      await loadData();
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Pickup failed.' });
    }
  };

  const handleDeliverOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverOrderId) return;
    setNotice(null);
    try {
      await apiRequest(`/orders/${deliverOrderId}/deliver`, {
        method: 'POST',
        body: JSON.stringify({ receiverName, deliveryNotes: 'Delivered via NOC Mobile App' }),
      });
      setDeliverOrderId(null);
      setReceiverName('');
      setNotice({ kind: 'success', text: 'Delivery confirmation saved to shared database.' });
      await loadData();
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Delivery confirmation failed.' });
    }
  };

  const handleVerifyPayment = async (paymentId: string) => {
    setNotice(null);
    try {
      const res = await apiRequest<{
        payment: PaymentRecord;
        verification: { verified: boolean; gatewayStatus: string };
      }>(`/payments/${paymentId}/verify-gateway`, { method: 'POST' });
      setNotice({
        kind: res.verification.verified ? 'success' : 'info',
        text: `Gateway status: ${res.verification.gatewayStatus.toUpperCase()} (${res.payment.status}).`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof ApiError && err.missingEnvVars?.length
          ? `${err.message} Missing: ${err.missingEnvVars.join(', ')}`
          : err instanceof Error
          ? err.message
          : 'Gateway verification failed.',
      });
    }
  };

  const activeGpsOrder = orders.find((o) => o.id === selectedGpsOrderId) || orders[0] || null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24">
      {/* Mobile Companion Top Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            NOC Mobile Companion · {isInstalled ? 'Installed App Mode' : 'Browser & Installable PWA'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {lang === 'am' ? 'የNOC የሞባይል መተግበሪያ' : 'NOC Mobile App Workspace'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            {isOnline && realtimeStatus !== 'offline' ? (
              <Wifi className="w-4 h-4 text-[#0F766E]" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-600" />
            )}
            <span>{isOnline ? 'Live Sync Active' : 'Offline Mode'}</span>
          </span>
          <PWAInstallButton label={copy.installMobileApp} showGuideFallback />
        </div>
      </div>

      {notice && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            notice.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : notice.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Responsive 2-Column Mobile Companion Grid */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Interactive Touch-First Workspace (8 cols on desktop) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Touch-Friendly 4-Tab Thumb Switcher (44px+ hitboxes) */}
          <div
            className="grid grid-cols-4 gap-2 p-1.5 bg-slate-100 rounded-2xl"
            role="tablist"
            aria-label="Mobile app sections"
          >
            {(
              [
                { id: 'loads', label: lang === 'am' ? 'ጭነቶች' : 'Loads', icon: Package },
                { id: 'trips', label: lang === 'am' ? 'ጉዞዎች' : 'My Trips', icon: Truck },
                { id: 'gps', label: 'GPS Live', icon: Navigation },
                { id: 'account', label: lang === 'am' ? 'ክፍያ/መለያ' : 'Pay & Me', icon: CreditCard },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[48px] flex flex-col sm:flex-row items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#0F766E] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: LOADS */}
          {activeTab === 'loads' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') loadData();
                      }}
                      placeholder={copy.searchPlaceholder}
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>
                  <select
                    value={regionFilter}
                    onChange={(e) => setRegionFilter(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white text-slate-800"
                  >
                    <option value="all">All 14 Regions</option>
                    {ETHIOPIA_REGIONS.map((r) => (
                      <option key={r.id} value={r.nameEn}>
                        {r.nameEn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={loadData}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Search
                  </button>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-500 tabular-nums">
                    {cargoList.length} active loads synced across web &amp; Android
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) onRequireAuth();
                      else if (user.role === 'shipper' || user.role === 'admin') setPostModalOpen(true);
                      else setNotice({ kind: 'info', text: 'Switch to a Shipper account to post new cargo.' });
                    }}
                    className="min-h-[40px] px-4 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] whitespace-nowrap"
                  >
                    {copy.heroPrimaryCta}
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  Loading synchronized Ethiopian cargo feed...
                </div>
              ) : cargoList.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  No cargo requests match your current search.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {cargoList.map((cargo) => (
                    <div
                      key={cargo.id}
                      className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="truncate">
                            {cargo.cargo_type} · {cargo.weight_tons}t
                          </span>
                          <span className="font-semibold text-[#0F766E] shrink-0">
                            {copy.statusLabels[cargo.status] || cargo.status}
                          </span>
                        </div>
                        <h2 className="text-base font-bold text-slate-900 leading-snug">{cargo.title}</h2>
                        <p className="text-xs text-slate-600">
                          {cargo.origin_city} ({cargo.origin_region}) → {cargo.destination_city} ({cargo.destination_region})
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] text-slate-500">{copy.budgetLabel}</div>
                          <div className="text-base font-bold text-slate-900 tabular-nums font-mono">
                            ETB {cargo.budget_etb.toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedCargoId(cargo.id)}
                          className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          {copy.viewBidsBtn}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MY TRIPS */}
          {activeTab === 'trips' && (
            <div className="space-y-4">
              {!user ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
                  <Truck className="w-8 h-8 text-[#0F766E] mx-auto" />
                  <h2 className="text-lg font-bold text-slate-900">Sign In for Trips &amp; Dispatch</h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Access your assigned transport orders, pickup confirmations, and delivery proof receipts on mobile.
                  </p>
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="min-h-[44px] px-6 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#0D655E]"
                  >
                    {copy.signIn}
                  </button>
                </div>
              ) : orders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  No transport orders found for your account yet. Accept a load or bid in Loads to begin.
                </div>
              ) : (
                orders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono font-semibold text-[#0F766E]">
                          {order.tracking_code} · {copy.statusLabels[order.status] || order.status}
                        </p>
                        <h3 className="text-base font-bold text-slate-900 mt-0.5">{order.cargo_title}</h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {order.origin_city} → {order.destination_city} · Plate {order.plate_number}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-bold text-slate-900 tabular-nums font-mono">
                          ETB {order.agreed_price_etb.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Escrow: {order.payment_status || 'Unpaid'}
                        </div>
                      </div>
                    </div>

                    {deliverOrderId === order.id && (
                      <form onSubmit={handleDeliverOrder} className="pt-3 border-t border-slate-100 space-y-3">
                        <input
                          type="text"
                          required
                          value={receiverName}
                          onChange={(e) => setReceiverName(e.target.value)}
                          placeholder="Receiver full name (proof of delivery)"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="min-h-[44px] flex-1 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                          >
                            Confirm Delivery
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeliverOrderId(null)}
                            className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      {user.role === 'driver' && order.status === 'assigned' && (
                        <button
                          type="button"
                          onClick={() => handleConfirmPickup(order.id)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E]"
                        >
                          {copy.confirmPickupBtn}
                        </button>
                      )}
                      {['assigned', 'in_transit', 'arrived'].includes(order.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGpsOrderId(order.id);
                            setActiveTab('gps');
                          }}
                          className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                        >
                          Open GPS Tracker
                        </button>
                      )}
                      {order.status === 'in_transit' && deliverOrderId !== order.id && (
                        <button
                          type="button"
                          onClick={() => setDeliverOrderId(order.id)}
                          className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50"
                        >
                          {copy.confirmDeliveryBtn}
                        </button>
                      )}
                      {user.role === 'shipper' && !order.payment_id && (
                        <button
                          type="button"
                          onClick={() => setPaymentOrder(order)}
                          className="min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
                        >
                          {copy.payEscrowBtn}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: GPS LIVE */}
          {activeTab === 'gps' && (
            <div className="space-y-4">
              {!user ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
                  <MapPin className="w-8 h-8 text-[#0F766E] mx-auto" />
                  <h2 className="text-lg font-bold text-slate-900">Sign In for Mobile GPS Telemetry</h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Drivers can transmit live phone GPS coordinates or queue offline coordinates; shippers can track assigned deliveries.
                  </p>
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="min-h-[44px] px-6 rounded-xl bg-[#0F766E] text-white text-sm font-semibold"
                  >
                    {copy.signIn}
                  </button>
                </div>
              ) : (
                <>
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">Mobile GPS Telemetry</h2>
                        <p className="text-xs text-slate-500">
                          Captures device GPS &amp; queues offline pings automatically when signal drops.
                        </p>
                      </div>
                      <span className="text-xs font-mono text-slate-600 tabular-nums">
                        Offline Queue: {offlineQueue.length}
                      </span>
                    </div>

                    {orders.length > 0 ? (
                      <>
                        <select
                          value={selectedGpsOrderId}
                          onChange={(e) => setSelectedGpsOrderId(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                        >
                          {orders.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.tracking_code} — {o.origin_city} → {o.destination_city} ({o.status})
                            </option>
                          ))}
                        </select>

                        {user.role === 'driver' && (
                          <div className="flex flex-wrap gap-3">
                            <button
                              type="button"
                              disabled={gpsBusy}
                              onClick={() => captureAndSendMobileGps(false)}
                              className="min-h-[44px] flex-1 px-4 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] disabled:opacity-60"
                            >
                              {gpsBusy ? 'Acquiring GPS...' : 'Send Phone GPS Now'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAutoTrackingActive((v) => !v)}
                              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                                autoTrackingActive
                                  ? 'bg-red-600 text-white hover:bg-red-700'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                            >
                              {autoTrackingActive ? 'Stop 15s Auto GPS' : 'Start 15s Auto GPS'}
                            </button>
                            {offlineQueue.length > 0 && (
                              <button
                                type="button"
                                disabled={gpsBusy || !isOnline}
                                onClick={handleFlushOfflineQueue}
                                className="min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50"
                              >
                                Sync {offlineQueue.length} Offline
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No active orders yet. Assign or accept a cargo load to record GPS breadcrumbs.
                      </p>
                    )}
                  </div>

                  {activeGpsOrder && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">
                          {activeGpsOrder.tracking_code} Route Map
                        </span>
                        <button
                          type="button"
                          onClick={() => loadGpsTrail(activeGpsOrder.id)}
                          className="inline-flex items-center gap-1 text-[#0F766E] font-semibold"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Refresh
                        </button>
                      </div>
                      <EthiopiaCorridorMap
                        originCity={activeGpsOrder.origin_city}
                        originLat={activeGpsOrder.origin_lat}
                        originLng={activeGpsOrder.origin_lng}
                        destinationCity={activeGpsOrder.destination_city}
                        destinationLat={activeGpsOrder.destination_lat}
                        destinationLng={activeGpsOrder.destination_lng}
                        trackingCode={activeGpsOrder.tracking_code}
                        gpsTrail={gpsTrail}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 4: PAY & ACCOUNT */}
          {activeTab === 'account' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {user ? user.fullName : 'Guest Mode'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {user
                        ? `${user.role.toUpperCase()} · ${user.email} · ${user.isVerified ? 'Verified' : 'Pending Review'}`
                        : 'Sign in to manage ETB escrow payments, vehicles, and notifications.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeLang(lang === 'en' ? 'am' : 'en')}
                    className="min-h-[44px] inline-flex items-center gap-2 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Globe className="w-4 h-4 text-[#0F766E]" />
                    <span>{lang === 'en' ? 'አማርኛ' : 'English'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-3">
                  {user ? (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      {copy.signOut}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="min-h-[44px] px-5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E]"
                    >
                      {copy.signIn}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenAdmin}
                    className="min-h-[44px] px-5 rounded-xl border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50"
                  >
                    {copy.navAdmin}
                  </button>
                </div>
              </div>

              {user && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">ETB Escrow Payments ({payments.length})</h3>
                  {payments.length === 0 ? (
                    <p className="text-xs text-slate-500">No payments recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {payments.map((p) => (
                        <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              {p.tracking_code || p.order_id} · {p.provider.toUpperCase()}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {p.provider_tx_ref} · Status: {p.status}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                              ETB {p.amount_etb.toLocaleString()}
                            </span>
                            {(p.provider === 'chapa' || p.provider === 'telebirr') &&
                              p.status === 'pending_verification' && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayment(p.id)}
                                  className="min-h-[36px] px-3 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                                >
                                  Verify
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Rail: Installable Mobile App + Native Android Client Card (4 cols on desktop) */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Install on Your Phone</h2>
                <p className="text-xs text-slate-500">Android Chrome &amp; iOS Safari Home Screen App</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Install NOC Freight as a standalone mobile app with offline hub caching, one-tap phone GPS pings, and instant ETB escrow notifications.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <PWAInstallButton label="Install Mobile App" showGuideFallback />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.origin + '/mobile');
                  setCopiedUrl(true);
                  window.setTimeout(() => setCopiedUrl(false), 2000);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedUrl ? <CheckCircle2 className="w-4 h-4 text-[#0F766E]" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Native Android App (Kotlin)</h2>
                <p className="text-xs text-slate-500">Background Foreground GPS &amp; Offline Sync</p>
              </div>
            </div>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
              <li>Source module located in <code className="font-mono">android/</code> (Jetpack Compose).</li>
              <li>Uses <code className="font-mono">NocLocationService</code> + <code className="font-mono">FusedLocationProviderClient</code>.</li>
              <li>Shares the exact same <code className="font-mono">/api/v1</code> backend &amp; PostgreSQL database.</li>
              <li>USB &amp; Android Studio guide in <code className="font-mono">docs/WINDOWS10_SETUP_AND_DEPLOYMENT.md</code>.</li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Shared Modals */}
      <CargoDetailModal
        cargoId={selectedCargoId}
        onClose={() => setSelectedCargoId(null)}
        user={user}
        lang={lang}
        onRequireAuth={onRequireAuth}
        onUpdated={() => {
          loadData();
        }}
      />
      <PostCargoModal
        open={postModalOpen}
        onClose={() => setPostModalOpen(false)}
        lang={lang}
        onCreated={() => {
          loadData();
        }}
      />
      <EthiopianPaymentModal
        order={paymentOrder}
        onClose={() => setPaymentOrder(null)}
        onPaid={() => {
          loadData();
        }}
      />
    </div>
  );
};
