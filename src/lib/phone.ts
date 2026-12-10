import { detectDefaultCountryCode } from './currency';

export const APP_SERVICE_EMAIL = 'stormlabslink@gmail.com';

export interface CountryDialOption {
  countryCode: string;
  name: string;
  dialCode: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { countryCode: 'IN', name: 'India', dialCode: '+91' },
  { countryCode: 'US', name: 'United States', dialCode: '+1' },
  { countryCode: 'CA', name: 'Canada', dialCode: '+1' },
  { countryCode: 'GB', name: 'United Kingdom', dialCode: '+44' },
  { countryCode: 'AE', name: 'United Arab Emirates', dialCode: '+971' },
  { countryCode: 'SG', name: 'Singapore', dialCode: '+65' },
  { countryCode: 'AU', name: 'Australia', dialCode: '+61' },
  { countryCode: 'DE', name: 'Germany', dialCode: '+49' },
  { countryCode: 'FR', name: 'France', dialCode: '+33' },
  { countryCode: 'JP', name: 'Japan', dialCode: '+81' },
  { countryCode: 'TH', name: 'Thailand', dialCode: '+66' },
  { countryCode: 'MY', name: 'Malaysia', dialCode: '+60' },
  { countryCode: 'SA', name: 'Saudi Arabia', dialCode: '+966' },
  { countryCode: 'QA', name: 'Qatar', dialCode: '+974' },
  { countryCode: 'NL', name: 'Netherlands', dialCode: '+31' },
  { countryCode: 'CH', name: 'Switzerland', dialCode: '+41' },
];

export function getDefaultDialCode(countryCode?: string): string {
  const code = (countryCode || detectDefaultCountryCode()).toUpperCase();
  const found = COUNTRY_DIAL_OPTIONS.find((c) => c.countryCode === code);
  return found ? found.dialCode : '+91';
}

/**
 * Splits an existing E.164 phone string into { dialCode, nationalNumber }.
 */
export function splitE164Phone(
  e164?: string | null,
  fallbackCountryCode?: string
): { dialCode: string; nationalNumber: string } {
  const fallbackDial = getDefaultDialCode(fallbackCountryCode);
  if (!e164) return { dialCode: fallbackDial, nationalNumber: '' };
  const cleaned = e164.replace(/[^\d+]/g, '');
  if (!cleaned.startsWith('+')) {
    return { dialCode: fallbackDial, nationalNumber: cleaned.replace(/\D/g, '') };
  }
  // Match longest dial code first
  const sorted = [...COUNTRY_DIAL_OPTIONS].sort((a, b) => b.dialCode.length - a.dialCode.length);
  for (const opt of sorted) {
    if (cleaned.startsWith(opt.dialCode)) {
      return {
        dialCode: opt.dialCode,
        nationalNumber: cleaned.slice(opt.dialCode.length),
      };
    }
  }
  return { dialCode: fallbackDial, nationalNumber: cleaned.replace(/^\+/, '') };
}

/**
 * Normalizes a dial code + local phone number into strict E.164 format (+[country][number]).
 * Returns null if the resulting number does not contain 8 to 15 digits.
 */
export function normalizePhoneE164(dialCode: string, localInput: string): string | null {
  const raw = localInput.trim();
  if (!raw) return null;

  let digits = '';
  if (raw.startsWith('+')) {
    digits = raw.replace(/\D/g, '');
  } else {
    const cleanDial = dialCode.replace(/\D/g, '');
    const cleanLocal = raw.replace(/\D/g, '').replace(/^0+/, '');
    if (!cleanLocal) return null;
    digits = `${cleanDial}${cleanLocal}`;
  }

  if (digits.length < 8 || digits.length > 15) {
    return null;
  }
  return `+${digits}`;
}

/**
 * Computes a deterministic 64-char SHA-256 hex digest for a normalized E.164 phone number.
 * Used as the document ID in /phoneRegistry/{phoneHash} so raw phone numbers are never
 * exposed in lookup keys or public paths.
 */
export async function hashPhoneNumber(e164: string): Promise<string> {
  const normalized = e164.trim();
  const encoded = new TextEncoder().encode(`splitledger:phone:v1:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Masks an email address for duplicate-account hints without exposing raw PII.
 * Example: "arif.mubai@gmail.com" -> "a***i@gmail.com"
 */
export function maskEmailAddress(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return 'existing account';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export function formatPhoneDisplay(e164?: string): string {
  if (!e164) return '';
  const { dialCode, nationalNumber } = splitE164Phone(e164);
  if (!nationalNumber) return e164;
  if (nationalNumber.length === 10) {
    return `${dialCode} ${nationalNumber.slice(0, 5)} ${nationalNumber.slice(5)}`;
  }
  return `${dialCode} ${nationalNumber}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function derivePhoneRegistryKey(e164Phone: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`splitledger:phone-email-key:v1:${e164Phone.trim()}`)
  );
  return crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/**
 * Encrypts the account's login email with an AES-256-GCM key derived from the normalized E.164 phone.
 * Allows pre-login phone-number account discovery without storing plaintext email PII in Firestore.
 */
export async function encryptEmailForPhoneRegistry(
  e164Phone: string,
  email: string
): Promise<{ encryptedEmail: string; encryptedEmailIv: string }> {
  const key = await derivePhoneRegistryKey(e164Phone);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(email.trim().toLowerCase());
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    encryptedEmail: bytesToBase64(new Uint8Array(ciphertext)),
    encryptedEmailIv: bytesToBase64(iv),
  };
}

/**
 * Decrypts the login email from a PhoneRegistryEntry using the normalized E.164 phone entered by the user.
 * Keep the decrypted email strictly in memory for Firebase Auth calls; never render it unmasked in the UI.
 */
export async function decryptEmailFromPhoneRegistry(
  e164Phone: string,
  encryptedEmail?: string,
  encryptedEmailIv?: string
): Promise<string | null> {
  if (!encryptedEmail || !encryptedEmailIv) return null;
  try {
    const key = await derivePhoneRegistryKey(e164Phone);
    const iv = base64ToBytes(encryptedEmailIv);
    const cipherBytes = base64ToBytes(encryptedEmail);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      cipherBytes as BufferSource
    );
    const decoded = new TextDecoder().decode(plaintext).trim().toLowerCase();
    return decoded.includes('@') ? decoded : null;
  } catch {
    return null;
  }
}

