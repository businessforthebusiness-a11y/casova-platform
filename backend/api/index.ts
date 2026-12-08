import type { IncomingMessage, ServerResponse } from 'node:http';
import { createCasovaApp } from '../dist/bootstrap.js';

let cachedHandler:
  | ((req: IncomingMessage, res: ServerResponse) => void)
  | undefined;

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!cachedHandler) {
    const app = await createCasovaApp();
    await app.init();
    cachedHandler = app.getHttpAdapter().getInstance() as (
      req: IncomingMessage,
      res: ServerResponse,
    ) => void;
  }
  cachedHandler(req, res);
}
