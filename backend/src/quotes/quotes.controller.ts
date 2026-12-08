import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/access-token.guard.js';
import { CurrentPrincipal } from '../auth/current-principal.decorator.js';
import type { Principal } from '../auth/principal.js';
import { CreateQuoteDto } from './create-quote.dto.js';
import { QuotesService } from './quotes.service.js';

@ApiTags('quotes')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@Controller({ path: 'quotes', version: '1' })
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Post()
  @ApiOperation({
    summary: 'Reprice a live supplier offer and issue a server-locked quote.',
  })
  create(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: CreateQuoteDto,
  ) {
    return this.quotes.create(principal, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve an owned server quote.' })
  getOne(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quotes.getById(principal, id);
  }
}
