import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service.js';
import type { MarketCode } from './market-catalog.js';

@ApiTags('catalog')
@Controller({ path: 'catalog', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('markets')
  @ApiOperation({ summary: 'List supported IT, FR, and GB markets and cities.' })
  markets() {
    return { markets: this.catalog.listMarkets() };
  }

  @Get('fx')
  @ApiOperation({ summary: 'Live ECB EUR/GBP/USD exchange rates via Frankfurter.' })
  async fx() {
    const rates = await this.catalog.getFxRates();
    return { available: rates !== null, snapshot: rates };
  }

  @Get('universities')
  @ApiOperation({ summary: 'Search live universities in Italy, France, and the UK.' })
  @ApiQuery({ name: 'market', required: false, enum: ['IT', 'FR', 'GB'] })
  @ApiQuery({ name: 'city', required: false })
  @ApiQuery({ name: 'q', required: false })
  async universities(
    @Query('market') market?: string,
    @Query('city') city?: string,
    @Query('q') query?: string,
  ) {
    if (market && !['IT', 'FR', 'GB'].includes(market)) {
      throw new BadRequestException({ code: 'INVALID_MARKET' });
    }
    const items = await this.catalog.searchUniversities({
      market: market as MarketCode | undefined,
      city,
      query,
    });
    return { count: items.length, universities: items };
  }

  @Get('weather/:city')
  @ApiOperation({ summary: 'Live current weather for a supported relocation city.' })
  async weather(@Param('city') city: string) {
    const data = await this.catalog.getCityWeather(city);
    if (!data) {
      throw new BadRequestException({ code: 'UNSUPPORTED_CITY' });
    }
    return data;
  }
}
