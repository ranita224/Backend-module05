import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { EventCategory, EventStatus } from './event.types.js';

@Entity({ name: 'events' })
export class CampusEvent {
  @PrimaryColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'varchar', length: 2000 })
  description: string;

  @Column({ type: 'varchar', length: 20 })
  category: EventCategory;

  @Column({ type: 'varchar', length: 120 })
  location: string;

  @Column({ name: 'starts_at', type: 'timestamptz' })
  startsAt: Date;

  @Column({ type: 'int' })
  capacity: number;

  @Column({ name: 'seats_taken', type: 'int', default: 0 })
  seatsTaken: number;

  /** Integer santim (1 ETB = 100 santim). Money never touches a float. */
  @Column({ name: 'ticket_price_santim', type: 'int', default: 0 })
  ticketPriceSantim: number;

  @Column({
    name: 'contact_phone',
    type: 'varchar',
    length: 13,
    nullable: true,
  })
  contactPhone: string | null;

  @Column({ type: 'varchar', length: 20, default: EventStatus.DRAFT })
  status: EventStatus;

  @Column({ name: 'organizer_id', type: 'uuid' })
  organizerId: string;

  @Column({ name: 'has_poster', type: 'boolean', default: false })
  hasPoster: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
