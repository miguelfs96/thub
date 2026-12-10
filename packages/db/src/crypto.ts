import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function resolveKey(rawKey?: string): Buffer {
  const keyHex = (rawKey ?? process.env.APP_ENCRYPTION_KEY ?? '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error(
      'APP_ENCRYPTION_KEY inválida: defina uma chave hexadecimal de 64 caracteres (32 bytes).'
    );
  }
  return Buffer.from(keyHex, 'hex');
}

/**
 * Criptografa segredos (ex.: chaves de API de providers) usando AES-256-GCM.
 * Formato retornado: `ivHex:authTagHex:cipherTextHex`
 */
export function encryptSecret(plainText: string, rawKey?: string): string {
  if (!plainText) {
    throw new Error('O texto para criptografia não pode ser vazio.');
  }
  const key = resolveKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Descriptografa segredos armazenados no formato `ivHex:authTagHex:cipherTextHex`.
 */
export function decryptSecret(payload: string, rawKey?: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Payload criptografado inválido.');
  }

  const [ivHex, authTagHex, encryptedHex] = parts;
  const key = resolveKey(rawKey);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(encryptedHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Mascara chaves de API para exibição segura no frontend.
 */
export function maskSecret(plainText: string): string {
  if (!plainText) return '';
  if (plainText.length <= 8) return '••••••••';
  return `${plainText.slice(0, 4)}••••••••${plainText.slice(-4)}`;
}
