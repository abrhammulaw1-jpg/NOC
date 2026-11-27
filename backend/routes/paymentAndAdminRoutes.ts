import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  dbBool,
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  getDbEngine,
  getDbPath,
  getSqliteDb,
  nowIso,
} from '../db/database.ts';
import { wsHub } from '../realtime/wsHub.ts';
import { requireAuth, requireRole, writeAuditLog } from '../security/auth.ts';
import type { AuthenticatedRequest } from '../security/auth.ts';
import { createNotification, notifyAdmins } from '../services/notifications.ts';
import {
  GatewayNotConfiguredError,
  getPaymentGatewayConfig,
  initializeChapaCheckout,
  initializeTelebirrPreOrder,
  queryTelebirrOrder,
  verifyChapaTransaction,
  verifyChapaWebhookSignature,
  verifyTelebirrCallbackSignature,
} from '../services/paymentsGateway.ts';

export const paymentAdminRouter = Router();

interface RawBodyRequest extends AuthenticatedRequest {
  rawBody?: string;
}

function resolvePublicBaseUrl(req: AuthenticatedRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

// --- ETHIOPIAN PAYMENTS (Chapa, Telebirr, Bank Transfer in ETB) ---

paymentAdminRouter.get('/payments/config', (_req, res) => {
  res.json(getPaymentGatewayConfig());
});

const initiatePaymentSchema = z.object({
  orderId: z.string().trim().min(3),
  provider: z.enum(['chapa', 'telebirr', 'bank_transfer']),
  providerTxRef: z.string().trim().max(100).optional(),
  bankAccountRef: z.string().trim().max(120).optional(),
  receiptNote: z.string().trim().max(300).default(''),
});

paymentAdminRouter.get('/payments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const baseQuery = `
      SELECT
        p.*,
        o.tracking_code,
        o.status AS order_status,
        c.title AS cargo_title,
        c.origin_city,
        c.destination_city,
        su.full_name AS shipper_name,
        du.full_name AS driver_name
      FROM payments p
      JOIN transport_orders o ON o.id = p.order_id
      JOIN cargo_requests c ON c.id = o.cargo_id
      JOIN users su ON su.id = p.shipper_id
      JOIN users du ON du.id = p.driver_id
    `;

    const payments =
      user.role === 'admin'
        ? await dbQueryAll(`${baseQuery} ORDER BY p.created_at DESC`)
        : await dbQueryAll(`${baseQuery} WHERE p.shipper_id = ? OR p.driver_id = ? ORDER BY p.created_at DESC`, [
            user.sub,
            user.sub,
          ]);

    const transactions =
      user.role === 'admin'
        ? await dbQueryAll('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 100')
        : await dbQueryAll('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [
            user.sub,
          ]);

    res.json({ payments, transactions, gatewayConfig: getPaymentGatewayConfig() });
  } catch (err) {
    console.error('List payments failed:', err);
    res.status(500).json({ error: 'Failed to load payment records.' });
  }
});

paymentAdminRouter.post(
  '/payments/initiate',
  requireAuth,
  requireRole('shipper', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = initiatePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment submission.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;

    try {
      const order = await dbQueryOne<{
        id: string;
        shipper_id: string;
        driver_id: string;
        agreed_price_etb: number;
        tracking_code: string;
      }>('SELECT * FROM transport_orders WHERE id = ?', [d.orderId]);

      if (!order) {
        res.status(404).json({ error: 'Transport order not found.' });
        return;
      }
      if (req.authUser!.role !== 'admin' && order.shipper_id !== req.authUser!.sub) {
        res.status(403).json({ error: 'Only the order shipper can initiate payment.' });
        return;
      }

      const existing = await dbQueryOne('SELECT id, status FROM payments WHERE order_id = ?', [order.id]);
      if (existing) {
        res.status(409).json({ error: 'A payment record already exists for this order.' });
        return;
      }

      const shipperUser = await dbQueryOne<{ email: string; full_name: string; phone: string }>(
        'SELECT email, full_name, phone FROM users WHERE id = ?',
        [order.shipper_id]
      );

      const amount = order.agreed_price_etb;
      const fee = Math.round(amount * 0.05);
      const payout = amount - fee;

      const prefixMap: Record<'chapa' | 'telebirr' | 'bank_transfer', string> = {
        chapa: 'CHAPA-NOC',
        telebirr: 'TB-NOC',
        bank_transfer: 'CBE-TRF',
      };
      const txRef =
        d.providerTxRef && d.providerTxRef.length >= 4
          ? d.providerTxRef.toUpperCase()
          : `${prefixMap[d.provider]}-${randomInt(1000000, 9999999)}`;

      let checkoutUrl = '';
      let gatewayMode = 'manual';
      let rawStatus = 'pending_verification';
      const baseUrl = resolvePublicBaseUrl(req);

      if (d.provider === 'chapa') {
        const chapaInit = await initializeChapaCheckout({
          amountEtb: amount,
          txRef,
          email: shipperUser?.email || req.authUser!.email,
          fullName: shipperUser?.full_name || req.authUser!.fullName,
          phone: shipperUser?.phone || '+251911000000',
          trackingCode: order.tracking_code,
          callbackUrl: `${baseUrl}/api/v1/payments/webhooks/chapa`,
          returnUrl: `${baseUrl}/?payment_tx=${encodeURIComponent(txRef)}`,
        });
        checkoutUrl = chapaInit.checkoutUrl;
        gatewayMode = chapaInit.mode;
        rawStatus = chapaInit.rawStatus;
      } else if (d.provider === 'telebirr') {
        const telebirrInit = await initializeTelebirrPreOrder({
          amountEtb: amount,
          txRef,
          trackingCode: order.tracking_code,
          notifyUrl: `${baseUrl}/api/v1/payments/webhooks/telebirr`,
          redirectUrl: `${baseUrl}/?payment_tx=${encodeURIComponent(txRef)}`,
        });
        checkoutUrl = telebirrInit.checkoutUrl;
        gatewayMode = 'telebirr_gateway';
        rawStatus = telebirrInit.rawStatus;
      } else {
        if (!d.bankAccountRef?.trim()) {
          res.status(400).json({ error: 'Receiving bank account reference is required for Bank Transfer.' });
          return;
        }
      }

      const paymentId = `pay-${randomUUID().slice(0, 8)}`;
      const txId = `tx-${randomUUID().slice(0, 8)}`;

      await dbTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO payments (
            id, order_id, shipper_id, driver_id, amount_etb, platform_fee_etb, driver_payout_etb,
            provider, provider_tx_ref, bank_account_ref, checkout_url, gateway_mode, gateway_raw_status,
            status, receipt_note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_verification', ?)`,
          [
            paymentId,
            order.id,
            order.shipper_id,
            order.driver_id,
            amount,
            fee,
            payout,
            d.provider,
            txRef,
            d.bankAccountRef ?? '',
            checkoutUrl,
            gatewayMode,
            rawStatus,
            d.receiptNote || `${d.provider.toUpperCase()} ETB escrow checkout initiated`,
          ]
        );

        await tx.execute(
          `INSERT INTO transactions (id, payment_id, order_id, user_id, tx_type, amount_etb, currency, reference_code, description)
           VALUES (?, ?, ?, ?, 'escrow_deposit', ?, 'ETB', ?, ?)`,
          [
            txId,
            paymentId,
            order.id,
            order.shipper_id,
            amount,
            `NOC-TX-${randomInt(10000, 99999)}`,
            `${d.provider.toUpperCase()} escrow initiated for ${order.tracking_code} (awaiting verification)`,
          ]
        );
      });

      const payment = await dbQueryOne('SELECT * FROM payments WHERE id = ?', [paymentId]);

      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: req.authUser!.role,
        action: 'PAYMENT_INITIATED',
        entityType: 'payment',
        entityId: paymentId,
        details: { provider: d.provider, amountEtb: amount, txRef, gatewayMode },
        ipAddress: req.ip,
      });

      await notifyAdmins({
        titleEn: `ETB ${amount.toLocaleString()} Payment (${d.provider.toUpperCase()})`,
        titleAm: `${amount.toLocaleString()} ብር ክፍያ (${d.provider.toUpperCase()})`,
        bodyEn: `Order ${order.tracking_code} — Ref ${txRef} (pending verification).`,
        bodyAm: `ትዕዛዝ ${order.tracking_code} — ማጣቀሻ ${txRef} (ማረጋገጫ በመጠባበቅ ላይ)።`,
        category: 'payment',
        relatedEntityType: 'payment',
        relatedEntityId: paymentId,
      });

      wsHub.broadcastPublic({ type: 'payment:updated', payload: { payment } });
      res.status(201).json({ payment, checkoutUrl, gatewayMode });
    } catch (err) {
      if (err instanceof GatewayNotConfiguredError) {
        res.status(503).json({
          error: err.message,
          code: 'GATEWAY_NOT_CONFIGURED',
          provider: err.provider,
          missingEnvVars: err.missingEnvVars,
        });
        return;
      }
      console.error('Payment initiate failed:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Payment gateway initiation failed.',
      });
    }
  }
);

// Verify Payment Directly with Chapa / Telebirr API (Shipper or Admin)
paymentAdminRouter.post(
  '/payments/:paymentId/verify-gateway',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const payment = await dbQueryOne<{
        id: string;
        order_id: string;
        shipper_id: string;
        driver_id: string;
        amount_etb: number;
        provider: 'chapa' | 'telebirr' | 'bank_transfer';
        provider_tx_ref: string;
        status: string;
      }>('SELECT * FROM payments WHERE id = ?', [req.params.paymentId]);

      if (!payment) {
        res.status(404).json({ error: 'Payment not found.' });
        return;
      }
      if (
        req.authUser!.role !== 'admin' &&
        req.authUser!.sub !== payment.shipper_id &&
        req.authUser!.sub !== payment.driver_id
      ) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (payment.provider === 'bank_transfer') {
        res.status(400).json({ error: 'Bank transfers require administrator receipt verification.' });
        return;
      }

      const verification =
        payment.provider === 'chapa'
          ? await verifyChapaTransaction(payment.provider_tx_ref)
          : await queryTelebirrOrder(payment.provider_tx_ref);

      const now = nowIso();
      if (verification.verified) {
        await dbExecute(
          `UPDATE payments
           SET status = 'escrow_held', gateway_raw_status = ?, webhook_verified_at = ?, updated_at = ?
           WHERE id = ? AND status IN ('pending_verification', 'failed')`,
          [verification.gatewayStatus, now, now, payment.id]
        );
      } else if (verification.gatewayStatus === 'failed' || verification.gatewayStatus === 'cancelled') {
        await dbExecute(
          `UPDATE payments
           SET status = 'failed', gateway_raw_status = ?, updated_at = ?
           WHERE id = ? AND status = 'pending_verification'`,
          [verification.gatewayStatus, now, payment.id]
        );
      }

      const updated = await dbQueryOne('SELECT * FROM payments WHERE id = ?', [payment.id]);
      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: req.authUser!.role,
        action: 'PAYMENT_GATEWAY_VERIFIED',
        entityType: 'payment',
        entityId: payment.id,
        details: { verified: verification.verified, gatewayStatus: verification.gatewayStatus },
        ipAddress: req.ip,
      });

      wsHub.broadcastPublic({ type: 'payment:updated', payload: { payment: updated } });
      res.json({ payment: updated, verification });
    } catch (err) {
      if (err instanceof GatewayNotConfiguredError) {
        res.status(503).json({
          error: err.message,
          code: 'GATEWAY_NOT_CONFIGURED',
          provider: err.provider,
          missingEnvVars: err.missingEnvVars,
        });
        return;
      }
      console.error('Gateway verify failed:', err);
      res.status(502).json({ error: err instanceof Error ? err.message : 'Gateway verification error.' });
    }
  }
);

// Official Chapa Webhook Receiver (HMAC-SHA256 Verified)
paymentAdminRouter.post('/payments/webhooks/chapa', async (req: RawBodyRequest, res) => {
  const sigHeader = (req.headers['x-chapa-signature'] || req.headers['chapa-signature']) as string | undefined;
  const rawBody = req.rawBody ?? JSON.stringify(req.body ?? {});
  const txRef = String(req.body?.tx_ref || req.body?.trx_ref || '').trim();
  const sigValid = verifyChapaWebhookSignature(rawBody, sigHeader);

  try {
    await dbExecute(
      `INSERT INTO payment_webhook_events (id, provider, provider_tx_ref, event_type, signature_valid, payload_json, processed_status)
       VALUES (?, 'chapa', ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        txRef,
        String(req.body?.event || req.body?.status || 'webhook'),
        dbBool(sigValid),
        rawBody.slice(0, 8000),
        sigValid ? 'accepted' : 'rejected_signature',
      ]
    );

    if (!sigValid) {
      res.status(401).json({ error: 'Invalid Chapa webhook signature.' });
      return;
    }

    if (txRef) {
      const payment = await dbQueryOne<{ id: string; shipper_id: string; amount_etb: number }>(
        'SELECT id, shipper_id, amount_etb FROM payments WHERE provider_tx_ref = ?',
        [txRef]
      );
      if (payment) {
        let verifiedPaid = String(req.body?.status || '').toLowerCase() === 'success';
        let gatewayStatus = String(req.body?.status || 'success').toLowerCase();
        if (process.env.CHAPA_SECRET_KEY?.trim()) {
          const serverVerify = await verifyChapaTransaction(txRef);
          verifiedPaid = serverVerify.verified;
          gatewayStatus = serverVerify.gatewayStatus;
        }
        const nextStatus = verifiedPaid ? 'escrow_held' : gatewayStatus === 'failed' ? 'failed' : 'pending_verification';
        const now = nowIso();
        await dbExecute(
          `UPDATE payments
           SET status = ?, gateway_raw_status = ?, webhook_verified_at = ?, updated_at = ?
           WHERE id = ? AND status IN ('pending_verification', 'failed')`,
          [nextStatus, gatewayStatus, now, now, payment.id]
        );
        const updated = await dbQueryOne('SELECT * FROM payments WHERE id = ?', [payment.id]);
        wsHub.broadcastPublic({ type: 'payment:updated', payload: { payment: updated } });
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Chapa webhook error:', err);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

// Official Telebirr Webhook Receiver (RSA-SHA256 Verified)
paymentAdminRouter.post('/payments/webhooks/telebirr', async (req: RawBodyRequest, res) => {
  const payload = (req.body || {}) as Record<string, unknown>;
  const sig = String(payload.sign || req.headers['x-telebirr-signature'] || '');
  const txRef = String(payload.merch_order_id || (payload.biz_content as Record<string, unknown> | undefined)?.merch_order_id || '').trim();
  const sigValid = verifyTelebirrCallbackSignature(payload, sig);

  try {
    await dbExecute(
      `INSERT INTO payment_webhook_events (id, provider, provider_tx_ref, event_type, signature_valid, payload_json, processed_status)
       VALUES (?, 'telebirr', ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        txRef,
        String(payload.trade_status || payload.notify_type || 'webhook'),
        dbBool(sigValid),
        JSON.stringify(payload).slice(0, 8000),
        sigValid ? 'accepted' : 'rejected_signature',
      ]
    );

    if (!sigValid) {
      res.status(401).json({ error: 'Invalid Telebirr callback signature.' });
      return;
    }

    if (txRef) {
      const payment = await dbQueryOne<{ id: string }>('SELECT id FROM payments WHERE provider_tx_ref = ?', [txRef]);
      if (payment) {
        const tradeStatus = String(payload.trade_status || '').toUpperCase();
        const nextStatus = tradeStatus === 'PAY_SUCCESS' || tradeStatus === 'COMPLETED' ? 'escrow_held' : 'pending_verification';
        const now = nowIso();
        await dbExecute(
          `UPDATE payments
           SET status = ?, gateway_raw_status = ?, webhook_verified_at = ?, updated_at = ?
           WHERE id = ? AND status IN ('pending_verification', 'failed')`,
          [nextStatus, tradeStatus.toLowerCase(), now, now, payment.id]
        );
        const updated = await dbQueryOne('SELECT * FROM payments WHERE id = ?', [payment.id]);
        wsHub.broadcastPublic({ type: 'payment:updated', payload: { payment: updated } });
      }
    }

    res.json({ code: '0', msg: 'success' });
  } catch (err) {
    console.error('Telebirr webhook error:', err);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

// Admin Verifies Payment into Escrow (Bank Transfer slip or manual audit)
paymentAdminRouter.post(
  '/payments/:paymentId/verify',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const payment = await dbQueryOne<{
        id: string;
        order_id: string;
        shipper_id: string;
        driver_id: string;
        amount_etb: number;
        status: string;
      }>('SELECT * FROM payments WHERE id = ?', [req.params.paymentId]);

      if (!payment) {
        res.status(404).json({ error: 'Payment not found.' });
        return;
      }

      const now = nowIso();
      await dbExecute(
        `UPDATE payments
         SET status = 'escrow_held', verified_by_admin_id = ?, verified_at = ?, updated_at = ?
         WHERE id = ?`,
        [req.authUser!.sub, now, now, payment.id]
      );

      const updated = await dbQueryOne('SELECT * FROM payments WHERE id = ?', [payment.id]);
      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: 'admin',
        action: 'PAYMENT_VERIFIED_ESCROW',
        entityType: 'payment',
        entityId: payment.id,
        ipAddress: req.ip,
      });

      await createNotification({
        userId: payment.shipper_id,
        titleEn: `Payment Verified in Escrow (ETB ${payment.amount_etb.toLocaleString()})`,
        titleAm: `ክፍያዎ በኢስክሮ ተረጋግጧል (${payment.amount_etb.toLocaleString()} ብር)`,
        bodyEn: 'Funds are safely secured until delivery confirmation.',
        bodyAm: 'ጭነቱ እስኪደርስ ድረስ ክፍያው በአስተማማኝ ሁኔታ ተይዟል።',
        category: 'payment',
        relatedEntityType: 'payment',
        relatedEntityId: payment.id,
      });

      wsHub.broadcastPublic({ type: 'payment:updated', payload: { payment: updated } });
      res.json({ payment: updated });
    } catch (err) {
      console.error('Admin verify payment failed:', err);
      res.status(500).json({ error: 'Failed to verify payment.' });
    }
  }
);

// Admin Approves & Releases Driver Payout After Delivery Verification
paymentAdminRouter.post(
  '/payments/:paymentId/release',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const payment = await dbQueryOne<{
        id: string;
        order_id: string;
        shipper_id: string;
        driver_id: string;
        amount_etb: number;
        platform_fee_etb: number;
        driver_payout_etb: number;
        status: string;
      }>('SELECT * FROM payments WHERE id = ?', [req.params.paymentId]);

      if (!payment) {
        res.status(404).json({ error: 'Payment not found.' });
        return;
      }
      if (payment.status === 'released') {
        res.status(400).json({ error: 'Payment has already been released.' });
        return;
      }
      if (!['escrow_held', 'release_approved'].includes(payment.status)) {
        res.status(400).json({ error: 'Payment must be verified in escrow before release.' });
        return;
      }

      const order = await dbQueryOne<{ id: string; cargo_id: string; status: string; tracking_code: string }>(
        'SELECT id, cargo_id, status, tracking_code FROM transport_orders WHERE id = ?',
        [payment.order_id]
      );

      if (!order || !['delivered', 'completed'].includes(order.status)) {
        res.status(400).json({
          error: 'Cannot release payout before delivery has been confirmed for this transport order.',
        });
        return;
      }

      const now = nowIso();
      await dbTransaction(async (tx) => {
        await tx.execute(
          `UPDATE payments
           SET status = 'released', released_by_admin_id = ?, released_at = ?, updated_at = ?
           WHERE id = ?`,
          [req.authUser!.sub, now, now, payment.id]
        );

        await tx.execute("UPDATE transport_orders SET status = 'completed', updated_at = ? WHERE id = ?", [
          now,
          order.id,
        ]);
        await tx.execute("UPDATE cargo_requests SET status = 'completed', updated_at = ? WHERE id = ?", [
          now,
          order.cargo_id,
        ]);

        await tx.execute(
          `INSERT INTO transactions (id, payment_id, order_id, user_id, tx_type, amount_etb, currency, reference_code, description)
           VALUES (?, ?, ?, ?, 'driver_payout', ?, 'ETB', ?, ?)`,
          [
            `tx-${randomUUID().slice(0, 8)}`,
            payment.id,
            order.id,
            payment.driver_id,
            payment.driver_payout_etb,
            `NOC-PAYOUT-${randomInt(10000, 99999)}`,
            `Driver settlement released for ${order.tracking_code}`,
          ]
        );

        await tx.execute(
          `INSERT INTO transactions (id, payment_id, order_id, user_id, tx_type, amount_etb, currency, reference_code, description)
           VALUES (?, ?, ?, ?, 'platform_fee', ?, 'ETB', ?, ?)`,
          [
            `tx-${randomUUID().slice(0, 8)}`,
            payment.id,
            order.id,
            payment.shipper_id,
            payment.platform_fee_etb,
            `NOC-FEE-${randomInt(10000, 99999)}`,
            `5% platform service fee for ${order.tracking_code}`,
          ]
        );
      });

      const updated = await dbQueryOne('SELECT * FROM payments WHERE id = ?', [payment.id]);
      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: 'admin',
        action: 'PAYMENT_RELEASED_TO_DRIVER',
        entityType: 'payment',
        entityId: payment.id,
        details: { driverPayoutEtb: payment.driver_payout_etb, trackingCode: order.tracking_code },
        ipAddress: req.ip,
      });

      await createNotification({
        userId: payment.driver_id,
        titleEn: `Payout Released: ETB ${payment.driver_payout_etb.toLocaleString()}`,
        titleAm: `ክፍያ ተለቋል፡ ${payment.driver_payout_etb.toLocaleString()} ብር`,
        bodyEn: `Settlement for order ${order.tracking_code} has been approved and released.`,
        bodyAm: `ለትዕዛዝ ${order.tracking_code} ክፍያዎ ጸድቆ ተለቋል።`,
        category: 'payment',
        relatedEntityType: 'payment',
        relatedEntityId: payment.id,
      });

      wsHub.broadcastPublic({ type: 'payment:updated', payload: { payment: updated } });
      res.json({ payment: updated });
    } catch (err) {
      console.error('Release payment failed:', err);
      res.status(500).json({ error: 'Failed to release payment.' });
    }
  }
);

// --- NOTIFICATIONS ---

paymentAdminRouter.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await dbQueryAll(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.authUser!.sub]
    );
    const unread = await dbQueryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = ?',
      [req.authUser!.sub, dbBool(false)]
    );
    res.json({ notifications: rows, unreadCount: unread?.count ?? 0 });
  } catch (err) {
    console.error('Notifications fetch failed:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

paymentAdminRouter.post('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await dbExecute('UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?', [
      dbBool(true),
      req.params.id,
      req.authUser!.sub,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

paymentAdminRouter.post('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await dbExecute('UPDATE notifications SET is_read = ? WHERE user_id = ?', [
      dbBool(true),
      req.authUser!.sub,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// --- ADMIN MANAGEMENT, LIVE FLEET LOCATIONS, REPORTS, AUDIT LOGS & BACKUPS ---

paymentAdminRouter.get('/admin/overview', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const [
      usersCount,
      shippersCount,
      driversCount,
      openCargoCount,
      activeOrdersCount,
      completedOrdersCount,
      revenueStats,
      users,
      vehicles,
      activeDriverLocations,
      auditLogs,
      backups,
      corridorStats,
    ] = await Promise.all([
      dbQueryOne<{ c: number }>('SELECT COUNT(*) AS c FROM users'),
      dbQueryOne<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'shipper'"),
      dbQueryOne<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'driver'"),
      dbQueryOne<{ c: number }>("SELECT COUNT(*) AS c FROM cargo_requests WHERE status IN ('open', 'bidding')"),
      dbQueryOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM transport_orders WHERE status IN ('assigned', 'pickup_confirmed', 'in_transit', 'arrived')"
      ),
      dbQueryOne<{ c: number }>(
        "SELECT COUNT(*) AS c FROM transport_orders WHERE status IN ('delivered', 'completed')"
      ),
      dbQueryOne<{ total_gmv_etb: number; escrow_held_etb: number; realized_fees_etb: number }>(
        `SELECT
          COALESCE(SUM(amount_etb), 0) AS total_gmv_etb,
          COALESCE(SUM(CASE WHEN status IN ('escrow_held', 'release_approved', 'pending_verification') THEN amount_etb ELSE 0 END), 0) AS escrow_held_etb,
          COALESCE(SUM(CASE WHEN status = 'released' THEN platform_fee_etb ELSE 0 END), 0) AS realized_fees_etb
        FROM payments`
      ),
      dbQueryAll(
        `SELECT
          u.id, u.email, u.phone, u.full_name, u.role, u.preferred_lang, u.is_verified, u.is_active, u.created_at,
          sp.company_name, sp.verified_status AS shipper_verified_status,
          dp.license_number, dp.verified_status AS driver_verified_status, dp.availability_status, dp.current_lat, dp.current_lng, dp.last_gps_at
        FROM users u
        LEFT JOIN shipper_profiles sp ON sp.user_id = u.id
        LEFT JOIN driver_profiles dp ON dp.user_id = u.id
        ORDER BY u.created_at DESC`
      ),
      dbQueryAll(
        `SELECT v.*, u.full_name AS driver_name, u.email AS driver_email
         FROM vehicles v
         JOIN driver_profiles dp ON dp.id = v.driver_id
         JOIN users u ON u.id = dp.user_id
         ORDER BY v.created_at DESC`
      ),
      dbQueryAll(
        `SELECT
          u.id AS driver_id,
          u.full_name AS driver_name,
          u.phone AS driver_phone,
          dp.city,
          dp.region,
          dp.availability_status,
          dp.current_lat,
          dp.current_lng,
          dp.last_gps_at,
          (
            SELECT o.tracking_code FROM transport_orders o
            WHERE o.driver_id = u.id AND o.status IN ('assigned', 'pickup_confirmed', 'in_transit', 'arrived')
            ORDER BY o.created_at DESC LIMIT 1
          ) AS active_tracking_code,
          (
            SELECT v.plate_number FROM vehicles v
            WHERE v.driver_id = dp.id
            ORDER BY v.created_at DESC LIMIT 1
          ) AS plate_number
        FROM driver_profiles dp
        JOIN users u ON u.id = dp.user_id
        WHERE dp.current_lat IS NOT NULL AND dp.current_lng IS NOT NULL
        ORDER BY dp.last_gps_at DESC`
      ),
      dbQueryAll(
        `SELECT a.*, u.full_name AS actor_name, u.email AS actor_email
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_user_id
         ORDER BY a.created_at DESC
         LIMIT 80`
      ),
      dbQueryAll('SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 20'),
      dbQueryAll(
        `SELECT
          origin_city || ' → ' || destination_city AS corridor,
          COUNT(*) AS loads_count,
          COALESCE(SUM(budget_etb), 0) AS volume_etb
        FROM cargo_requests
        GROUP BY origin_city, destination_city
        ORDER BY volume_etb DESC
        LIMIT 8`
      ),
    ]);

    res.json({
      dbEngine: getDbEngine(),
      gatewayConfig: getPaymentGatewayConfig(),
      metrics: {
        totalUsers: usersCount?.c ?? 0,
        shippersCount: shippersCount?.c ?? 0,
        driversCount: driversCount?.c ?? 0,
        openCargoCount: openCargoCount?.c ?? 0,
        activeOrdersCount: activeOrdersCount?.c ?? 0,
        completedOrdersCount: completedOrdersCount?.c ?? 0,
        totalGmvEtb: revenueStats?.total_gmv_etb ?? 0,
        escrowHeldEtb: revenueStats?.escrow_held_etb ?? 0,
        realizedFeesEtb: revenueStats?.realized_fees_etb ?? 0,
      },
      users,
      vehicles,
      activeDriverLocations,
      auditLogs,
      backups,
      corridorStats,
    });
  } catch (err) {
    console.error('Admin overview failed:', err);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

paymentAdminRouter.patch(
  '/admin/users/:userId',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      isVerified: z.boolean().optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user moderation update.' });
      return;
    }

    try {
      const target = await dbQueryOne<{ id: string; role: string }>('SELECT id, role FROM users WHERE id = ?', [
        req.params.userId,
      ]);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const now = nowIso();
      if (typeof parsed.data.isVerified === 'boolean') {
        const statusStr = parsed.data.isVerified ? 'verified' : 'pending';
        await dbExecute('UPDATE users SET is_verified = ?, updated_at = ? WHERE id = ?', [
          dbBool(parsed.data.isVerified),
          now,
          target.id,
        ]);
        await dbExecute('UPDATE shipper_profiles SET verified_status = ? WHERE user_id = ?', [statusStr, target.id]);
        await dbExecute('UPDATE driver_profiles SET verified_status = ? WHERE user_id = ?', [statusStr, target.id]);
      }
      if (typeof parsed.data.isActive === 'boolean') {
        await dbExecute('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?', [
          dbBool(parsed.data.isActive),
          now,
          target.id,
        ]);
      }

      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: 'admin',
        action: 'ADMIN_USER_UPDATED',
        entityType: 'user',
        entityId: target.id,
        details: parsed.data,
        ipAddress: req.ip,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('User moderation failed:', err);
      res.status(500).json({ error: 'Failed to update user.' });
    }
  }
);

paymentAdminRouter.patch(
  '/admin/vehicles/:vehicleId',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      inspectionStatus: z.enum(['pending', 'approved', 'rejected']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid vehicle inspection status.' });
      return;
    }
    try {
      await dbExecute('UPDATE vehicles SET inspection_status = ? WHERE id = ?', [
        parsed.data.inspectionStatus,
        req.params.vehicleId,
      ]);
      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: 'admin',
        action: 'ADMIN_VEHICLE_INSPECTION',
        entityType: 'vehicle',
        entityId: String(req.params.vehicleId),
        details: parsed.data,
        ipAddress: req.ip,
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Vehicle moderation failed:', err);
      res.status(500).json({ error: 'Failed to update vehicle inspection.' });
    }
  }
);

paymentAdminRouter.post(
  '/admin/backups/snapshot',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const backupDir = path.resolve(path.dirname(getDbPath()), 'backups');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const engine = getDbEngine();
      const fileName = engine === 'postgres' ? `noc-pg-snapshot-${stamp}.json` : `noc-backup-${stamp}.db`;
      const targetPath = path.resolve(backupDir, fileName);

      if (!targetPath.startsWith(backupDir + path.sep)) {
        res.status(400).json({ error: 'Invalid backup path.' });
        return;
      }

      const tables = [
        'users',
        'shipper_profiles',
        'driver_profiles',
        'vehicles',
        'cargo_requests',
        'driver_bids',
        'transport_orders',
        'gps_tracking_logs',
        'payments',
        'transactions',
        'audit_logs',
      ];
      const counts: Record<string, number> = {};
      const snapshotData: Record<string, unknown[]> = {};

      for (const t of tables) {
        const rows = await dbQueryAll(`SELECT * FROM ${t}`);
        counts[t] = rows.length;
        if (engine === 'postgres') {
          snapshotData[t] = rows;
        }
      }

      if (engine === 'postgres') {
        fs.writeFileSync(
          targetPath,
          JSON.stringify({ exportedAt: nowIso(), engine: 'postgres', counts, tables: snapshotData }, null, 2),
          'utf8'
        );
      } else {
        const escapedPath = targetPath.replace(/'/g, "''");
        getSqliteDb().exec(`VACUUM INTO '${escapedPath}'`);
      }

      const stat = fs.statSync(targetPath);
      const backupId = `bkp-${randomUUID().slice(0, 8)}`;
      await dbExecute(
        `INSERT INTO backup_records (id, created_by_admin_id, file_name, size_bytes, row_counts_json, status)
         VALUES (?, ?, ?, ?, ?, 'completed')`,
        [backupId, req.authUser!.sub, fileName, stat.size, JSON.stringify(counts)]
      );

      await writeAuditLog({
        actorUserId: req.authUser!.sub,
        actorRole: 'admin',
        action: 'DATABASE_BACKUP_CREATED',
        entityType: 'backup',
        entityId: backupId,
        details: { fileName, sizeBytes: stat.size, engine },
        ipAddress: req.ip,
      });

      const record = await dbQueryOne('SELECT * FROM backup_records WHERE id = ?', [backupId]);
      res.status(201).json({ backup: record });
    } catch (err) {
      console.error('Snapshot backup failed:', err);
      res.status(500).json({ error: 'Failed to create database snapshot backup.' });
    }
  }
);

paymentAdminRouter.get('/admin/reports/export', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await dbQueryAll<Record<string, unknown>>(
      `SELECT
        o.tracking_code,
        c.origin_city,
        c.destination_city,
        o.agreed_price_etb,
        o.status AS order_status,
        COALESCE(p.provider, 'unpaid') AS provider,
        COALESCE(p.status, 'none') AS payment_status,
        COALESCE(p.platform_fee_etb, 0) AS fee_etb,
        o.created_at
      FROM transport_orders o
      JOIN cargo_requests c ON c.id = o.cargo_id
      LEFT JOIN payments p ON p.order_id = o.id
      ORDER BY o.created_at DESC`
    );

    const headers = [
      'tracking_code',
      'origin_city',
      'destination_city',
      'agreed_price_etb',
      'order_status',
      'provider',
      'payment_status',
      'fee_etb',
      'created_at',
    ];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="noc-logistics-report.csv"');
    res.send(csvLines.join('\n'));
  } catch (err) {
    console.error('Export report failed:', err);
    res.status(500).json({ error: 'Failed to export CSV report.' });
  }
});
