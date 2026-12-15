import { generateId } from '@/utils/uuid';
import { supabase } from '@/data/supabaseClient';
import type { AppEvent, CoOrganizer, EventDraft, Guest, InvitePreview, RsvpStatus } from '@/types/event';
import { parseSpotLimit } from '@/utils/spontaneous';
import type {
  EventGuestRow,
  EventMemberRow,
  EventWithGuestsRow,
  InvitePreviewRow,
  TableCompanionRow,
} from '@/types/supabase';

/**
 * Supabase-backed events + guests. hooks/useEvents.tsx is the only caller.
 */

const SELECT_WITH_GUESTS = '*, event_guests(*), event_members(*)';

function mapGuestRow(row: EventGuestRow): Guest {
  return {
    id: row.id,
    userId: row.guest_user_id,
    name: row.guest_name ?? row.guest_email ?? row.guest_phone ?? 'Guest',
    status: row.rsvp_status,
    respondedAt: row.responded_at,
    dietaryPreferences: row.dietary_preferences,
    phone: row.guest_phone,
    whatsappSentAt: row.whatsapp_sent_at,
    inviteSeenAt: row.invite_seen_at ?? null,
    tableId: row.table_id,
    menuOptionId: row.menu_option_id ?? null,
    inviteToken: row.invite_token,
    plusOne: row.plus_one ?? false,
    billSentAt: row.bill_sent_at ?? null,
    billConfirmedAt: row.bill_confirmed_at ?? null,
    partySize: row.party_size ?? null,
    zoneId: row.zone_id ?? null,
    bookingTime: row.booking_time ?? null,
    bookingCode: row.booking_code ?? null,
    checkedInAt: row.checked_in_at ?? null,
    cancelledByVenueAt: row.cancelled_by_venue_at ?? null,
    invitedAt: row.invited_at,
  };
}

function mapMemberRow(row: EventMemberRow): CoOrganizer {
  return {
    id: row.id,
    role: row.role,
    userId: row.user_id,
    name: row.invited_name,
    phone: row.invited_phone,
    relation: row.relation ?? null,
  };
}

function mapInvitePreviewRow(row: InvitePreviewRow): InvitePreview {
  return {
    eventId: row.event_id,
    type: row.type,
    name: row.name,
    date: row.event_date ?? '',
    location: row.location ?? '',
    welcomeMessage: row.welcome_message ?? '',
    guestId: row.guest_id,
    rsvpStatus: row.rsvp_status,
  };
}

function mapEventRow(row: EventWithGuestsRow): AppEvent {
  return {
    id: row.id,
    owner_id: row.organizer_id,
    agency_id: row.agency_id,
    type: row.type,
    name: row.name,
    date: row.event_date ?? '',
    endDate: row.end_date ?? null,
    closedAt: row.closed_at ?? null,
    location: row.location ?? '',
    welcomeMessage: row.welcome_message ?? '',
    inviteIntro: row.invite_intro ?? '',
    createdAt: row.created_at,
    guests: row.event_guests.map(mapGuestRow),
    coOrganizers: (row.event_members ?? []).map(mapMemberRow),
    planTier: row.plan_tier,
    planPurchasedAt: row.plan_purchased_at,
    coverTheme: row.cover_theme ?? null,
    coverPhotoPath: row.cover_photo_path ?? null,
    albumStatus: row.album_status,
    template: row.template ?? null,
    outing: row.outing ?? null,
    activity: row.activity ?? null,
    startTime: row.start_time ?? null,
    replyBy: row.reply_by ?? null,
    spotLimit: row.spot_limit ?? null,
    hostName: row.host_name ?? null,
    priceInfo: row.price_info ?? null,
    entryType: row.entry_type ?? 'booking',
    bookingTimes: row.booking_times ?? [],
    maxPartySize: row.max_party_size ?? 8,
    publicToken: row.public_token ?? '',
  };
}

/**
 * RLS-scoped to events you organize or are already a guest of. A not-yet-guest
 * opening a fresh invite link won't find the event here or via fetchEventById —
 * see CLAUDE.md's note on the invite-preview limitation.
 */
export async function fetchEvents(): Promise<AppEvent[]> {
  const client = supabase;
  const { data, error } = await client
    .from('events')
    .select(SELECT_WITH_GUESTS)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as EventWithGuestsRow[]).map(mapEventRow);
}

export async function fetchEventById(eventId: string): Promise<AppEvent | null> {
  const client = supabase;
  const { data, error } = await client
    .from('events')
    .select(SELECT_WITH_GUESTS)
    .eq('id', eventId)
    .maybeSingle();
  if (error) throw error;
  return data === null ? null : mapEventRow(data as EventWithGuestsRow);
}

export async function insertEvent(
  draft: EventDraft,
  organizerId: string,
  agencyId: string | null,
  /** Venue events: the business name guests see. */
  hostName: string | null = null,
): Promise<AppEvent> {
  const client = supabase;
  const { data, error } = await client
    .from('events')
    .insert({
      organizer_id: organizerId,
      agency_id: agencyId,
      type: draft.type ?? 'other',
      name: draft.name.trim(),
      event_date: draft.date.trim().length > 0 ? draft.date.trim() : null,
      end_date: endDateColumn(draft.endDate, draft.date),
      location: draft.location.trim(),
      welcome_message: draft.welcomeMessage.trim(),
      cover_theme: draft.coverTheme,
      ...(draft.type === 'spontaneous'
        ? {
            start_time: draft.startTime.trim().length > 0 ? draft.startTime.trim() : null,
            reply_by: draft.replyBy.trim().length > 0 ? draft.replyBy.trim() : null,
            spot_limit: parseSpotLimit(draft.spotLimit),
          }
        : {}),
      ...(draft.type === 'venue'
        ? {
            host_name: hostName,
            start_time: draft.startTime.trim().length > 0 ? draft.startTime.trim() : null,
            price_info: draft.priceInfo.trim().length > 0 ? draft.priceInfo.trim() : null,
            entry_type: draft.entryType,
            booking_times: draft.bookingTimes,
            max_party_size: parseSpotLimit(draft.maxPartySize) ?? 8,
          }
        : {}),
    })
    .select(SELECT_WITH_GUESTS)
    .single();
  if (error) throw error;
  const event = mapEventRow(data as EventWithGuestsRow);

  if (draft.type === 'venue') {
    const zones = draft.zones
      .map((zone, index) => ({
        event_id: event.id,
        name: zone.name.trim(),
        detail: zone.detail.trim(),
        capacity: parseSpotLimit(zone.capacity),
        sort_order: index,
      }))
      .filter((zone): zone is typeof zone & { capacity: number } => zone.name.length > 0 && zone.capacity !== null);
    if (zones.length > 0) {
      const { error: zonesError } = await client.from('venue_zones').insert(zones);
      if (zonesError) throw zonesError;
    }
  }
  return event;
}

/** null = open-ended; '' follows the start date (ignored by single-day types, see utils/format.ts). */
function endDateColumn(endDate: string | null, date: string): string | null {
  if (endDate === null) return null;
  const value = endDate.trim().length > 0 ? endDate.trim() : date.trim();
  return value.length > 0 ? value : null;
}

export async function updateEventRow(
  eventId: string,
  patch: Partial<Omit<AppEvent, 'id' | 'owner_id' | 'agency_id' | 'guests' | 'createdAt' | 'planTier' | 'planPurchasedAt'>>,
): Promise<void> {
  const client = supabase;
  const columns: Record<string, unknown> = {};
  if (patch.name !== undefined) columns.name = patch.name;
  if (patch.date !== undefined) {
    columns.event_date = patch.date.trim().length > 0 ? patch.date.trim() : null;
  }
  if (patch.endDate !== undefined) columns.end_date = endDateColumn(patch.endDate, patch.date ?? '');
  if (patch.closedAt !== undefined) columns.closed_at = patch.closedAt;
  if (patch.location !== undefined) columns.location = patch.location;
  if (patch.welcomeMessage !== undefined) columns.welcome_message = patch.welcomeMessage;
  if (patch.coverTheme !== undefined) columns.cover_theme = patch.coverTheme;
  if (patch.inviteIntro !== undefined) {
    columns.invite_intro = patch.inviteIntro.trim().length > 0 ? patch.inviteIntro.trim() : null;
  }
  if (patch.type !== undefined) columns.type = patch.type;
  if (patch.startTime !== undefined) columns.start_time = patch.startTime;
  if (patch.replyBy !== undefined) columns.reply_by = patch.replyBy;
  if (patch.spotLimit !== undefined) columns.spot_limit = patch.spotLimit;
  if (patch.priceInfo !== undefined) columns.price_info = patch.priceInfo;
  if (patch.entryType !== undefined) columns.entry_type = patch.entryType;
  if (patch.bookingTimes !== undefined) columns.booking_times = patch.bookingTimes;
  if (patch.maxPartySize !== undefined) columns.max_party_size = patch.maxPartySize;
  if (Object.keys(columns).length === 0) return;

  const { error } = await client.from('events').update(columns).eq('id', eventId);
  if (error) throw error;
}

/**
 * Placeholder "purchase" — app/pricing/[id].tsx's Alege buttons call this
 * directly instead of any RevenueCat purchase call, so the plan_tier flow is
 * fully testable before real IAP wiring exists. Deliberately throwaway: no
 * payment, no RevenueCat SDK involved, just the two columns a real purchase
 * would eventually also set. See CLAUDE.md's "Pricing screen" for what
 * replaces this once RevenueCat purchasing is actually wired up.
 */
export async function setEventPlanTierRow(eventId: string, planTier: string): Promise<void> {
  const client = supabase;
  const { error } = await client
    .from('events')
    .update({ plan_tier: planTier, plan_purchased_at: new Date().toISOString() })
    .eq('id', eventId);
  if (error) throw error;
}

/**
 * Insert-or-update against the (event_id, guest_user_id) index by hand, rather
 * than .upsert(): that index is partial (`where guest_user_id is not null`), and
 * PostgREST's upsert emits a bare ON CONFLICT (event_id, guest_user_id) that
 * can't match a partial index as its conflict target.
 */
export async function respondToInviteRow(
  eventId: string,
  guestUserId: string,
  guestName: string,
  status: Exclude<RsvpStatus, 'pending'>,
  plusOne?: boolean,
): Promise<void> {
  const client = supabase;
  const extra = plusOne !== undefined ? { plus_one: plusOne } : {};
  const { data: existing, error: selectError } = await client
    .from('event_guests')
    .select('id')
    .eq('event_id', eventId)
    .eq('guest_user_id', guestUserId)
    .maybeSingle();
  if (selectError) throw selectError;

  const respondedAt = new Date().toISOString();

  if (existing === null) {
    const { error } = await client.from('event_guests').insert({
      event_id: eventId,
      guest_user_id: guestUserId,
      guest_name: guestName,
      rsvp_status: status,
      responded_at: respondedAt,
      ...extra,
    });
    if (error) throw error;
    return;
  }

  const { error } = await client
    .from('event_guests')
    .update({ rsvp_status: status, responded_at: respondedAt, guest_name: guestName, ...extra })
    .eq('id', existing.id);
  if (error) throw error;
}

/** Every file under `prefix` in event-photos (photos are `{eventId}/{photoId}/thumb|full.jpg`,
 * moments and menu photos one folder deeper), so folders are walked recursively. */
async function listEventFiles(prefix: string): Promise<string[]> {
  const pageSize = 1000;
  const paths: string[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.storage.from('event-photos').list(prefix, { limit: pageSize, offset });
    if (error) throw error;
    for (const item of data) {
      // Folders come back with a null id.
      if (item.id === null) paths.push(...(await listEventFiles(`${prefix}/${item.name}`)));
      else paths.push(`${prefix}/${item.name}`);
    }
    if (data.length < pageSize) return paths;
  }
}

/** Uploads the new cover first, then points the event at it and removes the old file. */
export async function setEventCoverPhoto(
  eventId: string,
  localUri: string,
  previousPath: string | null,
): Promise<void> {
  const path = `${eventId}/cover/${generateId()}.jpg`;
  const buffer = await fetch(localUri).then((res) => res.arrayBuffer());
  const { error: uploadError } = await supabase.storage
    .from('event-photos')
    .upload(path, buffer, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (uploadError) throw uploadError;

  const { error } = await supabase.from('events').update({ cover_photo_path: path }).eq('id', eventId);
  if (error) {
    await supabase.storage.from('event-photos').remove([path]);
    throw error;
  }
  if (previousPath !== null) await supabase.storage.from('event-photos').remove([previousPath]);
}

export async function removeEventCoverPhoto(eventId: string, path: string): Promise<void> {
  const { error } = await supabase.from('events').update({ cover_photo_path: null }).eq('id', eventId);
  if (error) throw error;
  await supabase.storage.from('event-photos').remove([path]);
}

/** Null when the file can't be signed: the page falls back to the drawn cover. */
export async function fetchEventCoverUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('event-photos').createSignedUrl(path, 24 * 60 * 60);
  return error ? null : data.signedUrl;
}

/**
 * Deletes an event the caller organizes. Storage goes first: its delete policy
 * checks is_event_organizer, which stops matching once the event row is gone.
 * The row delete then cascades to guests, tables, menus, schedule, venue,
 * moments, messages, photos, fund and contributions (all on delete cascade).
 */
export async function deleteEventRow(eventId: string): Promise<void> {
  const paths = await listEventFiles(eventId);
  for (let i = 0; i < paths.length; i += 1000) {
    const { error } = await supabase.storage.from('event-photos').remove(paths.slice(i, i + 1000));
    if (error) throw error;
  }
  // .select() so an RLS-filtered delete (0 rows) surfaces as an error instead of a silent no-op.
  const { data, error } = await supabase.from('events').delete().eq('id', eventId).select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('Event not found or not yours to delete.');
}

export async function removeGuestRow(guestId: string): Promise<void> {
  const client = supabase;
  const { error } = await client.from('event_guests').delete().eq('id', guestId);
  if (error) throw error;
}

/**
 * Co-organizer invite by phone (owner only, RLS). user_id is filled by the
 * on_event_member_insert trigger if the phone already has an account, or by
 * on_user_created_link_members when it signs up.
 * `phone` is digits only (toStoredPhone), same as event_guests.guest_phone.
 */
export async function insertCoOrganizer(
  eventId: string,
  phone: string | null,
  name: string,
  role: 'co_organizer' | 'restaurant',
  /** Only when there's no phone: a guest row linked to an account but with no number. */
  userId: string | null = null,
): Promise<void> {
  const restaurant = role === 'restaurant';
  const client = supabase;
  const { error } = await client.from('event_members').insert({
    event_id: eventId,
    role: restaurant ? 'restaurant' : 'co_organizer',
    invited_phone: phone,
    user_id: phone === null ? userId : null,
    invited_name: name.length > 0 ? name : null,
    // Labels (Mire, Nașă...) are retired: every co-organizer is just a co-organizer.
    relation: null,
  });
  if (error) throw error;
}

/**
 * Organizer edit of one guest's name and phone (`phone` null = leave it as it
 * is). A co-organizer's event_members row follows, so the phone auto-link
 * (on_event_member_insert / on_user_created_link_members) still matches.
 * A 23505 from here means that number is already on this event's list.
 */
export async function updateGuestRow(
  eventId: string,
  guestId: string,
  name: string,
  phone: string | null,
  memberId: string | null,
): Promise<void> {
  const client = supabase;
  const guestName = name.trim().length > 0 ? name.trim() : null;
  const patch: { guest_name: string | null; guest_phone?: string } = { guest_name: guestName };
  if (phone !== null) patch.guest_phone = phone;
  // .select() so an RLS-filtered update (0 rows) surfaces instead of passing silently.
  const { data, error } = await client
    .from('event_guests')
    .update(patch)
    .eq('id', guestId)
    .eq('event_id', eventId)
    .select('id');
  if (error) throw error;
  if (data.length === 0) throw new Error('Guest not found or not yours to edit.');

  if (memberId !== null) {
    const memberPatch: { invited_name: string | null; invited_phone?: string } = { invited_name: guestName };
    if (phone !== null) memberPatch.invited_phone = phone;
    const { error: memberError } = await client
      .from('event_members')
      .update(memberPatch)
      .eq('id', memberId)
      .eq('event_id', eventId);
    if (memberError) throw memberError;
  }
}

export async function removeCoOrganizerRow(memberId: string): Promise<void> {
  const client = supabase;
  const { error } = await client.from('event_members').delete().eq('id', memberId);
  if (error) throw error;
}

/** Case-insensitive exact match — used before insertGuestInvite for a friendly
 * "already invited" message instead of surfacing the unique-index violation. */
export async function checkGuestEmailInvited(eventId: string, email: string): Promise<boolean> {
  const client = supabase;
  const { data, error } = await client
    .from('event_guests')
    .select('id')
    .eq('event_id', eventId)
    .ilike('guest_email', email)
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/**
 * guest_user_id is left unset — the on_event_guest_insert trigger (migration
 * 20260810000003) fills it in immediately if the email already has an account.
 */
export async function insertGuestInvite(eventId: string, email: string, name: string): Promise<void> {
  const client = supabase;
  const { error } = await client.from('event_guests').insert({
    event_id: eventId,
    guest_email: email,
    guest_name: name.length > 0 ? name : null,
    rsvp_status: 'pending',
  });
  if (error) throw error;
}

/** Phone equivalent of checkGuestEmailInvited — exact match, phone has no case. */
export async function checkGuestPhoneInvited(eventId: string, phone: string): Promise<boolean> {
  const client = supabase;
  const { data, error } = await client
    .from('event_guests')
    .select('id')
    .eq('event_id', eventId)
    .eq('guest_phone', phone)
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/**
 * Phone equivalent of insertGuestInvite — guest_user_id is left unset, the
 * same on_event_guest_insert trigger (extended by migration
 * 20260818000002) fills it in immediately if the phone already has an
 * account.
 */
export async function insertGuestInvitePhone(eventId: string, phone: string, name: string): Promise<void> {
  const client = supabase;
  const { error } = await client.from('event_guests').insert({
    event_id: eventId,
    guest_phone: phone,
    guest_name: name.length > 0 ? name : null,
    rsvp_status: 'pending',
  });
  if (error) throw error;
}

export interface BulkGuestEntry {
  phone: string;
  name: string;
}

/**
 * Batch version of insertGuestInvitePhone — app/bulk-add-guests/[id].tsx.
 * Calls the upsert_event_guests_batch RPC (20260822000001_bulk_guest_invites.sql)
 * rather than a plain client-side .upsert(): a naive upsert would overwrite
 * every column on conflict, resetting rsvp_status back to 'pending' for a
 * guest who already responded and nulling out an existing name whenever a
 * blank one is resubmitted. The RPC only ever refreshes guest_name (and only
 * when non-blank), same "add or update, never regress a response" contract
 * the single-invite path doesn't need to worry about since it only ever
 * inserts one row at a time.
 */
export async function upsertGuestInvitesBatch(eventId: string, guests: BulkGuestEntry[]): Promise<void> {
  if (guests.length === 0) return;
  const { error } = await supabase.rpc('upsert_event_guests_batch', {
    p_event_id: eventId,
    p_guests: guests.map((guest) => ({ phone: guest.phone, name: guest.name })),
  });
  if (error) throw error;
}

/** Marks a single guest row as messaged via WhatsApp — app/send-invites/[id].tsx.
 * "Sent" here means the app successfully opened the wa.me link, not that the
 * organizer actually pressed Send inside WhatsApp — there's no way to detect
 * that from outside the WhatsApp app itself. */
export async function markGuestWhatsAppSent(guestId: string): Promise<void> {
  const { error } = await supabase
    .from('event_guests')
    .update({ whatsapp_sent_at: new Date().toISOString() })
    .eq('id', guestId);
  if (error) throw error;
}

/**
 * Read path for a not-yet-linked invitee (typically a phone invite whose
 * guest_user_id hasn't been auto-linked into the caller's own events list
 * yet) — see the get_invite_preview() RPC in
 * 20260818000002_guest_phone_invites.sql. Returns null if the signed-in
 * session has no matching pending (or already-linked) invite for this event;
 * the RPC itself only ever matches the caller's own row, never anyone else's.
 */
/** Best-effort: a failure only means the organizer doesn't see "seen" yet. */
export async function markInviteSeen(eventId: string): Promise<void> {
  await supabase.rpc('mark_invite_seen', { p_event_id: eventId });
}

/**
 * The event a personal invite token belongs to — get_invite_by_token() is
 * granted to anon, so this works before sign-in (app/i/[token].tsx). Null for
 * an unknown or revoked token.
 */
export async function fetchInviteEventIdByToken(token: string): Promise<string | null> {
  const client = supabase;
  const { data, error } = await client.rpc('get_invite_by_token', { p_token: token });
  if (error) throw error;
  const row = (data as { event_id: string | null }[] | null)?.[0];
  return row?.event_id ?? null;
}

export async function fetchInvitePreview(eventId: string): Promise<InvitePreview | null> {
  const client = supabase;
  const { data, error } = await client.rpc('get_invite_preview', { p_event_id: eventId });
  if (error) throw error;
  const row = (data as InvitePreviewRow[] | null)?.[0];
  return row === undefined ? null : mapInvitePreviewRow(row);
}

/**
 * Names of the caller's own confirmed table-mates for this event — see
 * get_table_companions() (20260822000003_table_companions_rpc.sql).
 * event_guests' own RLS only lets a guest read their own row, so this has to
 * go through the RPC rather than a plain .select() the way the rest of the
 * app's guest-list reads do. Empty array if the caller isn't a guest here,
 * isn't confirmed, or isn't assigned to a table yet.
 */
export async function fetchTableCompanions(eventId: string): Promise<string[]> {
  const client = supabase;
  const { data, error } = await client.rpc('get_table_companions', { p_event_id: eventId });
  if (error) throw error;
  return ((data as TableCompanionRow[] | null) ?? []).map((row) => row.name);
}

/** A guest's own menu pick. The deadline is enforced server-side by
 * guard_menu_choice() (20261001000005_menu_options.sql). */
export async function updateMenuChoiceRow(
  eventId: string,
  guestUserId: string,
  menuOptionId: string | null,
): Promise<void> {
  const client = supabase;
  const { error } = await client
    .from('event_guests')
    .update({ menu_option_id: menuOptionId })
    .eq('event_id', eventId)
    .eq('guest_user_id', guestUserId);
  if (error) throw error;
}

/** A guest's own preference on their own row — covered by the existing "update
 * own rsvp or as organizer" policy, no new RLS needed. */
export async function updateDietaryPreferencesRow(
  eventId: string,
  guestUserId: string,
  preferences: string[],
): Promise<void> {
  const client = supabase;
  const { error } = await client
    .from('event_guests')
    .update({ dietary_preferences: preferences })
    .eq('event_id', eventId)
    .eq('guest_user_id', guestUserId);
  if (error) throw error;
}
