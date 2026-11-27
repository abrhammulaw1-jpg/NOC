import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  Search,
  Smartphone,
  Star,
  Truck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { PWAInstallButton } from '../mobile/PWAInstallControls.tsx';
import { ApiError, apiRequest, useNocRealtime } from '../shared/api.ts';
import type { RealtimeStatus } from '../shared/api.ts';
import { ALL_ETHIOPIAN_CITIES, ETHIOPIA_REGIONS } from '../shared/ethiopiaLocations.ts';
import { t } from '../shared/i18n.ts';
import type {
  CargoRequest,
  GatewayConfigStatus,
  GpsLog,
  Language,
  NotificationItem,
  PaymentRecord,
  ReviewItem,
  TransactionRecord,
  TransportOrder,
  UserBundle,
} from '../shared/types.ts';
import { EthiopiaCorridorMap } from './EthiopiaCorridorMap.tsx';
import {
  CargoDetailModal,
  EthiopianPaymentModal,
  PostCargoModal,
} from './AuthAndCargoModals.tsx';

interface PublicMarketplaceProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  user: UserBundle | null;
  onRefreshUser: () => Promise<void>;
  onRequireAuth: () => void;
  activeSection: 'marketplace' | 'corridors' | 'track' | 'workspace';
  onNavigateSection: (sec: 'marketplace' | 'corridors' | 'track' | 'workspace') => void;
  openPostCargoSignal: number;
  onOpenPostCargo?: () => void;
  onOpenMobileApp?: () => void;
}

export const PublicMarketplace: React.FC<PublicMarketplaceProps> = ({
  lang,
  onChangeLang,
  user,
  onRefreshUser,
  onRequireAuth,
  activeSection,
  onNavigateSection,
  openPostCargoSignal,
  onOpenPostCargo,
  onOpenMobileApp,
}) => {
  const copy = t(lang);
  const [cargoList, setCargoList] = useState<CargoRequest[]>([]);
  const [loadingCargo, setLoadingCargo] = useState(true);
  const [cargoError, setCargoError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Cargo & Modals
  const [selectedCargoId, setSelectedCargoId] = useState<string | null>(null);
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<TransportOrder | null>(null);

  // Tracking lookup
  const [trackingCodeInput, setTrackingCodeInput] = useState('NOC-ET-8421');
  const [trackedOrder, setTrackedOrder] = useState<TransportOrder | null>(null);
  const [trackedGpsTrail, setTrackedGpsTrail] = useState<GpsLog[]>([]);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');

  // Connection & Telemetry/Payment feedback
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [workspaceNotice, setWorkspaceNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );
  const [gpsSubmittingOrderId, setGpsSubmittingOrderId] = useState<string | null>(null);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);

  // Authenticated Workspace State
  const [workspaceTab, setWorkspaceTab] = useState<'orders' | 'vehicles' | 'payments' | 'notifications'>('orders');
  const [orders, setOrders] = useState<TransportOrder[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);

  // Vehicle registration form (Driver)
  const [newPlate, setNewPlate] = useState('');
  const [newVehicleType, setNewVehicleType] = useState<'dry_van' | 'flatbed' | 'refrigerated' | 'container_chassis'>('flatbed');
  const [newMakeModel, setNewMakeModel] = useState('');
  const [newCapacity, setNewCapacity] = useState('25');

  // Delivery confirmation inline state
  const [deliverOrderId, setDeliverOrderId] = useState<string | null>(null);
  const [receiverName, setReceiverName] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');

  // Image error fallback flags
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [corridorImgFailed, setCorridorImgFailed] = useState(false);
  const [fleetImgFailed, setFleetImgFailed] = useState(false);

  const loadMarketplace = async () => {
    setLoadingCargo(true);
    setCargoError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (regionFilter !== 'all') qs.set('region', regionFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      const [cargoRes, reviewsRes] = await Promise.all([
        apiRequest<{ cargo: CargoRequest[] }>(`/cargo?${qs.toString()}`),
        apiRequest<{ reviews: ReviewItem[] }>('/reviews'),
      ]);
      setCargoList(cargoRes.cargo);
      setReviews(reviewsRes.reviews);
    } catch (err) {
      setCargoError(err instanceof Error ? err.message : 'Unable to load cargo marketplace.');
    } finally {
      setLoadingCargo(false);
    }
  };

  const loadWorkspace = async () => {
    if (!user) return;
    try {
      const [ordersRes, payRes, notifRes] = await Promise.all([
        apiRequest<{ orders: TransportOrder[] }>('/orders'),
        apiRequest<{ payments: PaymentRecord[]; transactions: TransactionRecord[] }>('/payments'),
        apiRequest<{ notifications: NotificationItem[] }>('/notifications'),
      ]);
      setOrders(ordersRes.orders);
      setPayments(payRes.payments);
      setTransactions(payRes.transactions);
      setNotifications(notifRes.notifications);
    } catch (err) {
      setWorkspaceNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to refresh workspace.',
      });
    }
  };

  const lookupTrackingCode = async (code: string) => {
    if (!code.trim()) return;
    setTrackError('');
    setTrackLoading(true);
    try {
      const res = await apiRequest<{ order: TransportOrder; gpsTrail: GpsLog[] }>(
        `/tracking/code/${encodeURIComponent(code.trim())}`
      );
      setTrackedOrder(res.order);
      setTrackedGpsTrail(res.gpsTrail);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Tracking code not found.');
      setTrackedOrder(null);
      setTrackedGpsTrail([]);
    } finally {
      setTrackLoading(false);
    }
  };

  useEffect(() => {
    loadMarketplace();
  }, [statusFilter, regionFilter]);

  useEffect(() => {
    lookupTrackingCode('NOC-ET-8421');
  }, []);

  useEffect(() => {
    if (user) {
      loadWorkspace();
    } else {
      setOrders([]);
      setPayments([]);
      setTransactions([]);
      setNotifications([]);
    }
  }, [user?.id]);

  useEffect(() => {
    if (openPostCargoSignal > 0) {
      if (!user) {
        onRequireAuth();
      } else if (user.role === 'shipper' || user.role === 'admin') {
        setPostModalOpen(true);
      } else {
        onNavigateSection('workspace');
      }
    }
  }, [openPostCargoSignal]);

  useNocRealtime(
    user,
    (event) => {
      if (
        event.type === 'cargo:created' ||
        event.type === 'bid:created' ||
        event.type === 'bid:accepted' ||
        event.type === 'order:updated'
      ) {
        loadMarketplace();
        if (user) loadWorkspace();
      }
      if (event.type === 'gps:updated') {
        const ping = event.payload.ping as GpsLog | undefined;
        if (ping && trackedOrder && ping.order_id === trackedOrder.id) {
          setTrackedGpsTrail((prev) => [...prev, ping]);
        }
        if (user) loadWorkspace();
      }
      if (event.type === 'payment:updated' || event.type === 'notification:new') {
        if (user) loadWorkspace();
      }
    },
    (status) => setRealtimeStatus(status)
  );

  const handleConfirmPickup = async (orderId: string) => {
    setWorkspaceNotice(null);
    try {
      await apiRequest(`/orders/${orderId}/pickup`, { method: 'POST' });
      setWorkspaceNotice({ kind: 'success', text: 'Pickup confirmed. Order is now In Transit.' });
      await loadWorkspace();
      await loadMarketplace();
    } catch (err) {
      setWorkspaceNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not confirm pickup.',
      });
    }
  };

  const handleConfirmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverOrderId) return;
    setWorkspaceNotice(null);
    try {
      await apiRequest(`/orders/${deliverOrderId}/deliver`, {
        method: 'POST',
        body: JSON.stringify({ receiverName, deliveryNotes }),
      });
      setDeliverOrderId(null);
      setReceiverName('');
      setDeliveryNotes('');
      setWorkspaceNotice({ kind: 'success', text: 'Delivery confirmation recorded.' });
      await loadWorkspace();
      await loadMarketplace();
    } catch (err) {
      setWorkspaceNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not record delivery.',
      });
    }
  };

  const submitGpsCoordinates = async (
    order: TransportOrder,
    coords: {
      lat: number;
      lng: number;
      speedKmh: number;
      headingDeg: number;
      accuracyMeters?: number;
      locationLabel: string;
      source: 'device_gps' | 'web_dispatch';
    }
  ) => {
    await apiRequest('/tracking/ping', {
      method: 'POST',
      body: JSON.stringify({
        orderId: order.id,
        lat: coords.lat,
        lng: coords.lng,
        speedKmh: coords.speedKmh,
        headingDeg: coords.headingDeg,
        accuracyMeters: coords.accuracyMeters,
        locationLabel: coords.locationLabel,
        source: coords.source,
      }),
    });
    if (trackedOrder?.tracking_code === order.tracking_code) {
      await lookupTrackingCode(order.tracking_code);
    }
    await loadWorkspace();
  };

  const handleSendGpsPing = async (order: TransportOrder, useCorridorFallback = false) => {
    setWorkspaceNotice(null);
    setGpsSubmittingOrderId(order.id);

    if (useCorridorFallback || typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      try {
        const oLat = order.origin_lat ?? 8.5867;
        const oLng = order.origin_lng ?? 39.1211;
        const dLat = order.destination_lat ?? 9.6009;
        const dLng = order.destination_lng ?? 41.8501;
        const step = 0.35 + Math.random() * 0.45;
        const lat = Number((oLat + (dLat - oLat) * step).toFixed(4));
        const lng = Number((oLng + (dLng - oLng) * step).toFixed(4));
        await submitGpsCoordinates(order, {
          lat,
          lng,
          speedKmh: Math.round(58 + Math.random() * 20),
          headingDeg: 65,
          locationLabel: `${order.origin_city}–${order.destination_city} Dispatch Checkpoint`,
          source: 'web_dispatch',
        });
        setWorkspaceNotice({
          kind: 'info',
          text: `Corridor checkpoint synced (${lat.toFixed(4)}, ${lng.toFixed(4)}) for ${order.tracking_code}.`,
        });
      } catch (err) {
        setWorkspaceNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Failed to send corridor ping.',
        });
      } finally {
        setGpsSubmittingOrderId(null);
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const speedKmh =
            typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : 0;
          const headingDeg =
            typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
              ? Math.round(pos.coords.heading)
              : 0;
          await submitGpsCoordinates(order, {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            speedKmh,
            headingDeg,
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            locationLabel: `Browser Device GPS (±${Math.round(pos.coords.accuracy || 0)}m)`,
            source: 'device_gps',
          });
          setWorkspaceNotice({
            kind: 'success',
            text: `Live device GPS synced (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}) for ${order.tracking_code}.`,
          });
        } catch (err) {
          setWorkspaceNotice({
            kind: 'error',
            text: err instanceof Error ? err.message : 'Failed to upload GPS coordinates.',
          });
        } finally {
          setGpsSubmittingOrderId(null);
        }
      },
      (geoErr) => {
        setGpsSubmittingOrderId(null);
        const reason =
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Location permission denied in browser.'
            : geoErr.code === geoErr.POSITION_UNAVAILABLE
            ? 'GPS / device location is unavailable or turned off.'
            : 'GPS acquisition timed out.';
        setWorkspaceNotice({
          kind: 'error',
          text: `${reason} Enable browser location or use "Corridor Checkpoint" fallback.`,
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  };

  const handleVerifyGatewayPayment = async (paymentId: string) => {
    setVerifyingPaymentId(paymentId);
    setWorkspaceNotice(null);
    try {
      const res = await apiRequest<{
        payment: PaymentRecord;
        verification: { verified: boolean; gatewayStatus: string };
      }>(`/payments/${paymentId}/verify-gateway`, { method: 'POST' });
      setWorkspaceNotice({
        kind: res.verification.verified ? 'success' : 'info',
        text: `Gateway status for ${res.payment.provider_tx_ref}: ${res.verification.gatewayStatus.toUpperCase()} (${res.payment.status}).`,
      });
      await loadWorkspace();
    } catch (err) {
      if (err instanceof ApiError && err.missingEnvVars?.length) {
        setWorkspaceNotice({
          kind: 'error',
          text: `${err.message} Missing: ${err.missingEnvVars.join(', ')}`,
        });
      } else {
        setWorkspaceNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Gateway verification failed.',
        });
      }
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          plateNumber: newPlate,
          vehicleType: newVehicleType,
          makeModel: newMakeModel,
          year: 2022,
          capacityTons: Number(newCapacity),
          insuranceExpiry: '2027-12-31',
        }),
      });
      setNewPlate('');
      setNewMakeModel('');
      await onRefreshUser();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-16 pb-20">
      {/* Sub-Toolbar: Language Toggle & Workspace Switcher (keeps Top Bar strictly 3-zone) */}
      <div className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Addis Ababa</span>
            <span aria-hidden="true">·</span>
            <span>Modjo Dry Port</span>
            <span aria-hidden="true">·</span>
            <span>Djibouti Corridor</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              {realtimeStatus === 'offline' ? (
                <WifiOff className="w-3.5 h-3.5 text-red-600" />
              ) : (
                <Wifi
                  className={`w-3.5 h-3.5 ${
                    realtimeStatus === 'connected' ? 'text-[#0F766E]' : 'text-amber-600'
                  }`}
                />
              )}
              <span>
                {realtimeStatus === 'connected'
                  ? 'Live Sync Connected'
                  : realtimeStatus === 'offline'
                  ? 'Offline'
                  : 'Reconnecting Sync...'}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <PWAInstallButton label={copy.installMobileApp} compact />

            {onOpenMobileApp && (
              <button
                type="button"
                onClick={onOpenMobileApp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>{copy.navMobileApp}</span>
              </button>
            )}

            {onOpenPostCargo && (
              <button
                type="button"
                onClick={onOpenPostCargo}
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                {copy.navPostCargo}
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={() =>
                  onNavigateSection(activeSection === 'workspace' ? 'marketplace' : 'workspace')
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeSection === 'workspace'
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
              >
                {activeSection === 'workspace' ? copy.navMarketplace : copy.workspaceTitle}
              </button>
            )}

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md" role="group" aria-label="Language switcher">
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('am')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  lang === 'am' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                አማርኛ
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Authenticated Workspace View */}
      {activeSection === 'workspace' && user ? (
        <section className="max-w-7xl mx-auto px-6 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {user.role.toUpperCase()} · {user.email} · {user.isVerified ? 'Verified Account' : 'Verification Pending'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                {copy.workspaceTitle} — {user.fullName}
              </h1>
            </div>
            {(user.role === 'shipper' || user.role === 'admin') && (
              <button
                type="button"
                onClick={() => setPostModalOpen(true)}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg whitespace-nowrap shrink-0"
              >
                {copy.heroPrimaryCta}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
            {(
              [
                { id: 'orders', label: `${copy.ordersTab} (${orders.length})` },
                ...(user.role === 'driver' ? [{ id: 'vehicles', label: `${copy.vehiclesTab} (${user.vehicles.length})` }] : []),
                { id: 'payments', label: `${copy.paymentsTab} (${payments.length})` },
                { id: 'notifications', label: `${copy.notificationsTab} (${notifications.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setWorkspaceTab(tab.id as typeof workspaceTab)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  workspaceTab === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {workspaceNotice && (
            <div
              className={`p-3.5 text-sm rounded-xl border flex items-center justify-between gap-3 ${
                workspaceNotice.kind === 'error'
                  ? 'text-red-800 bg-red-50 border-red-200'
                  : workspaceNotice.kind === 'success'
                  ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
                  : 'text-slate-800 bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {workspaceNotice.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{workspaceNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setWorkspaceNotice(null)}
                className="text-xs underline whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}

          {workspaceTab === 'orders' && (
            <div className="space-y-4">
              {orders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <p className="text-sm text-slate-600">
                    No active transport orders yet. Browse open marketplace loads or post cargo to begin.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {orders.map((order) => (
                    <div key={order.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-tabular">
                            <span className="font-semibold text-slate-900">{order.tracking_code}</span>
                            <span aria-hidden="true">·</span>
                            <span>{order.origin_city} → {order.destination_city}</span>
                            <span aria-hidden="true">·</span>
                            <span>{copy.statusLabels[order.status] || order.status}</span>
                          </div>
                          <h3 className="text-lg font-semibold text-slate-900 mt-1">{order.cargo_title}</h3>
                          <p className="text-xs text-slate-500 mt-1">
                            Driver: {order.driver_name} ({order.plate_number}) · Shipper: {order.shipper_company || order.shipper_name}
                          </p>
                          {typeof order.driver_current_lat === 'number' && typeof order.driver_current_lng === 'number' && (
                            <p className="text-xs text-[#0F766E] font-mono-tabular mt-1">
                              Driver Last GPS: {order.driver_current_lat.toFixed(4)}, {order.driver_current_lng.toFixed(4)}
                              {order.driver_last_gps_at
                                ? ` · ${new Date(order.driver_last_gps_at).toLocaleTimeString()}`
                                : ''}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                            ETB {order.agreed_price_etb.toLocaleString()}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Payment: {order.payment_status ? `${order.payment_provider?.toUpperCase()} (${order.payment_status})` : 'Unfunded'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
                        {user.role === 'driver' && order.status === 'assigned' && (
                          <button
                            type="button"
                            onClick={() => handleConfirmPickup(order.id)}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg whitespace-nowrap"
                          >
                            {copy.confirmPickupBtn}
                          </button>
                        )}
                        {user.role === 'driver' && ['assigned', 'in_transit', 'pickup_confirmed'].includes(order.status) && (
                          <>
                            <button
                              type="button"
                              disabled={gpsSubmittingOrderId === order.id}
                              onClick={() => handleSendGpsPing(order, false)}
                              className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-60"
                            >
                              {gpsSubmittingOrderId === order.id ? 'Acquiring GPS...' : copy.sendGpsPingBtn}
                            </button>
                            <button
                              type="button"
                              disabled={gpsSubmittingOrderId === order.id}
                              onClick={() => handleSendGpsPing(order, true)}
                              className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                            >
                              Corridor Checkpoint
                            </button>
                          </>
                        )}
                        {['in_transit', 'pickup_confirmed', 'arrived', 'assigned'].includes(order.status) && (
                          <button
                            type="button"
                            onClick={() => setDeliverOrderId(order.id)}
                            className="px-3.5 py-2 text-xs font-semibold text-slate-900 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                          >
                            {copy.confirmDeliveryBtn}
                          </button>
                        )}
                        {(user.role === 'shipper' || user.role === 'admin') && !order.payment_id && (
                          <button
                            type="button"
                            onClick={() => setPaymentOrder(order)}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
                          >
                            {copy.payEscrowBtn}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setTrackingCodeInput(order.tracking_code);
                            lookupTrackingCode(order.tracking_code);
                            onNavigateSection('track');
                          }}
                          className="px-3.5 py-2 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
                        >
                          View GPS Trail
                        </button>
                      </div>

                      {deliverOrderId === order.id && (
                        <form onSubmit={handleConfirmDelivery} className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            required
                            value={receiverName}
                            onChange={(e) => setReceiverName(e.target.value)}
                            placeholder="Receiver full name"
                            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                          <input
                            value={deliveryNotes}
                            onChange={(e) => setDeliveryNotes(e.target.value)}
                            placeholder="Condition & weighbridge notes"
                            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                          <div className="flex gap-2">
                            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg">
                              Save Proof
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeliverOrderId(null)}
                              className="px-3 py-2 text-xs text-slate-600 border border-slate-200 rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {workspaceTab === 'vehicles' && user.role === 'driver' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                {user.vehicles.map((v) => (
                  <div key={v.id} className="p-5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 font-mono-tabular">
                        {v.plate_number} · {v.make_model}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {v.vehicle_type} · {v.capacity_tons} tons · Inspection: {v.inspection_status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddVehicle} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
                <h3 className="text-sm font-semibold text-slate-900">Register Fleet Vehicle</h3>
                <input
                  required
                  value={newPlate}
                  onChange={(e) => setNewPlate(e.target.value)}
                  placeholder="Plate No. (ET-3-11209-AA)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  required
                  value={newMakeModel}
                  onChange={(e) => setNewMakeModel(e.target.value)}
                  placeholder="Make & Model (Sinotruk HOWO)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newVehicleType}
                    onChange={(e) => setNewVehicleType(e.target.value as typeof newVehicleType)}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="flatbed">Flatbed</option>
                    <option value="dry_van">Dry Van</option>
                    <option value="refrigerated">Refrigerated</option>
                    <option value="container_chassis">Chassis</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={newCapacity}
                    onChange={(e) => setNewCapacity(e.target.value)}
                    placeholder="Tons"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg">
                  Add Vehicle
                </button>
              </form>
            </div>
          )}

          {workspaceTab === 'payments' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">Escrow Settlements</h3>
                </div>
                <div className="divide-y divide-slate-200">
                  {payments.length === 0 ? (
                    <p className="p-5 text-sm text-slate-500">No payments recorded yet.</p>
                  ) : (
                    payments.map((p) => (
                      <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-slate-900 font-mono-tabular">
                            {p.tracking_code} · {p.provider.toUpperCase()}
                          </p>
                          <p className="text-xs text-slate-500">
                            Ref {p.provider_tx_ref} · Status: {p.status}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {p.checkout_url && p.status === 'pending_verification' && (
                              <a
                                href={p.checkout_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                              >
                                <span>Open Checkout</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            {p.provider !== 'bank_transfer' &&
                              ['pending_verification', 'failed'].includes(p.status) && (
                                <button
                                  type="button"
                                  disabled={verifyingPaymentId === p.id}
                                  onClick={() => handleVerifyGatewayPayment(p.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>{verifyingPaymentId === p.id ? 'Checking...' : 'Verify Status'}</span>
                                </button>
                              )}
                          </div>
                        </div>
                        <p className="text-sm font-bold text-slate-900 font-mono-tabular">
                          ETB {p.amount_etb.toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">ETB Transaction Ledger</h3>
                </div>
                <div className="divide-y divide-slate-200">
                  {transactions.length === 0 ? (
                    <p className="p-5 text-sm text-slate-500">No ledger entries yet.</p>
                  ) : (
                    transactions.map((tx) => (
                      <div key={tx.id} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{tx.description}</p>
                          <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                            {tx.reference_code} · {tx.tx_type}
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 font-mono-tabular">
                          ETB {tx.amount_etb.toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {workspaceTab === 'notifications' && (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {notifications.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="p-5 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <Bell className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {lang === 'am' ? n.title_am : n.title_en}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {lang === 'am' ? n.body_am : n.body_en}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-slate-400 font-mono-tabular whitespace-nowrap">
                      {new Date(n.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* HERO SECTION */}
          <section className="max-w-7xl mx-auto px-6 pt-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-6">
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-[#0F766E]">
                    {lang === 'am'
                      ? '14 ክልሎች እና የከተማ መስተዳድሮች · ከ75 በላይ ከተሞች'
                      : 'All 14 Ethiopian Regions & Chartered Cities · 75+ Freight Hubs'}
                  </p>
                  <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 tracking-tight leading-[1.1] text-balance">
                    {copy.heroTitle}
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                    {copy.heroSubtitle}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) onRequireAuth();
                      else setPostModalOpen(true);
                    }}
                    className="px-5 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <span>{copy.heroPrimaryCta}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#marketplace-board"
                    className="px-5 py-3 text-sm font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {copy.heroSecondaryCta}
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                  {heroImgFailed ? (
                    <div className="h-full min-h-[300px] flex flex-col items-center justify-center p-8 text-slate-300">
                      <Truck className="w-12 h-12 mb-3 text-teal-400" />
                      <p className="text-sm font-medium">Addis–Adama Freight Corridor</p>
                    </div>
                  ) : (
                    <img
                      src="/src/assets/images/hero_ethiopia_freight_1795793915077.jpg"
                      alt="Heavy freight transport truck on the Addis Ababa to Adama expressway"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Full-width 4-Column Corridor Proof Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8 pt-6 border-t border-slate-200">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Active Marketplace Loads</p>
                <p className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">{cargoList.length}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">
                  {lang === 'am' ? 'የተሸፈኑ የኢትዮጵያ ከተሞች' : 'Supported Ethiopian Hubs'}
                </p>
                <p className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">
                  {ETHIOPIA_REGIONS.length} Regions · {ALL_ETHIOPIAN_CITIES.length} Cities
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Settlement Currency</p>
                <p className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">ETB Escrow</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Connected Platforms</p>
                <p className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">Web · Android · Admin</p>
              </div>
            </div>
          </section>

          {/* LIVE CARGO MARKETPLACE */}
          <section id="marketplace-board" className="max-w-7xl mx-auto px-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">{copy.marketplaceTitle}</h2>
                <p className="text-sm text-slate-600 mt-1">{copy.marketplaceDesc}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label={lang === 'am' ? 'በክልል ይምረጡ' : 'Filter by Ethiopian Region'}
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                >
                  <option value="all">{lang === 'am' ? 'ሁሉም ክልሎች (14)' : 'All Regions (14)'}</option>
                  {ETHIOPIA_REGIONS.map((reg) => (
                    <option key={reg.id} value={reg.nameEn}>
                      {lang === 'am' ? `${reg.nameAm} (${reg.nameEn})` : reg.nameEn}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadMarketplace()}
                    placeholder={copy.searchPlaceholder}
                    className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg w-60 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadMarketplace}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  Filter
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
              {[
                { id: 'all', label: copy.filterAll },
                { id: 'open', label: copy.filterOpen },
                { id: 'bidding', label: copy.filterBidding },
                { id: 'in_transit', label: copy.filterInTransit },
                { id: 'completed', label: copy.filterCompleted },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {cargoError && (
              <div className="p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
                {cargoError}
              </div>
            )}

            {loadingCargo ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-52 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : cargoList.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <Package className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm text-slate-600">No cargo requests match your current filter.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {cargoList.map((cargo) => (
                  <article
                    key={cargo.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5 hover:border-slate-300 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{cargo.cargo_type}</span>
                        <span>{copy.statusLabels[cargo.status] || cargo.status}</span>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 leading-snug">{cargo.title}</h3>

                      <div className="flex items-start gap-2 text-xs text-slate-600">
                        <MapPin className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                        <span>
                          {cargo.origin_city} ({cargo.origin_region}) → {cargo.destination_city} ({cargo.destination_region})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular whitespace-nowrap">{cargo.distance_km} km</span>
                      </div>

                      <p className="text-xs text-slate-500 line-clamp-2">{cargo.description}</p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex items-end justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          {cargo.weight_tons}t · {cargo.pickup_date}
                        </p>
                        <p className="text-base font-bold text-slate-900 font-mono-tabular mt-0.5">
                          ETB {cargo.budget_etb.toLocaleString()}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedCargoId(cargo.id)}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg whitespace-nowrap shrink-0"
                      >
                        {copy.viewBidsBtn} ({cargo.pending_bids_count ?? 0})
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* NATIONAL CORRIDOR TELEMETRY & LIVE SHIPMENT TRACKING */}
          <section id="track-section" className="max-w-7xl mx-auto px-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">{copy.corridorNetworkTitle}</h2>
                <p className="text-sm text-slate-600 mt-1">{copy.corridorNetworkDesc}</p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  lookupTrackingCode(trackingCodeInput);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative">
                  <Navigation className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={trackingCodeInput}
                    onChange={(e) => setTrackingCodeInput(e.target.value)}
                    placeholder={copy.trackPlaceholder}
                    className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular w-60"
                  />
                </div>
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg whitespace-nowrap disabled:opacity-60"
                >
                  {trackLoading ? 'Locating...' : copy.trackBtn}
                </button>
              </form>
            </div>

            {trackError && (
              <div className="p-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                {trackError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-8">
                <EthiopiaCorridorMap
                  originCity={trackedOrder?.origin_city}
                  destinationCity={trackedOrder?.destination_city}
                  originLat={trackedOrder?.origin_lat}
                  originLng={trackedOrder?.origin_lng}
                  destinationLat={trackedOrder?.destination_lat}
                  destinationLng={trackedOrder?.destination_lng}
                  gpsTrail={trackedGpsTrail}
                  trackingCode={trackedOrder?.tracking_code}
                />
              </div>

              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                {trackLoading ? (
                  <p className="text-sm text-slate-500">Fetching GPS telemetry from shared database...</p>
                ) : trackedOrder ? (
                  <>
                    <div className="space-y-3">
                      <p className="text-xs font-medium text-slate-500 font-mono-tabular">
                        {trackedOrder.tracking_code} · {copy.statusLabels[trackedOrder.status] || trackedOrder.status}
                      </p>
                      <h3 className="text-lg font-semibold text-slate-900">{trackedOrder.cargo_title}</h3>
                      <p className="text-xs text-slate-600">
                        Driver: {trackedOrder.driver_name} · {trackedOrder.plate_number}
                      </p>
                      <div className="pt-3 border-t border-slate-100 space-y-2.5 max-h-56 overflow-y-auto">
                        {trackedGpsTrail.map((pt) => (
                          <div key={pt.id} className="flex items-start justify-between gap-2 text-xs">
                            <div>
                              <p className="font-medium text-slate-800">
                                {pt.location_label}
                                {pt.is_offline_queued ? ' (Offline Synced)' : ''}
                              </p>
                              <p className="text-slate-500 font-mono-tabular">
                                {pt.lat.toFixed(4)}, {pt.lng.toFixed(4)} · {Math.round(pt.speed_kmh)} km/h
                                {pt.accuracy_meters ? ` · ±${Math.round(pt.accuracy_meters)}m` : ''}
                                {typeof pt.battery_pct === 'number' ? ` · ${pt.battery_pct}% bat` : ''}
                              </p>
                            </div>
                            <span className="text-slate-400 font-mono-tabular whitespace-nowrap">
                              {new Date(pt.recorded_at).toLocaleTimeString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
                      Distance: {trackedOrder.distance_km} km · Agreed ETB {trackedOrder.agreed_price_etb.toLocaleString()}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">Enter a tracking code like NOC-ET-8421 to inspect live telemetry.</p>
                )}
              </div>
            </div>
          </section>

          {/* CORRIDOR CAPABILITIES & FLEET PROOF */}
          <section id="corridors-section" className="max-w-7xl mx-auto px-6 space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="h-64 bg-slate-100 overflow-hidden">
                  {corridorImgFailed ? (
                    <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                      Modjo Dry Port & Djibouti Transit Corridor
                    </div>
                  ) : (
                    <img
                      src="/src/assets/images/corridor_djibouti_port_1795793915536.jpg"
                      alt="Inland dry port container yard and transport trucks along the Djibouti corridor"
                      referrerPolicy="no-referrer"
                      onError={() => setCorridorImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="p-6 space-y-2">
                  <p className="text-xs font-medium text-[#0F766E]">01. Dry Port & Export Dispatch</p>
                  <h3 className="text-xl font-bold text-slate-900">
                    Modjo, Dire Dawa & Djibouti Transit Integration
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Shippers publish containerized coffee, sesame, and industrial import loads once and reach verified heavy chassis operators across desktop web and Android simultaneously.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="h-64 bg-slate-100 overflow-hidden">
                  {fleetImgFailed ? (
                    <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                      Refrigerated & Flatbed Fleet
                    </div>
                  ) : (
                    <img
                      src="/src/assets/images/fleet_cold_chain_1795793916088.jpg"
                      alt="Refrigerated box truck and flatbed vehicle at loading dock"
                      referrerPolicy="no-referrer"
                      onError={() => setFleetImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="p-6 space-y-2">
                  <p className="text-xs font-medium text-[#0F766E]">02. Escrow & Cold-Chain Verification</p>
                  <h3 className="text-xl font-bold text-slate-900">
                    Chapa, Telebirr & Bank Transfer Settlement
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Every ETB deposit is tracked in a unified ledger and released to verified carriers only after signed proof of delivery and admin escrow approval.
                  </p>
                </div>
              </div>
            </div>

            {/* All 14 Ethiopian Regions & Cities Coverage Directory */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#0F766E]">
                    {lang === 'am' ? 'ብሔራዊ የሎጂስቲክስ ሽፋን' : 'National Dispatch Coverage'}
                  </p>
                  <h3 className="text-xl font-bold text-slate-900 mt-0.5">
                    {lang === 'am'
                      ? 'ሁሉም 14 የኢትዮጵያ ክልሎች እና ከተሞች'
                      : `All ${ETHIOPIA_REGIONS.length} Ethiopian Regions & ${ALL_ETHIOPIAN_CITIES.length} Cities`}
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  {lang === 'am'
                    ? 'ክልሉን በመጫን የጭነት ዝርዝሩን ያጣሩ'
                    : 'Click any region to filter live marketplace cargo'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {ETHIOPIA_REGIONS.map((reg) => {
                  const isActive = regionFilter === reg.nameEn;
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => {
                        setRegionFilter(isActive ? 'all' : reg.nameEn);
                        document.getElementById('marketplace-board')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className={`text-left p-4 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-teal-50/70 border-[#0F766E]'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900">
                          {lang === 'am' ? reg.nameAm : reg.nameEn}
                        </h4>
                        <span className="text-xs font-mono-tabular text-slate-500 whitespace-nowrap">
                          {reg.cities.length} {reg.cities.length === 1 ? 'city' : 'cities'}
                        </span>
                      </div>
                      <p className="text-xs text-[#0F766E] font-medium mt-0.5">
                        {lang === 'am' ? `${reg.nameEn} · ዋና ከተማ፡ ${reg.capital}` : `${reg.nameAm} · Capital: ${reg.capital}`}
                      </p>
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                        {reg.cities.map((c) => (lang === 'am' ? c.cityAm : c.city)).join(' · ')}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Verified Delivery Reviews */}
            {reviews.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-lg font-semibold text-slate-900">{copy.reviewsTitle}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono-tabular font-semibold text-slate-800">{rev.tracking_code}</span>
                        <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                          {rev.rating}.0
                        </span>
                      </div>
                      <p className="text-sm text-slate-700">{rev.comment}</p>
                      <p className="text-xs text-slate-500">
                        {rev.reviewer_name} → {rev.reviewee_name}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* Modals */}
      <PostCargoModal
        open={postModalOpen}
        onClose={() => setPostModalOpen(false)}
        onCreated={() => {
          loadMarketplace();
          loadWorkspace();
        }}
        lang={lang}
      />

      <CargoDetailModal
        cargoId={selectedCargoId}
        user={user}
        lang={lang}
        onClose={() => setSelectedCargoId(null)}
        onUpdated={() => {
          loadMarketplace();
          loadWorkspace();
        }}
        onRequireAuth={() => {
          setSelectedCargoId(null);
          onRequireAuth();
        }}
      />

      <EthiopianPaymentModal
        order={paymentOrder}
        onClose={() => setPaymentOrder(null)}
        onPaid={() => {
          loadWorkspace();
          loadMarketplace();
        }}
      />
    </div>
  );
};
