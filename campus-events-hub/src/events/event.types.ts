export enum EventCategory {
  TECHNOLOGY = 'technology',
  SPORTS = 'sports',
  ARTS = 'arts',
  CAREER = 'career',
  SOCIAL = 'social',
  ACADEMIC = 'academic',
}

export enum EventStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  CANCELLED = 'cancelled',
}

/** Allowed status changes. CANCELLED is final. */
export const STATUS_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  [EventStatus.DRAFT]: [EventStatus.PUBLISHED, EventStatus.CANCELLED],
  [EventStatus.PUBLISHED]: [EventStatus.CANCELLED],
  [EventStatus.CANCELLED]: [],
};
