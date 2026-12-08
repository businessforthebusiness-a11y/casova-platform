import { Module } from '@nestjs/common';
import { AmadeusAuthClient } from '../integrations/amadeus-auth.js';
import { AmadeusFlightSupplier } from '../integrations/flights/amadeus-flight.supplier.js';
import { DuffelFlightSupplier } from '../integrations/flights/duffel-flight.supplier.js';
import { FlightMetaDirectorySupplier } from '../integrations/flights/flight-meta-directory.supplier.js';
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
    AmadeusAuthClient,
    DuffelFlightSupplier,
    AmadeusFlightSupplier,
    KiwiFlightSupplier,
    TravelpayoutsFlightSupplier,
    SerpApiFlightsSupplier,
    FlightMetaDirectorySupplier,
    {
      provide: FLIGHT_SUPPLIERS,
      inject: [
        DuffelFlightSupplier,
        AmadeusFlightSupplier,
        KiwiFlightSupplier,
        TravelpayoutsFlightSupplier,
        SerpApiFlightsSupplier,
        FlightMetaDirectorySupplier,
      ],
      useFactory: (
        duffel: DuffelFlightSupplier,
        amadeus: AmadeusFlightSupplier,
        kiwi: KiwiFlightSupplier,
        travelpayouts: TravelpayoutsFlightSupplier,
        serpapi: SerpApiFlightsSupplier,
        metaDirectory: FlightMetaDirectorySupplier,
      ): readonly FlightSupplierPort[] => [
        duffel,
        amadeus,
        kiwi,
        travelpayouts,
        serpapi,
        metaDirectory,
      ],
    },
  ],
  exports: [FLIGHT_SUPPLIERS, DuffelFlightSupplier, AmadeusFlightSupplier, AmadeusAuthClient],
})
export class FlightsModule {}
