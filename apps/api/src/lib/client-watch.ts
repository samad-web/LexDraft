import type { Response } from 'express';

/**
 * Did the browser (or the gateway in front of us) give up on this request
 * before the response was fully sent? Code review item 24: a draft must not be
 * charged when the advocate never received it.
 *
 * Watches the RESPONSE, not the request: since Node 16 `req.on('close')` fires
 * as soon as the request body has been read (express.json reads it before the
 * handler), and a listener added after that never fires again, so it can't
 * tell a disconnect apart from a normal request. `res` emits 'close' when the
 * connection ends; `writableFinished` says whether our whole response had been
 * handed to the OS by then.
 *
 * Create it at the top of the handler, before any await.
 */
export interface ClientWatch {
  /** True once the connection closed before the response was fully sent. */
  gone(): boolean;
  /** Runs `fn` if the client goes (now, when it is already gone). Never runs
   *  once the response has been sent in full. `fn` must not throw. */
  onGone(fn: () => void): void;
}

export function watchClient(res: Response): ClientWatch {
  let left = false;
  const waiting: Array<() => void> = [];
  res.once('close', () => {
    if (res.writableFinished) return;
    left = true;
    for (const fn of waiting.splice(0)) fn();
  });
  const gone = () => left || (res.destroyed && !res.writableFinished);
  return {
    gone,
    onGone(fn) {
      if (gone()) { fn(); return; }
      if (!res.writableFinished) waiting.push(fn);
    },
  };
}
