import { Global, Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { GeoLocateController } from './geo-locate.controller.js';
import { GeoLocateService } from './geo-locate.service.js';

@Global()
@Module({
  controllers: [CatalogController, GeoLocateController],
  providers: [CatalogService, GeoLocateService],
  exports: [CatalogService, GeoLocateService],
})
export class CatalogModule {}
