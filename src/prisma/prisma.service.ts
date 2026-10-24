import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Database client.
 *
 * Prisma 7 requires a driver adapter, so the connection string is handed to
 * `@prisma/adapter-pg` here rather than read by the schema.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL as string,
        // An explicit, small pool. Several processes share this database — the
        // API, the test workers, the import — and the driver's default would
        // let each one open a dozen connections against a server that allows
        // a hundred in total.
        max: 5,
        connectionTimeoutMillis: 15_000,
        idleTimeoutMillis: 30_000,
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connected to PostgreSQL');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}