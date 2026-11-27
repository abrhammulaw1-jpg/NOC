import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noc-backend-test-'));
const tempDbPath = path.join(tmpDir, 'noc-test.db');

// Isolate environment BEFORE dynamically importing backend modules
process.env.NOC_NO_AUTO_START = '1';
process.env.DB_PATH = tempDbPath;
delete process.env.DATABASE_URL;
delete process.env.PGHOST;
delete process.env.PGUSER;
delete process.env.PGDATABASE;
delete process.env.CHAPA_SECRET_KEY;
delete process.env.CHAPA_WEBHOOK_SECRET;
delete process.env.TELEBIRR_APP_ID;
delete process.env.TELEBIRR_APP_KEY;
delete process.env.TELEBIRR_SHORT_CODE;
delete process.env.TELEBIRR_PRIVATE_KEY;
process.env.NOC_ADMIN_PASSCODE = 'test-admin-passcode-2026';
process.env.JWT_SECRET = 'noc-test-jwt-secret-2026-min16';
process.env.JWT_REFRESH_SECRET = 'noc-test-refresh-secret-2026-min16';

const dbMod = await import('../backend/db/database.ts');
const serverMod = await import('../server.ts');

let server: http.Server;
let baseUrl = '';

async function apiJson<T = Record<string, unknown>>(
  route: string,
  options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  await dbMod.initializeDatabase();
  const app = serverMod.createNocApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await dbMod.closeDatabase();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('SQLite-to-PostgreSQL SQL placeholder converter handles quotes and datetime', () => {
  const converted = dbMod.toPostgresSql(
    "SELECT * FROM cargo_requests WHERE title = 'Coffee?Lot' AND status = ? AND created_at <= datetime('now') AND region = ?"
  );
  assert.equal(
    converted,
    "SELECT * FROM cargo_requests WHERE title = 'Coffee?Lot' AND status = $1 AND created_at <= NOW() AND region = $2"
  );
});

test('Health endpoint & Ethiopian 14-region / 86-city hub directory', async () => {
  const health = await apiJson<{
    status: string;
    dbEngine: string;
    currency: string;
    gateways: { chapaConfigured: boolean; telebirrConfigured: boolean; bankTransferAvailable: boolean };
  }>('/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.dbEngine, 'sqlite');
  assert.equal(health.data.currency, 'ETB');
  assert.equal(health.data.gateways.chapaConfigured, false);
  assert.equal(health.data.gateways.telebirrConfigured, false);
  assert.equal(health.data.gateways.bankTransferAvailable, true);

  const hubs = await apiJson<{ regions: Array<{ id: string }>; cities: Array<{ city: string }> }>('/api/v1/hubs');
  assert.equal(hubs.status, 200);
  assert.equal(hubs.data.regions.length, 14);
  assert.equal(hubs.data.cities.length, 86);
});

test('End-to-end NOC workflow: Auth, RBAC, Cargo, Bids, GPS Batch, Delivery, Escrow & Webhooks', async () => {
  // 1. Register Shipper
  const shipperReg = await apiJson<{
    accessToken: string;
    refreshToken: string;
    user: { id: string; role: string };
  }>('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'shipper.test@noc.et',
      phone: '+251911223344',
      password: 'Password123!',
      fullName: 'Abebe Kebede',
      role: 'shipper',
      preferredLang: 'am',
      companyName: 'Ethio Coffee Trading PLC',
      city: 'Addis Ababa',
      region: 'Addis Ababa',
    },
  });
  assert.equal(shipperReg.status, 201);
  assert.equal(shipperReg.data.user.role, 'shipper');
  let shipperToken = shipperReg.data.accessToken;

  // 2. Refresh token rotation & reuse rejection
  const refreshRes = await apiJson<{ accessToken: string; refreshToken: string }>('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: shipperReg.data.refreshToken },
  });
  assert.equal(refreshRes.status, 200);
  shipperToken = refreshRes.data.accessToken;

  const replayRefresh = await apiJson('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: shipperReg.data.refreshToken },
  });
  assert.equal(replayRefresh.status, 401);

  // 3. Register Driver with vehicle
  const driverReg = await apiJson<{
    accessToken: string;
    user: { id: string; role: string; vehicles: Array<{ id: string }> };
  }>('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'driver.test@noc.et',
      phone: '+251922556677',
      password: 'Password123!',
      fullName: 'Tadesse Alemu',
      role: 'driver',
      preferredLang: 'en',
      city: 'Hawassa',
      region: 'Sidama',
      plateNumber: 'ET-3-77889-SD',
      vehicleType: 'dry_van',
      makeModel: 'Volvo FH12',
      vehicleYear: 2022,
      capacityTons: 25,
    },
  });
  assert.equal(driverReg.status, 201);
  assert.equal(driverReg.data.user.vehicles.length, 1);
  const driverToken = driverReg.data.accessToken;
  const driverVehicleId = driverReg.data.user.vehicles[0].id;

  // 4. Admin Login
  const adminLogin = await apiJson<{ accessToken: string }>('/api/v1/auth/admin/login', {
    method: 'POST',
    body: { password: 'test-admin-passcode-2026' },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.accessToken;

  // 5. RBAC Enforcement
  const shipperAdminAttempt = await apiJson('/api/v1/admin/overview', { token: shipperToken });
  assert.equal(shipperAdminAttempt.status, 403);
  const driverCreateCargoAttempt = await apiJson('/api/v1/cargo', {
    method: 'POST',
    token: driverToken,
    body: { title: 'Unauthorized' },
  });
  assert.equal(driverCreateCargoAttempt.status, 403);

  // 6. Shipper Posts Cargo
  const cargoRes = await apiJson<{ cargo: { id: string; distance_km: number } }>('/api/v1/cargo', {
    method: 'POST',
    token: shipperToken,
    body: {
      title: 'Sidama Washed Coffee Export Bags',
      cargoType: 'Agricultural Export',
      weightTons: 18.5,
      volumeM3: 36,
      originCity: 'Hawassa',
      originRegion: 'Sidama',
      destinationCity: 'Dire Dawa',
      destinationRegion: 'Dire Dawa',
      pickupDate: '2026-12-01',
      deliveryDeadline: '2026-12-03',
      budgetEtb: 120000,
      description: 'Sealed dry van load for Dire Dawa export customs clearance.',
      specialRequirements: 'Moisture protection tarpaulin required',
    },
  });
  assert.equal(cargoRes.status, 201);
  const cargoId = cargoRes.data.cargo.id;
  assert.ok(cargoRes.data.cargo.distance_km > 100);

  // 7. Driver Submits Bid -> Shipper Accepts -> Transport Order Created
  const bidRes = await apiJson<{ bid: { id: string } }>('/api/v1/bids', {
    method: 'POST',
    token: driverToken,
    body: {
      cargoId,
      vehicleId: driverVehicleId,
      proposedPriceEtb: 115000,
      estimatedHours: 11,
      message: 'Ready at Hawassa industrial gate',
    },
  });
  assert.equal(bidRes.status, 201);

  const acceptRes = await apiJson<{ order: { id: string; tracking_code: string; status: string } }>(
    `/api/v1/bids/${bidRes.data.bid.id}/accept`,
    { method: 'POST', token: shipperToken }
  );
  assert.equal(acceptRes.status, 201);
  const orderId = acceptRes.data.order.id;
  const trackingCode = acceptRes.data.order.tracking_code;
  assert.equal(acceptRes.data.order.status, 'assigned');

  // 8. Pickup + Single GPS Ping + Offline GPS Batch Sync
  const pickupRes = await apiJson<{ order: { status: string } }>(`/api/v1/orders/${orderId}/pickup`, {
    method: 'POST',
    token: driverToken,
  });
  assert.equal(pickupRes.status, 200);
  assert.equal(pickupRes.data.order.status, 'in_transit');

  const pingRes = await apiJson<{ ping: { id: string; accuracy_meters: number; battery_pct: number } }>(
    '/api/v1/tracking/ping',
    {
      method: 'POST',
      token: driverToken,
      body: {
        orderId,
        lat: 7.56,
        lng: 38.72,
        speedKmh: 65,
        headingDeg: 45,
        locationLabel: 'Shashamane Junction GPS',
        accuracyMeters: 8.5,
        batteryPct: 88,
        source: 'device_gps',
      },
    }
  );
  assert.equal(pingRes.status, 201);
  assert.equal(pingRes.data.ping.accuracy_meters, 8.5);
  assert.equal(pingRes.data.ping.battery_pct, 88);

  const batchRes = await apiJson<{ syncedCount: number }>('/api/v1/tracking/ping/batch', {
    method: 'POST',
    token: driverToken,
    body: {
      pings: [
        {
          orderId,
          lat: 8.12,
          lng: 39.04,
          speedKmh: 72,
          locationLabel: 'Modjo Offline Queue 1',
          accuracyMeters: 11,
          batteryPct: 86,
          source: 'fused_background',
          isOfflineQueued: true,
          recordedAt: '2026-12-01T10:15:00.000Z',
        },
        {
          orderId,
          lat: 8.95,
          lng: 40.15,
          speedKmh: 68,
          locationLabel: 'Awash Offline Queue 2',
          accuracyMeters: 9,
          batteryPct: 84,
          source: 'fused_background',
          isOfflineQueued: true,
          recordedAt: '2026-12-01T11:30:00.000Z',
        },
      ],
    },
  });
  assert.equal(batchRes.status, 201);
  assert.equal(batchRes.data.syncedCount, 2);

  // Verify Shipper sees all 3 GPS breadcrumbs & Public tracker omits delivery_otp
  const trailRes = await apiJson<{ gpsTrail: Array<{ lat: number; location_label: string }> }>(
    `/api/v1/tracking/order/${orderId}`,
    { token: shipperToken }
  );
  assert.equal(trailRes.status, 200);
  assert.equal(trailRes.data.gpsTrail.length, 3);

  const publicTrack = await apiJson<{ order: Record<string, unknown>; gpsTrail: unknown[] }>(
    `/api/v1/tracking/code/${trackingCode}`
  );
  assert.equal(publicTrack.status, 200);
  assert.equal(publicTrack.data.order.delivery_otp, undefined);
  assert.equal(publicTrack.data.gpsTrail.length, 3);

  // 9. Honest 503 for unconfigured Chapa & Telebirr gateways
  const chapaAttempt = await apiJson<{ code: string; missingEnvVars: string[] }>('/api/v1/payments/initiate', {
    method: 'POST',
    token: shipperToken,
    body: { orderId, provider: 'chapa' },
  });
  assert.equal(chapaAttempt.status, 503);
  assert.equal(chapaAttempt.data.code, 'GATEWAY_NOT_CONFIGURED');
  assert.ok(chapaAttempt.data.missingEnvVars.includes('CHAPA_SECRET_KEY'));

  const telebirrAttempt = await apiJson<{ code: string }>('/api/v1/payments/initiate', {
    method: 'POST',
    token: shipperToken,
    body: { orderId, provider: 'telebirr' },
  });
  assert.equal(telebirrAttempt.status, 503);
  assert.equal(telebirrAttempt.data.code, 'GATEWAY_NOT_CONFIGURED');

  // 10. Bank Transfer Escrow -> Cannot Release Before Delivery -> Admin Verify -> Deliver -> Release
  const bankPay = await apiJson<{ payment: { id: string; status: string; provider_tx_ref: string } }>(
    '/api/v1/payments/initiate',
    {
      method: 'POST',
      token: shipperToken,
      body: {
        orderId,
        provider: 'bank_transfer',
        bankAccountRef: 'CBE-1000284759112',
        receiptNote: 'CBE branch slip verified',
      },
    }
  );
  assert.equal(bankPay.status, 201);
  const paymentId = bankPay.data.payment.id;
  assert.equal(bankPay.data.payment.status, 'pending_verification');

  const verifyEscrow = await apiJson<{ payment: { status: string } }>(`/api/v1/payments/${paymentId}/verify`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(verifyEscrow.status, 200);
  assert.equal(verifyEscrow.data.payment.status, 'escrow_held');

  const prematureRelease = await apiJson(`/api/v1/payments/${paymentId}/release`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(prematureRelease.status, 400);

  const deliverRes = await apiJson<{ order: { status: string } }>(`/api/v1/orders/${orderId}/deliver`, {
    method: 'POST',
    token: shipperToken,
    body: { receiverName: 'Dawit Bekele (Dire Dawa Port)', deliveryNotes: 'All seals intact' },
  });
  assert.equal(deliverRes.status, 200);
  assert.equal(deliverRes.data.order.status, 'completed');

  const releaseRes = await apiJson<{ payment: { status: string; driver_payout_etb: number } }>(
    `/api/v1/payments/${paymentId}/release`,
    { method: 'POST', token: adminToken }
  );
  assert.equal(releaseRes.status, 200);
  assert.equal(releaseRes.data.payment.status, 'released');
  assert.equal(releaseRes.data.payment.driver_payout_etb, 109250);

  // 11. Admin Overview Fleet Locations & Snapshot Backup
  const overview = await apiJson<{
    dbEngine: string;
    activeDriverLocations: Array<{ driver_id: string; current_lat: number; current_lng: number }>;
  }>('/api/v1/admin/overview', { token: adminToken });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.dbEngine, 'sqlite');
  const trackedDriver = overview.data.activeDriverLocations.find((d) => d.driver_id === driverReg.data.user.id);
  assert.ok(trackedDriver);
  assert.equal(trackedDriver.current_lat, 8.95);
  assert.equal(trackedDriver.current_lng, 40.15);

  const backupRes = await apiJson<{ backup: { id: string; size_bytes: number } }>('/api/v1/admin/backups/snapshot', {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(backupRes.status, 201);
  assert.ok(backupRes.data.backup.size_bytes > 0);
});

test('Chapa webhook HMAC-SHA256 verification rejects invalid signatures and processes valid events', async () => {
  process.env.CHAPA_WEBHOOK_SECRET = 'chapa-webhook-test-secret';
  try {
    const rawBody = JSON.stringify({ event: 'charge.success', tx_ref: 'CHAPA-NOC-TEST99', status: 'success' });

    const invalidRes = await fetch(`${baseUrl}/api/v1/payments/webhooks/chapa`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-chapa-signature': '00000000000000000000000000000000',
      },
      body: rawBody,
    });
    assert.equal(invalidRes.status, 401);

    const validSig = createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET).update(rawBody).digest('hex');
    const validRes = await fetch(`${baseUrl}/api/v1/payments/webhooks/chapa`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-chapa-signature': validSig,
      },
      body: rawBody,
    });
    assert.equal(validRes.status, 200);
    const body = (await validRes.json()) as { received: boolean };
    assert.equal(body.received, true);
  } finally {
    delete process.env.CHAPA_WEBHOOK_SECRET;
  }
});
