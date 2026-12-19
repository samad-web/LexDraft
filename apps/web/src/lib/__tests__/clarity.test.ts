import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claritySignedUp, clarityRoute } from '../clarity';

// The page snippet (seo/clarity.mjs) sets these on window; see its own tests.
type W = { clarity?: (...a: unknown[]) => void; difaiClarityOff?: boolean; difaiClarityRoute?: (p: string) => void };
let win: W;

beforeEach(() => {
  win = {};
  vi.stubGlobal('window', win);
});
afterEach(() => vi.unstubAllGlobals());

describe('claritySignedUp', () => {
  it('sends only the event name while Clarity runs', () => {
    win.clarity = vi.fn();
    claritySignedUp();
    expect(win.clarity).toHaveBeenCalledTimes(1);
    expect(win.clarity).toHaveBeenCalledWith('event', 'signed_up');
  });

  it('does nothing once Clarity is off for the visit (private screen)', () => {
    win.clarity = vi.fn();
    win.difaiClarityOff = true;
    claritySignedUp();
    expect(win.clarity).not.toHaveBeenCalled();
  });

  it('does nothing where the snippet never ran (Android app, local dev)', () => {
    expect(() => claritySignedUp()).not.toThrow();
  });

  it('is sent before the move into the app stops Clarity', () => {
    const calls: unknown[][] = [];
    win.clarity = (...a: unknown[]) => calls.push(a);
    win.difaiClarityRoute = (p) => { if (p.startsWith('/onboarding')) { win.difaiClarityOff = true; win.clarity!('stop'); } };
    claritySignedUp();
    clarityRoute('/onboarding');
    claritySignedUp();
    expect(calls).toEqual([['event', 'signed_up'], ['stop']]);
  });
});
