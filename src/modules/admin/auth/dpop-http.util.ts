import { HttpStatus } from '@nestjs/common';

import { AuthHttpException } from '../../../common/errors/auth-http.exception.js';
import { DpopProofError } from '../../security/dpop/dpop.types.js';
import type { DpopService } from '../../security/dpop/dpop.service.js';

/** RFC 9449 5/7.1: token endpoints answer DPoP problems with 400 + `{ error }`. */
export function tokenEndpointDpopError(err: unknown, dpop: DpopService): unknown {
  if (!(err instanceof DpopProofError)) return err;
  const headers: Record<string, string> = {};
  const nonce = dpop.nextNonce();
  if (nonce) headers['DPoP-Nonce'] = nonce;
  return new AuthHttpException(HttpStatus.BAD_REQUEST, err.code, err.message, headers);
}

/** RFC 9449 7.1: protected resources answer with 401 + `WWW-Authenticate: DPoP ...`. */
export function resourceAuthError(
  dpop: DpopService,
  error: 'invalid_token' | 'invalid_dpop_proof' | 'use_dpop_nonce',
  description: string,
): AuthHttpException {
  const safe = description.replace(/["\\]/g, '');
  const headers: Record<string, string> = {
    'WWW-Authenticate': `DPoP algs="${dpop.supportedAlgs.join(' ')}", error="${error}", error_description="${safe}"`,
  };
  const nonce = dpop.nextNonce();
  if (nonce) headers['DPoP-Nonce'] = nonce;
  return new AuthHttpException(HttpStatus.UNAUTHORIZED, error, description, headers);
}

export function resourceDpopError(err: unknown, dpop: DpopService): unknown {
  return err instanceof DpopProofError ? resourceAuthError(dpop, err.code, err.message) : err;
}
