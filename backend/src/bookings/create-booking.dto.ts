import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class TravellerInputDto {
  @ApiProperty({ example: 'Marco' })
  @IsString()
  @MaxLength(80)
  givenName!: string;

  @ApiProperty({ example: 'Rossi' })
  @IsString()
  @MaxLength(80)
  familyName!: string;

  @ApiProperty({ example: '2003-05-14' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth!: string;

  @ApiPropertyOptional({ example: 'marco@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+393401234567' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phoneNumber?: string;
}

export class CreateBookingDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Server-issued quote identifier.',
  })
  @IsUUID('4')
  quoteId!: string;

  @ApiProperty({
    description:
      'Must be true after the user has reviewed the final quote and terms.',
  })
  @IsBoolean()
  termsAccepted!: boolean;

  @ApiPropertyOptional({ type: [TravellerInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TravellerInputDto)
  travellers?: TravellerInputDto[];
}
