import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest, setAuthTokens, useNocRealtime } from '../shared/api.ts';
import { t } from '../shared/i18n.ts';
import type {
  ActiveDriverLocation,
  AdminOverviewData,
  Language,
  PaymentRecord,
  TransportOrder,
  UserBundle,
} from '../shared/types.ts';
import { EthiopiaCorridorMap } from '../website/EthiopiaCorridorMap.tsx';

interface AdminDashboardProps {
  lang: Language;
  user: UserBundle | null;
  onAuthenticated: (user: UserBundle) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ lang, user, onAuthenticated }) => {
  const copy = t(lang);
  const [adminStatus, setAdminStatus] = useState<{ envConfigured: boolean; claimed: boolean } | null>(null);
  const [claimEmail, setClaimEmail] = useState('');
  const [claimName, setClaimName] = useState('NOC Chief Dispatcher');
  const [claimPassword, setClaimPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState<'overview' | 'verification' | 'escrow' | 'orders' | 'audit'>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [orders, setOrders] = useState<TransportOrder[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<ActiveDriverLocation | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [loading, setLoading] = useState(false);

  const isAdmin = user?.role === 'admin';

  const loadAdminStatus = async () => {
    try {
      const status = await apiRequest<{ envConfigured: boolean; claimed: boolean }>('/auth/admin/status');
      setAdminStatus(status);
    } catch (err) {
      console.error(err);
    }
  };

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [ov, pay, ord] = await Promise.all([
        apiRequest<AdminOverviewData>('/admin/overview'),
        apiRequest<{ payments: PaymentRecord[] }>('/payments'),
        apiRequest<{ orders: TransportOrder[] }>('/orders'),
      ]);
      setOverview(ov);
      setPayments(pay.payments);
      setOrders(ord.orders);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminStatus();
  }, []);

  useEffect(() => {
    if (isAdmin) loadAdminData();
  }, [isAdmin]);

  useNocRealtime(user, () => {
    if (isAdmin) loadAdminData();
  });

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiRequest<{ accessToken: string; refreshToken: string; user: UserBundle }>(
        '/auth/admin/claim',
        {
          method: 'POST',
          body: JSON.stringify({
            email: claimEmail,
            fullName: claimName,
            password: claimPassword,
          }),
        }
      );
      setAuthTokens(res.accessToken, res.refreshToken);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin setup failed.');
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiRequest<{ accessToken: string; refreshToken: string; user: UserBundle }>(
        '/auth/admin/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: loginEmail || undefined,
            password: loginPassword,
          }),
        }
      );
      setAuthTokens(res.accessToken, res.refreshToken);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
    }
  };

  const handleVerifyPayment = async (paymentId: string) => {
    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(`/payments/${paymentId}/verify`, { method: 'POST' });
      setActionMessage('Payment verified and locked into ETB escrow.');
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleVerifyGateway = async (paymentId: string) => {
    setActionError('');
    setActionMessage('');
    try {
      const res = await apiRequest<{ payment: PaymentRecord; verification: { verified: boolean; gatewayStatus: string } }>(
        `/payments/${paymentId}/verify-gateway`,
        { method: 'POST' }
      );
      setActionMessage(
        `Gateway verification complete: ${res.verification.gatewayStatus.toUpperCase()} (${res.payment.status})`
      );
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gateway verification failed.');
    }
  };

  const handleReleasePayment = async (paymentId: string) => {
    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(`/payments/${paymentId}/release`, { method: 'POST' });
      setActionMessage('Driver payout approved and released.');
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Payout release failed.');
    }
  };

  const handleModerateUser = async (userId: string, patch: { isVerified?: boolean; isActive?: boolean }) => {
    setActionError('');
    try {
      await apiRequest(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setActionMessage('Account status updated.');
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleModerateVehicle = async (vehicleId: string, inspectionStatus: 'approved' | 'rejected') => {
    setActionError('');
    try {
      await apiRequest(`/admin/vehicles/${vehicleId}`, {
        method: 'PATCH',
        body: JSON.stringify({ inspectionStatus }),
      });
      setActionMessage(`Vehicle inspection marked ${inspectionStatus}.`);
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Vehicle update failed.');
    }
  };

  const handleCreateBackup = async () => {
    setActionError('');
    try {
      const res = await apiRequest<{ backup?: { file_name?: string } }>('/admin/backups/snapshot', { method: 'POST' });
      setActionMessage(`Verified snapshot backup created: ${res.backup?.file_name || 'completed'}`);
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await apiRequest<string>('/admin/reports/export');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'noc-logistics-report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'CSV export failed.');
    }
  };

  if (!isAdmin) {
    const showClaimForm = adminStatus && !adminStatus.envConfigured && !adminStatus.claimed;
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {showClaimForm ? copy.adminClaimTitle : copy.adminLoginTitle}
              </h1>
              <p className="text-xs text-slate-500">
                {showClaimForm
                  ? 'First-run setup: claim the primary NOC administrator credential.'
                  : 'Authorized NOC dispatch and escrow administrators only.'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {authError}
            </div>
          )}

          {showClaimForm ? (
            <form onSubmit={handleClaimAdmin} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin Full Name</label>
                <input
                  required
                  value={claimName}
                  onChange={(e) => setClaimName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  placeholder="admin@noc-ethiopia.et"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Admin Password (min 10 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  placeholder="••••••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg"
              >
                Claim Admin Console
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-3">
              {!adminStatus?.envConfigured && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@noc-ethiopia.et"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {adminStatus?.envConfigured ? 'Server Admin Passcode' : 'Admin Password'}
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Unlock Admin Dashboard
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const activeDrivers = overview?.activeDriverLocations || [];

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Admin Control Panel · {user.email} · DB:{' '}
            {overview?.dbEngine === 'postgres' ? 'Cloud PostgreSQL Pool' : 'SQLite Preview Mode'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">{copy.adminPortalTitle}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAdminData}
            className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV Report
          </button>
          <button
            type="button"
            onClick={handleCreateBackup}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            Snapshot Backup
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="p-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between">
          <span>{actionMessage}</span>
          <button type="button" onClick={() => setActionMessage('')} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar */}
        <aside className="lg:col-span-3 space-y-1">
          {(
            [
              { id: 'overview', label: 'Fleet GPS & Corridors', icon: ShieldCheck },
              { id: 'escrow', label: 'ETB Escrow & Releases', icon: Wallet },
              { id: 'verification', label: 'Users & Fleet Verification', icon: Users },
              { id: 'orders', label: 'All Transport Orders', icon: CheckCircle2 },
              { id: 'audit', label: 'Audit Logs & Backups', icon: Database },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                  tab === item.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Panel */}
        <main className="lg:col-span-9 space-y-6">
          {loading && !overview ? (
            <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ) : overview && (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Total Freight GMV</p>
                  <p className="text-xl font-bold text-slate-900 font-mono-tabular mt-1">
                    ETB {overview.metrics.totalGmvEtb.toLocaleString()}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Escrow Held</p>
                  <p className="text-xl font-bold text-amber-700 font-mono-tabular mt-1">
                    ETB {overview.metrics.escrowHeldEtb.toLocaleString()}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Platform Fees (5%)</p>
                  <p className="text-xl font-bold text-[#0F766E] font-mono-tabular mt-1">
                    ETB {overview.metrics.realizedFeesEtb.toLocaleString()}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Active / Open Loads</p>
                  <p className="text-xl font-bold text-slate-900 font-mono-tabular mt-1">
                    {overview.metrics.activeOrdersCount} / {overview.metrics.openCargoCount}
                  </p>
                </div>
              </div>

              {tab === 'overview' && (
                <div className="space-y-6">
                  {/* Live Fleet GPS Telemetry Map */}
                  <div className="space-y-4">
                    <EthiopiaCorridorMap
                      gpsTrail={[]}
                      fleetDrivers={activeDrivers}
                      selectedDriverId={selectedDriver?.driver_id || null}
                      onSelectDriver={(drv) => setSelectedDriver(drv)}
                    />

                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-[#0F766E]" />
                          <h2 className="text-sm font-semibold text-slate-900">
                            Live Driver GPS Coordinates ({activeDrivers.length})
                          </h2>
                        </div>
                        {selectedDriver && (
                          <p className="text-xs text-slate-600 font-mono-tabular">
                            Focused: {selectedDriver.driver_name} ({selectedDriver.current_lat.toFixed(4)},{' '}
                            {selectedDriver.current_lng.toFixed(4)})
                          </p>
                        )}
                      </div>
                      {activeDrivers.length === 0 ? (
                        <p className="p-5 text-sm text-slate-500">
                          No driver GPS coordinates recorded yet. Drivers transmit GPS pings via the Android App or Driver Workspace.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <tr>
                                <th className="text-left px-4 py-2.5 font-medium">Driver / Plate</th>
                                <th className="text-left px-4 py-2.5 font-medium">Status & Trip</th>
                                <th className="text-left px-4 py-2.5 font-medium">Coordinates</th>
                                <th className="text-right px-4 py-2.5 font-medium">Last GPS Ping</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {activeDrivers.map((drv) => (
                                <tr
                                  key={drv.driver_id}
                                  onClick={() => setSelectedDriver(drv)}
                                  className={`cursor-pointer hover:bg-slate-50 ${
                                    selectedDriver?.driver_id === drv.driver_id ? 'bg-teal-50/50' : ''
                                  }`}
                                >
                                  <td className="px-4 py-2.5">
                                    <p className="font-semibold text-slate-900">{drv.driver_name}</p>
                                    <p className="text-slate-500 font-mono-tabular">
                                      {drv.plate_number || 'Unassigned'} · {drv.city}
                                    </p>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <p className="font-medium text-slate-800">{drv.availability_status}</p>
                                    <p className="text-slate-500 font-mono-tabular">
                                      {drv.active_tracking_code || 'Idle'}
                                    </p>
                                  </td>
                                  <td className="px-4 py-2.5 font-mono-tabular text-slate-700">
                                    {drv.current_lat.toFixed(4)}, {drv.current_lng.toFixed(4)}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-mono-tabular text-slate-500">
                                    {drv.last_gps_at ? new Date(drv.last_gps_at).toLocaleString() : 'Base City'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Corridors Table */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h2 className="text-sm font-semibold text-slate-900">Top Ethiopian Logistics Corridors</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                          <tr>
                            <th className="text-left px-5 py-3 font-medium">Corridor</th>
                            <th className="text-right px-5 py-3 font-medium">Cargo Loads</th>
                            <th className="text-right px-5 py-3 font-medium">Volume (ETB)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {overview.corridorStats.map((row) => (
                            <tr key={row.corridor} className="hover:bg-slate-50">
                              <td className="px-5 py-3 font-medium text-slate-900">{row.corridor}</td>
                              <td className="px-5 py-3 text-right font-mono-tabular">{row.loads_count}</td>
                              <td className="px-5 py-3 text-right font-mono-tabular font-semibold">
                                ETB {row.volume_etb.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'escrow' && (
                <div className="space-y-4">
                  {overview.gatewayConfig && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Chapa Gateway</p>
                        <p className="text-sm font-semibold text-slate-900 mt-0.5">
                          {overview.gatewayConfig.chapa.configured
                            ? `Configured (${overview.gatewayConfig.chapa.mode})`
                            : 'Unconfigured (CHAPA_SECRET_KEY missing)'}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Telebirr Merchant</p>
                        <p className="text-sm font-semibold text-slate-900 mt-0.5">
                          {overview.gatewayConfig.telebirr.configured
                            ? 'Configured (Telebirr Gateway)'
                            : 'Unconfigured (TELEBIRR_* vars missing)'}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Bank Transfer Escrow</p>
                        <p className="text-sm font-semibold text-[#0F766E] mt-0.5">Active (Admin Slip Audit)</p>
                      </div>
                    </div>
                  )}

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Ethiopian Payment Verification & Driver Release Queue (Chapa · Telebirr · Bank)
                      </h2>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {payments.map((p) => (
                        <div key={p.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <p className="text-sm font-semibold text-slate-900 font-mono-tabular">
                              {p.tracking_code} · {p.provider.toUpperCase()} · {p.provider_tx_ref}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Shipper: {p.shipper_name} → Driver: {p.driver_name} · Order: {p.order_status} · Payment:{' '}
                              {p.status}
                            </p>
                            <p className="text-xs text-slate-600 font-mono-tabular mt-1">
                              Gross ETB {p.amount_etb.toLocaleString()} · Fee ETB {p.platform_fee_etb.toLocaleString()} · Payout ETB{' '}
                              {p.driver_payout_etb.toLocaleString()}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {['pending_verification', 'failed'].includes(p.status) &&
                              p.provider !== 'bank_transfer' && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyGateway(p.id)}
                                  className="px-3 py-2 text-xs font-semibold text-slate-900 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                                >
                                  Verify with Gateway
                                </button>
                              )}
                            {p.status === 'pending_verification' && (
                              <button
                                type="button"
                                onClick={() => handleVerifyPayment(p.id)}
                                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                              >
                                Verify into Escrow
                              </button>
                            )}
                            {['escrow_held', 'release_approved'].includes(p.status) &&
                              ['delivered', 'completed'].includes(p.order_status || '') && (
                                <button
                                  type="button"
                                  onClick={() => handleReleasePayment(p.id)}
                                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg whitespace-nowrap"
                                >
                                  Approve & Release Payout
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'verification' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h2 className="text-sm font-semibold text-slate-900">Shippers & Drivers Registry</h2>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {overview.users.map((u) => (
                        <div key={u.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              {u.full_name} · <span className="text-xs font-normal text-slate-500">{u.role.toUpperCase()}</span>
                            </p>
                            <p className="text-xs text-slate-500">
                              {u.email} · {u.phone} · {u.company_name || u.license_number || 'Admin'}
                            </p>
                          </div>
                          {u.role !== 'admin' && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleModerateUser(u.id, { isVerified: !u.is_verified })}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                                  u.is_verified
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {u.is_verified ? 'Verified' : 'Verify Account'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleModerateUser(u.id, { isActive: !u.is_active })}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                              >
                                {u.is_active ? 'Suspend' : 'Reactivate'}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h2 className="text-sm font-semibold text-slate-900">Commercial Fleet Inspection Queue</h2>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {overview.vehicles.map((v) => (
                        <div key={v.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-900 font-mono-tabular">
                              {v.plate_number} · {v.make_model}
                            </p>
                            <p className="text-xs text-slate-500">
                              Driver: {v.driver_name} · {v.capacity_tons}t · Status: {v.inspection_status}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleModerateVehicle(v.id, 'approved')}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] rounded-lg"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleModerateVehicle(v.id, 'rejected')}
                              className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'orders' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">Platform-Wide Transport Orders</h2>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {orders.map((o) => (
                      <div key={o.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 font-mono-tabular">
                            {o.tracking_code} · {o.origin_city} → {o.destination_city}
                          </p>
                          <p className="text-xs text-slate-500">
                            {o.cargo_title} · Driver: {o.driver_name} · Status: {o.status}
                          </p>
                        </div>
                        <p className="text-sm font-bold text-slate-900 font-mono-tabular">
                          ETB {o.agreed_price_etb.toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'audit' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">Database Backup Snapshots</h2>
                      <span className="text-xs text-slate-500 font-mono-tabular">
                        Engine: {overview.dbEngine || 'sqlite'}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {overview.backups.length === 0 ? (
                        <p className="p-5 text-sm text-slate-500">No manual snapshots taken yet. Click "Snapshot Backup" above.</p>
                      ) : (
                        overview.backups.map((b) => (
                          <div key={b.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <p className="font-mono-tabular font-semibold text-slate-900">{b.file_name}</p>
                              <p className="text-slate-500 mt-0.5">{b.row_counts_json}</p>
                            </div>
                            <span className="font-mono-tabular text-slate-600">
                              {(b.size_bytes / 1024).toFixed(1)} KB
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h2 className="text-sm font-semibold text-slate-900">Security Audit Logs</h2>
                    </div>
                    <div className="divide-y divide-slate-200 max-h-96 overflow-y-auto">
                      {overview.auditLogs.map((log) => (
                        <div key={log.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                          <div>
                            <p className="font-semibold text-slate-900 font-mono-tabular">
                              {log.action} · {log.entity_type} {log.entity_id}
                            </p>
                            <p className="text-slate-500 mt-0.5">
                              Actor: {log.actor_name || log.actor_role} · {log.details_json}
                            </p>
                          </div>
                          <span className="text-slate-400 font-mono-tabular whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
