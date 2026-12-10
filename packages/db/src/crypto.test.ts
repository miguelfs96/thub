import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret, maskSecret } from './crypto.js';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('encryptSecret e decryptSecret preservam o segredo original', () => {
  const original = 'sk-proj-test-secret-1234567890';
  const encrypted = encryptSecret(original, TEST_KEY);

  assert.notEqual(encrypted, original);
  assert.equal(encrypted.split(':').length, 3);

  const decrypted = decryptSecret(encrypted, TEST_KEY);
  assert.equal(decrypted, original);
});

test('decryptSecret falha quando o payload é adulterado', () => {
  const encrypted = encryptSecret('sk-ant-secret-999', TEST_KEY);
  const [iv, tag, cipher] = encrypted.split(':');
  const tamperedCipher = (cipher.startsWith('0') ? '1' : '0') + cipher.slice(1);

  assert.throws(() => decryptSecret(`${iv}:${tag}:${tamperedCipher}`, TEST_KEY));
});

test('maskSecret oculta o meio da chave mantendo prefixo e sufixo', () => {
  assert.equal(maskSecret('sk-proj-abcdef123456'), 'sk-p••••••••3456');
  assert.equal(maskSecret('short'), '••••••••');
});
