import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HousingSearchDto } from './housing-search.dto.js';
import { HousingService } from './housing.service.js';

@ApiTags('housing')
@Controller({ path: 'housing', version: '1' })
export class HousingController {
  constructor(private readonly housing: HousingService) {}

  @Post('search')
  @ApiOperation({
    summary:
      'Search live accommodation inventory when a supplier is configured.',
  })
  search(@Body() query: HousingSearchDto) {
    return this.housing.search(query);
  }
}
