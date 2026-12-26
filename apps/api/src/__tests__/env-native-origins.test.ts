import { describe, expect, it } from 'vitest';
import { withNativeAppOrigins } from '../env';

describe('env: the Android and iPhone app origins are always allowed', () => {
  it('adds https://localhost and capacitor://localhost once', () => {
    expect(withNativeAppOrigins(['https://difai.in'])).toEqual(['https://difai.in', 'https://localhost', 'capacitor://localhost']);
    expect(withNativeAppOrigins(['https://difai.in', 'https://localhost'])).toEqual(['https://difai.in', 'https://localhost', 'capacitor://localhost']);
  });
  it("leaves '*' alone", () => expect(withNativeAppOrigins(['*'])).toEqual(['*']));
});
