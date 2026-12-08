import { BadRequestException, Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service.js';
import type { MarketCode } from './market-catalog.js';

@ApiTags('catalog')
@Controller({ path: 'catalog', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('markets')
  @Header('Cache-Control', 'public, max-age=86400')
  @ApiOperation({ summary: 'List supported IT, FR, and GB markets and cities.' })
  markets() {
    return { markets: this.catalog.listMarkets() };
  }

  @Get('fx')
  @Header('Cache-Control', 'public, max-age=3600')
  @ApiOperation({ summary: 'Live ECB EUR/GBP/USD exchange rates via Frankfurter.' })
  async fx() {
    const rates = await this.catalog.getFxRates();
    return { available: rates !== null, snapshot: rates };
  }

  @Get('places')
  @Header('Cache-Control', 'public, max-age=43200')
  @ApiOperation({
    summary:
      'Search global cities, relocation hubs, and airports worldwide via catalog + OpenStreetMap.',
  })
  @ApiQuery({ name: 'q', required: false })
  async places(@Query('q') query?: string) {
    const places = await this.catalog.searchPlaces(query ?? '');
    return { count: places.length, places };
  }

  @Get('universities')
  @Header('Cache-Control', 'public, max-age=43200')
  @ApiOperation({ summary: 'Search live universities worldwide.' })
  @ApiQuery({ name: 'market', required: false })
  @ApiQuery({ name: 'city', required: false })
  @ApiQuery({ name: 'q', required: false })
  async universities(
    @Query('market') market?: string,
    @Query('city') city?: string,
    @Query('q') query?: string,
  ) {
    if (market && !/^[A-Z]{2}$/.test(market)) {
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
  @Header('Cache-Control', 'public, max-age=1800')
  @ApiOperation({ summary: 'Live current weather for a supported relocation city.' })
  async weather(@Param('city') city: string) {
    const data = await this.catalog.getCityWeather(city);
    if (!data) {
      throw new BadRequestException({ code: 'UNSUPPORTED_CITY' });
    }
    return data;
  }
}
