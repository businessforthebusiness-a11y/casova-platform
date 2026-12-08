import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateQuoteDto {
  @ApiProperty({ enum: ['FLIGHT', 'LODGING', 'STUDENT_HOUSING'] })
  @IsIn(['FLIGHT', 'LODGING', 'STUDENT_HOUSING'])
  productType!: 'FLIGHT' | 'LODGING' | 'STUDENT_HOUSING';

  @ApiProperty({ example: 'duffel_flights' })
  @IsString()
  @MaxLength(80)
  supplier!: string;

  @ApiProperty({ example: 'off_00009htYpSCXrAxB912345' })
  @IsString()
  @MaxLength(255)
  supplierOfferId!: string;

  @ApiPropertyOptional({
    description: 'Optional extras selected explicitly by the user in minor units.',
    default: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  selectedExtrasMinor?: number;

  @ApiPropertyOptional({
    description: 'Previously displayed total in minor units to detect price drift.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedTotalMinor?: number;
}
