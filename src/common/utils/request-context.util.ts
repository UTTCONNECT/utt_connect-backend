import { Request } from 'express';

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export function getRequestContext(request: Request): RequestContext {
  return {
    ip: request.ip ?? null,
    userAgent: request.headers['user-agent'] ?? null,
  };
}
