import { Router } from 'express';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  dbBool,
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  nowIso,
} from '../db/database.ts';
import { wsHub } from '../realtime/wsHub.ts';
import { requireAuth, requireRole, writeAuditLog } from '../security/auth.ts';
import type { AuthenticatedRequest } from '../security/auth.ts';
import { createNotification, notifyAdmins } from '../services/notifications.ts';
import {
  ALL_ETHIOPIAN_CITIES,
  ETHIOPIA_REGIONS,
  findCityMeta,
  haversineKm,
} from '../data/ethiopiaLocations.ts';

export const marketplaceRouter = Router();

// Public Marketplace Overview & Complete Ethiopian Regions + Cities
marketplaceRouter.get('/hubs', (_req, res) => {
  res.json({
    regions: ETHIOPIA_REGIONS.map((r) => ({
      id: r.id,
      nameEn: r.nameEn,
      nameAm: r.nameAm,
      capital: r.capital,
      citiesCount: r.cities.length,
      cities: r.cities,
    })),
    cities: ALL_ETHIOPIAN_CITIES,
    hubs: ALL_ETHIOPIAN_CITIES,
  });
});

// Public & Authenticated Cargo Listing with Search/Region/Status Filter
marketplaceRouter.get('/cargo', async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const region = typeof req.query.region === 'string' ? req.query.region.trim() : '';
    const origin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    const destination = typeof req.query.destination === 'string' ? req.query.destination.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const shipperId = typeof req.query.shipperId === 'string' ? req.query.shipperId : '';

    const clauses: string[] = [];
    const params: Array<string> = [];

    if (status && status !== 'all') {
      clauses.push('c.status = ?');
      params.push(status);
    }
    if (region && region !== 'all') {
      clauses.push('(LOWER(c.origin_region) = ? OR LOWER(c.destination_region) = ?)');
      params.push(region.toLowerCase(), region.toLowerCase());
    }
    if (origin) {
      clauses.push('LOWER(c.origin_city) LIKE ?');
      params.push(`%${origin.toLowerCase()}%`);
    }
    if (destination) {
      clauses.push('LOWER(c.destination_city) LIKE ?');
      params.push(`%${destination.toLowerCase()}%`);
    }
    if (shipperId) {
      clauses.push('c.shipper_id = ?');
      params.push(shipperId);
    }
    if (q) {
      clauses.push(
        '(LOWER(c.title) LIKE ? OR LOWER(c.cargo_type) LIKE ? OR LOWER(c.origin_city) LIKE ? OR LOWER(c.destination_city) LIKE ? OR LOWER(c.origin_region) LIKE ? OR LOWER(c.destination_region) LIKE ?)'
      );
      const like = `%${q.toLowerCase()}%`;
      params.push(like, like, like, like, like, like);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await dbQueryAll(
      `SELECT
        c.*,
        u.full_name AS shipper_name,
        sp.company_name AS shipper_company,
        sp.verified_status AS shipper_verified_status,
        sp.rating_avg AS shipper_rating,
        (SELECT COUNT(*) FROM driver_bids b WHERE b.cargo_id = c.id AND b.status = 'pending') AS pending_bids_count
      FROM cargo_requests c
      JOIN users u ON u.id = c.shipper_id
      LEFT JOIN shipper_profiles sp ON sp.user_id = c.shipper_id
      ${where}
      ORDER BY c.created_at DESC`,
      params
    );

    res.json({ cargo: rows });
  } catch (err) {
    console.error('List cargo failed:', err);
    res.status(500).json({ error: 'Failed to load cargo marketplace.' });
  }
});

marketplaceRouter.get('/cargo/:id', async (req, res) => {
  try {
    const row = await dbQueryOne(
      `SELECT
        c.*,
        u.full_name AS shipper_name,
        u.phone AS shipper_phone,
        sp.company_name AS shipper_company,
        sp.verified_status AS shipper_verified_status,
        sp.rating_avg AS shipper_rating
      FROM cargo_requests c
      JOIN users u ON u.id = c.shipper_id
      LEFT JOIN shipper_profiles sp ON sp.user_id = c.shipper_id
      WHERE c.id = ?`,
      [req.params.id]
    );

    if (!row) {
      res.status(404).json({ error: 'Cargo request not found.' });
      return;
    }

    const bids = await dbQueryAll(
      `SELECT
        b.*,
        u.full_name AS driver_name,
        dp.rating_avg AS driver_rating,
        dp.total_trips AS driver_total_trips,
        dp.verified_status AS driver_verified_status,
        v.plate_number,
        v.vehicle_type,
        v.make_model,
        v.capacity_tons
      FROM driver_bids b
      JOIN users u ON u.id = b.driver_id
      LEFT JOIN driver_profiles dp ON dp.user_id = b.driver_id
      JOIN vehicles v ON v.id = b.vehicle_id
      WHERE b.cargo_id = ?
      ORDER BY b.proposed_price_etb ASC`,
      [req.params.id]
    );

    const order = (await dbQueryOne('SELECT * FROM transport_orders WHERE cargo_id = ?', [req.params.id])) ?? null;
    res.json({ cargo: row, bids, order });
  } catch (err) {
    console.error('Cargo detail failed:', err);
    res.status(500).json({ error: 'Failed to load cargo details.' });
  }
});

const createCargoSchema = z.object({
  title: z.string().trim().min(4).max(160),
  cargoType: z.string().trim().min(2).max(80),
  weightTons: z.number().positive().max(150),
  volumeM3: z.number().nonnegative().max(300).default(24),
  originCity: z.string().trim().min(2).max(80),
  originRegion: z.string().trim().max(80).optional(),
  destinationCity: z.string().trim().min(2).max(80),
  destinationRegion: z.string().trim().max(80).optional(),
  pickupDate: z.string().trim().min(8).max(30),
  deliveryDeadline: z.string().trim().min(8).max(30),
  budgetEtb: z.number().positive().max(50000000),
  description: z.string().trim().min(8).max(1000),
  specialRequirements: z.string().trim().max(400).default(''),
});

// Shipper Posts Cargo (synchronized across Android, Website, Admin)
marketplaceRouter.post(
  '/cargo',
  requireAuth,
  requireRole('shipper', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = createCargoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cargo details.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const originMeta = findCityMeta(d.originCity, d.originRegion);
    const destMeta = findCityMeta(d.destinationCity, d.destinationRegion);
    const distanceKm = Math.max(25, haversineKm(originMeta.lat, originMeta.lng, destMeta.lat, destMeta.lng));
    const cargoId = `crg-${randomUUID().slice(0, 8)}`;

    try {
      await dbExecute(
        `INSERT INTO cargo_requests (
          id, shipper_id, title, cargo_type, weight_tons, volume_m3,
          origin_city, origin_region, origin_lat, origin_lng,
          destination_city, destination_region, destination_lat, destination_lng,
          distance_km, pickup_date, delivery_deadline, budget_etb, description, special_requirements, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
        [
          cargoId,
          req.authUser!.sub,
          d.title,
          d.cargoType,
          d.weightTons,
          d.volumeM3,
          originMeta.city,
          originMeta.region,
          originMeta.lat,
          originMeta.lng,
          destMeta.city,
          destMeta.region,
          destMeta.lat,
          destMeta.lng,
          distanceKm,
          d.pickupDate,
          d.deliveryDeadline,
          d.budgetEtb,
          d.description,
          d.specialRequirements,
        ]
      );

      const created = await dbQueryOne(
        `SELECT c.*, u.full_name AS shipper_name, sp.company_name AS shipper_company
         FROM cargo_requests c
         JOIN users u ON u.id = c.shipper_id
         LEFT JOIN shipper_profiles sp ON sp.user_id = c.shipper_id
         WHERE c.id = ?`,
        [cargoId]
      );

      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: req.authUser!.role,
        action: 'CARGO_CREATED',
        entityType: 'cargo',
        entityId: cargoId,
        details: { origin: originMeta.city, destination: destMeta.city, budgetEtb: d.budgetEtb },
        ipAddress: req.ip,
      });

      await notifyAdmins({
        titleEn: `New Cargo Posted: ${originMeta.city} → ${destMeta.city}`,
        titleAm: `አዲስ ጭነት ተለጠፈ፡ ${originMeta.city} → ${destMeta.city}`,
        bodyEn: `${d.title} (${d.weightTons}t, ETB ${d.budgetEtb.toLocaleString()})`,
        bodyAm: `${d.title} (${d.weightTons} ቶን፣ ${d.budgetEtb.toLocaleString()} ብር)`,
        category: 'cargo',
        relatedEntityType: 'cargo',
        relatedEntityId: cargoId,
      });

      wsHub.broadcastPublic({
        type: 'cargo:created',
        payload: { cargo: created },
      });

      res.status(201).json({ cargo: created });
    } catch (err) {
      console.error('Create cargo failed:', err);
      res.status(500).json({ error: 'Failed to create cargo request.' });
    }
  }
);

// Driver Vehicles Management
const vehicleSchema = z.object({
  plateNumber: z.string().trim().min(4).max(30),
  vehicleType: z.enum(['dry_van', 'flatbed', 'refrigerated', 'tanker', 'container_chassis', 'pickup']),
  makeModel: z.string().trim().min(2).max(100),
  year: z.number().int().min(1990).max(2028),
  capacityTons: z.number().positive().max(120),
  volumeM3: z.number().positive().max(250).default(40),
  insuranceExpiry: z.string().trim().min(8).max(30),
});

marketplaceRouter.get('/vehicles/mine', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dp = await dbQueryOne<{ id: string }>('SELECT id FROM driver_profiles WHERE user_id = ?', [
      req.authUser!.sub,
    ]);
    if (!dp) {
      res.json({ vehicles: [] });
      return;
    }
    const vehicles = await dbQueryAll('SELECT * FROM vehicles WHERE driver_id = ? ORDER BY created_at DESC', [
      dp.id,
    ]);
    res.json({ vehicles });
  } catch (err) {
    console.error('Get vehicles failed:', err);
    res.status(500).json({ error: 'Failed to load fleet vehicles.' });
  }
});

marketplaceRouter.post('/vehicles', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  const parsed = vehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid vehicle information.', details: parsed.error.flatten() });
    return;
  }
  try {
    const dp = await dbQueryOne<{ id: string }>('SELECT id FROM driver_profiles WHERE user_id = ?', [
      req.authUser!.sub,
    ]);
    if (!dp) {
      res.status(404).json({ error: 'Driver profile not found.' });
      return;
    }
    const plate = parsed.data.plateNumber.toUpperCase();
    const exists = await dbQueryOne('SELECT id FROM vehicles WHERE plate_number = ?', [plate]);
    if (exists) {
      res.status(409).json({ error: 'Vehicle with this plate number is already registered.' });
      return;
    }
    const id = `veh-${randomUUID().slice(0, 8)}`;
    await dbExecute(
      `INSERT INTO vehicles (id, driver_id, plate_number, vehicle_type, make_model, year, capacity_tons, volume_m3, insurance_expiry, inspection_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        id,
        dp.id,
        plate,
        parsed.data.vehicleType,
        parsed.data.makeModel,
        parsed.data.year,
        parsed.data.capacityTons,
        parsed.data.volumeM3,
        parsed.data.insuranceExpiry,
      ]
    );

    const vehicle = await dbQueryOne('SELECT * FROM vehicles WHERE id = ?', [id]);
    res.status(201).json({ vehicle });
  } catch (err) {
    console.error('Add vehicle failed:', err);
    res.status(500).json({ error: 'Failed to register vehicle.' });
  }
});

// Driver Submits Bid on Cargo
const bidSchema = z.object({
  cargoId: z.string().trim().min(3),
  vehicleId: z.string().trim().min(3),
  proposedPriceEtb: z.number().positive().max(50000000),
  estimatedHours: z.number().int().min(1).max(720),
  message: z.string().trim().max(500).default(''),
});

marketplaceRouter.post('/bids', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  const parsed = bidSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bid payload.', details: parsed.error.flatten() });
    return;
  }
  const { cargoId, vehicleId, proposedPriceEtb, estimatedHours, message } = parsed.data;

  try {
    const cargo = await dbQueryOne<{ id: string; shipper_id: string; status: string; title: string }>(
      'SELECT * FROM cargo_requests WHERE id = ?',
      [cargoId]
    );
    if (!cargo) {
      res.status(404).json({ error: 'Cargo not found.' });
      return;
    }
    if (!['open', 'bidding'].includes(cargo.status)) {
      res.status(400).json({ error: 'Cargo is no longer open for bidding.' });
      return;
    }

    const dp = await dbQueryOne<{ id: string }>('SELECT id FROM driver_profiles WHERE user_id = ?', [
      req.authUser!.sub,
    ]);
    if (!dp) {
      res.status(404).json({ error: 'Driver profile missing.' });
      return;
    }

    const vehicle = await dbQueryOne('SELECT id, driver_id FROM vehicles WHERE id = ? AND driver_id = ?', [
      vehicleId,
      dp.id,
    ]);
    if (!vehicle) {
      res.status(403).json({ error: 'Selected vehicle does not belong to this driver.' });
      return;
    }

    const bidId = `bid-${randomUUID().slice(0, 8)}`;
    const now = nowIso();
    await dbTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO driver_bids (id, cargo_id, driver_id, vehicle_id, proposed_price_etb, estimated_hours, message, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
         ON CONFLICT(cargo_id, driver_id) DO UPDATE SET
           vehicle_id = excluded.vehicle_id,
           proposed_price_etb = excluded.proposed_price_etb,
           estimated_hours = excluded.estimated_hours,
           message = excluded.message,
           status = 'pending',
           updated_at = excluded.updated_at`,
        [bidId, cargoId, req.authUser!.sub, vehicleId, proposedPriceEtb, estimatedHours, message, now]
      );

      await tx.execute(
        "UPDATE cargo_requests SET status = 'bidding', updated_at = ? WHERE id = ? AND status = 'open'",
        [now, cargoId]
      );
    });

    const bid = await dbQueryOne(
      `SELECT b.*, u.full_name AS driver_name, v.plate_number, v.vehicle_type, v.make_model
       FROM driver_bids b
       JOIN users u ON u.id = b.driver_id
       JOIN vehicles v ON v.id = b.vehicle_id
       WHERE b.cargo_id = ? AND b.driver_id = ?`,
      [cargoId, req.authUser!.sub]
    );

    await createNotification({
      userId: cargo.shipper_id,
      titleEn: `New Driver Bid on "${cargo.title}"`,
      titleAm: `በጭነትዎ ላይ አዲስ የአሽከርካሪ ጨረታ ቀርቧል`,
      bodyEn: `${req.authUser!.fullName} proposed ETB ${proposedPriceEtb.toLocaleString()} (${estimatedHours}h).`,
      bodyAm: `${req.authUser!.fullName} ${proposedPriceEtb.toLocaleString()} ብር (${estimatedHours} ሰዓት) አቅርበዋል።`,
      category: 'bid',
      relatedEntityType: 'cargo',
      relatedEntityId: cargoId,
    });

    wsHub.broadcastPublic({
      type: 'bid:created',
      payload: { cargoId, bid },
    });

    res.status(201).json({ bid });
  } catch (err) {
    console.error('Bid upsert failed:', err);
    res.status(500).json({ error: 'Failed to submit bid.' });
  }
});

// Shipper Accepts Bid -> Creates Transport Order in Shared DB
marketplaceRouter.post(
  '/bids/:bidId/accept',
  requireAuth,
  requireRole('shipper', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const bid = await dbQueryOne<{
        id: string;
        cargo_id: string;
        driver_id: string;
        vehicle_id: string;
        proposed_price_etb: number;
        status: string;
      }>('SELECT * FROM driver_bids WHERE id = ?', [req.params.bidId]);

      if (!bid) {
        res.status(404).json({ error: 'Bid not found.' });
        return;
      }

      const cargo = await dbQueryOne<{
        id: string;
        shipper_id: string;
        status: string;
        title: string;
        origin_city: string;
        destination_city: string;
      }>('SELECT * FROM cargo_requests WHERE id = ?', [bid.cargo_id]);

      if (!cargo) {
        res.status(404).json({ error: 'Cargo not found.' });
        return;
      }

      if (req.authUser!.role !== 'admin' && cargo.shipper_id !== req.authUser!.sub) {
        res.status(403).json({ error: 'Only the cargo owner or an admin can accept bids.' });
        return;
      }
      if (!['open', 'bidding'].includes(cargo.status)) {
        res.status(400).json({ error: 'This cargo already has an assigned transport order.' });
        return;
      }

      const orderId = `ord-${randomUUID().slice(0, 8)}`;
      const trackingCode = `NOC-ET-${randomInt(1000, 9999)}`;
      const deliveryOtp = String(randomInt(1000, 9999));
      const now = nowIso();

      await dbTransaction(async (tx) => {
        await tx.execute("UPDATE driver_bids SET status = 'accepted', updated_at = ? WHERE id = ?", [now, bid.id]);
        await tx.execute("UPDATE driver_bids SET status = 'rejected', updated_at = ? WHERE cargo_id = ? AND id != ?", [
          now,
          cargo.id,
          bid.id,
        ]);
        await tx.execute("UPDATE cargo_requests SET status = 'assigned', updated_at = ? WHERE id = ?", [now, cargo.id]);
        await tx.execute("UPDATE driver_profiles SET availability_status = 'on_trip' WHERE user_id = ?", [
          bid.driver_id,
        ]);

        await tx.execute(
          `INSERT INTO transport_orders (
            id, cargo_id, shipper_id, driver_id, vehicle_id, bid_id,
            agreed_price_etb, tracking_code, status, delivery_otp
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'assigned', ?)`,
          [
            orderId,
            cargo.id,
            cargo.shipper_id,
            bid.driver_id,
            bid.vehicle_id,
            bid.id,
            bid.proposed_price_etb,
            trackingCode,
            deliveryOtp,
          ]
        );
      });

      const order = await dbQueryOne('SELECT * FROM transport_orders WHERE id = ?', [orderId]);

      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: req.authUser!.role,
        action: 'BID_ACCEPTED_ORDER_CREATED',
        entityType: 'order',
        entityId: orderId,
        details: { cargoId: cargo.id, bidId: bid.id, trackingCode, agreedPriceEtb: bid.proposed_price_etb },
        ipAddress: req.ip,
      });

      await createNotification({
        userId: bid.driver_id,
        titleEn: `Bid Accepted — Order ${trackingCode}`,
        titleAm: `ጨረታዎ ተቀባይነት አግኝቷል — ትዕዛዝ ${trackingCode}`,
        bodyEn: `Proceed to pickup for ${cargo.origin_city} → ${cargo.destination_city}.`,
        bodyAm: `ለ${cargo.origin_city} → ${cargo.destination_city} ጭነት መነሻ ቦታ ይሂዱ።`,
        category: 'order',
        relatedEntityType: 'order',
        relatedEntityId: orderId,
      });

      await notifyAdmins({
        titleEn: `Transport Order Assigned: ${trackingCode}`,
        titleAm: `የትራንስፖርት ትዕዛዝ ተመድቧል፡ ${trackingCode}`,
        bodyEn: `${cargo.origin_city} → ${cargo.destination_city} agreed at ETB ${bid.proposed_price_etb.toLocaleString()}.`,
        bodyAm: `${cargo.origin_city} → ${cargo.destination_city} በ${bid.proposed_price_etb.toLocaleString()} ብር ተስማምተዋል።`,
        category: 'order',
        relatedEntityType: 'order',
        relatedEntityId: orderId,
      });

      wsHub.broadcastPublic({
        type: 'bid:accepted',
        payload: { cargoId: cargo.id, order },
      });

      res.status(201).json({ order });
    } catch (err) {
      console.error('Accept bid failed:', err);
      res.status(500).json({ error: 'Could not accept bid.' });
    }
  }
);

// Driver Direct Accept on Open Cargo
marketplaceRouter.post(
  '/cargo/:cargoId/accept',
  requireAuth,
  requireRole('driver'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const vehicleId = typeof req.body?.vehicleId === 'string' ? req.body.vehicleId : '';
      const cargo = await dbQueryOne<{
        id: string;
        shipper_id: string;
        status: string;
        budget_etb: number;
        title: string;
        origin_city: string;
        destination_city: string;
      }>('SELECT * FROM cargo_requests WHERE id = ?', [req.params.cargoId]);

      if (!cargo) {
        res.status(404).json({ error: 'Cargo request not found.' });
        return;
      }
      if (!['open', 'bidding'].includes(cargo.status)) {
        res.status(400).json({ error: 'Cargo already assigned.' });
        return;
      }

      const dp = await dbQueryOne<{ id: string }>('SELECT id FROM driver_profiles WHERE user_id = ?', [
        req.authUser!.sub,
      ]);
      if (!dp) {
        res.status(404).json({ error: 'Driver profile missing.' });
        return;
      }

      const vehicle = vehicleId
        ? await dbQueryOne<{ id: string }>('SELECT id FROM vehicles WHERE id = ? AND driver_id = ?', [
            vehicleId,
            dp.id,
          ])
        : await dbQueryOne<{ id: string }>('SELECT id FROM vehicles WHERE driver_id = ? LIMIT 1', [dp.id]);

      if (!vehicle) {
        res.status(400).json({ error: 'Register a vehicle before accepting cargo.' });
        return;
      }

      const bidId = `bid-${randomUUID().slice(0, 8)}`;
      const orderId = `ord-${randomUUID().slice(0, 8)}`;
      const trackingCode = `NOC-ET-${randomInt(1000, 9999)}`;
      const deliveryOtp = String(randomInt(1000, 9999));
      const now = nowIso();

      await dbTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO driver_bids (id, cargo_id, driver_id, vehicle_id, proposed_price_etb, estimated_hours, message, status, updated_at)
           VALUES (?, ?, ?, ?, ?, 12, 'Direct budget acceptance by driver', 'accepted', ?)
           ON CONFLICT(cargo_id, driver_id) DO UPDATE SET
             status = 'accepted',
             proposed_price_etb = excluded.proposed_price_etb,
             updated_at = excluded.updated_at`,
          [bidId, cargo.id, req.authUser!.sub, vehicle.id, cargo.budget_etb, now]
        );

        const finalBid = await tx.queryOne<{ id: string }>(
          'SELECT id FROM driver_bids WHERE cargo_id = ? AND driver_id = ?',
          [cargo.id, req.authUser!.sub]
        );
        if (!finalBid) throw new Error('Bid insertion failed');

        await tx.execute("UPDATE driver_bids SET status = 'rejected' WHERE cargo_id = ? AND id != ?", [
          cargo.id,
          finalBid.id,
        ]);
        await tx.execute("UPDATE cargo_requests SET status = 'assigned', updated_at = ? WHERE id = ?", [
          now,
          cargo.id,
        ]);
        await tx.execute("UPDATE driver_profiles SET availability_status = 'on_trip' WHERE user_id = ?", [
          req.authUser!.sub,
        ]);
        await tx.execute(
          `INSERT INTO transport_orders (
            id, cargo_id, shipper_id, driver_id, vehicle_id, bid_id,
            agreed_price_etb, tracking_code, status, delivery_otp
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'assigned', ?)`,
          [
            orderId,
            cargo.id,
            cargo.shipper_id,
            req.authUser!.sub,
            vehicle.id,
            finalBid.id,
            cargo.budget_etb,
            trackingCode,
            deliveryOtp,
          ]
        );
      });

      const order = await dbQueryOne('SELECT * FROM transport_orders WHERE id = ?', [orderId]);

      await createNotification({
        userId: cargo.shipper_id,
        titleEn: `Driver Assigned: ${trackingCode}`,
        titleAm: `አሽከርካሪ ተመድቧል፡ ${trackingCode}`,
        bodyEn: `${req.authUser!.fullName} accepted "${cargo.title}" (${cargo.origin_city} → ${cargo.destination_city}).`,
        bodyAm: `${req.authUser!.fullName} "${cargo.title}" ጭነትን ተቀብለዋል።`,
        category: 'order',
        relatedEntityType: 'order',
        relatedEntityId: orderId,
      });

      await notifyAdmins({
        titleEn: `Cargo Accepted: ${trackingCode}`,
        titleAm: `ጭነት ተቀባይነት አገኘ፡ ${trackingCode}`,
        bodyEn: `${req.authUser!.fullName} accepted ${cargo.origin_city} → ${cargo.destination_city}.`,
        bodyAm: `${req.authUser!.fullName} ${cargo.origin_city} → ${cargo.destination_city} ተቀብለዋል።`,
        category: 'order',
        relatedEntityType: 'order',
        relatedEntityId: orderId,
      });

      wsHub.broadcastPublic({
        type: 'bid:accepted',
        payload: { cargoId: cargo.id, order },
      });

      res.status(201).json({ order });
    } catch (err) {
      console.error('Direct accept failed:', err);
      res.status(500).json({ error: 'Could not accept cargo.' });
    }
  }
);

// Transport Orders List
marketplaceRouter.get('/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const baseQuery = `
      SELECT
        o.*,
        c.title AS cargo_title,
        c.cargo_type,
        c.weight_tons,
        c.origin_city,
        c.origin_lat,
        c.origin_lng,
        c.destination_city,
        c.destination_lat,
        c.destination_lng,
        c.distance_km,
        su.full_name AS shipper_name,
        sp.company_name AS shipper_company,
        du.full_name AS driver_name,
        du.phone AS driver_phone,
        dp.current_lat AS driver_current_lat,
        dp.current_lng AS driver_current_lng,
        dp.last_gps_at AS driver_last_gps_at,
        v.plate_number,
        v.vehicle_type,
        v.make_model,
        p.status AS payment_status,
        p.provider AS payment_provider,
        p.id AS payment_id
      FROM transport_orders o
      JOIN cargo_requests c ON c.id = o.cargo_id
      JOIN users su ON su.id = o.shipper_id
      LEFT JOIN shipper_profiles sp ON sp.user_id = o.shipper_id
      JOIN users du ON du.id = o.driver_id
      LEFT JOIN driver_profiles dp ON dp.user_id = o.driver_id
      JOIN vehicles v ON v.id = o.vehicle_id
      LEFT JOIN payments p ON p.order_id = o.id
    `;

    const rows =
      user.role === 'admin'
        ? await dbQueryAll(`${baseQuery} ORDER BY o.created_at DESC`)
        : await dbQueryAll(`${baseQuery} WHERE o.shipper_id = ? OR o.driver_id = ? ORDER BY o.created_at DESC`, [
            user.sub,
            user.sub,
          ]);

    res.json({ orders: rows });
  } catch (err) {
    console.error('List orders failed:', err);
    res.status(500).json({ error: 'Failed to load transport orders.' });
  }
});

// Public Live Tracking Lookup by Tracking Code (without exposing private OTP)
marketplaceRouter.get('/tracking/code/:trackingCode', async (req, res) => {
  try {
    const order = await dbQueryOne<{ id: string }>(
      `SELECT
        o.id, o.tracking_code, o.status, o.agreed_price_etb, o.pickup_confirmed_at, o.delivered_at,
        c.title AS cargo_title, c.origin_city, c.origin_lat, c.origin_lng,
        c.destination_city, c.destination_lat, c.destination_lng, c.distance_km,
        du.full_name AS driver_name, dp.current_lat AS driver_current_lat, dp.current_lng AS driver_current_lng,
        dp.last_gps_at AS driver_last_gps_at, v.plate_number, v.vehicle_type
      FROM transport_orders o
      JOIN cargo_requests c ON c.id = o.cargo_id
      JOIN users du ON du.id = o.driver_id
      LEFT JOIN driver_profiles dp ON dp.user_id = o.driver_id
      JOIN vehicles v ON v.id = o.vehicle_id
      WHERE UPPER(o.tracking_code) = UPPER(?)`,
      [req.params.trackingCode]
    );

    if (!order) {
      res.status(404).json({ error: 'Tracking code not found.' });
      return;
    }

    const logs = await dbQueryAll(
      'SELECT * FROM gps_tracking_logs WHERE order_id = ? ORDER BY recorded_at ASC',
      [order.id]
    );

    res.json({ order, gpsTrail: logs });
  } catch (err) {
    console.error('Track lookup failed:', err);
    res.status(500).json({ error: 'Failed to look up tracking code.' });
  }
});

// Order Pickup Confirmation (Driver)
marketplaceRouter.post(
  '/orders/:orderId/pickup',
  requireAuth,
  requireRole('driver', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const order = await dbQueryOne<{
        id: string;
        cargo_id: string;
        shipper_id: string;
        driver_id: string;
        tracking_code: string;
        status: string;
      }>('SELECT * FROM transport_orders WHERE id = ?', [req.params.orderId]);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (req.authUser!.role !== 'admin' && order.driver_id !== req.authUser!.sub) {
        res.status(403).json({ error: 'Not assigned to this transport order.' });
        return;
      }

      const now = nowIso();
      await dbTransaction(async (tx) => {
        await tx.execute(
          "UPDATE transport_orders SET status = 'in_transit', pickup_confirmed_at = ?, updated_at = ? WHERE id = ?",
          [now, now, order.id]
        );
        await tx.execute("UPDATE cargo_requests SET status = 'in_transit', updated_at = ? WHERE id = ?", [
          now,
          order.cargo_id,
        ]);
      });

      const updated = await dbQueryOne('SELECT * FROM transport_orders WHERE id = ?', [order.id]);
      await createNotification({
        userId: order.shipper_id,
        titleEn: `Cargo In Transit: ${order.tracking_code}`,
        titleAm: `ጭነት በጉዞ ላይ ነው፡ ${order.tracking_code}`,
        bodyEn: 'Driver confirmed pickup and departed origin hub.',
        bodyAm: 'አሽከርካሪው ጭነቱን ተረክቦ ጉዞ ጀምሯል።',
        category: 'order',
        relatedEntityType: 'order',
        relatedEntityId: order.id,
      });

      wsHub.broadcastPublic({ type: 'order:updated', payload: { order: updated } });
      res.json({ order: updated });
    } catch (err) {
      console.error('Pickup confirmation failed:', err);
      res.status(500).json({ error: 'Failed to confirm pickup.' });
    }
  }
);

// Order Delivery Confirmation (Driver or Shipper)
const deliverSchema = z.object({
  receiverName: z.string().trim().min(2).max(120),
  deliveryNotes: z.string().trim().max(500).default('Delivered in full condition'),
  otp: z.string().trim().max(10).optional(),
});

marketplaceRouter.post('/orders/:orderId/deliver', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = deliverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Receiver name is required to confirm delivery.' });
    return;
  }

  try {
    const order = await dbQueryOne<{
      id: string;
      cargo_id: string;
      shipper_id: string;
      driver_id: string;
      tracking_code: string;
      status: string;
      delivery_otp: string;
      agreed_price_etb: number;
    }>('SELECT * FROM transport_orders WHERE id = ?', [req.params.orderId]);

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const isParticipant =
      req.authUser!.role === 'admin' ||
      req.authUser!.sub === order.driver_id ||
      req.authUser!.sub === order.shipper_id;
    if (!isParticipant) {
      res.status(403).json({ error: 'Unauthorized to confirm delivery.' });
      return;
    }

    const nextStatus =
      req.authUser!.sub === order.shipper_id || req.authUser!.role === 'admin' ? 'completed' : 'delivered';
    const now = nowIso();

    await dbTransaction(async (tx) => {
      await tx.execute(
        `UPDATE transport_orders
         SET status = ?, delivered_at = ?, proof_receiver_name = ?, delivery_notes = ?, updated_at = ?
         WHERE id = ?`,
        [nextStatus, now, parsed.data.receiverName, parsed.data.deliveryNotes, now, order.id]
      );

      await tx.execute('UPDATE cargo_requests SET status = ?, updated_at = ? WHERE id = ?', [
        nextStatus === 'completed' ? 'completed' : 'delivered',
        now,
        order.cargo_id,
      ]);
      await tx.execute(
        "UPDATE driver_profiles SET availability_status = 'available', total_trips = total_trips + 1 WHERE user_id = ?",
        [order.driver_id]
      );
      await tx.execute('UPDATE shipper_profiles SET total_shipments = total_shipments + 1 WHERE user_id = ?', [
        order.shipper_id,
      ]);
      await tx.execute(
        "UPDATE payments SET status = 'release_approved', updated_at = ? WHERE order_id = ? AND status = 'escrow_held'",
        [now, order.id]
      );
    });

    const updated = await dbQueryOne('SELECT * FROM transport_orders WHERE id = ?', [order.id]);
    await writeAuditLog({
      actorUserId: req.authUser!.sub,
      actorRole: req.authUser!.role,
      action: 'ORDER_DELIVERY_CONFIRMED',
      entityType: 'order',
      entityId: order.id,
      details: { receiverName: parsed.data.receiverName, nextStatus },
      ipAddress: req.ip,
    });

    await createNotification({
      userId: order.shipper_id,
      titleEn: `Delivery Confirmed: ${order.tracking_code}`,
      titleAm: `ጭነት መድረሱ ተረጋግጧል፡ ${order.tracking_code}`,
      bodyEn: `Signed by ${parsed.data.receiverName}. Payment ready for release verification.`,
      bodyAm: `በ${parsed.data.receiverName} ተፈርሞ ተረክቧል። ክፍያ ለመልቀቅ ዝግጁ ነው።`,
      category: 'delivery',
      relatedEntityType: 'order',
      relatedEntityId: order.id,
    });

    await notifyAdmins({
      titleEn: `Delivery Completed: ${order.tracking_code}`,
      titleAm: `ማድረስ ተጠናቋል፡ ${order.tracking_code}`,
      bodyEn: `Receiver: ${parsed.data.receiverName}. Review payout release queue.`,
      bodyAm: `ተቀባይ፡ ${parsed.data.receiverName}። የክፍያ መልቀቂያ ወረፋን ይመልከቱ።`,
      category: 'payment',
      relatedEntityType: 'order',
      relatedEntityId: order.id,
    });

    wsHub.broadcastPublic({ type: 'order:updated', payload: { order: updated } });
    res.json({ order: updated });
  } catch (err) {
    console.error('Delivery confirmation failed:', err);
    res.status(500).json({ error: 'Failed to record delivery confirmation.' });
  }
});

// Real GPS Ping Submission (Android FusedLocation + Offline Batch Flush + WebSocket Broadcast)
const gpsPingSchema = z.object({
  orderId: z.string().trim().min(3),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speedKmh: z.number().min(0).max(180).default(0),
  headingDeg: z.number().min(0).max(360).default(0),
  locationLabel: z.string().trim().max(140).default('Highway Corridor Checkpoint'),
  accuracyMeters: z.number().min(0).max(5000).optional(),
  batteryPct: z.number().int().min(0).max(100).optional(),
  source: z.enum(['device_gps', 'fused_background', 'web_dispatch', 'admin_manual']).default('device_gps'),
  isOfflineQueued: z.boolean().default(false),
  recordedAt: z.string().datetime().optional(),
});

marketplaceRouter.post(
  '/tracking/ping',
  requireAuth,
  requireRole('driver', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = gpsPingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GPS coordinates.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    try {
      const order = await dbQueryOne<{
        id: string;
        driver_id: string;
        shipper_id: string;
        tracking_code: string;
      }>('SELECT id, driver_id, shipper_id, tracking_code FROM transport_orders WHERE id = ?', [d.orderId]);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (req.authUser!.role !== 'admin' && order.driver_id !== req.authUser!.sub) {
        res.status(403).json({ error: 'Unauthorized GPS update for this order.' });
        return;
      }

      const pingId = randomUUID();
      const recordedAt = d.recordedAt || nowIso();

      await dbTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO gps_tracking_logs (
            id, order_id, driver_id, lat, lng, speed_kmh, heading_deg,
            location_label, accuracy_meters, battery_pct, source, is_offline_queued, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            pingId,
            order.id,
            order.driver_id,
            d.lat,
            d.lng,
            d.speedKmh,
            d.headingDeg,
            d.locationLabel,
            d.accuracyMeters ?? 0,
            d.batteryPct ?? null,
            d.source,
            dbBool(d.isOfflineQueued),
            recordedAt,
          ]
        );

        await tx.execute(
          'UPDATE driver_profiles SET current_lat = ?, current_lng = ?, last_gps_at = ? WHERE user_id = ?',
          [d.lat, d.lng, recordedAt, order.driver_id]
        );
      });

      const ping = await dbQueryOne('SELECT * FROM gps_tracking_logs WHERE id = ?', [pingId]);
      wsHub.broadcastPublic({
        type: 'gps:updated',
        payload: { orderId: order.id, trackingCode: order.tracking_code, ping },
      });

      res.status(201).json({ ping });
    } catch (err) {
      console.error('GPS ping failed:', err);
      res.status(500).json({ error: 'Failed to save GPS telemetry.' });
    }
  }
);

// Batch Offline GPS Flush (Android flushes queued coordinates when network recovers)
const gpsBatchSchema = z.object({
  pings: z.array(gpsPingSchema).min(1).max(200),
});

marketplaceRouter.post(
  '/tracking/ping/batch',
  requireAuth,
  requireRole('driver', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = gpsBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GPS batch payload.', details: parsed.error.flatten() });
      return;
    }

    try {
      const sorted = [...parsed.data.pings].sort((a, b) =>
        (a.recordedAt || '').localeCompare(b.recordedAt || '')
      );
      const savedPings: Array<{ orderId: string; trackingCode: string; ping: unknown }> = [];

      await dbTransaction(async (tx) => {
        for (const d of sorted) {
          const order = await tx.queryOne<{
            id: string;
            driver_id: string;
            tracking_code: string;
          }>('SELECT id, driver_id, tracking_code FROM transport_orders WHERE id = ?', [d.orderId]);
          if (!order) continue;
          if (req.authUser!.role !== 'admin' && order.driver_id !== req.authUser!.sub) {
            throw new Error('FORBIDDEN_ORDER_GPS');
          }

          const pingId = randomUUID();
          const recordedAt = d.recordedAt || nowIso();

          await tx.execute(
            `INSERT INTO gps_tracking_logs (
              id, order_id, driver_id, lat, lng, speed_kmh, heading_deg,
              location_label, accuracy_meters, battery_pct, source, is_offline_queued, recorded_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              pingId,
              order.id,
              order.driver_id,
              d.lat,
              d.lng,
              d.speedKmh,
              d.headingDeg,
              d.locationLabel,
              d.accuracyMeters ?? 0,
              d.batteryPct ?? null,
              d.source,
              dbBool(true),
              recordedAt,
            ]
          );

          await tx.execute(
            'UPDATE driver_profiles SET current_lat = ?, current_lng = ?, last_gps_at = ? WHERE user_id = ?',
            [d.lat, d.lng, recordedAt, order.driver_id]
          );

          const saved = await tx.queryOne('SELECT * FROM gps_tracking_logs WHERE id = ?', [pingId]);
          savedPings.push({ orderId: order.id, trackingCode: order.tracking_code, ping: saved });
        }
      });

      const last = savedPings[savedPings.length - 1];
      if (last) {
        wsHub.broadcastPublic({
          type: 'gps:updated',
          payload: last,
        });
      }

      res.status(201).json({ syncedCount: savedPings.length });
    } catch (err) {
      if (err instanceof Error && err.message === 'FORBIDDEN_ORDER_GPS') {
        res.status(403).json({ error: 'Unauthorized GPS update for one or more orders.' });
        return;
      }
      console.error('GPS batch flush failed:', err);
      res.status(500).json({ error: 'Failed to sync offline GPS batch.' });
    }
  }
);

marketplaceRouter.get('/tracking/order/:orderId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const order = await dbQueryOne<{ id: string; shipper_id: string; driver_id: string }>(
      'SELECT id, shipper_id, driver_id FROM transport_orders WHERE id = ?',
      [req.params.orderId]
    );
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (
      req.authUser!.role !== 'admin' &&
      order.shipper_id !== req.authUser!.sub &&
      order.driver_id !== req.authUser!.sub
    ) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const trail = await dbQueryAll(
      'SELECT * FROM gps_tracking_logs WHERE order_id = ? ORDER BY recorded_at ASC',
      [order.id]
    );
    res.json({ gpsTrail: trail });
  } catch (err) {
    console.error('Fetch GPS trail failed:', err);
    res.status(500).json({ error: 'Failed to load GPS trail.' });
  }
});

// Reviews
const reviewSchema = z.object({
  orderId: z.string().trim().min(3),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
});

marketplaceRouter.post('/reviews', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review.' });
    return;
  }
  try {
    const order = await dbQueryOne<{ id: string; shipper_id: string; driver_id: string; status: string }>(
      'SELECT id, shipper_id, driver_id, status FROM transport_orders WHERE id = ?',
      [parsed.data.orderId]
    );
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!['delivered', 'completed'].includes(order.status)) {
      res.status(400).json({ error: 'Reviews can only be submitted after delivery.' });
      return;
    }
    const reviewerId = req.authUser!.sub;
    if (reviewerId !== order.shipper_id && reviewerId !== order.driver_id) {
      res.status(403).json({ error: 'Only trip participants can leave a review.' });
      return;
    }
    const revieweeId = reviewerId === order.shipper_id ? order.driver_id : order.shipper_id;
    const id = randomUUID();

    await dbExecute(
      `INSERT INTO reviews (id, order_id, reviewer_id, reviewee_id, rating, comment)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(order_id, reviewer_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment`,
      [id, order.id, reviewerId, revieweeId, parsed.data.rating, parsed.data.comment]
    );

    const avgRow = await dbQueryOne<{ avg_rating: number }>(
      'SELECT AVG(rating) AS avg_rating FROM reviews WHERE reviewee_id = ?',
      [revieweeId]
    );
    const avgVal = Number((avgRow?.avg_rating ?? 5).toFixed(2));

    await dbExecute('UPDATE driver_profiles SET rating_avg = ? WHERE user_id = ?', [avgVal, revieweeId]);
    await dbExecute('UPDATE shipper_profiles SET rating_avg = ? WHERE user_id = ?', [avgVal, revieweeId]);

    res.status(201).json({ ok: true, ratingAvg: avgVal });
  } catch (err) {
    console.error('Submit review failed:', err);
    res.status(500).json({ error: 'Failed to submit review.' });
  }
});

marketplaceRouter.get('/reviews', async (_req, res) => {
  try {
    const rows = await dbQueryAll(
      `SELECT r.*, ru.full_name AS reviewer_name, eu.full_name AS reviewee_name, o.tracking_code
       FROM reviews r
       JOIN users ru ON ru.id = r.reviewer_id
       JOIN users eu ON eu.id = r.reviewee_id
       JOIN transport_orders o ON o.id = r.order_id
       ORDER BY r.created_at DESC
       LIMIT 30`
    );
    res.json({ reviews: rows });
  } catch (err) {
    console.error('List reviews failed:', err);
    res.status(500).json({ error: 'Failed to load reviews.' });
  }
});
