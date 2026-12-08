import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FlightsModule } from '../flights/flights.module.js';
import { HousingModule } from '../housing/housing.module.js';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';

@Module({
  imports: [AuthModule, FlightsModule, HousingModule],
  controllers: [QuotesController],
  providers: [QuotesService],
  exports: [QuotesService],
})
export class QuotesModule {}
