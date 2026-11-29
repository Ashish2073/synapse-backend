import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * OAuth-style error (`{ error, error_description }`) that can also carry
 * response headers such as `WWW-Authenticate` or `DPoP-Nonce`.
 * Headers are written by {@link HttpExceptionFilter}.
 */
export class AuthHttpException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly error: string,
    readonly description: string,
    readonly headers: Record<string, string> = {},
  ) {
    super({ statusCode: status, error, error_description: description }, status);
  }
}
