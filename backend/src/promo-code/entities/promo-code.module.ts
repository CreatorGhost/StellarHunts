// src/promo-code/promo-code.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PromoCode } from './promo-code.entities';
import { PromoCodeRedemption } from './promo-code-redemption.entity';
import { User } from '../../auth/entities/user.entity';
import { PromoCodeService } from '../promo-code.service';
import { PromoCodeController } from '../promo-code.controller';

@Module({
  imports: [TypeOrmModule.forFeature([PromoCode, PromoCodeRedemption, User])],
  controllers: [PromoCodeController],
  providers: [PromoCodeService],
})
export class PromoCodeModule {}
