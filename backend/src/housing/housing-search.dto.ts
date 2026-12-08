import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { SUPPORTED_CITY_SLUGS } from '../catalog/market-catalog.js';

export class HousingSearchDto {
  @ApiProperty({ enum: ['IT', 'FR', 'GB'], example: 'IT' })
  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @ApiProperty({ example: 'rome', description: 'Supported city slug.' })
  @IsIn([...SUPPORTED_CITY_SLUGS])
  city!: string;

  @ApiProperty({ enum: ['SHORT_STAY', 'STUDENT_HOUSING', 'LONG_TERM'] })
  @IsIn(['SHORT_STAY', 'STUDENT_HOUSING', 'LONG_TERM'])
  stayType!: 'SHORT_STAY' | 'STUDENT_HOUSING' | 'LONG_TERM';

  @ApiProperty({
    example: '2027-09-01',
    description: 'Check-in date in YYYY-MM-DD format.',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkIn!: string;

  @ApiProperty({
    example: '2027-09-14',
    description: 'Check-out date in YYYY-MM-DD format.',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkOut!: string;

  @ApiProperty({ minimum: 1, maximum: 12, default: 1 })
  @IsInt()
  @Min(1)
  @Max(12)
  guests = 1;

  @ApiProperty({ example: 'EUR', description: 'Display currency request.' })
  @Matches(/^[A-Z]{3}$/)
  currency = 'EUR';

  @ApiPropertyOptional({ description: 'Optional max budget in minor units.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxBudgetMinor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  billsIncludedOnly?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  cancellableOnly?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  universityLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  universityLon?: number;
}
