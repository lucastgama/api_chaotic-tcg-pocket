import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { CardsModule } from './cards/cards.module';
import { BoostersModule } from './boosters/boosters.module';

@Module({
  imports: [PrismaModule, CardsModule, BoostersModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
