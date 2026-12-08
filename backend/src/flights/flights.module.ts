import { Module } from '@nestjs/common';
import { DuffelFlightSupplier } from '../integrations/flights/duffel-flight.supplier.js';
import { KiwiFlightSupplier } from '../integrations/flights/kiwi-flight.supplier.js';
import { SerpApiFlightsSupplier } from '../integrations/flights/serpapi-flight.supplier.js';
import { TravelpayoutsFlightSupplier } from '../integrations/flights/travelpayouts-flight.supplier.js';
import {
  FLIGHT_SUPPLIERS,
  type FlightSupplierPort,
} from '../integrations/flight-supplier.port.js';
import { FlightsController } from './flights.controller.js';
import { FlightsService } from './flights.service.js';

@Module({
  controllers: [FlightsController],
  providers: [
    FlightsService,
    DuffelFlightSupplier,
    KiwiFlightSupplier,
    TravelpayoutsFlightSupplier,
    SerpApiFlightsSupplier,
    {
      provide: FLIGHT_SUPPLIERS,
      inject: [
        DuffelFlightSupplier,
        KiwiFlightSupplier,
        TravelpayoutsFlightSupplier,
        SerpApiFlightsSupplier,
      ],
      useFactory: (
        duffel: DuffelFlightSupplier,
        kiwi: KiwiFlightSupplier,
        travelpayouts: TravelpayoutsFlightSupplier,
        serpapi: SerpApiFlightsSupplier,
      ): readonly FlightSupplierPort[] => [
        duffel,
        kiwi,
        travelpayouts,
        serpapi,
      ],
    },
  ],
  exports: [FLIGHT_SUPPLIERS, DuffelFlightSupplier],
})
export class FlightsModule {}
