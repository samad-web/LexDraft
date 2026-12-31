// Mounts a React tree that renders no host elements (hooks, routers,
// providers, components that return null) with react-dom/client in plain
// Node: the web tests have no DOM library, and effects, re-renders and
// unmounts need a real client renderer. Host elements are not supported.
import type { ReactNode } from 'react';
import { act } from 'react';

const g = globalThis as Record<string, unknown>;

function ensureGlobals(useAct = true): void {
  g.IS_REACT_ACT_ENVIRONMENT = useAct;
  if (typeof g.window === 'undefined') {
    g.window = { HTMLIFrameElement: class {}, event: undefined, addEventListener() {}, removeEventListener() {} };
  }
}

function fakeContainer() {
  const doc = { addEventListener() {}, removeEventListener() {}, activeElement: null, body: null };
  return { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: doc, addEventListener() {}, removeEventListener() {}, firstChild: null, childNodes: [] };
}

export async function mountHeadless(el: ReactNode): Promise<{ unmount: () => Promise<void> }> {
  ensureGlobals();
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(fakeContainer() as unknown as Element);
  await act(async () => { root.render(el); });
  return { unmount: () => act(async () => { root.unmount(); }) };
}

/** Let pending promises and React work settle. */
export async function settle(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

/**
 * Same, but without act(): React schedules work as it does in the app (sync
 * updates in a microtask, the rest on the scheduler), which matters when a
 * test is about the order of a re-render against promise callbacks.
 */
export async function mountLive(el: ReactNode): Promise<{ unmount: () => void }> {
  ensureGlobals(false);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(fakeContainer() as unknown as Element);
  root.render(el);
  await wait(0);
  return { unmount: () => root.unmount() };
}

export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
