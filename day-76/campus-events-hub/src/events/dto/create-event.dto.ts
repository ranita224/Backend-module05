import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  Matches,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CANONICAL_PHONE,
  UTC_TIMESTAMP,
} from '../../common/canonical-forms.js';
import { NormalisePhone, Trim } from '../../common/transforms.js';
import { EventCategory } from '../event.types.js';

export class CreateEventDto {
  @ApiProperty({ example: 'AI & Machine Learning Workshop' })
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @ApiProperty({
    example: 'A hands-on introduction to training your first model.',
  })
  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description: string;

  @ApiProperty({ enum: EventCategory })
  @IsEnum(EventCategory)
  category: EventCategory;

  @ApiProperty({ example: 'Main Hall, Building A' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  location: string;

  @ApiProperty({
    example: '2028-03-15T11:00:00Z',
    description:
      'ISO-8601 in UTC, ending in Z (14:00 in Addis Ababa is 11:00Z). Must be in the future.',
  })
  @IsISO8601({ strict: true })
  @Matches(UTC_TIMESTAMP, {
    message:
      'startsAt must be an ISO-8601 UTC timestamp ending in Z, e.g. 2028-03-15T11:00:00Z',
  })
  startsAt: string;

  @ApiProperty({ example: 50, minimum: 1, maximum: 10000 })
  @IsInt()
  @Min(1)
  @Max(10_000)
  capacity: number;

  /** Money is ALWAYS an integer number of santim (1 ETB = 100 santim): 145.75 ETB is 14575. Never a float. */
  @ApiPropertyOptional({
    example: 15000,
    description: 'Ticket price in santim. 0 = free (default).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  ticketPriceSantim?: number;

  /** null = "no contact phone". It is NOT the same fact as an empty string, which is rejected. */
  @ApiPropertyOptional({
    example: '+251911234567',
    nullable: true,
    description: 'Ethiopian mobile. 09... is accepted and stored as +251...',
  })
  @IsOptional()
  @NormalisePhone()
  @Matches(CANONICAL_PHONE, {
    message:
      'contactPhone must be an Ethiopian mobile number such as +251911234567 or 0911234567',
  })
  contactPhone?: string | null;
}
