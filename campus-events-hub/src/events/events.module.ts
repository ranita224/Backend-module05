import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CampusEvent } from './event.entity.js';
import { EventPolicy } from './event.policy.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CampusEvent])],
  controllers: [EventsController],
  providers: [EventsService, EventPolicy],
  exports: [EventsService],
})
export class EventsModule {}
