import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CampusEvent } from '../events/event.entity.js';
import { EventCategory, EventStatus } from '../events/event.types.js';
import { SEED_ORGANIZER_ID, SEED_USERS } from '../users/seed-users.js';
import { User } from '../users/user.entity.js';

const DAY_MS = 86_400_000;

const DEMO_EVENTS = [
  {
    title: 'AI & Machine Learning Workshop',
    category: EventCategory.TECHNOLOGY,
    location: 'Main Hall',
    inDays: 7,
    capacity: 40,
    status: EventStatus.PUBLISHED,
    ticketPriceSantim: 0,
  },
  {
    title: 'Campus Football Derby',
    category: EventCategory.SPORTS,
    location: 'Sports Ground',
    inDays: 14,
    capacity: 200,
    status: EventStatus.PUBLISHED,
    ticketPriceSantim: 5000,
  },
  {
    title: 'Career Fair 2027',
    category: EventCategory.CAREER,
    location: 'Exhibition Center',
    inDays: 21,
    capacity: 500,
    status: EventStatus.PUBLISHED,
    ticketPriceSantim: 0,
  },
  {
    title: 'Open Mic Night (draft)',
    category: EventCategory.ARTS,
    location: 'Student Cafe',
    inDays: 10,
    capacity: 30,
    status: EventStatus.DRAFT,
    ticketPriceSantim: 2500,
  },
];

/**
 * Demo data, only when SEED_DEMO_DATA=true (never in production).
 * Runs after ALL modules are ready (onApplicationBootstrap), so the migration has created the tables
 * and users exist before the events that point to them. Safe to run on every start: it skips what exists.
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(CampusEvent)
    private readonly events: Repository<CampusEvent>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get<boolean>('SEED_DEMO_DATA')) return;

    const passwordHash = await bcrypt.hash(
      this.config.getOrThrow<string>('SEED_PASSWORD'),
      this.config.getOrThrow<number>('BCRYPT_ROUNDS'),
    );
    await this.users
      .createQueryBuilder()
      .insert()
      .values(
        SEED_USERS.map((u) => ({ ...u, passwordHash, refreshTokenHash: null })),
      )
      .orIgnore() // ON CONFLICT DO NOTHING: running twice does not duplicate or fail
      .execute();

    if (
      (await this.events.count({
        where: { organizerId: SEED_ORGANIZER_ID },
      })) === 0
    ) {
      await this.events.insert(
        DEMO_EVENTS.map(({ inDays, ...event }) => ({
          ...event,
          id: randomUUID(),
          description: `${event.title}: seeded demo event for the Campus Events Hub.`,
          startsAt: new Date(Date.now() + inDays * DAY_MS),
          contactPhone: '+251911000111',
          organizerId: SEED_ORGANIZER_ID,
        })),
      );
    }
    this.logger.warn(
      'Demo users and events are available (SEED_DEMO_DATA=true)',
    );
  }
}
