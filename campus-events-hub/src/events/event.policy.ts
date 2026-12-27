import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.type.js';
import { Role } from '../auth/enums/role.enum.js';
import type { CampusEvent } from './event.entity.js';
import { EventStatus } from './event.types.js';

/** Which rows a user may see in a LIST. The database applies it with a WHERE clause. */
export type ListScope =
  | { kind: 'all' }
  | { kind: 'published' }
  | { kind: 'published-or-own'; ownerId: string };

/**
 * The ONE place that decides who may see or change an event.
 * Pure functions (no I/O), so they are trivial to unit-test and impossible to "forget" in a controller.
 * `canView` (one event) and `listScope` (many events) express the same rule and are tested together.
 */
@Injectable()
export class EventPolicy {
  /** Drafts are visible only to their owner and admins. Everything else is visible to any logged-in user. */
  canView(user: AuthUser, event: CampusEvent): boolean {
    if (user.role === Role.ADMIN) return true;
    if (event.status !== EventStatus.DRAFT) return true;
    return user.role === Role.ORGANIZER && event.organizerId === user.id;
  }

  /** Admins manage everything; organizers manage only their own events; students manage nothing. */
  canManage(user: AuthUser, event: CampusEvent): boolean {
    if (user.role === Role.ADMIN) return true;
    return user.role === Role.ORGANIZER && event.organizerId === user.id;
  }

  listScope(user: AuthUser): ListScope {
    if (user.role === Role.ADMIN) return { kind: 'all' };
    if (user.role === Role.ORGANIZER)
      return { kind: 'published-or-own', ownerId: user.id };
    return { kind: 'published' };
  }
}
