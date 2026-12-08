import { Module } from '@nestjs/common';
import { AmadeusAuthClient } from '../integrations/amadeus-auth.js';
import { AmadeusLodgingSupplier } from '../integrations/lodging/amadeus-lodging.supplier.js';
import { CrousFranceLodgingSupplier } from '../integrations/lodging/crous-france-lodging.supplier.js';
import { DirectPartnerLodgingSupplier } from '../integrations/lodging/direct-partner-lodging.supplier.js';
import { DuffelStaysLodgingSupplier } from '../integrations/lodging/duffel-stays-lodging.supplier.js';
import { LiteApiLodgingSupplier } from '../integrations/lodging/liteapi-lodging.supplier.js';
import { OpenDataHubItalyLodgingSupplier } from '../integrations/lodging/opendatahub-italy-lodging.supplier.js';
import { OsmOverpassLodgingSupplier } from '../integrations/lodging/osm-overpass-lodging.supplier.js';
import {
  LODGING_SUPPLIERS,
  type LodgingSupplierPort,
} from '../integrations/lodging-supplier.port.js';
import { HousingController } from './housing.controller.js';
import { HousingService } from './housing.service.js';

@Module({
  controllers: [HousingController],
  providers: [
    HousingService,
    AmadeusAuthClient,
    CrousFranceLodgingSupplier,
    OpenDataHubItalyLodgingSupplier,
    OsmOverpassLodgingSupplier,
    LiteApiLodgingSupplier,
    AmadeusLodgingSupplier,
    DuffelStaysLodgingSupplier,
    DirectPartnerLodgingSupplier,
    {
      provide: LODGING_SUPPLIERS,
      inject: [
        CrousFranceLodgingSupplier,
        OpenDataHubItalyLodgingSupplier,
        OsmOverpassLodgingSupplier,
        LiteApiLodgingSupplier,
        AmadeusLodgingSupplier,
        DuffelStaysLodgingSupplier,
        DirectPartnerLodgingSupplier,
      ],
      useFactory: (
        crous: CrousFranceLodgingSupplier,
        odh: OpenDataHubItalyLodgingSupplier,
        osm: OsmOverpassLodgingSupplier,
        liteApi: LiteApiLodgingSupplier,
        amadeusHotels: AmadeusLodgingSupplier,
        duffelStays: DuffelStaysLodgingSupplier,
        partner: DirectPartnerLodgingSupplier,
      ): readonly LodgingSupplierPort[] => [
        liteApi,
        amadeusHotels,
        duffelStays,
        crous,
        partner,
        odh,
        osm,
      ],
    },
  ],
  exports: [
    LODGING_SUPPLIERS,
    LiteApiLodgingSupplier,
    AmadeusLodgingSupplier,
    DuffelStaysLodgingSupplier,
    DirectPartnerLodgingSupplier,
  ],
})
export class HousingModule {}
