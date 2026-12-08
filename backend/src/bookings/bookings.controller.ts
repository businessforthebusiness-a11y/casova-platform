import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/access-token.guard.js';
import { CurrentPrincipal } from '../auth/current-principal.decorator.js';
import type { Principal } from '../auth/principal.js';
import { BookingsService } from './bookings.service.js';
import { CreateBookingDto } from './create-booking.dto.js';

@ApiTags('bookings')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@Controller({ path: 'bookings', version: '1' })
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a direct booking from a server-owned quote.',
  })
  create(
    @CurrentPrincipal() principal: Principal,
    @Body() command: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.bookings.create(principal, command, idempotencyKey);
  }

  @Get()
  @ApiOperation({ summary: 'List bookings owned by the authenticated user.' })
  list(@CurrentPrincipal() principal: Principal) {
    return this.bookings.listForUser(principal);
  }

  @Get(':publicReference')
  @ApiOperation({
    summary: 'Read a booking status owned by the authenticated user.',
  })
  getByReference(
    @CurrentPrincipal() principal: Principal,
    @Param('publicReference') publicReference: string,
  ) {
    return this.bookings.getByReference(principal, publicReference);
  }

  @Get(':publicReference/ticket')
  @ApiOperation({
    summary: 'Retrieve electronic ticket / voucher pass for an owned booking.',
  })
  getTicket(
    @CurrentPrincipal() principal: Principal,
    @Param('publicReference') publicReference: string,
  ) {
    return this.bookings.getTicket(principal, publicReference);
  }

  @Post(':publicReference/sync-payment')
  @ApiOperation({
    summary:
      'Synchronize Stripe Visa Checkout authorization and advance supplier ticketing.',
  })
  syncPayment(
    @CurrentPrincipal() principal: Principal,
    @Param('publicReference') publicReference: string,
  ) {
    return this.bookings.syncPayment(principal, publicReference);
  }

  @Post(':publicReference/cancel')
  @ApiOperation({ summary: 'Request booking cancellation and refund/void.' })
  cancel(
    @CurrentPrincipal() principal: Principal,
    @Param('publicReference') publicReference: string,
  ) {
    return this.bookings.cancel(principal, publicReference);
  }
}
