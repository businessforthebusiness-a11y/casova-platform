import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class HousingSearchDto {
  @ApiProperty({ example: 'FR', description: 'ISO country code or WW for global search.' })
  @Matches(/^[A-Z]{2}$/)
  market = 'WW';

  @ApiProperty({ example: 'rome', description: 'Any city name or slug worldwide.' })
  @IsString()
  @MinLength(2)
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
