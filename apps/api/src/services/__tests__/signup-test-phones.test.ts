import { describe, expect, it, vi } from 'vitest';

// Owner 2026-12-25: a test WhatsApp number may sign up again and again.
vi.hoisted(() => { process.env['SIGNUP_TEST_PHONES'] = ' 98765 43210, +91 91234-56789, 12, '; });

import { env } from '../../env';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('SIGNUP_TEST_PHONES', () => {
  it('parses 10-digit and +91 forms into +91 numbers, drops junk', () => {
    expect(env.signupTestPhones).toEqual(['+919876543210', '+919123456789']);
  });
  it('only the one-number-per-account check skips them', () => {
    const src = readFileSync(join(__dirname, '../auth.service.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toMatch(/async function assertPhoneUnused\(phone: string\): Promise<void> \{\n  if \(env\.signupTestPhones\.includes\(phone\)\) return;/);
    expect(src.match(/signupTestPhones/g)).toHaveLength(1);
  });
});
