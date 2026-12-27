import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
import type { AuthUser } from '../auth/auth-user.type.js';
import {
  DomainEvents,
  EventCancelledPayload,
  EventUpdatedPayload,
  SeatsChangedPayload,
} from '../common/domain-events.js';
import { Paginated, toPage } from '../common/pagination.js';
import { singleFieldError } from '../common/validation-errors.js';
import { violatedConstraint } from '../database/pg-errors.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { FindEventsQueryDto } from './dto/find-events-query.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';
import { CampusEvent } from './event.entity.js';
import { EventPolicy } from './event.policy.js';
import { EventStatus, STATUS_TRANSITIONS } from './event.types.js';

export type EventView = CampusEvent & { seatsLeft: number };
export interface SeatCounts {
  capacity: number;
  seatsTaken: number;
}

const toView = (event: CampusEvent): EventView => ({
  ...event,
  seatsLeft: event.capacity - event.seatsTaken,
});

/** Escapes % and _ so user text is matched literally by ILIKE. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Business rules for events. Data is stored in PostgreSQL (table `events`). */
@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    @InjectRepository(CampusEvent)
    private readonly repo: Repository<CampusEvent>,
    private readonly policy: EventPolicy,
    private readonly emitter: EventEmitter2,
  ) {}

  // ---------- queries ----------

  async findAll(
    query: FindEventsQueryDto,
    user: AuthUser,
  ): Promise<Paginated<EventView>> {
    const qb = this.repo.createQueryBuilder('e');

    // 1) visibility FIRST, inside the SQL: a user's COUNT must never include hidden events
    const scope = this.policy.listScope(user);
    if (scope.kind === 'published') {
      qb.where('e.status <> :draft', { draft: EventStatus.DRAFT });
    } else if (scope.kind === 'published-or-own') {
      qb.where('(e.status <> :draft OR e.organizerId = :me)', {
        draft: EventStatus.DRAFT,
        me: scope.ownerId,
      });
    } else {
      qb.where('1 = 1');
    }

    // 2) filters (values are always bound parameters, never glued into the SQL string)
    if (query.category)
      qb.andWhere('e.category = :category', { category: query.category });
    if (query.status)
      qb.andWhere('e.status = :status', { status: query.status });
    if (query.upcoming) qb.andWhere('e.startsAt > NOW()');
    if (query.search) {
      qb.andWhere(
        `(e.title ILIKE :q ESCAPE '\\' OR e.description ILIKE :q ESCAPE '\\')`,
        {
          q: `%${escapeLike(query.search)}%`,
        },
      );
    }

    // 3) sort (field names come from a fixed allow-list in the DTO) + paginate in the database
    const sortColumn = {
      startsAt: 'e.startsAt',
      title: 'e.title',
      createdAt: 'e.createdAt',
    }[query.sortBy];
    qb.orderBy(sortColumn, query.order === 'desc' ? 'DESC' : 'ASC')
      .addOrderBy('e.id', 'ASC') // stable order, so pages never overlap
      .skip((query.page - 1) * query.limit)
      .take(query.limit);

    const [items, total] = await qb.getManyAndCount();
    return toPage(items.map(toView), total, query.page, query.limit);
  }

  async findOne(id: string, user: AuthUser): Promise<EventView> {
    return toView(await this.getVisibleOrThrow(id, user));
  }

  /** Hidden events answer 404, exactly like missing ones, so their existence is never leaked. */
  async getVisibleOrThrow(id: string, user: AuthUser): Promise<CampusEvent> {
    const event = await this.repo.findOneBy({ id });
    if (!event || !this.policy.canView(user, event)) {
      throw new NotFoundException(`Event "${id}" was not found`);
    }
    return event;
  }

  /** Visible but not yours to change => 403 (you can already see it, so 404 would be a lie). */
  async getManageableOrThrow(id: string, user: AuthUser): Promise<CampusEvent> {
    const event = await this.getVisibleOrThrow(id, user);
    if (!this.policy.canManage(user, event)) {
      throw new ForbiddenException('You can only manage your own events');
    }
    return event;
  }

  // ---------- commands ----------

  async create(dto: CreateEventDto, user: AuthUser): Promise<EventView> {
    this.assertInFuture(dto.startsAt);
    const event = await this.repo.save(
      this.repo.create({
        id: randomUUID(),
        title: dto.title,
        description: dto.description,
        category: dto.category,
        location: dto.location,
        startsAt: new Date(dto.startsAt),
        capacity: dto.capacity,
        ticketPriceSantim: dto.ticketPriceSantim ?? 0,
        contactPhone: dto.contactPhone ?? null,
        status: EventStatus.DRAFT,
        organizerId: user.id, // taken from the verified token, never from the request body
      }),
    );
    this.logger.log(`Event ${event.id} created by ${user.id}`);
    return toView(event);
  }

  async update(
    id: string,
    dto: UpdateEventDto,
    user: AuthUser,
  ): Promise<EventView> {
    const event = await this.getManageableOrThrow(id, user);
    if (event.status === EventStatus.CANCELLED) {
      throw new ConflictException('A cancelled event can no longer be changed');
    }
    if (dto.startsAt !== undefined) this.assertInFuture(dto.startsAt);
    if (dto.capacity !== undefined && dto.capacity < event.seatsTaken) {
      throw new ConflictException(
        `Capacity cannot be lower than the ${event.seatsTaken} seats already taken`,
      );
    }

    const nextStatus = dto.status ?? event.status;
    if (
      nextStatus !== event.status &&
      !STATUS_TRANSITIONS[event.status].includes(nextStatus)
    ) {
      throw new ConflictException(
        `Cannot change status from ${event.status} to ${nextStatus}`,
      );
    }
    if (nextStatus === EventStatus.PUBLISHED) {
      this.assertInFuture(dto.startsAt ?? event.startsAt.toISOString());
    }

    // Copy NAMED fields only: never spread a request object into a domain object.
    if (dto.title !== undefined) event.title = dto.title;
    if (dto.description !== undefined) event.description = dto.description;
    if (dto.category !== undefined) event.category = dto.category;
    if (dto.location !== undefined) event.location = dto.location;
    if (dto.capacity !== undefined) event.capacity = dto.capacity;
    if (dto.ticketPriceSantim !== undefined)
      event.ticketPriceSantim = dto.ticketPriceSantim;
    if (dto.contactPhone !== undefined) event.contactPhone = dto.contactPhone; // null clears it
    if (dto.startsAt !== undefined) event.startsAt = new Date(dto.startsAt);
    event.status = nextStatus;

    let saved: CampusEvent;
    try {
      saved = await this.repo.save(event);
    } catch (error) {
      // Someone registered between our check and the save: the database constraint caught it.
      if (violatedConstraint(error) === 'seats_within_capacity') {
        throw new ConflictException(
          'Capacity cannot be lower than the seats already taken',
        );
      }
      throw error;
    }

    this.emitter.emit(DomainEvents.EVENT_UPDATED, {
      eventId: saved.id,
      title: saved.title,
      startsAt: saved.startsAt.toISOString(),
      location: saved.location,
      status: saved.status,
    } satisfies EventUpdatedPayload);
    if (nextStatus === EventStatus.CANCELLED) {
      this.emitter.emit(DomainEvents.EVENT_CANCELLED, {
        eventId: saved.id,
        title: saved.title,
      } satisfies EventCancelledPayload);
    }
    this.publishSeats(saved.id, saved);
    return toView(saved);
  }

  async remove(id: string, user: AuthUser): Promise<void> {
    const event = await this.getManageableOrThrow(id, user);
    if (event.status === EventStatus.PUBLISHED && event.seatsTaken > 0) {
      throw new ConflictException(
        'Cancel this event instead: people are already registered',
      );
    }
    await this.repo.delete({ id });
    this.logger.log(`Event ${id} deleted by ${user.id}`);
  }

  async markPosterUploaded(id: string): Promise<void> {
    await this.repo.update({ id }, { hasPoster: true });
  }

  // ---------- seat accounting (called by RegistrationsService INSIDE its transaction) ----------

  /**
   * Takes one seat with ONE atomic SQL statement:
   *   UPDATE events SET seats_taken = seats_taken + 1
   *   WHERE id = $1 AND status = 'published' AND seats_taken < capacity AND starts_at > now()
   * The check and the increment happen together inside Postgres, so two people can never both
   * get the last seat, however many requests (or server instances) run at the same time.
   * Returns null when no row was updated (full, cancelled or already started).
   */
  async reserveSeat(
    manager: EntityManager,
    id: string,
  ): Promise<SeatCounts | null> {
    const result = await manager
      .createQueryBuilder()
      .update(CampusEvent)
      .set({ seatsTaken: () => 'seats_taken + 1' })
      .where(
        'id = :id AND status = :status AND seats_taken < capacity AND starts_at > NOW()',
        { id, status: EventStatus.PUBLISHED },
      )
      .returning('capacity, seats_taken')
      .execute();
    return this.readCounts(result.raw);
  }

  async releaseSeat(
    manager: EntityManager,
    id: string,
  ): Promise<SeatCounts | null> {
    const result = await manager
      .createQueryBuilder()
      .update(CampusEvent)
      .set({ seatsTaken: () => 'GREATEST(seats_taken - 1, 0)' })
      .where('id = :id', { id })
      .returning('capacity, seats_taken')
      .execute();
    return this.readCounts(result.raw);
  }

  /** Tells live subscribers the new numbers. Call it AFTER the transaction has committed. */
  publishSeats(eventId: string, counts: SeatCounts): void {
    this.emitter.emit(DomainEvents.SEATS_CHANGED, {
      eventId,
      capacity: counts.capacity,
      seatsTaken: counts.seatsTaken,
      seatsLeft: counts.capacity - counts.seatsTaken,
    } satisfies SeatsChangedPayload);
  }

  // ---------- helpers ----------

  private readCounts(raw: unknown): SeatCounts | null {
    const row = (raw as { capacity: number; seats_taken: number }[])[0];
    return row ? { capacity: row.capacity, seatsTaken: row.seats_taken } : null;
  }

  private assertInFuture(iso: string): void {
    if (Date.parse(iso) <= Date.now()) {
      throw singleFieldError(
        '/startsAt',
        'future',
        'startsAt must be in the future',
      );
    }
  }
}
