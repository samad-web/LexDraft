import type { NextFunction, Request, Response } from 'express';

/**
 * Changing requests must be application/json. A page on another site can send
 * a form or text/plain without asking first; JSON makes the browser ask (CORS).
 */
export function jsonOnly(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS'
    || /^application\/json\s*(;|$)/i.test(req.get('content-type') ?? '')) {
    next();
    return;
  }
  res.status(415).json({ error: 'Send this as application/json.', code: 'json_only' });
}
