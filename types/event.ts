export type EventTypeId =
  | 'wedding'
  | 'baptism'
  | 'birthday'
  | 'cause'
  | 'corporate'
  | 'memorial'
  | 'other'
  | 'spontaneous'
  /** A bar/restaurant night customers book (business accounts only). */
  | 'venue';

/** 'maybe' is only offered on spontaneous events (see 20261022000001_spontaneous_enums.sql). */
export type RsvpStatus = 'confirmed' | 'pending' | 'declined' | 'maybe';

/** events.template — the tool older spontaneous events start with; null = the organizer adds tools from the Plan tab. */
export const SPONTANEOUS_TEMPLATES = ['karaoke', 'party', 'tasting', 'trip', 'outing', 'limited'] as const;
export type SpontaneousTemplate = (typeof SPONTANEOUS_TEMPLATES)[number];
/** events.outing — the kind of outing picked first in the spontaneous wizard. */
export const OUTING_KINDS = ['party', 'outing', 'limited', 'trip'] as const;
export type OutingKind = (typeof OUTING_KINDS)[number];

export type Gradient = readonly [string, string];

export interface EventTypeMeta {
  id: EventTypeId;
  label: string;
  emoji: string;
  gradient: Gradient;
  /** Warm Story 2.0 three-stop band: type tiles, event card band, invitation cover. */
  band: readonly [string, string, string];
  /** Icon color that reads on this type's band (ink on light bands, white on dark). */
  bandInk: string;
  accent: string;
}

export interface Guest {
  id: string;
  /** The linked account, once there is one. */
  userId: string | null;
  name: string;
  status: RsvpStatus;
  respondedAt: string | null;
  /** A guest's own preference, editable only on their own row. */
  dietaryPreferences: string[];
  /** Stored digits-only format (see utils/countryCodes.ts's toStoredPhone) —
   * null for an email-only invite. */
  phone: string | null;
  /** When the organizer tapped "Send via WhatsApp" for this guest — null
   * means not yet sent. See app/send-invites/[id].tsx. */
  whatsappSentAt: string | null;
  /** When the guest first opened the invitation; null if never, or before the column existed. */
  inviteSeenAt: string | null;
  /** The seating table this guest is assigned to, if any — set from the
   * "Assign guests" section on app/table/[id].tsx. A guest belongs to at
   * most one table for a given event. */
  tableId: string | null;
  /** Picked menu option, if any (app/detalii-menu/[id].tsx). */
  menuOptionId: string | null;
  /** Spontaneous events: bringing one more person. */
  plusOne: boolean;
  /** Spontaneous bill split: guest tapped "I've sent my share". */
  billSentAt: string | null;
  /** Spontaneous bill split: the organizer ticked the payment off. */
  billConfirmedAt: string | null;
  /** Venue events: the booking (null otherwise). */
  partySize: number | null;
  zoneId: string | null;
  bookingTime: string | null;
  bookingCode: string | null;
  checkedInAt: string | null;
  /** The venue cancelled this booking: hidden from the customer's invitations, can't book that night again. */
  cancelledByVenueAt: string | null;
  /** When the row was created. Equal to respondedAt for a booking made without an invitation. */
  invitedAt: string;
  /** Personal link token for the web RSVP page (https://events-web-henna.vercel.app/i/<token>, see INVITE_SITE_URL). */
  inviteToken: string;
}

/** Label only (no extra rights). Add values here and in event_members_relation_check. */
export const CO_ORGANIZER_RELATIONS = ['groom', 'bride', 'godfather', 'godmother'] as const;
export type CoOrganizerRelation = (typeof CO_ORGANIZER_RELATIONS)[number];

/** An event_members row: a co-organizer, or the restaurant (limited access:
 * venue, menu, seating only). `userId` is null until that phone signs in. */
export interface CoOrganizer {
  id: string;
  role: 'co_organizer' | 'restaurant';
  userId: string | null;
  name: string | null;
  phone: string | null;
  /** Null on rows added before labels existed: shown as "Co-organizator". */
  relation: CoOrganizerRelation | null;
}

export interface AppEvent {
  id: string;
  /** Auth user id of the organizer. Absent on events created before auth landed. */
  owner_id?: string;
  /** Set when this event was created by an agency-owner account — see
   * hooks/useEvents.tsx's createEvent. Null for every individually-created
   * event. Not read by any screen today — Home shows every owned event
   * regardless of this field, agency or not (see "Agency accounts" in
   * CLAUDE.md for why the separate agency dashboard that used to filter on
   * it was removed). Kept on the row/type for whatever reads it next. */
  agency_id: string | null;
  type: EventTypeId;
  name: string;
  /** Free-form date string as typed by the organizer, ideally `YYYY-MM-DD`. */
  date: string;
  /** Last day, for types with hasEndDate(); null = open until the organizer closes it. */
  endDate: string | null;
  /** When the organizer closed it by hand (utils/format.ts isEventFinished). */
  closedAt: string | null;
  location: string;
  welcomeMessage: string;
  /** Organizer's own line in the WhatsApp/SMS invitation; '' = the default per-type line. */
  inviteIntro: string;
  createdAt: string;
  guests: Guest[];
  /** Empty for guests (RLS). See hooks/useEvents.tsx's isOwner / isPrimaryOwner. */
  coOrganizers: CoOrganizer[];
  /** plan_features.plan_key this event has picked ('esential'/'complet'/
   * 'premium'/'agentie'), or null before the organizer has chosen one — see
   * app/pricing/[id].tsx and hooks/useEvents.tsx's setPlanTier. */
  planTier: string | null;
  planPurchasedAt: string | null;
  /** utils/coverThemes.ts id, or null for the static per-type cover. */
  coverTheme: string | null;
  /** The organizer's own photo in event-photos; wins over coverTheme on the event page. */
  coverPhotoPath?: string | null;
  /** events.album_status — 'ready' ~72h after the event date (server cron). */
  albumStatus: 'not_started' | 'generating' | 'ready';
  /** Spontaneous events only (null otherwise). */
  template: SpontaneousTemplate | null;
  outing: OutingKind | null;
  /** utils/outings.ts activity id ('karaoke', 'mountain'…), 'other' or null. */
  activity: string | null;
  /** 'HH:MM', set by the spontaneous wizard. */
  startTime: string | null;
  /** 'YYYY-MM-DD' — "Reply by". */
  replyBy: string | null;
  /** People, guests' +1 included; null = no limit. Enforced by guard_spot_limit. */
  spotLimit: number | null;
  /** Venue events: the venue's name guests see (agency company name at creation). */
  hostName: string | null;
  /** Free text, e.g. "Intrare liberă" or "Bilet 30 lei la intrare, include o băutură". */
  priceInfo: string | null;
  /** Venue nights: how people get in. */
  entryType: VenueEntryType;
  /** 'HH:MM' arrival slots a customer picks from; empty = any. */
  bookingTimes: string[];
  maxPartySize: number;
  /** The venue's public booking link token (…/i/<publicToken>). */
  publicToken: string;
}

/** events.entry_type (20261215000001): free entry, by booking, or a ticket paid at the door. */
export type VenueEntryType = 'free' | 'booking' | 'ticket';

/** A bookable area of a venue event (venue_zones). */
export interface VenueZoneDraft {
  /** Stable React key while editing. */
  key: string;
  /** venue_zones.id when editing an existing zone; null = new. */
  id: string | null;
  name: string;
  detail: string;
  /** Typed digits; derived from the fields below (zoneCapacity in VenueSetupForm). */
  capacity: string;
  /** How the organizer counts it: loose seats, tables × seats each, or both. */
  unit: 'seats' | 'tables' | 'both';
  /** Typed digits: loose seats, number of tables, seats per table. */
  seats: string;
  tables: string;
  perTable: string;
}

/** Work-in-progress event inside the 4-step creation wizard. */
export interface EventDraft {
  type: EventTypeId | null;
  name: string;
  date: string;
  /** hasEndDate() types: '' = same day as `date`, null = open until closed. */
  endDate: string | null;
  location: string;
  welcomeMessage: string;
  /** Spontaneous and venue. */
  startTime: string;
  replyBy: string;
  /** Typed digits; empty = no limit. */
  spotLimit: string;
  /** Venue only. */
  zones: VenueZoneDraft[];
  bookingTimes: string[];
  priceInfo: string;
  entryType: VenueEntryType;
  maxPartySize: string;
  /** Picked first in the wizard; written to the event right after it's created. Null = skipped. */
  planTier: string | null;
  /** utils/coverThemes.ts id; null = static per-type cover. */
  coverTheme: string | null;
}

export interface RsvpCounts {
  confirmed: number;
  pending: number;
  declined: number;
  maybe: number;
  total: number;
}

/** 'venue' = a bar / restaurant with its own nights, 'planner' = organizes for clients. */
export type AgencyKind = 'venue' | 'planner';

export interface Agency {
  id: string;
  kind: AgencyKind;
  companyName: string;
  cui: string;
  registrationNumber: string | null;
  address: string | null;
  /** Permanent token for the venue's table QR (/i/<followToken>). */
  followToken: string;
}

/**
 * Narrow event-preview shape for a not-yet-linked invitee, returned by the
 * get_invite_preview RPC — see data/eventsRepository.ts's fetchInvitePreview
 * and app/invite/[id].tsx's fallback branch. EventDraft-compatible
 * (type/name/date/location/welcomeMessage) so it can feed InviteCard
 * directly without a full AppEvent.
 */
export interface InvitePreview {
  eventId: string;
  type: EventTypeId;
  name: string;
  date: string;
  location: string;
  welcomeMessage: string;
  guestId: string;
  rsvpStatus: RsvpStatus;
}
