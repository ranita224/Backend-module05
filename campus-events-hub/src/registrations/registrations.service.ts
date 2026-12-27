import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../auth/auth-user.type.js';
import { Paginated, toPage } from '../common/pagination.js';
import { isUniqueViolation } from '../database/pg-errors.js';
import { CampusEvent } from '../events/event.entity.js';
import { EventStatus } from '../events/event.types.js';
import { EventsService } from '../events/events.service.js';
import { User } from '../users/user.entity.js';
import { Registration } from './registration.entity.js';

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    private readonly events: EventsService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * CONCURRENCY: everything below happens in ONE database transaction.
   *  1. INSERT the registration. The UNIQUE (event_id, user_id) constraint rejects a duplicate.
   *  2. Take a seat with an atomic UPDATE ... WHERE seats_taken < capacity (see EventsService.reserveSeat).
   *  If either step fails the transaction rolls back, so a seat is never taken without a registration
   *  (or the other way round). Postgres, not our code, guarantees nobody gets the last seat twice.
   */
  async register(eventId: string, user: AuthUser): Promise<Registration> {
    const event = await this.events.getVisibleOrThrow(eventId, user); // 404 for hidden events

    // Friendly early answers. The atomic UPDATE below re-checks them, so a race cannot sneak through.
    if (event.status !== EventStatus.PUBLISHED) {
      throw new ConflictException('This event is not open for registration');
    }
    if (event.startsAt.getTime() <= Date.now()) {
      throw new ConflictException('This event has already started');
    }

    const { registration, seats } = await this.dataSource.transaction(
      async (manager) => {
        const row = manager.create(Registration, {
          id: randomUUID(),
          eventId,
          userId: user.id,
        });
        try {
          await manager.insert(Registration, row);
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new ConflictException(
              'You are already registered for this event',
            );
          }
          throw error;
        }
        const taken = await this.events.reserveSeat(manager, eventId);
        if (!taken) {
          throw new ConflictException(
            'This event is full or no longer open for registration',
          );
        }
        return { registration: row, seats: taken };
      },
    );

    this.events.publishSeats(eventId, seats); // after COMMIT, so listeners never see rolled-back data
    this.logger.log(`User ${user.id} registered for event ${eventId}`);
    return registration;
  }

  async cancel(eventId: string, user: AuthUser): Promise<void> {
    await this.events.getVisibleOrThrow(eventId, user);

    const seats = await this.dataSource.transaction(async (manager) => {
      const deleted = await manager.delete(Registration, {
        eventId,
        userId: user.id,
      });
      if (!deleted.affected) {
        throw new NotFoundException('You are not registered for this event');
      }
      return this.events.releaseSeat(manager, eventId);
    });

    if (seats) this.events.publishSeats(eventId, seats);
    this.logger.log(
      `User ${user.id} cancelled registration for event ${eventId}`,
    );
  }

  /** Attendee list: only the event's organizer or an admin (personal data). */
  async listForEvent(
    eventId: string,
    user: AuthUser,
    page: number,
    limit: number,
  ): Promise<Paginated<unknown>> {
    await this.events.getManageableOrThrow(eventId, user);

    const qb = this.dataSource
      .createQueryBuilder()
      .from(Registration, 'r')
      .innerJoin(User, 'u', 'u.id = r.userId')
      .where('r.eventId = :eventId', { eventId });

    const total = await qb.getCount();
    const items = await qb
      .select('r.id', 'registrationId')
      .addSelect('u.id', 'userId')
      .addSelect('u.fullName', 'fullName')
      .addSelect('u.email', 'email')
      .addSelect('r.createdAt', 'registeredAt')
      .orderBy('r.createdAt', 'ASC')
      .addOrderBy('r.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany();
    return toPage(items, total, page, limit);
  }

  async listMine(
    user: AuthUser,
    page: number,
    limit: number,
  ): Promise<Paginated<unknown>> {
    const qb = this.dataSource
      .createQueryBuilder()
      .from(Registration, 'r')
      .innerJoin(CampusEvent, 'e', 'e.id = r.eventId')
      .where('r.userId = :userId', { userId: user.id });

    const total = await qb.getCount();
    const items = await qb
      .select('r.id', 'registrationId')
      .addSelect('e.id', 'eventId')
      .addSelect('e.title', 'eventTitle')
      .addSelect('e.startsAt', 'startsAt')
      .addSelect('r.createdAt', 'registeredAt')
      .orderBy('r.createdAt', 'ASC')
      .addOrderBy('r.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany();
    return toPage(items, total, page, limit);
  }
}
