import { createHmac, createSign, createVerify, randomBytes, timingSafeEqual } from 'node:crypto';

export interface GatewayConfigStatus {
  chapaConfigured: boolean;
  chapaWebhookSecretConfigured: boolean;
  chapaMode: 'sandbox' | 'live' | 'unconfigured';
  telebirrConfigured: boolean;
  telebirrMode: 'configured' | 'unconfigured';
  bankTransferAvailable: boolean;
}

export class GatewayNotConfiguredError extends Error {
  provider: 'chapa' | 'telebirr';
  missingEnvVars: string[];

  constructor(provider: 'chapa' | 'telebirr', missingEnvVars: string[]) {
    super(
      provider === 'chapa'
        ? `Chapa payment gateway is not configured on the server. Missing: ${missingEnvVars.join(', ')}. Use Bank Transfer or configure CHAPA_SECRET_KEY in backend secrets.`
        : `Telebirr merchant gateway is not configured on the server. Missing: ${missingEnvVars.join(', ')}. Use Bank Transfer or configure Telebirr merchant credentials in backend secrets.`
    );
    this.provider = provider;
    this.missingEnvVars = missingEnvVars;
  }
}

export function getPaymentGatewayConfig(): GatewayConfigStatus {
  const chapaKey = process.env.CHAPA_SECRET_KEY?.trim() || '';
  const chapaWebhook = process.env.CHAPA_WEBHOOK_SECRET?.trim() || '';
  const telebirrMissing = getMissingTelebirrVars();

  return {
    chapaConfigured: chapaKey.length > 0,
    chapaWebhookSecretConfigured: chapaWebhook.length > 0,
    chapaMode: !chapaKey
      ? 'unconfigured'
      : chapaKey.startsWith('CHASECK_TEST')
      ? 'sandbox'
      : 'live',
    telebirrConfigured: telebirrMissing.length === 0,
    telebirrMode: telebirrMissing.length === 0 ? 'configured' : 'unconfigured',
    bankTransferAvailable: true,
  };
}

function getMissingTelebirrVars(): string[] {
  const missing: string[] = [];
  if (!process.env.TELEBIRR_APP_ID?.trim()) missing.push('TELEBIRR_APP_ID');
  if (!process.env.TELEBIRR_APP_KEY?.trim()) missing.push('TELEBIRR_APP_KEY');
  if (!process.env.TELEBIRR_SHORT_CODE?.trim()) missing.push('TELEBIRR_SHORT_CODE');
  if (!process.env.TELEBIRR_PRIVATE_KEY?.trim()) missing.push('TELEBIRR_PRIVATE_KEY');
  return missing;
}

export async function initializeChapaCheckout(params: {
  amountEtb: number;
  txRef: string;
  email: string;
  fullName: string;
  phone: string;
  trackingCode: string;
  callbackUrl: string;
  returnUrl: string;
}): Promise<{ checkoutUrl: string; mode: 'sandbox' | 'live'; rawStatus: string }> {
  const secretKey = process.env.CHAPA_SECRET_KEY?.trim() || '';
  if (!secretKey) {
    throw new GatewayNotConfiguredError('chapa', ['CHAPA_SECRET_KEY']);
  }

  const parts = params.fullName.trim().split(/\s+/);
  const firstName = parts[0] || 'NOC';
  const lastName = parts.slice(1).join(' ') || 'Shipper';

  const res = await fetch('https://api.chapa.co/v1/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: String(params.amountEtb),
      currency: 'ETB',
      email: params.email,
      first_name: firstName,
      last_name: lastName,
      phone_number: params.phone,
      tx_ref: params.txRef,
      callback_url: params.callbackUrl,
      return_url: params.returnUrl,
      customization: {
        title: `NOC Escrow ${params.trackingCode}`,
        description: `Freight settlement for order ${params.trackingCode}`,
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { checkout_url?: string };
  };

  if (!res.ok || data.status !== 'success' || !data.data?.checkout_url) {
    throw new Error(data.message || `Chapa initialize failed (HTTP ${res.status}).`);
  }

  return {
    checkoutUrl: data.data.checkout_url,
    mode: secretKey.startsWith('CHASECK_TEST') ? 'sandbox' : 'live',
    rawStatus: data.status,
  };
}

export async function verifyChapaTransaction(txRef: string): Promise<{
  verified: boolean;
  gatewayStatus: string;
  amountEtb?: number;
  currency?: string;
}> {
  const secretKey = process.env.CHAPA_SECRET_KEY?.trim() || '';
  if (!secretKey) {
    throw new GatewayNotConfiguredError('chapa', ['CHAPA_SECRET_KEY']);
  }

  const res = await fetch(`https://api.chapa.co/v1/transaction/verify/${encodeURIComponent(txRef)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${secretKey}`,
    },
  });

  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { status?: string; amount?: number | string; currency?: string };
  };

  if (!res.ok) {
    throw new Error(body.message || `Chapa verification request failed (HTTP ${res.status}).`);
  }

  const txStatus = (body.data?.status || body.status || 'pending').toLowerCase();
  const paid = body.status === 'success' && txStatus === 'success';
  return {
    verified: paid,
    gatewayStatus: txStatus,
    amountEtb: body.data?.amount !== undefined ? Number(body.data.amount) : undefined,
    currency: body.data?.currency,
  };
}

export function verifyChapaWebhookSignature(rawBody: string, signatureHeader?: string): boolean {
  const secret = process.env.CHAPA_WEBHOOK_SECRET?.trim() || '';
  if (!secret || !signatureHeader) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(signatureHeader.trim());
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

function normalizePemKey(raw: string, type: 'PRIVATE' | 'PUBLIC'): string {
  const trimmed = raw.replace(/\\n/g, '\n').trim();
  if (trimmed.includes('BEGIN ')) return trimmed;
  const header = type === 'PRIVATE' ? '-----BEGIN PRIVATE KEY-----' : '-----BEGIN PUBLIC KEY-----';
  const footer = type === 'PRIVATE' ? '-----END PRIVATE KEY-----' : '-----END PUBLIC KEY-----';
  return `${header}\n${trimmed}\n${footer}`;
}

function signTelebirrPayload(fields: Record<string, string>, privateKeyRaw: string): string {
  const excluded = new Set(['sign', 'sign_type']);
  const sorted = Object.keys(fields)
    .filter((k) => !excluded.has(k) && fields[k] !== undefined && fields[k] !== '')
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join('&');

  const signer = createSign('RSA-SHA256');
  signer.update(sorted, 'utf8');
  return signer.sign(normalizePemKey(privateKeyRaw, 'PRIVATE'), 'base64');
}

export function verifyTelebirrCallbackSignature(
  payload: Record<string, unknown>,
  signatureBase64: string
): boolean {
  const publicKeyRaw = process.env.TELEBIRR_PUBLIC_KEY?.trim() || '';
  if (!publicKeyRaw || !signatureBase64) return false;
  try {
    const excluded = new Set(['sign', 'sign_type']);
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload)) {
      if (!excluded.has(k) && v !== undefined && v !== null && String(v) !== '') {
        flat[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
    }
    const canonical = Object.keys(flat)
      .sort()
      .map((k) => `${k}=${flat[k]}`)
      .join('&');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(canonical, 'utf8');
    return verifier.verify(normalizePemKey(publicKeyRaw, 'PUBLIC'), signatureBase64, 'base64');
  } catch {
    return false;
  }
}

export async function initializeTelebirrPreOrder(params: {
  amountEtb: number;
  txRef: string;
  trackingCode: string;
  notifyUrl: string;
  redirectUrl: string;
}): Promise<{ checkoutUrl: string; prepayId: string; rawStatus: string }> {
  const missing = getMissingTelebirrVars();
  if (missing.length > 0) {
    throw new GatewayNotConfiguredError('telebirr', missing);
  }

  const baseUrl = (
    process.env.TELEBIRR_BASE_URL?.trim() ||
    'https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway'
  ).replace(/\/$/, '');
  const appId = process.env.TELEBIRR_APP_ID!.trim();
  const appKey = process.env.TELEBIRR_APP_KEY!.trim();
  const shortCode = process.env.TELEBIRR_SHORT_CODE!.trim();
  const privateKey = process.env.TELEBIRR_PRIVATE_KEY!.trim();

  // 1. Obtain Fabric Auth Token
  const tokenRes = await fetch(`${baseUrl}/payment/v1/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-APP-Key': appId,
    },
    body: JSON.stringify({ appSecret: appKey }),
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as { token?: string; message?: string };
  if (!tokenRes.ok || !tokenData.token) {
    throw new Error(tokenData.message || `Telebirr token auth failed (HTTP ${tokenRes.status}).`);
  }

  // 2. Create Pre-Order
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonceStr = randomBytes(16).toString('hex');
  const bizContent = {
    notify_url: params.notifyUrl,
    redirect_url: params.redirectUrl,
    appid: appId,
    merch_code: shortCode,
    merch_order_id: params.txRef,
    trade_type: 'Checkout',
    title: `NOC Freight ${params.trackingCode}`,
    total_amount: String(params.amountEtb),
    trans_currency: 'ETB',
    timeout_express: '120m',
    business_type: 'BuyGoods',
  };

  const flatSignFields: Record<string, string> = {
    appid: bizContent.appid,
    business_type: bizContent.business_type,
    merch_code: bizContent.merch_code,
    merch_order_id: bizContent.merch_order_id,
    method: 'payment.preorder',
    nonce_str: nonceStr,
    notify_url: bizContent.notify_url,
    redirect_url: bizContent.redirect_url,
    timestamp,
    title: bizContent.title,
    total_amount: bizContent.total_amount,
    trade_type: bizContent.trade_type,
    trans_currency: bizContent.trans_currency,
    timeout_express: bizContent.timeout_express,
    version: '1.0',
  };

  const sign = signTelebirrPayload(flatSignFields, privateKey);
  const preRes = await fetch(`${baseUrl}/payment/v1/merchant/preOrder`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-APP-Key': appId,
      Authorization: tokenData.token,
    },
    body: JSON.stringify({
      timestamp,
      nonce_str: nonceStr,
      method: 'payment.preorder',
      version: '1.0',
      biz_content: bizContent,
      sign,
      sign_type: 'SHA256WithRSA',
    }),
  });

  const preData = (await preRes.json().catch(() => ({}))) as {
    result?: string;
    msg?: string;
    biz_content?: { prepay_id?: string; rawRequest?: string };
  };

  if (!preRes.ok || preData.result !== 'SUCCESS' || !preData.biz_content?.prepay_id) {
    throw new Error(preData.msg || `Telebirr preOrder failed (HTTP ${preRes.status}).`);
  }

  return {
    prepayId: preData.biz_content.prepay_id,
    checkoutUrl: preData.biz_content.rawRequest || `${baseUrl}/h5?prepay_id=${encodeURIComponent(preData.biz_content.prepay_id)}`,
    rawStatus: preData.result,
  };
}

export async function queryTelebirrOrder(txRef: string): Promise<{
  verified: boolean;
  gatewayStatus: string;
}> {
  const missing = getMissingTelebirrVars();
  if (missing.length > 0) {
    throw new GatewayNotConfiguredError('telebirr', missing);
  }

  const baseUrl = (
    process.env.TELEBIRR_BASE_URL?.trim() ||
    'https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway'
  ).replace(/\/$/, '');
  const appId = process.env.TELEBIRR_APP_ID!.trim();
  const appKey = process.env.TELEBIRR_APP_KEY!.trim();
  const shortCode = process.env.TELEBIRR_SHORT_CODE!.trim();
  const privateKey = process.env.TELEBIRR_PRIVATE_KEY!.trim();

  const tokenRes = await fetch(`${baseUrl}/payment/v1/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-APP-Key': appId,
    },
    body: JSON.stringify({ appSecret: appKey }),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as { token?: string };
  if (!tokenRes.ok || !tokenData.token) {
    throw new Error(`Telebirr token auth failed (HTTP ${tokenRes.status}).`);
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonceStr = randomBytes(16).toString('hex');
  const sign = signTelebirrPayload(
    {
      appid: appId,
      merch_code: shortCode,
      merch_order_id: txRef,
      method: 'payment.queryorder',
      nonce_str: nonceStr,
      timestamp,
      version: '1.0',
    },
    privateKey
  );

  const qRes = await fetch(`${baseUrl}/payment/v1/merchant/queryOrder`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-APP-Key': appId,
      Authorization: tokenData.token,
    },
    body: JSON.stringify({
      timestamp,
      nonce_str: nonceStr,
      method: 'payment.queryorder',
      version: '1.0',
      biz_content: {
        appid: appId,
        merch_code: shortCode,
        merch_order_id: txRef,
      },
      sign,
      sign_type: 'SHA256WithRSA',
    }),
  });

  const qData = (await qRes.json().catch(() => ({}))) as {
    result?: string;
    biz_content?: { order_status?: string };
  };
  const status = (qData.biz_content?.order_status || qData.result || 'PENDING').toUpperCase();
  return {
    verified: status === 'PAY_SUCCESS' || status === 'COMPLETED',
    gatewayStatus: status.toLowerCase(),
  };
}
