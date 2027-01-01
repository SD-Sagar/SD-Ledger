export type AppLockMethod = 'pin' | 'password' | 'pattern';

export interface AppLockConfig {
  version: 1;
  method: AppLockMethod;
  salt: string;
  verifier: string;
}

const STORAGE_PREFIX = 'sd_ledger_app_lock_v1';
const ITERATIONS = 600_000;
const SALT_LENGTH = 16;
const VERIFIER_LENGTH = 32;

export function getAppLockStorageKeys(userId: string) {
  const userKey = encodeURIComponent(userId);
  const prefix = `${STORAGE_PREFIX}:${userKey}`;
  return { config: prefix, lockSignal: `${prefix}:lock` };
}

export function validateAppLockCredential(method: AppLockMethod, credential: string): string | null {
  if (method === 'pin' && !/^\d{4,12}$/.test(credential)) {
    return 'PINs must contain 4 to 12 digits.';
  }
  if (method === 'password' && (credential.length < 8 || credential.length > 128)) {
    return 'Passwords must be 8 to 128 characters long.';
  }
  if (method === 'pattern' && (!/^[1-9]{4,9}$/.test(credential) || new Set(credential).size < 4)) {
    return 'Patterns must connect at least 4 different points.';
  }
  return null;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function decodeBase64(value: string, expectedLength: number): Uint8Array {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('App-lock settings are invalid. Retry or log out.');
  }
  let bytes: Uint8Array;
  try {
    const binary = atob(value);
    bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    throw new Error('App-lock settings are invalid. Retry or log out.');
  }
  if (bytes.length !== expectedLength) {
    throw new Error('App-lock settings are invalid. Retry or log out.');
  }
  return bytes;
}

function parseAppLockConfig(raw: string): AppLockConfig {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('App-lock settings are invalid. Retry or log out.');
  }

  if (!value || typeof value !== 'object') {
    throw new Error('App-lock settings are invalid. Retry or log out.');
  }
  const config = value as Partial<AppLockConfig>;
  if (
    config.version !== 1 ||
    (config.method !== 'pin' && config.method !== 'password' && config.method !== 'pattern') ||
    typeof config.salt !== 'string' ||
    typeof config.verifier !== 'string' ||
    Object.keys(config).length !== 4
  ) {
    throw new Error('App-lock settings are invalid. Retry or log out.');
  }
  decodeBase64(config.salt, SALT_LENGTH);
  decodeBase64(config.verifier, VERIFIER_LENGTH);
  return config as AppLockConfig;
}

export function readAppLockConfig(userId: string): AppLockConfig | null {
  const { config } = getAppLockStorageKeys(userId);
  const raw = localStorage.getItem(config);
  return raw === null ? null : parseAppLockConfig(raw);
}

async function deriveVerifier(credential: string, salt: Uint8Array): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure credential storage is unavailable in this browser.');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(credential)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    VERIFIER_LENGTH * 8,
  );
  return new Uint8Array(bits);
}

export async function createAppLockConfig(
  method: AppLockMethod,
  credential: string,
): Promise<AppLockConfig> {
  const validationError = validateAppLockCredential(method, credential);
  if (validationError) throw new Error(validationError);
  if (!globalThis.crypto?.getRandomValues || !globalThis.crypto?.subtle) {
    throw new Error('Secure credential storage is unavailable in this browser.');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const verifier = await deriveVerifier(credential, salt);
  return {
    version: 1,
    method,
    salt: encodeBase64(salt),
    verifier: encodeBase64(verifier),
  };
}

export async function verifyAppLockCredential(
  config: AppLockConfig,
  credential: string,
): Promise<boolean> {
  const salt = decodeBase64(config.salt, SALT_LENGTH);
  const expected = decodeBase64(config.verifier, VERIFIER_LENGTH);
  const actual = await deriveVerifier(credential, salt);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected[index] ^ actual[index];
  }
  return difference === 0;
}

export function writeAppLockConfig(userId: string, config: AppLockConfig): void {
  const { config: configKey } = getAppLockStorageKeys(userId);
  localStorage.setItem(configKey, JSON.stringify(config));
}

export function removeAppLockConfig(userId: string): void {
  const { config } = getAppLockStorageKeys(userId);
  localStorage.removeItem(config);
}

export function signalAppLock(userId: string): void {
  const { lockSignal } = getAppLockStorageKeys(userId);
  localStorage.setItem(lockSignal, `${Date.now()}:${Math.random()}`);
}
