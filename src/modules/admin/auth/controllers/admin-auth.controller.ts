import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';

import { clientContext } from '../../../../common/utils/request-context.util.js';
import { AppConfigService } from '../../../../config/app-config.service.js';
import { DpopService } from '../../../security/dpop/dpop.service.js';
import type { VerifiedDpopProof } from '../../../security/dpop/dpop.types.js';
import type { AuthenticatedAdmin } from '../admin-auth.types.js';
import { AdminAuth } from '../decorators/admin-auth.decorator.js';
import { CurrentAdmin } from '../decorators/current-admin.decorator.js';
import { tokenEndpointDpopError } from '../dpop-http.util.js';
import { ChangePasswordDto } from '../dto/change-password.dto.js';
import { LoginDto } from '../dto/login.dto.js';
import { AdminAuthService, type IssuedTokens } from '../services/admin-auth.service.js';
import type { SessionView, TokenResponseView } from '../views/auth.view.js';

export const ADMIN_AUTH_PATH = 'admin/auth';

@Controller(ADMIN_AUTH_PATH)
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly dpop: DpopService,
    private readonly config: AppConfigService,
  ) {}

  /** Optional helper so clients can pre-fetch a nonce instead of handling a `use_dpop_nonce` retry. */
  @Get('dpop-nonce')
  @HttpCode(HttpStatus.NO_CONTENT)
  nonce(@Res({ passthrough: true }) res: Response): void {
    const nonce = this.dpop.nextNonce();
    if (nonce) res.setHeader('DPoP-Nonce', nonce);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<TokenResponseView> {
    const proof = await this.verifyTokenEndpointProof(req);
    const issued = await this.auth.login(dto.email, dto.password, proof.jkt, clientContext(req));
    return this.respondWithTokens(res, issued);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<TokenResponseView> {
    const proof = await this.verifyTokenEndpointProof(req);
    const raw = (req.cookies as Record<string, string | undefined>)[this.cookieName];
    try {
      return this.respondWithTokens(res, await this.auth.refresh(raw, proof.jkt, clientContext(req)));
    } catch (err) {
      res.clearCookie(this.cookieName, this.cookieOptions());
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AdminAuth()
  async logout(@CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(admin, clientContext(req));
    res.clearCookie(this.cookieName, this.cookieOptions());
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @AdminAuth()
  async logoutAll(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ revokedSessions: number }> {
    const revokedSessions = await this.auth.logoutAll(admin, clientContext(req));
    res.clearCookie(this.cookieName, this.cookieOptions());
    return { revokedSessions };
  }

  @Get('me')
  @AdminAuth()
  me(@CurrentAdmin() admin: AuthenticatedAdmin): Omit<AuthenticatedAdmin, 'dpopJkt'> {
    const { dpopJkt: _jkt, ...profile } = admin;
    return profile;
  }

  @Get('sessions')
  @AdminAuth()
  sessions(@CurrentAdmin() admin: AuthenticatedAdmin): Promise<SessionView[]> {
    return this.auth.listSessions(admin);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AdminAuth()
  async revokeSession(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.revokeSession(admin, id, clientContext(req));
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @AdminAuth()
  async changePassword(@CurrentAdmin() admin: AuthenticatedAdmin, @Body() dto: ChangePasswordDto, @Req() req: Request): Promise<void> {
    await this.auth.changePassword(admin, dto.currentPassword, dto.newPassword, clientContext(req));
  }

  // ---------------------------------------------------------------------------

  private get cookieName(): string {
    return this.config.get('ADMIN_REFRESH_COOKIE_NAME');
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: 'strict',
      path: `/api/v1/${ADMIN_AUTH_PATH}`,
    };
  }

  private async verifyTokenEndpointProof(req: Request): Promise<VerifiedDpopProof> {
    try {
      return await this.dpop.verify({ header: req.headers['dpop'], method: req.method, url: req.originalUrl });
    } catch (err) {
      throw tokenEndpointDpopError(err, this.dpop);
    }
  }

  private respondWithTokens(res: Response, issued: IssuedTokens): TokenResponseView {
    res.cookie(this.cookieName, issued.refreshToken, {
      ...this.cookieOptions(),
      expires: issued.refreshExpiresAt,
    });
    res.setHeader('Cache-Control', 'no-store');
    const nonce = this.dpop.nextNonce();
    if (nonce) res.setHeader('DPoP-Nonce', nonce);
    return issued.body;
  }
}
