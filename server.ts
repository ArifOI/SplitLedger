import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { Resvg } from '@resvg/resvg-js';
import nodemailer from 'nodemailer';
import type { SendMailOptions, Transporter } from 'nodemailer';
import { applicationDefault, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import type { ServiceAccount } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const MAX_CHALLENGES = 5000;
const PHONE_OTP_TTL_MS = 5 * 60 * 1000;
const PHONE_OTP_COOLDOWN_MS = 30 * 1000;
const PHONE_OTP_RATE_WINDOW_MS = 15 * 60 * 1000;
const PHONE_OTP_MAX_REQUESTS_PER_WINDOW = 5;
const PHONE_OTP_MAX_VERIFY_ATTEMPTS = 5;
const MAX_PHONE_OTP_ENTRIES = 5000;
const E164_PHONE_RE = /^\+[1-9][0-9]{7,14}$/;
const SIX_DIGIT_OTP_RE = /^\d{6}$/;
const EMAIL_VERIFY_COOLDOWN_MS = 30 * 1000;
const PASSWORD_RESET_COOLDOWN_MS = 30 * 1000;
const PASSWORD_RESET_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_RESET_MAX_PER_EMAIL = 5;
const PASSWORD_RESET_MAX_PER_IP = 10;
const MAX_PASSWORD_RESET_RATE_ENTRIES = 5000;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_BASE_PATH_RE = /^\/(?:[A-Za-z0-9._-]+\/)*$/;
const DEFAULT_SERVICE_EMAIL = 'stormlabslink@gmail.com';
const PAYSPLITR_D_LOGO_CID = 'paysplitr-d-logo@paysplitr.stormlabs';
const PAYSPLITR_D_LOGO_PATH = path.resolve(process.cwd(), 'public', 'paysplitr-dark.svg');
const FRONTIERFORGE_D_LOGO_CID = 'frontierforge-d-logo@paysplitr.stormlabs';
const FRONTIERFORGE_D_LOGO_PATH = path.resolve(process.cwd(), 'public', 'FrontierForge_D.svg');
const STORMLABS_DARK_LOGO_CID = 'stormlabs-dark-logo@paysplitr.stormlabs';
const STORMLABS_DARK_LOGO_PATH = path.resolve(process.cwd(), 'public', 'stormlabs-dark.png');
const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const BASE64URL_RE = /^[A-Za-z0-9_-]{1,2048}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
const INVITE_CODE_RE = /^[A-Za-z0-9_-]{4,64}$/;
const HOST_HEADER_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
const PHONE_LOOKUP_WINDOW_MS = 5 * 60 * 1000;
const PHONE_LOOKUP_MAX_PER_IP = 20;
const MAX_PHONE_LOOKUP_RATE_ENTRIES = 5000;

const RESVG_FONT_FILES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf',
].filter((fontPath) => fs.existsSync(fontPath));

function loadBrandDarkLogoInner(): string {
  try {
    const logoPath = path.resolve(process.cwd(), 'public', 'paysplitr-light.svg');
    const raw = fs.readFileSync(logoPath, 'utf8');
    const match = raw.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
    if (!match) return '';
    return match[1].replace(/\s+affinity:[a-zA-Z0-9_-]+="[^"]*"/g, '');
  } catch {
    return '';
  }
}

function renderEmailLogoPng(svgPath: string, heightPx: number, label: string): Buffer | null {
  try {
    if (!fs.existsSync(svgPath)) return null;
    const svg = fs
      .readFileSync(svgPath, 'utf8')
      .replace(/\s+affinity:[a-zA-Z0-9_-]+="[^"]*"/g, '');
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'height', value: heightPx },
    });
    return resvg.render().asPng();
  } catch (err) {
    console.error(`Unable to render ${label} email header logo:`, err);
    return null;
  }
}

const BRAND_DARK_LOGO_INNER = loadBrandDarkLogoInner();
const PAYSPLITR_EMAIL_HEADER_PNG = renderEmailLogoPng(PAYSPLITR_D_LOGO_PATH, 64, 'PaySplitr D');
const FRONTIERFORGE_EMAIL_HEADER_PNG = renderEmailLogoPng(
  FRONTIERFORGE_D_LOGO_PATH,
  76,
  'FrontierForge D'
);

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

interface PhoneChangeOtpRecord {
  uid: string;
  email: string;
  newPhoneNumber: string;
  saltHex: string;
  otpHashHex: string;
  expiresAt: number;
  attempts: number;
}

interface PhoneOtpRateRecord {
  lastSentAt: number;
  windowStart: number;
  count: number;
}

interface ChallengeRecord {
  challenge: string;
  uid: string;
  type: 'register' | 'authenticate';
  rpId: string;
  credentialId?: string;
  expiresAt: number;
}

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

function loadFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId) {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  return {
    projectId: parsed.projectId,
    firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
  };
}

const { projectId: FIREBASE_PROJECT_ID, firestoreDatabaseId: FIRESTORE_DATABASE_ID } =
  loadFirebaseConfig();

let cachedJwks: { keys: Map<string, crypto.KeyObject>; expiresAt: number } = {
  keys: new Map(),
  expiresAt: 0,
};

async function getFirebasePublicKey(kid: string): Promise<crypto.KeyObject | null> {
  const now = Date.now();
  if (now < cachedJwks.expiresAt && cachedJwks.keys.has(kid)) {
    return cachedJwks.keys.get(kid) || null;
  }

  const res = await fetch(JWKS_URL);
  if (!res.ok) {
    throw new Error('Unable to fetch Firebase public verification keys');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;

  const data = (await res.json()) as { keys?: JwkKey[] };
  const nextKeys = new Map<string, crypto.KeyObject>();
  for (const jwk of data.keys || []) {
    if (jwk.kid && jwk.kty === 'RSA') {
      nextKeys.set(
        jwk.kid,
        crypto.createPublicKey({
          key: jwk as unknown as crypto.JsonWebKey,
          format: 'jwk',
        })
      );
    }
  }
  cachedJwks = { keys: nextKeys, expiresAt: now + ttlSec * 1000 };
  return nextKeys.get(kid) || null;
}

function decodeBase64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function verifyFirebaseIdToken(idToken: string): Promise<AuthenticatedUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authorization token');
  }
  const [headerPart, payloadPart, signaturePart] = parts;
  const header = JSON.parse(decodeBase64UrlToBuffer(headerPart).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }

  const publicKey = await getFirebasePublicKey(header.kid);
  if (!publicKey) {
    throw new Error('Unknown token signing key');
  }

  const signingInput = Buffer.from(`${headerPart}.${payloadPart}`, 'utf8');
  const signature = decodeBase64UrlToBuffer(signaturePart);
  const validSig = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!validSig) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(decodeBase64UrlToBuffer(payloadPart).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error('Token audience or issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Missing token subject');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authorization token expired');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue time');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: payload.email_verified === true,
  };
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required for biometric API.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    req.authUser = await verifyFirebaseIdToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in session.' });
  }
}

function resolveWebAuthnContext(
  req: Request,
  extraAllowedOrigins?: Set<string>
): { rpId: string; allowedOrigins: Set<string> } {
  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '') ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '') ||
    'localhost:3000';

  const safeHost = HOST_HEADER_RE.test(rawHost) ? rawHost : 'localhost:3000';
  let rpId = safeHost.replace(/:\d+$/, '').toLowerCase();
  const allowedOrigins = new Set<string>([`https://${safeHost}`]);

  if (rpId === 'localhost' || rpId === '127.0.0.1') {
    allowedOrigins.add(`http://${safeHost}`);
  }

  if (process.env.APP_URL) {
    try {
      const parsed = new URL(process.env.APP_URL);
      allowedOrigins.add(parsed.origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  if (extraAllowedOrigins) {
    for (const origin of extraAllowedOrigins) {
      allowedOrigins.add(origin);
    }
  }

  // For split frontend (e.g. GitHub Pages) + external API backend deployments,
  // WebAuthn rpId must match the trusted browser Origin hostname.
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (reqOrigin && allowedOrigins.has(reqOrigin)) {
    try {
      rpId = new URL(reqOrigin).hostname.toLowerCase();
    } catch {
      // Keep fallback rpId
    }
  }

  return { rpId, allowedOrigins };
}

const challengeStore = new Map<string, ChallengeRecord>();
const phoneChangeOtpStore = new Map<string, PhoneChangeOtpRecord>();
const phoneOtpRateStore = new Map<string, PhoneOtpRateRecord>();
const emailVerifyRateStore = new Map<string, number>();
const passwordResetEmailRateStore = new Map<string, PhoneOtpRateRecord>();
const passwordResetIpRateStore = new Map<string, { windowStart: number; count: number }>();
const phoneLookupRateStore = new Map<string, { windowStart: number; count: number }>();

function hashOtpCode(otp: string, saltHex: string): string {
  return crypto.createHmac('sha256', Buffer.from(saltHex, 'hex')).update(otp).digest('hex');
}

function getBrandedEmailAttachments(): SendMailOptions['attachments'] {
  const attachments: NonNullable<SendMailOptions['attachments']> = [];
  if (PAYSPLITR_EMAIL_HEADER_PNG) {
    attachments.push({
      filename: 'PaySplitr D.png',
      content: PAYSPLITR_EMAIL_HEADER_PNG,
      contentType: 'image/png',
      cid: PAYSPLITR_D_LOGO_CID,
    });
  }
  if (FRONTIERFORGE_EMAIL_HEADER_PNG) {
    attachments.push({
      filename: 'FrontierForge D.png',
      content: FRONTIERFORGE_EMAIL_HEADER_PNG,
      contentType: 'image/png',
      cid: FRONTIERFORGE_D_LOGO_CID,
    });
  }
  if (fs.existsSync(STORMLABS_DARK_LOGO_PATH)) {
    attachments.push({
      filename: 'StormLabs Dark.png',
      path: STORMLABS_DARK_LOGO_PATH,
      cid: STORMLABS_DARK_LOGO_CID,
    });
  }
  return attachments;
}

function buildPaySplitrEmailHeaderHtml(): string {
  const leftLogo = PAYSPLITR_EMAIL_HEADER_PNG
    ? `<img src="cid:${PAYSPLITR_D_LOGO_CID}" alt="PaySplitr" style="height: 28px; width: auto; display: block;" />`
    : `<span style="font-size: 20px; font-weight: 800; color: #047857;">PaySplitr</span>`;
  const rightLogo = FRONTIERFORGE_EMAIL_HEADER_PNG
    ? `<img src="cid:${FRONTIERFORGE_D_LOGO_CID}" alt="FrontierForge" style="height: 36px; width: auto; display: block; margin-left: auto;" />`
    : `<span style="font-size: 16px; font-weight: 700; color: #0f172a;">FrontierForge</span>`;

  return `
    <div style="margin: 0 0 20px; padding-bottom: 16px; border-bottom: 1px solid #e2e8f0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; border-collapse: collapse;">
        <tr>
          <td align="left" valign="middle" style="padding: 0;">${leftLogo}</td>
          <td align="right" valign="middle" style="padding: 0;">${rightLogo}</td>
        </tr>
      </table>
    </div>
  `;
}

function buildStormLabsEmailSignatureHtml(): string {
  const hasLogo = fs.existsSync(STORMLABS_DARK_LOGO_PATH);
  return `
    <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0;">
      ${
        hasLogo
          ? `<img src="cid:${STORMLABS_DARK_LOGO_CID}" alt="StormLabs" style="height: 26px; width: auto; display: block; margin-bottom: 6px;" />`
          : `<p style="margin: 0 0 4px; font-size: 13px; font-weight: 700; color: #0f172a;">StormLabs</p>`
      }
      <p style="margin: 0; font-size: 11px; color: #64748b;">
        FrontierForge by StormLabs
      </p>
    </div>
  `;
}

function createSmtpTransporter(): {
  transporter: Transporter;
  smtpFrom: string;
  smtpUser: string;
} | null {
  const smtpUser = (process.env.SMTP_USER || DEFAULT_SERVICE_EMAIL).trim();
  const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
  const smtpHost = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const smtpPort = Number(process.env.SMTP_PORT) || 465;
  const smtpFrom = (
    process.env.SMTP_FROM || `PaySplitr by Frontier Forge <${smtpUser}>`
  ).trim();

  if (!smtpUser || !smtpPass) {
    return null;
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  return { transporter, smtpFrom, smtpUser };
}

function getFirebaseCredential() {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    const parsed = JSON.parse(rawJson) as ServiceAccount;
    return cert(parsed);
  }
  return applicationDefault();
}

function getFirebaseAdminApp() {
  return getApps().length
    ? getApp()
    : initializeApp({
        credential: getFirebaseCredential(),
        projectId: FIREBASE_PROJECT_ID,
      });
}

async function getAdminFirestore() {
  const adminApp = getFirebaseAdminApp();
  // Verify ADC/service-account credentials before creating the Firestore gRPC stub,
  // because google-gax can otherwise emit an unhandled rejection if no ADC exists.
  const credential = adminApp.options.credential || getFirebaseCredential();
  await credential.getAccessToken();
  return FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(adminApp, FIRESTORE_DATABASE_ID)
    : getFirestore(adminApp);
}

async function generateFirebaseEmailVerificationLink(
  email: string,
  continueUrl: string
): Promise<string | null> {
  try {
    const adminApp = getFirebaseAdminApp();
    const credential = adminApp.options.credential || getFirebaseCredential();
    const { access_token: accessToken } = await credential.getAccessToken();
    if (!accessToken) return null;

    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/accounts:sendOobCode`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'x-goog-user-project': FIREBASE_PROJECT_ID,
        },
        body: JSON.stringify({
          requestType: 'VERIFY_EMAIL',
          email,
          returnOobLink: true,
          continueUrl,
        }),
      }
    );
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      console.error('Unable to generate Firebase verification link:', resp.status, errBody);
      return null;
    }
    const data = (await resp.json()) as { oobLink?: string };
    return typeof data.oobLink === 'string' && data.oobLink.startsWith('https://')
      ? data.oobLink
      : null;
  } catch (err) {
    console.error('Unable to generate Firebase verification link:', err);
    return null;
  }
}

async function sendAccountVerificationLinkEmail(
  recipientEmail: string,
  verificationLink: string,
  displayName?: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const smtp = createSmtpTransporter();
  if (!smtp) {
    return {
      ok: false,
      status: 503,
      error: 'SMTP credentials not configured.',
    };
  }

  try {
    const safeName = escapeXmlHtml((displayName || '').trim() || 'there');
    const safeLink = escapeXmlHtml(verificationLink);

    await smtp.transporter.sendMail({
      from: smtp.smtpFrom,
      replyTo: smtp.smtpUser,
      to: recipientEmail,
      subject: 'Verify your FrontierForge Email',
      text: [
        `Hi ${(displayName || '').trim() || 'there'},`,
        '',
        'Verify your email address to activate your FrontierForge account for PaySplitr:',
        verificationLink,
        '',
        'If you did not create a FrontierForge account, you can safely ignore this email.',
        '',
        'FrontierForge by StormLabs',
      ].join('\n'),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; background: #ffffff; color: #0f172a;">
          ${buildPaySplitrEmailHeaderHtml()}
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #047857;">Verify your email address</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #334155;">
            Hi ${safeName}, confirm your email address to finish setting up your PaySplitr account.
          </p>
          <div style="margin: 22px 0;">
            <a href="${safeLink}" style="display: inline-block; background: #047857; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 22px; border-radius: 10px;">
              Verify Email Address
            </a>
          </div>
          <p style="margin: 0 0 10px; font-size: 12px; color: #64748b; line-height: 1.5; word-break: break-all;">
            Or open this link in your browser:<br />
            <a href="${safeLink}" style="color: #047857;">${safeLink}</a>
          </p>
          <p style="margin: 0; font-size: 12px; color: #64748b;">
            If you did not request this verification email, you can safely ignore it.
          </p>
          ${buildStormLabsEmailSignatureHtml()}
        </div>
      `,
      attachments: getBrandedEmailAttachments(),
    });

    return { ok: true };
  } catch (err) {
    console.error('Failed to send account verification email:', err);
    return {
      ok: false,
      status: 502,
      error: 'Unable to send the verification email right now.',
    };
  }
}

function resolveTrustedAppBaseUrl(req: Request, allowedCorsOrigins: Set<string>): string {
  const publicOrigin = resolvePublicOrigin(req);
  const trustedOrigins = new Set<string>([publicOrigin]);

  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '') ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  if (rawHost && HOST_HEADER_RE.test(rawHost)) {
    trustedOrigins.add(`https://${rawHost}`);
    const hostWithoutPort = rawHost.replace(/:\d+$/, '').toLowerCase();
    if (hostWithoutPort === 'localhost' || hostWithoutPort === '127.0.0.1') {
      trustedOrigins.add(`http://${rawHost}`);
    }
  }
  for (const origin of allowedCorsOrigins) {
    trustedOrigins.add(origin);
  }

  const candidateRaw =
    typeof req.body?.appBaseUrl === 'string' ? req.body.appBaseUrl.trim().slice(0, 256) : '';
  if (candidateRaw) {
    try {
      const parsed = new URL(candidateRaw);
      const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      const schemeOk = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal);
      if (schemeOk && trustedOrigins.has(parsed.origin)) {
        const normalizedPath = parsed.pathname.endsWith('/')
          ? parsed.pathname
          : `${parsed.pathname.replace(/\/[^/]*\.[a-z0-9]+$/i, '')}/`;
        const safePath = SAFE_BASE_PATH_RE.test(normalizedPath) ? normalizedPath : '/';
        return `${parsed.origin}${safePath}`;
      }
    } catch {
      // Ignore invalid client URL and fall back to server origin
    }
  }

  if (process.env.APP_URL) {
    try {
      const parsed = new URL(process.env.APP_URL);
      const normalizedPath = parsed.pathname.endsWith('/')
        ? parsed.pathname
        : `${parsed.pathname}/`;
      const safePath = SAFE_BASE_PATH_RE.test(normalizedPath) ? normalizedPath : '/';
      return `${parsed.origin}${safePath}`;
    } catch {
      // Fall back to publicOrigin
    }
  }

  return `${publicOrigin}/`;
}

async function generateFirebasePasswordResetLink(
  email: string,
  appBaseUrl: string
): Promise<
  | { status: 'ok'; resetLink: string }
  | { status: 'not_found' }
  | { status: 'error' }
> {
  try {
    const adminApp = getFirebaseAdminApp();
    const credential = adminApp.options.credential || getFirebaseCredential();
    const { access_token: accessToken } = await credential.getAccessToken();
    if (!accessToken) return { status: 'error' };

    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/accounts:sendOobCode`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'x-goog-user-project': FIREBASE_PROJECT_ID,
        },
        body: JSON.stringify({
          requestType: 'PASSWORD_RESET',
          email,
          returnOobLink: true,
          continueUrl: appBaseUrl,
        }),
      }
    );

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      if (errBody.includes('EMAIL_NOT_FOUND')) {
        return { status: 'not_found' };
      }
      console.error('Unable to generate Firebase password reset link:', resp.status, errBody);
      return { status: 'error' };
    }

    const data = (await resp.json()) as { oobLink?: string };
    if (typeof data.oobLink !== 'string' || !data.oobLink.startsWith('https://')) {
      return { status: 'error' };
    }

    try {
      const parsedOob = new URL(data.oobLink);
      const oobCode = parsedOob.searchParams.get('oobCode');
      if (oobCode) {
        const brandedUrl = new URL(appBaseUrl);
        brandedUrl.search = '';
        brandedUrl.hash = '';
        brandedUrl.searchParams.set('mode', 'resetPassword');
        brandedUrl.searchParams.set('oobCode', oobCode);
        return { status: 'ok', resetLink: brandedUrl.toString() };
      }
    } catch {
      // Fall back to raw oobLink if parsing fails
    }

    return { status: 'ok', resetLink: data.oobLink };
  } catch (err) {
    console.error('Unable to generate Firebase password reset link:', err);
    return { status: 'error' };
  }
}

async function sendPasswordResetLinkEmail(
  recipientEmail: string,
  resetLink: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const smtp = createSmtpTransporter();
  if (!smtp) {
    return {
      ok: false,
      status: 503,
      error: 'SMTP credentials not configured.',
    };
  }

  try {
    const safeLink = escapeXmlHtml(resetLink);

    await smtp.transporter.sendMail({
      from: smtp.smtpFrom,
      replyTo: smtp.smtpUser,
      to: recipientEmail,
      subject: 'Reset your FrontierForge Password',
      text: [
        'Hi there,',
        '',
        'We received a request to reset the password for your FrontierForge account.',
        'Open the link below to choose a new password:',
        resetLink,
        '',
        'If you did not request a password reset, you can safely ignore this email.',
        '',
        'FrontierForge by StormLabs',
      ].join('\n'),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; background: #ffffff; color: #0f172a;">
          ${buildPaySplitrEmailHeaderHtml()}
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #047857;">Reset your password</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #334155;">
            We received a request to reset the password for your PaySplitr account. Click the button below to choose a new password.
          </p>
          <div style="margin: 22px 0;">
            <a href="${safeLink}" style="display: inline-block; background: #047857; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 22px; border-radius: 10px;">
              Reset Password
            </a>
          </div>
          <p style="margin: 0 0 10px; font-size: 12px; color: #64748b; line-height: 1.5; word-break: break-all;">
            Or open this link in your browser:<br />
            <a href="${safeLink}" style="color: #047857;">${safeLink}</a>
          </p>
          <p style="margin: 0; font-size: 12px; color: #64748b;">
            If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.
          </p>
          ${buildStormLabsEmailSignatureHtml()}
        </div>
      `,
      attachments: getBrandedEmailAttachments(),
    });

    return { ok: true };
  } catch (err) {
    console.error('Failed to send password reset email:', err);
    return {
      ok: false,
      status: 502,
      error: 'Unable to send the password reset email right now.',
    };
  }
}

function cleanupExpiredPasswordResetRates(now: number): void {
  for (const [key, rec] of passwordResetEmailRateStore.entries()) {
    if (now - rec.windowStart > PASSWORD_RESET_WINDOW_MS) {
      passwordResetEmailRateStore.delete(key);
    }
  }
  if (passwordResetEmailRateStore.size > MAX_PASSWORD_RESET_RATE_ENTRIES) {
    const oldest = passwordResetEmailRateStore.keys().next().value;
    if (oldest) passwordResetEmailRateStore.delete(oldest);
  }
  for (const [ip, rec] of passwordResetIpRateStore.entries()) {
    if (now - rec.windowStart > PASSWORD_RESET_WINDOW_MS) {
      passwordResetIpRateStore.delete(ip);
    }
  }
  if (passwordResetIpRateStore.size > MAX_PASSWORD_RESET_RATE_ENTRIES) {
    const oldest = passwordResetIpRateStore.keys().next().value;
    if (oldest) passwordResetIpRateStore.delete(oldest);
  }
}

function cleanupExpiredPhoneOtps(now: number): void {
  for (const [uid, rec] of phoneChangeOtpStore.entries()) {
    if (rec.expiresAt <= now) {
      phoneChangeOtpStore.delete(uid);
    }
  }
  if (phoneChangeOtpStore.size > MAX_PHONE_OTP_ENTRIES) {
    const oldestKey = phoneChangeOtpStore.keys().next().value;
    if (oldestKey) phoneChangeOtpStore.delete(oldestKey);
  }
  for (const [uid, rate] of phoneOtpRateStore.entries()) {
    if (now - rate.windowStart > PHONE_OTP_RATE_WINDOW_MS) {
      phoneOtpRateStore.delete(uid);
    }
  }
}

async function sendPhoneChangeOtpEmail(
  recipientEmail: string,
  otpCode: string,
  newPhoneNumber: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const smtp = createSmtpTransporter();
  if (!smtp) {
    return {
      ok: false,
      status: 503,
      error:
        'Email OTP delivery is not configured yet. Set SMTP_PASS (Gmail App Password for stormlabslink@gmail.com) in environment secrets.',
    };
  }

  try {
    const safePhone = escapeXmlHtml(newPhoneNumber);
    const safeOtp = escapeXmlHtml(otpCode);

    await smtp.transporter.sendMail({
      from: smtp.smtpFrom,
      replyTo: smtp.smtpUser,
      to: recipientEmail,
      subject: 'Your PaySplitr Phone Number Verification Code',
      text: [
        `Your PaySplitr verification code is: ${otpCode}`,
        '',
        `You requested to change your linked phone number to ${newPhoneNumber}.`,
        'This code expires in 5 minutes. If you did not request this change, you can safely ignore this email.',
        '',
        'FrontierForge by StormLabs',
      ].join('\n'),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #ffffff; color: #0f172a;">
          ${buildPaySplitrEmailHeaderHtml()}
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #047857;">PaySplitr Verification Code</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #334155;">
            Enter this 6-digit code in PaySplitr Settings to confirm changing your linked phone number to <strong>${safePhone}</strong>:
          </p>
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 16px;">
            <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 30px; font-weight: 700; letter-spacing: 0.25em; color: #0f172a;">${safeOtp}</span>
          </div>
          <p style="margin: 0; font-size: 12px; color: #64748b;">
            This code expires in 5 minutes. If you did not request this phone number change, you can safely ignore this email.
          </p>
          ${buildStormLabsEmailSignatureHtml()}
        </div>
      `,
      attachments: getBrandedEmailAttachments(),
    });

    return { ok: true };
  } catch (err) {
    console.error('Failed to send phone-change OTP email:', err);
    return {
      ok: false,
      status: 502,
      error: 'Unable to send the verification email right now. Please try again in a moment.',
    };
  }
}

function pruneChallenges(): void {
  const now = Date.now();
  for (const [key, rec] of challengeStore.entries()) {
    if (rec.expiresAt <= now) {
      challengeStore.delete(key);
    }
  }
  if (challengeStore.size > MAX_CHALLENGES) {
    const excess = challengeStore.size - MAX_CHALLENGES;
    let removed = 0;
    for (const key of challengeStore.keys()) {
      challengeStore.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

function createChallenge(
  uid: string,
  type: 'register' | 'authenticate',
  rpId: string,
  credentialId?: string
): string {
  pruneChallenges();
  const challenge = crypto.randomBytes(32).toString('base64url');
  const key = `${type}:${uid}`;
  challengeStore.set(key, {
    challenge,
    uid,
    type,
    rpId,
    credentialId,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });
  return challenge;
}

function consumeChallenge(
  uid: string,
  type: 'register' | 'authenticate'
): ChallengeRecord | null {
  const key = `${type}:${uid}`;
  const rec = challengeStore.get(key);
  challengeStore.delete(key);
  if (!rec || rec.expiresAt <= Date.now()) {
    return null;
  }
  return rec;
}

function verifyAuthenticatorDataFlags(
  authenticatorDataB64u: string,
  expectedRpId: string
): { ok: boolean; error?: string } {
  const authData = decodeBase64UrlToBuffer(authenticatorDataB64u);
  if (authData.length < 37) {
    return { ok: false, error: 'Authenticator data is truncated.' };
  }
  const rpIdHash = authData.subarray(0, 32);
  const expectedHash = crypto.createHash('sha256').update(expectedRpId).digest();
  if (!crypto.timingSafeEqual(rpIdHash, expectedHash)) {
    return { ok: false, error: 'Biometric domain mismatch.' };
  }
  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    return { ok: false, error: 'Biometric user verification flag was not confirmed.' };
  }
  return { ok: true };
}

interface InvitePreviewParams {
  code: string;
  groupName: string;
  inviterName: string;
  kind: 'trip' | 'household' | 'direct';
  tripDate: string;
}

function sanitizeTextParam(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function escapeXmlHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
      current = word.length > maxCharsPerLine ? `${word.slice(0, maxCharsPerLine - 1)}…` : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > maxCharsPerLine - 1 ? `${last.slice(0, maxCharsPerLine - 2)}…` : `${last}…`;
  }
  return lines;
}

function resolvePublicOrigin(req: Request): string {
  if (process.env.APP_URL) {
    try {
      return new URL(process.env.APP_URL).origin;
    } catch {
      // Fall back to request headers
    }
  }
  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '') ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '') ||
    `localhost:${PORT}`;
  const safeHost = HOST_HEADER_RE.test(rawHost) ? rawHost : `localhost:${PORT}`;
  const rawProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
      : '';
  const proto =
    rawProto === 'http' || rawProto === 'https'
      ? rawProto
      : safeHost.startsWith('localhost') || safeHost.startsWith('127.0.0.1')
      ? 'http'
      : 'https';
  return `${proto}://${safeHost}`;
}

function extractInvitePreviewParams(req: Request, pathCode?: string): InvitePreviewParams {
  const rawCode =
    typeof pathCode === 'string'
      ? pathCode.trim()
      : typeof req.query.code === 'string'
      ? req.query.code.trim()
      : '';
  const code = INVITE_CODE_RE.test(rawCode) ? rawCode : 'PAYSPLITR';
  const groupName = sanitizeTextParam(req.query.g, 60, 'Shared Group');
  const inviterName = sanitizeTextParam(req.query.n, 50, 'A friend');
  const rawKind = typeof req.query.k === 'string' ? req.query.k.trim().toLowerCase() : 'trip';
  const kind: 'trip' | 'household' | 'direct' =
    rawKind === 'household' || rawKind === 'direct' ? rawKind : 'trip';
  const tripDate = sanitizeTextParam(req.query.d, 40, '');

  return { code, groupName, inviterName, kind, tripDate };
}

function renderInviteIconSvg(kind: 'trip' | 'household' | 'direct'): string {
  if (kind === 'household') {
    return `
      <g transform="translate(88 198)" fill="none" stroke="#34D399" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 31L36 11L60 31" />
        <path d="M18 27V56H54V27" />
        <path d="M30 56V39H42V56" />
      </g>
    `;
  }
  if (kind === 'direct') {
    return `
      <g transform="translate(88 198)" fill="none" stroke="#34D399" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="36" cy="24" r="11" />
        <path d="M16 56C16 45 25 39 36 39C47 39 56 45 56 56" />
      </g>
    `;
  }
  // Default: Trip icon (crisp airplane vector)
  return `
    <g transform="translate(92 202)" fill="none" stroke="#34D399" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M52 10L34 28L10 22L4 28L24 38L16 48L8 46L4 50L16 54L20 66L24 62L22 54L32 46L42 66L48 60L42 36L60 18C63 15 63 11 60 8C57 5 55 7 52 10Z" transform="scale(0.84) translate(4 0)" />
    </g>
  `;
}

function buildInvitePreviewSvg(params: InvitePreviewParams): string {
  const kindLabel =
    params.kind === 'trip'
      ? 'Trip Invite'
      : params.kind === 'household'
      ? 'Household Invite'
      : '1-to-1 Ledger Invite';

  const groupLines = wrapLines(params.groupName, 26, 2);
  const headline = `${params.inviterName} invited you to join the ${params.groupName} on PaySplitr`;
  const headlineLines = wrapLines(headline, 58, 2);

  const hasDate = params.tripDate.length > 0;
  const titleBaseY = groupLines.length > 1 ? 236 : 250;
  const dateY = groupLines.length > 1 ? 334 : 302;
  const headlineStartY = hasDate ? dateY + 62 : titleBaseY + (groupLines.length > 1 ? 106 : 74);

  const groupTitleTspans = groupLines
    .map(
      (line, idx) =>
        `<text x="196" y="${titleBaseY + idx * 54}" font-family="DejaVu Sans, sans-serif" font-size="46" font-weight="700" fill="#F8FAFC">${escapeXmlHtml(line)}</text>`
    )
    .join('\n');

  const dateMarkup = hasDate
    ? `
      <g transform="translate(196 ${dateY - 18})">
        <rect x="0" y="0" width="20" height="19" rx="4" fill="none" stroke="#34D399" stroke-width="2" />
        <line x1="6" y1="-3" x2="6" y2="3" stroke="#34D399" stroke-width="2" stroke-linecap="round" />
        <line x1="14" y1="-3" x2="14" y2="3" stroke="#34D399" stroke-width="2" stroke-linecap="round" />
        <line x1="0" y1="7" x2="20" y2="7" stroke="#34D399" stroke-width="2" />
      </g>
      <text x="228" y="${dateY}" font-family="DejaVu Sans, sans-serif" font-size="24" font-weight="600" fill="#6EE7B7">${escapeXmlHtml(params.tripDate)}</text>
    `
    : '';

  const headlineTspans = headlineLines
    .map(
      (line, idx) =>
        `<text x="80" y="${headlineStartY + idx * 36}" font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="400" fill="#CBD5E1">${escapeXmlHtml(line)}</text>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#090D16" />
      <stop offset="100%" stop-color="#0F172A" />
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="15%" r="55%">
      <stop offset="0%" stop-color="#10B981" stop-opacity="0.22" />
      <stop offset="100%" stop-color="#10B981" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgGrad)" />
  <rect width="1200" height="630" fill="url(#glow)" />

  <!-- Outer Card Frame -->
  <rect x="40" y="36" width="1120" height="558" rx="28" fill="#111A2E" stroke="#1E293B" stroke-width="2" />

  <!-- Top Brand Row -->
  ${
    BRAND_DARK_LOGO_INNER
      ? `<g transform="translate(80 78) scale(0.32)" style="fill-rule:evenodd;clip-rule:evenodd;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:1.5;">${BRAND_DARK_LOGO_INNER}</g>`
      : `<rect x="80" y="74" width="46" height="46" rx="12" fill="#059669" />
  <path d="M93 88H113M93 96H109M103 88C108 88 111 91 111 95C111 99 107 102 102 102H95L111 112" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
  <text x="142" y="107" font-family="DejaVu Sans, sans-serif" font-size="28" font-weight="700" fill="#34D399">PaySplitr</text>`
  }
  <text x="1120" y="105" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="20" font-weight="600" fill="#94A3B8">${escapeXmlHtml(kindLabel)}</text>

  <line x1="80" y1="146" x2="1120" y2="146" stroke="#1E293B" stroke-width="1.5" />

  <!-- Group/Trip Icon Container -->
  <rect x="80" y="190" width="88" height="88" rx="22" fill="#064E3B" fill-opacity="0.55" stroke="#059669" stroke-opacity="0.65" stroke-width="2" />
  ${renderInviteIconSvg(params.kind)}

  <!-- Group Name & Trip Date -->
  ${groupTitleTspans}
  ${dateMarkup}

  <!-- Invite Description -->
  ${headlineTspans}

  <!-- Footer Invite Code & CTA -->
  <line x1="80" y1="474" x2="1120" y2="474" stroke="#1E293B" stroke-width="1.5" />
  <text x="80" y="514" font-family="DejaVu Sans, sans-serif" font-size="16" font-weight="600" fill="#94A3B8">INVITE CODE</text>
  <text x="80" y="554" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="30" font-weight="700" fill="#34D399">${escapeXmlHtml(params.code)}</text>

  <rect x="840" y="502" width="280" height="58" rx="14" fill="#34D399" />
  <text x="980" y="539" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="21" font-weight="700" fill="#020617">Join on PaySplitr</text>
</svg>`;
}

function injectInviteMetaIntoHtml(
  html: string,
  req: Request,
  params: InvitePreviewParams
): string {
  const origin = resolvePublicOrigin(req);
  const pageQuery = new URLSearchParams();
  pageQuery.set('g', params.groupName);
  pageQuery.set('n', params.inviterName);
  pageQuery.set('k', params.kind);
  if (params.tripDate) pageQuery.set('d', params.tripDate);

  const inviteUrl = `${origin}/invite/${encodeURIComponent(params.code)}?${pageQuery.toString()}`;
  const imgQuery = new URLSearchParams(pageQuery);
  imgQuery.set('code', params.code);
  const previewImageUrl = `${origin}/api/invite-preview.png?${imgQuery.toString()}`;

  const title = params.tripDate
    ? `${params.groupName} (${params.tripDate}) — PaySplitr`
    : `${params.groupName} — Join on PaySplitr`;
  const description = `${params.inviterName} invited you to join the ${params.groupName} on PaySplitr. Invite Code: ${params.code}`;

  const safeTitle = escapeXmlHtml(title);
  const safeDescription = escapeXmlHtml(description);
  const safeUrl = escapeXmlHtml(inviteUrl);
  const safeImageUrl = escapeXmlHtml(previewImageUrl);

  let updated = html;
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`);
  updated = updated.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    () => `<meta name="description" content="${safeDescription}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    () => `<meta property="og:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    () => `<meta property="og:description" content="${safeDescription}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    () => `<meta name="twitter:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    () => `<meta name="twitter:description" content="${safeDescription}" />`
  );

  const extraMeta = [
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImageUrl}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${safeTitle}" />`,
    `<meta name="twitter:image" content="${safeImageUrl}" />`,
    `<link rel="canonical" href="${safeUrl}" />`,
  ].join('\n    ');

  return updated.replace('</head>', () => `    ${extraMeta}\n  </head>`);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Explicitly permit platform WebAuthn biometrics (Face ID, Fingerprint, Windows Hello)
  // and optional CORS for split GitHub Pages frontend + standalone API server deployments
  const allowedCorsOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  if (process.env.APP_URL) {
    try {
      allowedCorsOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore invalid APP_URL
    }
  }

  app.use((req, res, next) => {
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (reqOrigin && allowedCorsOrigins.has(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    res.setHeader(
      'Permissions-Policy',
      'publickey-credentials-create=(self), publickey-credentials-get=(self)'
    );
    next();
  });

  // Health checks for Cloud Run / Render / Railway
  app.get(['/healthz', '/api/health'], (_req, res) => {
    res.json({
      ok: true,
      service: 'paysplitr-api',
      timestamp: new Date().toISOString(),
    });
  });

  // Public read-only biometric readiness metadata
  app.get('/api/biometric/status', (req, res) => {
    const { rpId } = resolveWebAuthnContext(req, allowedCorsOrigins);
    res.json({
      ready: true,
      protocol: 'webauthn-fido2',
      rpId,
      defaultEnabled: process.env.VITE_EXPENSE_BIOMETRIC_DEFAULT === 'true',
    });
  });

  // Step 1 (Registration): Issue a single-use cryptographic WebAuthn challenge
  app.post('/api/biometric/register/options', requireFirebaseAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { rpId } = resolveWebAuthnContext(req, allowedCorsOrigins);
    const challenge = createChallenge(user.uid, 'register', rpId);

    res.json({
      challenge,
      rp: {
        name: 'PaySplitr',
        id: rpId,
      },
      timeout: 60000,
    });
  });

  // Step 2 (Registration): Verify clientDataJSON + authenticatorData flags
  app.post('/api/biometric/register/verify', requireFirebaseAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { credentialId, clientDataJSON, authenticatorData } = (req.body || {}) as {
      credentialId?: unknown;
      clientDataJSON?: unknown;
      authenticatorData?: unknown;
    };

    if (
      typeof credentialId !== 'string' ||
      !BASE64URL_RE.test(credentialId) ||
      typeof clientDataJSON !== 'string' ||
      !BASE64URL_RE.test(clientDataJSON)
    ) {
      res.status(400).json({ error: 'Invalid biometric registration payload.' });
      return;
    }

    const expected = consumeChallenge(user.uid, 'register');
    if (!expected) {
      res.status(400).json({ error: 'Biometric setup challenge expired. Please try again.' });
      return;
    }

    const { allowedOrigins } = resolveWebAuthnContext(req, allowedCorsOrigins);

    try {
      const clientData = JSON.parse(
        decodeBase64UrlToBuffer(clientDataJSON).toString('utf8')
      ) as { type?: string; challenge?: string; origin?: string };

      if (clientData.type !== 'webauthn.create') {
        res.status(400).json({ error: 'Invalid WebAuthn ceremony type.' });
        return;
      }
      if (!clientData.challenge || !safeEqualStrings(clientData.challenge, expected.challenge)) {
        res.status(400).json({ error: 'Biometric challenge mismatch.' });
        return;
      }
      if (!clientData.origin || !allowedOrigins.has(clientData.origin)) {
        res.status(400).json({ error: 'Untrusted biometric origin.' });
        return;
      }

      if (typeof authenticatorData === 'string' && authenticatorData.length > 0) {
        if (!BASE64URL_RE.test(authenticatorData)) {
          res.status(400).json({ error: 'Malformed authenticator data.' });
          return;
        }
        const check = verifyAuthenticatorDataFlags(authenticatorData, expected.rpId);
        if (!check.ok) {
          res.status(400).json({ error: check.error });
          return;
        }
      }

      res.json({
        verified: true,
        credentialId,
        rpId: expected.rpId,
      });
    } catch {
      res.status(400).json({ error: 'Unable to parse biometric client data.' });
    }
  });

  // Step 1 (Expense Verification): Issue a single-use challenge for adding a new expense
  app.post(
    '/api/biometric/authenticate/options',
    requireFirebaseAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const { credentialId } = (req.body || {}) as { credentialId?: unknown };
      if (typeof credentialId !== 'string' || !BASE64URL_RE.test(credentialId)) {
        res.status(400).json({ error: 'Valid credentialId is required.' });
        return;
      }

      const { rpId } = resolveWebAuthnContext(req, allowedCorsOrigins);
      const challenge = createChallenge(user.uid, 'authenticate', rpId, credentialId);

      res.json({
        challenge,
        rpId,
        timeout: 60000,
      });
    }
  );

  // Step 2 (Expense Verification): Confirm WebAuthn assertion (challenge + origin + UV flag)
  app.post(
    '/api/biometric/authenticate/verify',
    requireFirebaseAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const { credentialId, clientDataJSON, authenticatorData, signature } = (req.body || {}) as {
        credentialId?: unknown;
        clientDataJSON?: unknown;
        authenticatorData?: unknown;
        signature?: unknown;
      };

      if (
        typeof credentialId !== 'string' ||
        !BASE64URL_RE.test(credentialId) ||
        typeof clientDataJSON !== 'string' ||
        !BASE64URL_RE.test(clientDataJSON) ||
        typeof authenticatorData !== 'string' ||
        !BASE64URL_RE.test(authenticatorData) ||
        typeof signature !== 'string' ||
        !BASE64URL_RE.test(signature)
      ) {
        res.status(400).json({ error: 'Invalid biometric verification payload.' });
        return;
      }

      const expected = consumeChallenge(user.uid, 'authenticate');
      if (!expected) {
        res.status(400).json({ error: 'Biometric verification challenge expired. Please retry.' });
        return;
      }
      if (!expected.credentialId || !safeEqualStrings(credentialId, expected.credentialId)) {
        res.status(400).json({ error: 'Biometric credential mismatch.' });
        return;
      }

      const { allowedOrigins } = resolveWebAuthnContext(req, allowedCorsOrigins);

      try {
        const clientData = JSON.parse(
          decodeBase64UrlToBuffer(clientDataJSON).toString('utf8')
        ) as { type?: string; challenge?: string; origin?: string };

        if (clientData.type !== 'webauthn.get') {
          res.status(400).json({ error: 'Invalid WebAuthn assertion type.' });
          return;
        }
        if (!clientData.challenge || !safeEqualStrings(clientData.challenge, expected.challenge)) {
          res.status(400).json({ error: 'Biometric challenge mismatch.' });
          return;
        }
        if (!clientData.origin || !allowedOrigins.has(clientData.origin)) {
          res.status(400).json({ error: 'Untrusted biometric origin.' });
          return;
        }

        const flagCheck = verifyAuthenticatorDataFlags(authenticatorData, expected.rpId);
        if (!flagCheck.ok) {
          res.status(400).json({ error: flagCheck.error });
          return;
        }

        res.json({
          verified: true,
          verifiedAt: new Date().toISOString(),
        });
      } catch {
        res.status(400).json({ error: 'Unable to verify biometric response.' });
      }
    }
  );

  // Email OTP endpoints for verifying phone number changes in Settings
  app.post(
    '/api/auth/phone-change/request-otp',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (!authUser.email || !authUser.emailVerified) {
        res.status(403).json({
          error: 'A verified account email is required to send a phone-change OTP.',
        });
        return;
      }

      const rawPhone =
        typeof req.body?.newPhoneNumber === 'string' ? req.body.newPhoneNumber.trim() : '';
      if (!E164_PHONE_RE.test(rawPhone)) {
        res.status(400).json({
          error: 'Enter a valid phone number with country code (e.g., +91 9876543210).',
        });
        return;
      }

      const now = Date.now();
      cleanupExpiredPhoneOtps(now);

      const rate = phoneOtpRateStore.get(authUser.uid);
      if (rate) {
        if (now - rate.lastSentAt < PHONE_OTP_COOLDOWN_MS) {
          const waitSec = Math.ceil((PHONE_OTP_COOLDOWN_MS - (now - rate.lastSentAt)) / 1000);
          res.status(429).json({
            error: `Please wait ${waitSec}s before requesting another verification code.`,
          });
          return;
        }
        if (
          now - rate.windowStart < PHONE_OTP_RATE_WINDOW_MS &&
          rate.count >= PHONE_OTP_MAX_REQUESTS_PER_WINDOW
        ) {
          res.status(429).json({
            error: 'Too many OTP requests. Please wait a few minutes before trying again.',
          });
          return;
        }
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const saltHex = crypto.randomBytes(16).toString('hex');
      const otpHashHex = hashOtpCode(otpCode, saltHex);

      const sendResult = await sendPhoneChangeOtpEmail(authUser.email, otpCode, rawPhone);
      if (!sendResult.ok) {
        res.status(sendResult.status).json({ error: sendResult.error });
        return;
      }

      phoneChangeOtpStore.set(authUser.uid, {
        uid: authUser.uid,
        email: authUser.email,
        newPhoneNumber: rawPhone,
        saltHex,
        otpHashHex,
        expiresAt: now + PHONE_OTP_TTL_MS,
        attempts: 0,
      });

      const withinWindow = rate && now - rate.windowStart < PHONE_OTP_RATE_WINDOW_MS;
      phoneOtpRateStore.set(authUser.uid, {
        lastSentAt: now,
        windowStart: withinWindow ? rate.windowStart : now,
        count: withinWindow ? rate.count + 1 : 1,
      });

      res.json({
        sent: true,
        expiresInSec: Math.floor(PHONE_OTP_TTL_MS / 1000),
      });
    }
  );

  app.post(
    '/api/auth/phone-change/verify-otp',
    requireFirebaseAuth,
    (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const rawPhone =
        typeof req.body?.newPhoneNumber === 'string' ? req.body.newPhoneNumber.trim() : '';
      const rawOtp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';

      if (!E164_PHONE_RE.test(rawPhone) || !SIX_DIGIT_OTP_RE.test(rawOtp)) {
        res.status(400).json({ error: 'Enter the 6-digit verification code sent to your email.' });
        return;
      }

      const now = Date.now();
      cleanupExpiredPhoneOtps(now);

      const record = phoneChangeOtpStore.get(authUser.uid);
      if (!record || record.expiresAt <= now) {
        phoneChangeOtpStore.delete(authUser.uid);
        res.status(400).json({ error: 'Verification code expired. Request a new code.' });
        return;
      }

      if (!safeEqualStrings(record.newPhoneNumber, rawPhone)) {
        res.status(400).json({
          error: 'Phone number changed after OTP was sent. Request a new verification code.',
        });
        return;
      }

      const candidateHash = hashOtpCode(rawOtp, record.saltHex);
      if (!safeEqualStrings(candidateHash, record.otpHashHex)) {
        record.attempts += 1;
        if (record.attempts >= PHONE_OTP_MAX_VERIFY_ATTEMPTS) {
          phoneChangeOtpStore.delete(authUser.uid);
          res.status(429).json({
            error: 'Too many incorrect attempts. Please request a fresh verification code.',
          });
          return;
        }
        res.status(400).json({
          error: `Incorrect verification code. ${PHONE_OTP_MAX_VERIFY_ATTEMPTS - record.attempts} attempt(s) remaining.`,
        });
        return;
      }

      phoneChangeOtpStore.delete(authUser.uid);
      res.json({ verified: true });
    }
  );

  // Branded account email verification link signed with StormLabs Dark.png
  app.post(
    '/api/auth/email-verification/send',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (!authUser.email) {
        res.status(400).json({ error: 'Account has no email address to verify.' });
        return;
      }
      if (authUser.emailVerified) {
        res.json({ sent: true, alreadyVerified: true });
        return;
      }

      const now = Date.now();
      const lastSent = emailVerifyRateStore.get(authUser.uid) || 0;
      if (now - lastSent < EMAIL_VERIFY_COOLDOWN_MS) {
        const waitSec = Math.ceil((EMAIL_VERIFY_COOLDOWN_MS - (now - lastSent)) / 1000);
        res.status(429).json({
          error: `Please wait ${waitSec}s before requesting another verification email.`,
        });
        return;
      }

      if (!createSmtpTransporter()) {
        res.json({ sent: false, fallbackToFirebaseClient: true });
        return;
      }

      const continueUrl = resolvePublicOrigin(req);
      const verificationLink = await generateFirebaseEmailVerificationLink(
        authUser.email,
        continueUrl
      );

      if (!verificationLink) {
        res.json({ sent: false, fallbackToFirebaseClient: true });
        return;
      }

      const rawDisplayName =
        typeof req.body?.displayName === 'string'
          ? sanitizeTextParam(req.body.displayName, 80, '')
          : '';

      const sendResult = await sendAccountVerificationLinkEmail(
        authUser.email,
        verificationLink,
        rawDisplayName
      );
      if (!sendResult.ok) {
        res.json({ sent: false, fallbackToFirebaseClient: true });
        return;
      }

      emailVerifyRateStore.set(authUser.uid, now);
      res.json({ sent: true, branded: true });
    }
  );

  // Branded password reset email delivered from our service email, pointing to PaySplitr's in-app reset page
  app.post('/api/auth/password-reset/send', async (req: Request, res: Response) => {
    const rawEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!rawEmail || rawEmail.length > 254 || !SIMPLE_EMAIL_RE.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const now = Date.now();
    cleanupExpiredPasswordResetRates(now);

    const clientIp = req.ip || 'unknown';
    const ipRate = passwordResetIpRateStore.get(clientIp);
    if (ipRate && now - ipRate.windowStart < PASSWORD_RESET_WINDOW_MS) {
      if (ipRate.count >= PASSWORD_RESET_MAX_PER_IP) {
        res.status(429).json({
          error: 'Too many password reset requests. Please wait a few minutes and try again.',
        });
        return;
      }
    }

    const emailRate = passwordResetEmailRateStore.get(rawEmail);
    if (emailRate) {
      if (now - emailRate.lastSentAt < PASSWORD_RESET_COOLDOWN_MS) {
        const waitSec = Math.ceil((PASSWORD_RESET_COOLDOWN_MS - (now - emailRate.lastSentAt)) / 1000);
        res.status(429).json({
          error: `Please wait ${waitSec}s before requesting another password reset email.`,
        });
        return;
      }
      if (
        now - emailRate.windowStart < PASSWORD_RESET_WINDOW_MS &&
        emailRate.count >= PASSWORD_RESET_MAX_PER_EMAIL
      ) {
        res.status(429).json({
          error: 'Too many password reset requests for this email. Please wait a few minutes.',
        });
        return;
      }
    }

    if (!createSmtpTransporter()) {
      res.json({ sent: false, fallbackToFirebaseClient: true });
      return;
    }

    const appBaseUrl = resolveTrustedAppBaseUrl(req, allowedCorsOrigins);
    const linkResult = await generateFirebasePasswordResetLink(rawEmail, appBaseUrl);

    if (linkResult.status === 'error') {
      res.json({ sent: false, fallbackToFirebaseClient: true });
      return;
    }

    const recordRate = () => {
      const ipWithin = ipRate && now - ipRate.windowStart < PASSWORD_RESET_WINDOW_MS;
      passwordResetIpRateStore.set(clientIp, {
        windowStart: ipWithin ? ipRate.windowStart : now,
        count: ipWithin ? ipRate.count + 1 : 1,
      });
      const emailWithin = emailRate && now - emailRate.windowStart < PASSWORD_RESET_WINDOW_MS;
      passwordResetEmailRateStore.set(rawEmail, {
        lastSentAt: now,
        windowStart: emailWithin ? emailRate.windowStart : now,
        count: emailWithin ? emailRate.count + 1 : 1,
      });
    };

    if (linkResult.status === 'not_found') {
      // Return uniform success to prevent email enumeration
      recordRate();
      res.json({ sent: true, branded: true });
      return;
    }

    const sendResult = await sendPasswordResetLinkEmail(rawEmail, linkResult.resetLink);
    if (!sendResult.ok) {
      res.json({ sent: false, fallbackToFirebaseClient: true });
      return;
    }

    recordRate();
    res.json({ sent: true, branded: true });
  });

  // Rate-limited phone-hash lookup so phoneRegistry does not need unauthenticated client reads
  app.post('/api/auth/phone-lookup', async (req: Request, res: Response) => {
    const phoneHash =
      typeof req.body?.phoneHash === 'string' ? req.body.phoneHash.trim().toLowerCase() : '';
    if (!SHA256_HEX_RE.test(phoneHash)) {
      res.status(400).json({ error: 'Invalid phone lookup hash.' });
      return;
    }

    const now = Date.now();
    for (const [ip, rec] of phoneLookupRateStore.entries()) {
      if (now - rec.windowStart > PHONE_LOOKUP_WINDOW_MS) {
        phoneLookupRateStore.delete(ip);
      }
    }
    if (phoneLookupRateStore.size > MAX_PHONE_LOOKUP_RATE_ENTRIES) {
      const oldestKey = phoneLookupRateStore.keys().next().value;
      if (oldestKey) phoneLookupRateStore.delete(oldestKey);
    }

    const clientIp = req.ip || 'unknown';
    const rate = phoneLookupRateStore.get(clientIp);
    if (rate && now - rate.windowStart < PHONE_LOOKUP_WINDOW_MS) {
      if (rate.count >= PHONE_LOOKUP_MAX_PER_IP) {
        res.status(429).json({
          error: 'Too many phone lookup attempts. Please wait a few minutes and try again.',
        });
        return;
      }
      rate.count += 1;
    } else {
      phoneLookupRateStore.set(clientIp, { windowStart: now, count: 1 });
    }

    try {
      const adminDb = await getAdminFirestore();
      const snap = await adminDb.collection('phoneRegistry').doc(phoneHash).get();
      if (!snap.exists) {
        res.json({ found: false });
        return;
      }
      const data = snap.data() as Record<string, unknown> | undefined;
      if (
        !data ||
        typeof data.encryptedEmail !== 'string' ||
        typeof data.encryptedEmailIv !== 'string' ||
        typeof data.maskedEmail !== 'string'
      ) {
        res.json({ found: false });
        return;
      }
      res.json({
        found: true,
        entry: {
          phoneHash,
          uid: typeof data.uid === 'string' ? data.uid : '',
          maskedEmail: data.maskedEmail,
          encryptedEmail: data.encryptedEmail,
          encryptedEmailIv: data.encryptedEmailIv,
          authMethod: data.authMethod === 'password' ? 'password' : 'google',
        },
      });
    } catch (err) {
      console.error('Phone lookup via Admin Firestore failed:', err);
      res.status(503).json({ error: 'Phone lookup service is currently unavailable.' });
    }
  });

  // Dynamic Social Link-Preview PNG for Group & Trip Invites
  app.get('/api/invite-preview.png', (req, res) => {
    const params = extractInvitePreviewParams(req);
    const svg = buildInvitePreviewSvg(params);
    try {
      const resvg = new Resvg(svg, {
        fitTo: { mode: 'width', value: 1200 },
        font: {
          fontFiles: RESVG_FONT_FILES,
          loadSystemFonts: true,
          defaultFontFamily: 'DejaVu Sans',
        },
      });
      const pngBuffer = resvg.render().asPng();
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(pngBuffer);
    } catch {
      res.status(500).json({ error: 'Unable to render invite preview image.' });
    }
  });

  app.get('/api/invite-preview.svg', (req, res) => {
    const params = extractInvitePreviewParams(req);
    const svg = buildInvitePreviewSvg(params);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(svg);
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // HMR is disabled in this environment; serve a zero-WebSocket /@vite/client shim
    // so CSS style injection and dev module imports work without triggering WebSocket errors.
    const NOOP_VITE_CLIENT_JS = `
const sheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : Object) {}
`;

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NOOP_VITE_CLIENT_JS);
    });

    app.get('/invite/:code', async (req, res, next) => {
      try {
        const params = extractInvitePreviewParams(req, req.params.code);
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf8');
        const withMeta = injectInviteMetaIntoHtml(rawTemplate, req, params);
        const transformed = await vite.transformIndexHtml(req.originalUrl, withMeta);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');

    if (fs.existsSync(distIndexPath)) {
      app.get('/invite/:code', (req, res) => {
        const params = extractInvitePreviewParams(req, req.params.code);
        const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
        const withMeta = injectInviteMetaIntoHtml(rawHtml, req, params);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(withMeta);
      });

      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(distIndexPath);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          ok: true,
          service: 'paysplitr-api',
          mode: 'api-only',
        });
      });
      app.use((_req, res) => {
        res.status(404).json({ error: 'Not found' });
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`PaySplitr server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PaySplitr server:', err);
  process.exit(1);
});
