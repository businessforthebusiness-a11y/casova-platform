import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class FlightSearchDto {
  @ApiProperty({ example: 'IT', description: 'ISO country code or WW for worldwide.' })
  @Matches(/^[A-Z]{2}$/)
  market = 'WW';

  @ApiProperty({
    example: 'FCO',
    description: 'Three-letter IATA departure airport code.',
  })
  @Matches(/^[A-Z]{3}$/)
  origin!: string;

  @ApiProperty({
    example: 'CDG',
    description: 'Three-letter IATA arrival airport code.',
  })
  @Matches(/^[A-Z]{3}$/)
  destination!: string;

  @ApiProperty({
    example: '2027-09-01',
    description: 'Local travel date in YYYY-MM-DD format.',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  departureDate!: string;

  @ApiProperty({ enum: ['ONE_WAY', 'ROUND_TRIP'] })
  @IsIn(['ONE_WAY', 'ROUND_TRIP'])
  tripType!: 'ONE_WAY' | 'ROUND_TRIP';

  @ApiPropertyOptional({ example: '2027-09-15' })
  @ValidateIf((dto: FlightSearchDto) => dto.tripType === 'ROUND_TRIP')
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsOptional()
  returnDate?: string;

  @ApiProperty({ minimum: 1, maximum: 9, default: 1 })
  @IsInt()
  @Min(1)
  @Max(9)
  travellers = 1;

  @ApiProperty({
    example: 'EUR',
    description: 'Display currency (EUR or GBP).',
  })
  @Matches(/^[A-Z]{3}$/)
  currency = 'EUR';

  @ApiPropertyOptional({
    enum: ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'],
  })
  @IsOptional()
  @IsIn(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'])
  cabinClass?: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST';

  @ApiPropertyOptional({ minimum: 0, maximum: 3 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  flexibleDays?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 2 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2)
  maxStops?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  baggageRequired?: boolean;
}
