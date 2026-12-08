import { ConfigService } from '@nestjs/config';
import { createCasovaApp } from './bootstrap.js';
import type { BackendEnvironment } from './config/environment.js';

const app = await createCasovaApp();
const config = app.get(ConfigService<BackendEnvironment, true>);
await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
