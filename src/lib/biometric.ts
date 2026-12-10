import { buildApiUrl } from './api';
import { auth } from './firebase';

// Disabled by default during testing; set VITE_EXPENSE_BIOMETRIC_DEFAULT="true" for final rollout
export const EXPENSE_BIOMETRIC_DEFAULT_ENABLED: boolean =
  import.meta.env.VITE_EXPENSE_BIOMETRIC_DEFAULT === 'true';

function randomChallenge(length = 32): ArrayBuffer {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(b64u: string): ArrayBuffer {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function getAuthToken(): Promise<string | null> {
  try {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

async function postBiometricApi<T>(
  endpoint: string,
  body: Record<string, unknown>
): Promise<{ ok: true; data: T } | { ok: false; offlineOrUnavailable: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, offlineOrUnavailable: true };
  }
  const token = await getAuthToken();
  if (!token) {
    return { ok: false, offlineOrUnavailable: true };
  }
  try {
    const res = await fetch(buildApiUrl(endpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, offlineOrUnavailable: true };
    }
    const payload = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      return {
        ok: false,
        offlineOrUnavailable: res.status === 404 || res.status >= 500,
        error: payload.error || 'Biometric API verification failed.',
      };
    }
    return { ok: true, data: payload };
  } catch {
    return { ok: false, offlineOrUnavailable: true };
  }
}

export function getBiometricMethodLabel(): string {
  if (typeof navigator === 'undefined') return 'Face ID, Fingerprint, or Windows Hello';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'Face ID / Touch ID';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Touch ID / Face ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  if (/Android/i.test(ua)) return 'Fingerprint / Face Unlock';
  return 'Face ID, Fingerprint, or Windows Hello';
}

export function formatBiometricError(err: unknown, action: 'register' | 'verify'): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') {
      return action === 'register'
        ? 'Biometric setup was cancelled or blocked by this browser frame. Try again or use a 6-digit fallback PIN.'
        : 'Biometric prompt was cancelled or timed out. Try again or use your 6-digit PIN.';
    }
    if (err.name === 'SecurityError') {
      return 'Biometric authentication requires a secure top-level HTTPS context. Use a 6-digit fallback PIN if running inside an embedded preview.';
    }
    if (err.name === 'InvalidStateError') {
      return 'A biometric credential is already registered for this device.';
    }
    if (err.name === 'NotSupportedError') {
      return 'This device or browser does not support platform biometrics.';
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return action === 'register'
    ? 'Unable to set up biometric authentication on this device.'
    : 'Biometric verification failed. Please try again.';
}

export async function isBiometricAvailable(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerPasskey(uid: string, email: string, displayName: string): Promise<string> {
  if (!window.PublicKeyCredential) {
    throw new Error('Face ID, Fingerprint, and Windows Hello are not supported in this browser.');
  }
  const userIdBytes = new TextEncoder().encode(uid);
  const userIdBuffer = userIdBytes.buffer.slice(
    userIdBytes.byteOffset,
    userIdBytes.byteOffset + userIdBytes.byteLength
  ) as ArrayBuffer;

  const optsRes = await postBiometricApi<{
    challenge: string;
    rp: { name: string; id: string };
    timeout: number;
  }>('/api/biometric/register/options', {});

  const useServerApi = optsRes.ok;
  const challengeBuf = optsRes.ok
    ? base64UrlToBuffer(optsRes.data.challenge)
    : randomChallenge();
  const rpId = optsRes.ok ? optsRes.data.rp.id : window.location.hostname;
  const rpName = optsRes.ok ? optsRes.data.rp.name : 'PaySplitr';
  const timeout = optsRes.ok ? optsRes.data.timeout : 60000;

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: challengeBuf,
        rp: {
          name: rpName,
          id: rpId,
        },
        user: {
          id: userIdBuffer,
          name: email,
          displayName: displayName || email,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error('Biometric registration was cancelled.');
    }

    const credId = bufferToBase64Url(credential.rawId);

    if (useServerApi) {
      const response = credential.response as AuthenticatorAttestationResponse;
      const authDataBuf =
        typeof response.getAuthenticatorData === 'function'
          ? response.getAuthenticatorData()
          : null;
      const verifyRes = await postBiometricApi<{ verified: boolean }>(
        '/api/biometric/register/verify',
        {
          credentialId: credId,
          clientDataJSON: bufferToBase64Url(response.clientDataJSON),
          ...(authDataBuf ? { authenticatorData: bufferToBase64Url(authDataBuf) } : {}),
        }
      );
      if (!verifyRes.ok && !verifyRes.offlineOrUnavailable) {
        throw new Error(verifyRes.error || 'Biometric registration could not be verified.');
      }
    }

    localStorage.setItem(`splitledger_passkey_${uid}`, credId);
    return credId;
  } catch (err) {
    throw new Error(formatBiometricError(err, 'register'));
  }
}

export async function verifyPasskey(credentialId: string): Promise<boolean> {
  if (!window.PublicKeyCredential) {
    throw new Error('Face ID, Fingerprint, and Windows Hello are not supported in this browser.');
  }

  const optsRes = await postBiometricApi<{
    challenge: string;
    rpId: string;
    timeout: number;
  }>('/api/biometric/authenticate/options', { credentialId });

  const useServerApi = optsRes.ok;
  const challengeBuf = optsRes.ok
    ? base64UrlToBuffer(optsRes.data.challenge)
    : randomChallenge();
  const rpId = optsRes.ok ? optsRes.data.rpId : window.location.hostname;
  const timeout = optsRes.ok ? optsRes.data.timeout : 60000;

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: challengeBuf,
        rpId,
        allowCredentials: [
          {
            type: 'public-key',
            id: base64UrlToBuffer(credentialId),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return false;
    }

    if (useServerApi) {
      const response = assertion.response as AuthenticatorAssertionResponse;
      const verifyRes = await postBiometricApi<{ verified: boolean }>(
        '/api/biometric/authenticate/verify',
        {
          credentialId: bufferToBase64Url(assertion.rawId),
          clientDataJSON: bufferToBase64Url(response.clientDataJSON),
          authenticatorData: bufferToBase64Url(response.authenticatorData),
          signature: bufferToBase64Url(response.signature),
        }
      );
      if (!verifyRes.ok && !verifyRes.offlineOrUnavailable) {
        throw new Error(verifyRes.error || 'Biometric verification failed.');
      }
      if (verifyRes.ok) {
        return Boolean(verifyRes.data.verified);
      }
    }

    return true;
  } catch (err) {
    throw new Error(formatBiometricError(err, 'verify'));
  }
}
