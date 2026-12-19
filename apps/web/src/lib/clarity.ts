type ClarityWindow = {
  difaiClarityRoute?: (path: string) => void;
  difaiClarityOff?: boolean;
  clarity?: (...args: unknown[]) => void;
};

const w = () => window as unknown as ClarityWindow;

/** Tells the Clarity snippet (seo/clarity.mjs) about an in-page route change,
 *  so it stops for good before a private screen (app, admin, token links)
 *  shows anything. Does nothing where the snippet did not run: the Android
 *  app, local dev, tests. */
export function clarityRoute(path: string): void {
  const route = w().difaiClarityRoute;
  if (typeof route === 'function') route(path);
}

/** Sign-up finished (Google or email). Sent as the Clarity event "signed_up"
 *  for the funnels, before the session starts: the move into the app then
 *  stops Clarity, and its stop sends this with its last upload. Only the
 *  event name, nothing about the person. No-op where Clarity is off. */
export function claritySignedUp(): void {
  const cw = w();
  if (!cw.difaiClarityOff && typeof cw.clarity === 'function') cw.clarity('event', 'signed_up');
}
