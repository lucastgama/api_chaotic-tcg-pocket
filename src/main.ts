import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';

/**
 * The browser origins allowed to call the API, from `CORS_ORIGINS`
 * (comma-separated). Native iOS/Android requests are not subject to CORS.
 *
 * Unset: every origin in development (Expo web on a LAN address), none in
 * production — a production deployment has to name its web origins.
 */
function corsOrigins(): string[] | boolean {
  const listed = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (listed.length > 0) return listed;
  return process.env.NODE_ENV !== 'production';
}

/**
 * How many reverse proxies sit in front of the API, from `TRUST_PROXY`.
 *
 * Behind a proxy every request arrives from the proxy's address, so the rate
 * limit would count all users as one. Trusting the proxy makes `req.ip` the
 * client's address. Trusting it when there is no proxy would let a client
 * pick its own address with `X-Forwarded-For`, so it is off unless set.
 */
function trustProxy(): number | undefined {
  const raw = process.env.TRUST_PROXY?.trim();
  if (!raw) return undefined;
  const hops = Number(raw);
  return Number.isInteger(hops) && hops > 0 ? hops : undefined;
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Bodies are small JSON documents; anything larger is refused early.
    bodyParser: false,
  });
  app.useBodyParser('json', { limit: '100kb' });

  const hops = trustProxy();
  if (hops !== undefined) app.set('trust proxy', hops);

  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({
    origin: corsOrigins(),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    credentials: false,
  });

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
