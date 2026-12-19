/** Tells the Clarity snippet (seo/clarity.mjs) about an in-page route change,
 *  so it stops for good before a private screen (app, admin, token links)
 *  shows anything. Does nothing where the snippet did not run: the Android
 *  app, local dev, tests. */
export function clarityRoute(path: string): void {
  const route = (window as unknown as { difaiClarityRoute?: (p: string) => void }).difaiClarityRoute;
  if (typeof route === 'function') route(path);
}
