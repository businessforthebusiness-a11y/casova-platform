import { Controller, Get, Header, Headers, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { GeoLocateService } from './geo-locate.service.js';
import { fetchWikipediaGeoPhotos } from './wikimedia-photos.js';

@ApiTags('catalog')
@Controller('catalog')
export class GeoLocateController {
  constructor(private readonly geoLocate: GeoLocateService) {}

  @Get('locate')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Auto-detect user country, city, currency & nearest airport from GPS coordinates or edge Geo-IP.',
  })
  @ApiQuery({ name: 'lat', required: false, type: Number })
  @ApiQuery({ name: 'lon', required: false, type: Number })
  locate(
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Query('lat') rawLat?: string,
    @Query('lon') rawLon?: string,
  ) {
    const lat = rawLat !== undefined ? Number.parseFloat(rawLat) : undefined;
    const lon = rawLon !== undefined ? Number.parseFloat(rawLon) : undefined;
    return this.geoLocate.locateUser({ lat, lon, headers });
  }

  @Get('photos')
  @Header('Cache-Control', 'public, max-age=21600')
  @ApiOperation({
    summary: 'Fetch verified Wikimedia/Wikipedia area photos around coordinates.',
  })
  async photos(@Query('lat') rawLat: string, @Query('lon') rawLon: string) {
    const lat = Number.parseFloat(rawLat);
    const lon = Number.parseFloat(rawLon);
    const items = await fetchWikipediaGeoPhotos(lat, lon);
    return { photos: items };
  }
}
