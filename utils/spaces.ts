import type { Agency, AgencyKind, AppEvent, EventTypeId } from '@/types/event';

/** Personal, or the account's business: a venue or a planner (only one company per account). */
export type SpaceId = 'personal' | AgencyKind;

/** Icons everywhere; the fixed colors only where a space is introduced (app/choose-space.tsx). Home's banner follows the theme (utils/color.ts). */
export const SPACE_STYLE = {
  personal: { icon: 'user', gradient: ['#1A1A2E', '#3D2E66'], accent: '#6B4FB8' },
  venue: { icon: 'coffee', gradient: ['#4A1640', '#E8457A'], accent: '#D6336C' },
  planner: { icon: 'clipboard', gradient: ['#0E3440', '#219385'], accent: '#1E9A8C' },
} as const;

/**
 * The space an event you manage shows up in. Older events of a venue owner all
 * carry the venue's agency_id, weddings included, so only venue nights count as
 * the venue's. Anything that isn't your own company's (a co-organized
 * event, for instance) stays in Personal, so no event is ever hidden.
 */
export function spaceOfEvent(
  event: Pick<AppEvent, 'type' | 'agency_id'>,
  agency: Pick<Agency, 'id' | 'kind'> | null,
): SpaceId {
  if (agency === null || event.agency_id !== agency.id) return 'personal';
  return agency.kind === 'planner' || event.type === 'venue' ? agency.kind : 'personal';
}

/** The company a new event belongs to; null = a personal event. */
export function agencyForNewEvent(type: EventTypeId | null, space: SpaceId, agency: Agency | null): Agency | null {
  return type === 'venue' || space === 'planner' ? agency : null;
}

/**
 * The wizard's first step. Memorial is no longer offered, but existing ones keep working.
 * Personal's "Something else" is an outing; a planner's is the classic event, with menu,
 * seating and fund. Venue nights start from the venue's own space, which skips this step.
 */
export function typesForSpace(space: SpaceId): readonly EventTypeId[] {
  return space === 'planner'
    ? ['wedding', 'baptism', 'birthday', 'cause', 'corporate', 'other']
    : ['wedding', 'baptism', 'birthday', 'cause', 'spontaneous'];
}

/** Business by default once there is one, unless Personal was picked. */
export function resolveSpace(saved: string | null, agency: Pick<Agency, 'kind'> | null): SpaceId {
  return agency === null || saved === 'personal' ? 'personal' : agency.kind;
}
