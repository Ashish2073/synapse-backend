import type { Request } from 'express';

export interface ClientContext {
  ipAddress: string | null;
  userAgent: string | null;
}

export function clientContext(req: Request): ClientContext {
  const ua = req.get('user-agent');
  // `req.ip` already honours Express' `trust proxy` setting.
  const ip = (req.ip ?? '').replace(/^::ffff:/, '');
  return {
    ipAddress: ip || null,
    userAgent: ua ? ua.slice(0, 512) : null,
  };
}
