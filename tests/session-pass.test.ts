import { describe, expect, it } from 'vitest';
import {
  createSessionPassValue,
  parseCookieHeader,
  verifySessionPassValue,
} from '../netlify/functions/api.mjs';

describe('Turnstile session pass cookie', () => {
  const secret = 'test-turnstile-secret-value';
  const ip = '203.0.113.42';
  const nowSec = 1_700_000_000;

  it('parses cookie headers safely including values containing =', () => {
    const parsed = parseCookieHeader('foo=bar; hw_vpass=123.abc.sig==; empty=');
    expect(parsed.foo).toBe('bar');
    expect(parsed.hw_vpass).toBe('123.abc.sig==');
    expect(parsed.empty).toBe('');
  });

  it('accepts a valid unexpired IP-bound pass', () => {
    const value = createSessionPassValue({ secret, clientIp: ip, nowSec });
    expect(verifySessionPassValue({ value, secret, clientIp: ip, nowSec: nowSec + 60 })).toBe(true);
    expect(verifySessionPassValue({ value, secret, clientIp: ip, nowSec: nowSec + 1199 })).toBe(true);
  });

  it('rejects expired passes', () => {
    const value = createSessionPassValue({ secret, clientIp: ip, nowSec });
    expect(verifySessionPassValue({ value, secret, clientIp: ip, nowSec: nowSec + 1200 })).toBe(false);
    expect(verifySessionPassValue({ value, secret, clientIp: ip, nowSec: nowSec + 5000 })).toBe(false);
  });

  it('rejects passes replayed from a different IP', () => {
    const value = createSessionPassValue({ secret, clientIp: ip, nowSec });
    expect(verifySessionPassValue({ value, secret, clientIp: '198.51.100.7', nowSec: nowSec + 10 })).toBe(false);
  });

  it('rejects tampered payloads, wrong secrets, and malformed tokens', () => {
    const value = createSessionPassValue({ secret, clientIp: ip, nowSec });
    const [, ipHash, sig] = value.split('.');
    const tampered = `${nowSec + 999999}.${ipHash}.${sig}`;
    expect(verifySessionPassValue({ value: tampered, secret, clientIp: ip, nowSec: nowSec + 10 })).toBe(false);
    expect(verifySessionPassValue({ value, secret: 'wrong-secret', clientIp: ip, nowSec: nowSec + 10 })).toBe(false);
    expect(verifySessionPassValue({ value: 'invalid', secret, clientIp: ip, nowSec: nowSec + 10 })).toBe(false);
    expect(verifySessionPassValue({ value: '', secret, clientIp: ip, nowSec: nowSec + 10 })).toBe(false);
  });
});
