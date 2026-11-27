import { Router } from 'express';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  dbBool,
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  isDbTrue,
  nowIso,
} from '../db/database.ts';
import { findCityMeta } from '../data/ethiopiaLocations.ts';
import {
  hashPassword,
  hashToken,
  requireAuth,
  signJwt,
  verifyJwt,
  verifyPassword,
  writeAuditLog,
} from '../security/auth.ts';
import type { AuthenticatedRequest, UserRole } from '../security/auth.ts';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().trim().email().max(180),
  phone: z.string().trim().min(9).max(30),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['shipper', 'driver']),
  preferredLang: z.enum(['en', 'am']).default('en'),
  companyName: z.string().trim().max(160).optional(),
  businessLicenseNo: z.string().trim().max(80).optional(),
  tinNumber: z.string().trim().max(40).optional(),
  city: z.string().trim().min(2).max(80).default('Addis Ababa'),
  region: z.string().trim().min(2).max(80).default('Addis Ababa'),
  address: z.string().trim().max(200).optional(),
  licenseNumber: z.string().trim().max(80).optional(),
  licenseExpiry: z.string().trim().max(30).optional(),
  nationalId: z.string().trim().max(60).optional(),
  plateNumber: z.string().trim().max(40).optional(),
  vehicleType: z
    .enum(['dry_van', 'flatbed', 'refrigerated', 'tanker', 'container_chassis', 'pickup'])
    .optional(),
  makeModel: z.string().trim().max(100).optional(),
  vehicleYear: z.number().int().min(1990).max(2028).optional(),
  capacityTons: z.number().positive().max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const adminClaimSchema = z.object({
  email: z.string().trim().email().max(180),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(9).max(30).default('+251911000001'),
  password: z.string().min(10).max(128),
});

const adminLoginSchema = z.object({
  email: z.string().trim().email().optional(),
  password: z.string().min(1).max(128),
});

async function issueTokenPair(user: {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
}) {
  const accessToken = signJwt(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    },
    900,
    false
  );
  const refreshJti = randomBytes(16).toString('hex');
  const refreshToken = signJwt(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: `${user.fullName}:${refreshJti}`,
    },
    60 * 60 * 24 * 14,
    true
  );

  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  await dbExecute(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked)
     VALUES (?, ?, ?, ?, ?)`,
    [randomUUID(), user.id, hashToken(refreshToken), expiresAt, dbBool(false)]
  );

  return { accessToken, refreshToken, expiresInSeconds: 900 };
}

async function loadUserBundle(userId: string) {
  const user = await dbQueryOne<{
    id: string;
    email: string;
    phone: string;
    full_name: string;
    role: UserRole;
    preferred_lang: 'en' | 'am';
    is_verified: unknown;
    is_active: unknown;
    created_at: string;
  }>(
    `SELECT id, email, phone, full_name, role, preferred_lang, is_verified, is_active, created_at
     FROM users WHERE id = ?`,
    [userId]
  );

  if (!user) return null;

  let shipperProfile = null;
  let driverProfile = null;
  let vehicles: unknown[] = [];

  if (user.role === 'shipper') {
    shipperProfile =
      (await dbQueryOne('SELECT * FROM shipper_profiles WHERE user_id = ?', [user.id])) ?? null;
  } else if (user.role === 'driver') {
    const dp = await dbQueryOne<{ id: string }>(
      'SELECT * FROM driver_profiles WHERE user_id = ?',
      [user.id]
    );
    driverProfile = dp ?? null;
    if (dp) {
      vehicles = await dbQueryAll('SELECT * FROM vehicles WHERE driver_id = ?', [dp.id]);
    }
  }

  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.full_name,
    role: user.role,
    preferredLang: user.preferred_lang,
    isVerified: isDbTrue(user.is_verified),
    isActive: isDbTrue(user.is_active),
    createdAt: user.created_at,
    shipperProfile,
    driverProfile,
    vehicles,
  };
}

authRouter.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration input', details: parsed.error.flatten() });
    return;
  }
  const data = parsed.data;
  const normalizedEmail = data.email.toLowerCase();

  try {
    const existing = await dbQueryOne('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = randomUUID();
    const pwHash = hashPassword(data.password);
    const cityMeta = findCityMeta(data.city, data.region);

    await dbTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, email, phone, password_hash, full_name, role, preferred_lang, is_verified, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          normalizedEmail,
          data.phone,
          pwHash,
          data.fullName,
          data.role,
          data.preferredLang,
          dbBool(false),
          dbBool(true),
        ]
      );

      if (data.role === 'shipper') {
        await tx.execute(
          `INSERT INTO shipper_profiles (
            id, user_id, company_name, business_license_no, tin_number, city, region, address, verified_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
          [
            randomUUID(),
            userId,
            data.companyName || `${data.fullName} Freight`,
            data.businessLicenseNo || `ETH-BL-${Math.floor(100000 + Math.random() * 899999)}`,
            data.tinNumber || `00${Math.floor(10000000 + Math.random() * 89999999)}`,
            cityMeta.city,
            cityMeta.region,
            data.address || `${cityMeta.city}, Ethiopia`,
          ]
        );
      } else {
        const driverProfileId = randomUUID();
        await tx.execute(
          `INSERT INTO driver_profiles (
            id, user_id, license_number, license_expiry, national_id, city, region, availability_status, verified_status, current_lat, current_lng, last_gps_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'available', 'pending', ?, ?, ?)`,
          [
            driverProfileId,
            userId,
            data.licenseNumber || `ET-DL-${Math.floor(100000 + Math.random() * 899999)}`,
            data.licenseExpiry || '2028-12-31',
            data.nationalId || `FAN-${Math.floor(10000000 + Math.random() * 89999999)}`,
            cityMeta.city,
            cityMeta.region,
            cityMeta.lat,
            cityMeta.lng,
            nowIso(),
          ]
        );

        if (data.plateNumber) {
          await tx.execute(
            `INSERT INTO vehicles (
              id, driver_id, plate_number, vehicle_type, make_model, year, capacity_tons, volume_m3, insurance_expiry, inspection_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2027-12-31', 'pending')`,
            [
              randomUUID(),
              driverProfileId,
              data.plateNumber.toUpperCase(),
              data.vehicleType || 'dry_van',
              data.makeModel || 'Isuzu FSR / Commercial Freight',
              data.vehicleYear || 2021,
              data.capacityTons || 18,
              42,
            ]
          );
        }
      }
    });

    await writeAuditLog({
      actorUserId: userId,
      actorRole: data.role,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: userId,
      details: { role: data.role, city: cityMeta.city, region: cityMeta.region },
      ipAddress: req.ip,
    });

    const tokens = await issueTokenPair({
      id: userId,
      email: normalizedEmail,
      role: data.role,
      fullName: data.fullName,
    });

    res.status(201).json({
      ...tokens,
      user: await loadUserBundle(userId),
    });
  } catch (err) {
    console.error('Registration transaction failed:', err);
    res.status(500).json({ error: 'Registration failed. Please verify plate number or profile details.' });
  }
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email or password format.' });
    return;
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const user = await dbQueryOne<{
      id: string;
      email: string;
      password_hash: string | null;
      full_name: string;
      role: UserRole;
      is_active: unknown;
    }>('SELECT id, email, password_hash, full_name, role, is_active FROM users WHERE email = ?', [email]);

    if (!user || !user.password_hash || !verifyPassword(parsed.data.password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }
    if (!isDbTrue(user.is_active)) {
      res.status(403).json({ error: 'Account has been suspended by administration.' });
      return;
    }

    const tokens = await issueTokenPair({
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
    });

    await writeAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.json({
      ...tokens,
      user: await loadUserBundle(user.id),
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication service error.' });
  }
});

authRouter.post('/refresh', async (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Refresh token is required.' });
    return;
  }
  const payload = verifyJwt(parsed.data.refreshToken, true);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired refresh token.' });
    return;
  }
  try {
    const tokenHash = hashToken(parsed.data.refreshToken);
    const stored = await dbQueryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      revoked: unknown;
    }>('SELECT id, user_id, expires_at, revoked FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);

    if (!stored || isDbTrue(stored.revoked) || new Date(stored.expires_at).getTime() < Date.now()) {
      res.status(401).json({ error: 'Refresh token revoked or expired.' });
      return;
    }

    await dbExecute('UPDATE refresh_tokens SET revoked = ? WHERE id = ?', [dbBool(true), stored.id]);

    const user = await dbQueryOne<{
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      is_active: unknown;
    }>('SELECT id, email, full_name, role, is_active FROM users WHERE id = ?', [stored.user_id]);

    if (!user || !isDbTrue(user.is_active)) {
      res.status(403).json({ error: 'Account inactive.' });
      return;
    }

    const tokens = await issueTokenPair({
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
    });

    res.json({
      ...tokens,
      user: await loadUserBundle(user.id),
    });
  } catch (err) {
    console.error('Refresh error:', err);
    res.status(500).json({ error: 'Token refresh failed.' });
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
    if (refreshToken) {
      await dbExecute('UPDATE refresh_tokens SET revoked = ? WHERE token_hash = ?', [
        dbBool(true),
        hashToken(refreshToken),
      ]);
    } else if (req.authUser) {
      await dbExecute('UPDATE refresh_tokens SET revoked = ? WHERE user_id = ?', [
        dbBool(true),
        req.authUser.sub,
      ]);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const bundle = await loadUserBundle(req.authUser!.sub);
    if (!bundle) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: bundle });
  } catch (err) {
    console.error('Fetch profile error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

authRouter.patch('/language', requireAuth, async (req: AuthenticatedRequest, res) => {
  const langSchema = z.object({ preferredLang: z.enum(['en', 'am']) });
  const parsed = langSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid language selection.' });
    return;
  }
  try {
    await dbExecute('UPDATE users SET preferred_lang = ?, updated_at = ? WHERE id = ?', [
      parsed.data.preferredLang,
      nowIso(),
      req.authUser!.sub,
    ]);
    res.json({ preferredLang: parsed.data.preferredLang });
  } catch (err) {
    console.error('Language update error:', err);
    res.status(500).json({ error: 'Failed to update language.' });
  }
});

// Admin bootstrap & passcode verification
authRouter.get('/admin/status', async (_req, res) => {
  try {
    const envConfigured = Boolean(
      process.env.NOC_ADMIN_PASSCODE && process.env.NOC_ADMIN_PASSCODE.trim().length > 0
    );
    const adminCount = await dbQueryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND password_hash IS NOT NULL"
    );

    res.json({
      envConfigured,
      claimed: (adminCount?.count ?? 0) > 0,
    });
  } catch (err) {
    console.error('Admin status error:', err);
    res.status(500).json({ error: 'Failed to check admin status.' });
  }
});

authRouter.post('/admin/claim', async (req, res) => {
  const envConfigured = Boolean(
    process.env.NOC_ADMIN_PASSCODE && process.env.NOC_ADMIN_PASSCODE.trim().length > 0
  );
  if (envConfigured) {
    res.status(403).json({ error: 'Server passcode is configured via environment secret; claim is locked.' });
    return;
  }

  try {
    const existingAdmin = await dbQueryOne(
      "SELECT id FROM users WHERE role = 'admin' AND password_hash IS NOT NULL"
    );
    if (existingAdmin) {
      res.status(409).json({ error: 'Admin account has already been claimed.' });
      return;
    }

    const parsed = adminClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid admin setup payload. Password must be at least 10 characters.' });
      return;
    }
    const data = parsed.data;
    const email = data.email.toLowerCase();

    const collision = await dbQueryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (collision) {
      res.status(409).json({ error: 'Email already registered under another account.' });
      return;
    }

    const adminId = randomUUID();
    await dbExecute(
      `INSERT INTO users (id, email, phone, password_hash, full_name, role, preferred_lang, is_verified, is_active)
       VALUES (?, ?, ?, ?, ?, 'admin', 'en', ?, ?)`,
      [adminId, email, data.phone, hashPassword(data.password), data.fullName, dbBool(true), dbBool(true)]
    );

    await writeAuditLog({
      actorUserId: adminId,
      actorRole: 'admin',
      action: 'ADMIN_CLAIMED',
      entityType: 'user',
      entityId: adminId,
      ipAddress: req.ip,
    });

    const tokens = await issueTokenPair({
      id: adminId,
      email,
      role: 'admin',
      fullName: data.fullName,
    });

    res.status(201).json({
      ...tokens,
      user: await loadUserBundle(adminId),
    });
  } catch (err) {
    console.error('Admin claim error:', err);
    res.status(500).json({ error: 'Admin setup failed.' });
  }
});

authRouter.post('/admin/login', async (req, res) => {
  const parsed = adminLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid admin login request.' });
    return;
  }

  try {
    const envPasscode = process.env.NOC_ADMIN_PASSCODE?.trim() ?? '';
    if (envPasscode.length > 0) {
      const incomingBuf = Buffer.from(parsed.data.password);
      const expectedBuf = Buffer.from(envPasscode);
      if (incomingBuf.length !== expectedBuf.length || !timingSafeEqual(incomingBuf, expectedBuf)) {
        res.status(401).json({ error: 'Invalid admin passcode.' });
        return;
      }

      let admin = await dbQueryOne<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
      }>("SELECT id, email, full_name, role FROM users WHERE role = 'admin' LIMIT 1");

      if (!admin) {
        const adminId = randomUUID();
        await dbExecute(
          `INSERT INTO users (id, email, phone, password_hash, full_name, role, preferred_lang, is_verified, is_active)
           VALUES (?, 'ops-admin@noc-ethiopia.et', '+251911000001', NULL, 'NOC Operations Administrator', 'admin', 'en', ?, ?)`,
          [adminId, dbBool(true), dbBool(true)]
        );
        admin = {
          id: adminId,
          email: 'ops-admin@noc-ethiopia.et',
          full_name: 'NOC Operations Administrator',
          role: 'admin',
        };
      }

      const tokens = await issueTokenPair({
        id: admin.id,
        email: admin.email,
        role: 'admin',
        fullName: admin.full_name,
      });

      await writeAuditLog({
        actorUserId: admin.id,
        actorRole: 'admin',
        action: 'ADMIN_ENV_LOGIN',
        entityType: 'user',
        entityId: admin.id,
        ipAddress: req.ip,
      });

      res.json({
        ...tokens,
        user: await loadUserBundle(admin.id),
      });
      return;
    }

    const email = parsed.data.email?.toLowerCase();
    const adminUser = email
      ? await dbQueryOne<{
          id: string;
          email: string;
          password_hash: string | null;
          full_name: string;
          role: UserRole;
          is_active: unknown;
        }>("SELECT id, email, password_hash, full_name, role, is_active FROM users WHERE email = ? AND role = 'admin'", [
          email,
        ])
      : await dbQueryOne<{
          id: string;
          email: string;
          password_hash: string | null;
          full_name: string;
          role: UserRole;
          is_active: unknown;
        }>("SELECT id, email, password_hash, full_name, role, is_active FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1");

    if (!adminUser || !adminUser.password_hash || !verifyPassword(parsed.data.password, adminUser.password_hash)) {
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }

    const tokens = await issueTokenPair({
      id: adminUser.id,
      email: adminUser.email,
      role: 'admin',
      fullName: adminUser.full_name,
    });

    await writeAuditLog({
      actorUserId: adminUser.id,
      actorRole: 'admin',
      action: 'ADMIN_LOGIN',
      entityType: 'user',
      entityId: adminUser.id,
      ipAddress: req.ip,
    });

    res.json({
      ...tokens,
      user: await loadUserBundle(adminUser.id),
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Admin authentication failed.' });
  }
});
