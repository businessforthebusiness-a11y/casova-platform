import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FlightSearchDto } from './flight-search.dto.js';
import { FlightsService } from './flights.service.js';

@ApiTags('flights')
@Controller({ path: 'flights', version: '1' })
export class FlightsController {
  constructor(private readonly flights: FlightsService) {}

  @Post('search')
  @ApiOperation({
    summary: 'Search live flight inventory when a supplier is configured.',
  })
  search(@Body() query: FlightSearchDto) {
    return this.flights.search(query);
  }
}
