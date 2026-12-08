import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { VersioningType, ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import {
  json,
  raw,
  urlencoded,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import compression from 'compression';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import type { BackendEnvironment } from './config/environment.js';

export async function createCasovaApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const config = app.get(ConfigService<BackendEnvironment, true>);
  const bodyLimit = config.get('REQUEST_BODY_LIMIT_BYTES', { infer: true });

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(compression({ threshold: 1024 }));
  app.use(
    '/api/v1/webhooks',
    raw({ type: 'application/json', limit: bodyLimit }),
  );
  app.use(json({ limit: bodyLimit, strict: true }));
  app.use(urlencoded({ extended: false, limit: bodyLimit, parameterLimit: 100 }));

  app.use((request: Request, response: Response, next: NextFunction) => {
    const candidate = request.headers['x-correlation-id'];
    const suppliedId =
      typeof candidate === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(candidate)
        ? candidate
        : undefined;
    response.setHeader('x-correlation-id', suppliedId ?? randomUUID());
    next();
  });

  const rawOrigins = config.get('CORS_ALLOWED_ORIGINS', { infer: true });
  const allowedOrigins =
    rawOrigins.trim() === '*'
      ? true
      : rawOrigins
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
      'X-Correlation-Id',
    ],
    maxAge: 600,
  });

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    }),
  );
  app.enableShutdownHooks();

  const openApiConfig = new DocumentBuilder()
    .setTitle('Casova Global Travel & Relocation API')
    .setDescription(
      'Multi-source worldwide flights, hotels, student housing, quotes, bookings, roommates, and arrival services covering Egypt, GCC Gulf, Europe, and global destinations.',
    )
    .setVersion('1')
    .addBearerAuth()
    .build();
  if (!process.env.VERCEL) {
    const document = SwaggerModule.createDocument(app, openApiConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  return app;
}
