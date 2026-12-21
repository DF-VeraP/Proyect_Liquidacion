import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { escapeHtml, generateFourDigitCode } from '../lib/mailer';
import { getJwtSecret, signToken } from '../middleware/auth';

test('generateFourDigitCode genera códigos numéricos válidos de 4 dígitos', () => {
  for (let i = 0; i < 50; i++) {
    const code = generateFourDigitCode();
    assert.match(code, /^\d{4}$/);
    const n = Number(code);
    assert.ok(n >= 1000 && n <= 9999);
  }
});

test('escapeHtml neutraliza payloads XSS/HTML en nombres de usuario', () => {
  const malicious = '<script>alert("xss")</script> & \'test\'';
  const escaped = escapeHtml(malicious);
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(
    escaped,
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#039;test&#039;'
  );
});

test('getJwtSecret exige JWT_SECRET en producción', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    assert.throws(() => getJwtSecret(), /JWT_SECRET es obligatorio/);
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.JWT_SECRET = prevSecret;
  }
});

test('signToken firma JWT con expiración de 12 horas', () => {
  process.env.JWT_SECRET = 'test-secret-123456';
  const token = signToken('user_123');
  const decoded = jwt.verify(token, 'test-secret-123456') as jwt.JwtPayload;
  assert.equal(decoded.sub, 'user_123');
  assert.ok(decoded.exp && decoded.iat);
  const ttlHours = (decoded.exp! - decoded.iat!) / 3600;
  assert.equal(ttlHours, 12);
});
