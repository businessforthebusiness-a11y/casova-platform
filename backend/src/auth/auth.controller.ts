import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { AccessTokenGuard } from './access-token.guard.js';
import { AuthService } from './auth.service.js';
import { CurrentPrincipal } from './current-principal.decorator.js';
import type { Principal } from './principal.js';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsIn(['en', 'fr', 'it'])
  locale?: 'en' | 'fr' | 'it';

  @IsOptional()
  @IsIn(['IT', 'FR', 'GB'])
  homeMarket?: 'IT' | 'FR' | 'GB';

  @IsOptional()
  @IsIn(['EUR', 'GBP'])
  preferredCurrency?: 'EUR' | 'GBP';

  @IsOptional()
  @IsString()
  @MaxLength(512)
  fcmToken?: string;
}

@ApiTags('auth')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get or sync the authenticated Casova profile.' })
  me(@CurrentPrincipal() principal: Principal) {
    return this.auth.getProfile(principal);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update profile preferences or FCM push token.' })
  update(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.auth.updateProfile(principal, dto);
  }

  @Get('me/dashboard')
  @ApiOperation({
    summary:
      'Restore complete user profile, saved relocation plan, and personal activity counts on sign-in.',
  })
  dashboard(@CurrentPrincipal() principal: Principal) {
    return this.auth.getDashboard(principal);
  }

  @Get('me/export')
  @ApiOperation({ summary: 'GDPR personal data export.' })
  exportData(@CurrentPrincipal() principal: Principal) {
    return this.auth.exportPersonalData(principal);
  }
}
