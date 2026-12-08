import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/access-token.guard.js';
import { CurrentPrincipal } from '../auth/current-principal.decorator.js';
import type { Principal } from '../auth/principal.js';
import {
  AddSupportMessageDto,
  CreateFavoriteDto,
  CreateHousingInquiryDto,
  CreatePartnerListingDto,
  CreatePriceAlertDto,
  CreateServiceOrderDto,
  CreateSupportTicketDto,
  SendRoommateIntroDto,
  UpsertPlanDto,
  UpsertRoommateProfileDto,
} from './relocation.dto.js';
import { RelocationService } from './relocation.service.js';

@ApiTags('relocation')
@Controller({ version: '1' })
export class RelocationController {
  constructor(private readonly relocation: RelocationService) {}

  @Get('plan')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @ApiOperation({ summary: 'Get authenticated user moving plan.' })
  getPlan(@CurrentPrincipal() principal: Principal) {
    return this.relocation.getPlan(principal);
  }

  @Put('plan')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @ApiOperation({ summary: 'Create or update moving plan & checklist.' })
  upsertPlan(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: UpsertPlanDto,
  ) {
    return this.relocation.upsertPlan(principal, dto);
  }

  @Get('favorites')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  listFavorites(@CurrentPrincipal() principal: Principal) {
    return this.relocation.listFavorites(principal);
  }

  @Post('favorites')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  saveFavorite(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreateFavoriteDto,
  ) {
    return this.relocation.saveFavorite(principal, dto);
  }

  @Delete('favorites/:offerId')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  removeFavorite(
    @CurrentPrincipal() principal: Principal,
    @Param('offerId') offerId: string,
  ) {
    return this.relocation.removeFavorite(principal, offerId);
  }

  @Get('alerts')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  listAlerts(@CurrentPrincipal() principal: Principal) {
    return this.relocation.listAlerts(principal);
  }

  @Post('alerts')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  createAlert(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreatePriceAlertDto,
  ) {
    return this.relocation.createAlert(principal, dto);
  }

  @Delete('alerts/:id')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  deleteAlert(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.relocation.deleteAlert(principal, id);
  }

  @Get('housing/inquiries')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  listInquiries(@CurrentPrincipal() principal: Principal) {
    return this.relocation.listInquiries(principal);
  }

  @Post('housing/inquiries')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  createInquiry(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreateHousingInquiryDto,
  ) {
    return this.relocation.createInquiry(principal, dto);
  }

  @Post('partners/listings')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @ApiOperation({ summary: 'Publish a direct partner accommodation listing.' })
  createPartnerListing(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreatePartnerListingDto,
  ) {
    return this.relocation.createPartnerListing(principal, dto);
  }

  @Get('roommates')
  @ApiOperation({ summary: 'Browse opt-in roommate compatibility profiles.' })
  searchRoommates(
    @Query('market') market?: string,
    @Query('city') city?: string,
  ) {
    return this.relocation.searchRoommates(market, city);
  }

  @Put('roommates/profile')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  upsertRoommateProfile(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: UpsertRoommateProfileDto,
  ) {
    return this.relocation.upsertRoommateProfile(principal, dto);
  }

  @Post('roommates/intro')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  sendRoommateIntro(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: SendRoommateIntroDto,
  ) {
    return this.relocation.sendRoommateIntro(principal, dto);
  }

  @Get('services')
  @ApiOperation({ summary: 'List arrival services available by market.' })
  listServiceCatalog(@Query('market') market?: string) {
    return this.relocation.listServiceCatalog(market);
  }

  @Get('services/orders')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  listServiceOrders(@CurrentPrincipal() principal: Principal) {
    return this.relocation.listServiceOrders(principal);
  }

  @Post('services/orders')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  createServiceOrder(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreateServiceOrderDto,
  ) {
    return this.relocation.createServiceOrder(principal, dto);
  }

  @Post('services/orders/:bookingReference/sync-payment')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  syncServiceOrderPayment(
    @CurrentPrincipal() principal: Principal,
    @Param('bookingReference') bookingReference: string,
  ) {
    return this.relocation.syncServiceOrderPayment(principal, bookingReference);
  }

  @Get('support/tickets')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  listTickets(@CurrentPrincipal() principal: Principal) {
    return this.relocation.listSupportTickets(principal);
  }

  @Post('support/tickets')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  createTicket(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreateSupportTicketDto,
  ) {
    return this.relocation.createSupportTicket(principal, dto);
  }

  @Post('support/tickets/:id/messages')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  replyTicket(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddSupportMessageDto,
  ) {
    return this.relocation.replySupportTicket(principal, id, dto.body);
  }
}
