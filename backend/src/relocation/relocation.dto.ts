import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SUPPORTED_CITY_SLUGS } from '../catalog/market-catalog.js';

export class UpsertPlanDto {
  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @IsIn([...SUPPORTED_CITY_SLUGS])
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  universityId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  universityName?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  arrivalDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  monthlyBudgetMinor?: number;

  @IsOptional()
  @IsIn(['EUR', 'GBP'])
  currency?: 'EUR' | 'GBP';

  @IsOptional()
  @IsArray()
  checklistJson?: Array<{
    id: string;
    title: string;
    done: boolean;
    category?: string;
  }>;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateFavoriteDto {
  @IsIn(['FLIGHT', 'STAY'])
  kind!: 'FLIGHT' | 'STAY';

  @IsString()
  @MaxLength(255)
  offerId!: string;

  @IsString()
  @MaxLength(80)
  supplier!: string;

  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsIn(['EUR', 'GBP'])
  currency!: 'EUR' | 'GBP';

  @IsInt()
  @Min(0)
  totalMinor!: number;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;

  snapshotJson!: Record<string, unknown>;
}

export class CreatePriceAlertDto {
  @IsIn(['FLIGHT', 'STAY'])
  kind!: 'FLIGHT' | 'STAY';

  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  origin?: string;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  destination?: string;

  @IsOptional()
  @IsIn([...SUPPORTED_CITY_SLUGS])
  city?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  departureDate?: string;

  @IsInt()
  @Min(100)
  targetMaxMinor!: number;

  @IsIn(['EUR', 'GBP'])
  currency!: 'EUR' | 'GBP';
}

export class CreateHousingInquiryDto {
  @IsString()
  @MaxLength(255)
  offerId!: string;

  @IsString()
  @MaxLength(80)
  supplier!: string;

  @IsString()
  @MaxLength(200)
  propertyName!: string;

  @IsIn([...SUPPORTED_CITY_SLUGS])
  city!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkIn!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkOut!: string;

  @IsInt()
  @Min(1)
  @Max(12)
  guests = 1;

  @IsIn(['EUR', 'GBP'])
  currency!: 'EUR' | 'GBP';

  @IsInt()
  @Min(0)
  estimatedTotalMinor!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  moveInNotes?: string;
}

export class CreatePartnerListingDto {
  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @IsIn([...SUPPORTED_CITY_SLUGS])
  city!: string;

  @IsIn(['SHORT_STAY', 'STUDENT_HOUSING', 'LONG_TERM'])
  stayType!: 'SHORT_STAY' | 'STUDENT_HOUSING' | 'LONG_TERM';

  @IsString()
  @MaxLength(180)
  title!: string;

  @IsString()
  @MaxLength(60)
  propertyType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  area?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lon?: number;

  @IsIn(['EUR', 'GBP'])
  currency!: 'EUR' | 'GBP';

  @IsOptional()
  @IsInt()
  @Min(100)
  nightlyRateMinor?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  monthlyRentMinor?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  depositMinor?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  mandatoryFeesMinor?: number;

  @IsOptional()
  @IsBoolean()
  billsIncluded?: boolean;

  @IsOptional()
  @IsBoolean()
  cancellable?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  cancellationPolicy?: string;

  @IsOptional()
  @IsBoolean()
  instantBook?: boolean;

  @IsOptional()
  @IsArray()
  amenities?: string[];

  @IsOptional()
  @IsArray()
  photos?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class UpsertRoommateProfileDto {
  @IsString()
  @MaxLength(80)
  displayAlias!: string;

  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @IsIn([...SUPPORTED_CITY_SLUGS])
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  universityName?: string;

  @IsInt()
  @Min(10_000)
  monthlyBudgetMinor!: number;

  @IsIn(['EUR', 'GBP'])
  currency!: 'EUR' | 'GBP';

  @Matches(/^\d{4}-\d{2}$/)
  moveInMonth!: string;

  @IsIn(['EARLY_BIRD', 'BALANCED', 'NIGHT_OWL'])
  quietHours = 'BALANCED';

  @IsInt()
  @Min(1)
  @Max(5)
  cleanlinessLevel = 4;

  @IsBoolean()
  smokingAllowed = false;

  @IsBoolean()
  petsAllowed = false;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;
}

export class SendRoommateIntroDto {
  @ApiProperty()
  @IsString()
  receiverProfileId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  message!: string;
}

export class CreateServiceOrderDto {
  @IsIn([
    'AIRPORT_TRANSFER',
    'ESIM_EU_UK',
    'CODICE_FISCALE_HELP',
    'CAF_HOUSING_HELP',
    'CLEANING',
    'INSURANCE',
  ])
  serviceCode!: string;

  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @IsIn([...SUPPORTED_CITY_SLUGS])
  city!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateSupportTicketDto {
  @IsString()
  @MaxLength(200)
  subject!: string;

  @IsIn(['IT', 'FR', 'GB'])
  market!: 'IT' | 'FR' | 'GB';

  @IsOptional()
  @IsString()
  @MaxLength(32)
  bookingReference?: string;

  @IsString()
  @MaxLength(2000)
  message!: string;
}

export class AddSupportMessageDto {
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(2000)
  body!: string;
}
