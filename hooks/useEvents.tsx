import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import {
  deleteEventRow,
  fetchEventById,
  fetchEvents,
  insertEvent,
  insertCoOrganizer,
  insertGuestInvite,
  insertGuestInvitePhone,
  markGuestWhatsAppSent,
  removeCoOrganizerRow,
  removeGuestRow,
  respondToInviteRow,
  setEventPlanTierRow,
  updateDietaryPreferencesRow,
  updateMenuChoiceRow,
  updateEventRow,
  updateGuestRow,
  upsertGuestInvitesBatch,
  type BulkGuestEntry,
} from '@/data/eventsRepository';
import { showDialog } from '@/components/ActionSheet';
import { useAuth } from '@/hooks/useAuth';
import { useSpace } from '@/hooks/useSpace';
import { useUserProfile } from '@/hooks/useUserProfile';
import type { AppEvent, CoOrganizerRelation, EventDraft, Guest, RsvpStatus } from '@/types/event';
import i18n from '@/utils/i18n';
import { reportSupabaseError, supabaseErrorMessage } from '@/utils/reportError';
import { agencyForNewEvent } from '@/utils/spaces';

interface EventsResult {
  events: AppEvent[];
  /** False until the initial Supabase fetch completes, so lists don't flash empty. */
  hydrated: boolean;
  getEvent: (id: string | undefined) => AppEvent | undefined;
  createEvent: (draft: EventDraft) => Promise<AppEvent>;
  updateEvent: (eventId: string, patch: Partial<Omit<AppEvent, 'id' | 'owner_id' | 'agency_id' | 'guests' | 'createdAt' | 'planTier' | 'planPurchasedAt'>>) => Promise<void>;
  /** `plusOne` is only sent for spontaneous events (undefined leaves the column alone). */
  respondToInvite: (eventId: string, status: Exclude<RsvpStatus, 'pending'>, plusOne?: boolean) => void;
  /** Pass the guest's co-organizer `memberId`: that row goes first, or
   * sync_member_guest could add the guest back. Resolves false on failure (already reported). */
  removeGuest: (eventId: string, guestId: string, memberId?: string | null) => Promise<boolean>;
  /** Organizer edit of a guest's name and phone (`phone` null = unchanged). Rejects; 23505 = number already listed. */
  updateGuest: (
    eventId: string,
    guestId: string,
    name: string,
    phone: string | null,
    memberId: string | null,
  ) => Promise<void>;
  /** Primary owner only (event_members RLS). Invitat ↔ co-organizator for one guest row. */
  setGuestRole: (
    eventId: string,
    guest: { phone: string | null; name: string; userId: string | null },
    role: 'guest' | 'co_organizer',
    memberId: string | null,
  ) => Promise<void>;
  /** Deletes the event and everything under it (rows cascade, photos removed from Storage). */
  deleteEvent: (eventId: string) => Promise<void>;
  addGuest: (eventId: string, email: string, name: string) => Promise<void>;
  /** Returns the newly created guest's id (found by phone in the refetched
   * event — guest_phone is unique per event) so the single-invite screen can
   * mark it whatsapp_sent_at right after a confirmed wa.me open, matching
   * the bulk send-queue's own semantics. Null if the refetch somehow didn't
   * come back with a matching row. */
  /** Resolves to the newly created guest (id + inviteToken for the WhatsApp link). */
  addGuestByPhone: (eventId: string, phone: string, name: string) => Promise<Guest | null>;
  addGuestsBatch: (eventId: string, guests: BulkGuestEntry[]) => Promise<void>;
  /** Optimistic — patches the cached guest's whatsappSentAt immediately so
   * app/send-invites/[id].tsx's pending-queue filter drops the row right
   * away, without waiting on a refetch. */
  markWhatsAppSent: (eventId: string, guestId: string) => Promise<void>;
  /** A signed-in non-organizer's own preference — no-op for an owner (no guest row to write to). */
  updateMyDietaryPreferences: (eventId: string, preferences: string[]) => void;
  /** A guest's own menu pick; rejected server-side after the deadline. */
  updateMyMenuChoice: (eventId: string, menuOptionId: string | null) => void;
  /** Placeholder "purchase" — sets plan_tier + plan_purchased_at directly, no
   * RevenueCat call. See data/eventsRepository.ts's setEventPlanTierRow. */
  setPlanTier: (eventId: string, planTier: string) => Promise<void>;
  /** Organizer access: the owner or a linked co-organizer. */
  isOwner: (event: AppEvent | undefined) => boolean;
  /** The restaurant role: venue, menu and seating only. */
  isRestaurant: (event: AppEvent | undefined) => boolean;
  /** Can edit venue, menu and seating: organizers and the restaurant. */
  isVenueManager: (event: AppEvent | undefined) => boolean;
  /** Owner only (events.organizer_id): delete event, plan, fund, co-organizers. */
  isPrimaryOwner: (event: AppEvent | undefined) => boolean;
  /** Owner only. `phone` digits only (toStoredPhone). */
  addCoOrganizer: (
    eventId: string,
    phone: string,
    name: string,
    role: 'co_organizer' | 'restaurant',
  ) => Promise<void>;
  /** The signed-in user's event_members row on this event, if any. */
  myCoOrganizerRole: (event: AppEvent | undefined) => CoOrganizerRelation | 'co_organizer' | 'restaurant' | null;
  removeCoOrganizer: (eventId: string, memberId: string) => Promise<void>;
}

/**
 * The events resource — no Context/Provider anymore. The TanStack Query cache
 * (global, via the root QueryClientProvider) is the shared store, so any
 * component calling this hook sees the same data regardless of where it sits
 * in the tree, and a mutation's invalidateQueries() reaches every consumer.
 */
export function useEvents(): EventsResult {
  const { user } = useAuth();
  const { space, agency: myAgency } = useSpace();
  // Prefer the real name over user.label's email/phone fallback wherever a
  // guest's own event_guests row is written — this is the "who's attending"
  // case flagged for the name feature; the auto-link backfill trigger
  // (20260820000001_user_names.sql) already covers the invited-by-email/phone
  // side, this covers the "responds before ever being explicitly invited" side.
  const { displayName } = useUserProfile();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const queryKey = useMemo(() => ['events', userId] as const, [userId]);

  const eventsQuery = useQuery({
    queryKey,
    queryFn: () => fetchEvents(),
    enabled: userId !== null,
    /**
     * Category 3 (user-action-driven list): each AppEvent row bundles the
     * event's own rarely-changing fields (name/date/location — category 2 on
     * their own) together with its `guests` array (rsvp_status, dietary
     * preferences — squarely category 3). They're one row, not two queries,
     * so this uses the shorter, guest-list-appropriate staleTime rather than
     * category 2's 3 minutes — every mutation that touches this key
     * (createEvent, updateEvent, removeGuest, addGuest, respondToInvite,
     * updateMyDietaryPreferences) already calls invalidateQueries in
     * onSuccess too, so this staleTime is the drift safety net, not the
     * primary update path.
     */
    staleTime: 30_000,
  });

  const events = eventsQuery.data ?? [];
  // No session has nothing to fetch — that's a settled state, not a pending
  // one, so it counts as hydrated immediately.
  const hydrated = userId === null ? true : eventsQuery.isFetched;

  const getEvent = useCallback(
    (id: string | undefined) => (id === undefined ? undefined : events.find((e) => e.id === id)),
    [events],
  );

  const createEventMutation = useMutation({
    // Tagged to the company of the space it's created in (null = personal);
    // it decides where the event shows up, not who can access it.
    mutationFn: (draft: EventDraft) => {
      const agency = agencyForNewEvent(draft.type, space, myAgency);
      return insertEvent(draft, user?.id ?? '', agency?.id ?? null, agency?.companyName ?? null);
    },
    onSuccess: (event) => {
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) => [event, ...current]);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const createEvent = useCallback(
    (draft: EventDraft) => createEventMutation.mutateAsync(draft),
    [createEventMutation],
  );

  const updateEventMutation = useMutation({
    mutationFn: (vars: { eventId: string; patch: Partial<Omit<AppEvent, 'id' | 'owner_id' | 'agency_id' | 'guests' | 'createdAt' | 'planTier' | 'planPurchasedAt'>> }) =>
      updateEventRow(vars.eventId, vars.patch),
    onSuccess: (_result, { eventId, patch }) => {
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) => (event.id === eventId ? { ...event, ...patch } : event)),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const updateEvent = useCallback(
    async (eventId: string, patch: Partial<Omit<AppEvent, 'id' | 'owner_id' | 'agency_id' | 'guests' | 'createdAt' | 'planTier' | 'planPurchasedAt'>>): Promise<void> => {
      await updateEventMutation.mutateAsync({ eventId, patch });
    },
    [updateEventMutation],
  );

  const removeGuestMutation = useMutation({
    mutationFn: async ({ guestId, memberId }: { eventId: string; guestId: string; memberId: string | null }) => {
      // Member row first: on_event_member_sync_guest would otherwise be free to recreate the guest.
      if (memberId !== null) await removeCoOrganizerRow(memberId);
      await removeGuestRow(guestId);
    },
    onMutate: ({ eventId, guestId, memberId }) => {
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) =>
          event.id === eventId
            ? {
                ...event,
                guests: event.guests.filter((guest) => guest.id !== guestId),
                coOrganizers: event.coOrganizers.filter((member) => member.id !== memberId),
              }
            : event,
        ),
      );
    },
    onError: (error) => {
      reportSupabaseError(error);
      void queryClient.invalidateQueries({ queryKey });
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  });
  const removeGuest = useCallback(
    // Never rejects: onError already reports and rolls back.
    (eventId: string, guestId: string, memberId: string | null = null) =>
      removeGuestMutation.mutateAsync({ eventId, guestId, memberId }).then(
        () => true,
        () => false,
      ),
    [removeGuestMutation],
  );

  /** Refetch the single event afterwards, same as the add flows: the member
   * triggers may confirm or link the guest row server-side. */
  const replaceWithFresh = useCallback(
    (fresh: AppEvent | null) => {
      if (fresh !== null) {
        queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
          current.map((event) => (event.id === fresh.id ? fresh : event)),
        );
      }
      void queryClient.invalidateQueries({ queryKey });
    },
    [queryClient, queryKey],
  );

  const updateGuestMutation = useMutation({
    mutationFn: async (vars: {
      eventId: string;
      guestId: string;
      name: string;
      phone: string | null;
      memberId: string | null;
    }) => {
      await updateGuestRow(vars.eventId, vars.guestId, vars.name, vars.phone, vars.memberId);
      return fetchEventById(vars.eventId);
    },
    onSuccess: replaceWithFresh,
  });
  const updateGuest = useCallback(
    async (eventId: string, guestId: string, name: string, phone: string | null, memberId: string | null) => {
      await updateGuestMutation.mutateAsync({ eventId, guestId, name, phone, memberId });
    },
    [updateGuestMutation],
  );

  const setGuestRoleMutation = useMutation({
    mutationFn: async (vars: {
      eventId: string;
      guest: { phone: string | null; name: string; userId: string | null };
      role: 'guest' | 'co_organizer';
      memberId: string | null;
    }) => {
      if (vars.role === 'guest') {
        // They stay on the list as a confirmed guest (nothing removes that row).
        if (vars.memberId !== null) await removeCoOrganizerRow(vars.memberId);
      } else if (vars.memberId === null) {
        // on_event_member_sync_guest confirms their guest row.
        await insertCoOrganizer(vars.eventId, vars.guest.phone, vars.guest.name, 'co_organizer', vars.guest.userId);
      }
      return fetchEventById(vars.eventId);
    },
    onSuccess: replaceWithFresh,
  });
  const setGuestRole = useCallback(
    async (
      eventId: string,
      guest: { phone: string | null; name: string; userId: string | null },
      role: 'guest' | 'co_organizer',
      memberId: string | null,
    ) => {
      await setGuestRoleMutation.mutateAsync({ eventId, guest, role, memberId });
    },
    [setGuestRoleMutation],
  );

  const deleteEventMutation = useMutation({
    mutationFn: (eventId: string) => deleteEventRow(eventId),
    onSuccess: (_data, eventId) => {
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.filter((event) => event.id !== eventId),
      );
      for (const category of ['social', 'details', 'contributions']) {
        queryClient.removeQueries({ queryKey: ['eventContent', category, eventId] });
      }
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const deleteEvent = useCallback(
    async (eventId: string): Promise<void> => {
      await deleteEventMutation.mutateAsync(eventId);
    },
    [deleteEventMutation],
  );

  /**
   * Refetches the single event after insert rather than patching optimistically:
   * the on_event_guest_insert trigger may have auto-linked guest_user_id server-
   * side, and there's no way to know that outcome ahead of the round trip.
   */
  const addGuestMutation = useMutation({
    mutationFn: async (vars: { eventId: string; email: string; name: string }) => {
      await insertGuestInvite(vars.eventId, vars.email, vars.name);
      return fetchEventById(vars.eventId);
    },
    onSuccess: (fresh) => {
      if (fresh === null) return;
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) => (event.id === fresh.id ? fresh : event)),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const addGuest = useCallback(
    async (eventId: string, email: string, name: string): Promise<void> => {
      await addGuestMutation.mutateAsync({ eventId, email, name });
    },
    [addGuestMutation],
  );

  /** Phone equivalent of addGuestMutation above — identical refetch-single-
   * event shape, same reasoning: the auto-link trigger may have linked
   * guest_user_id server-side and there's no way to know ahead of the round
   * trip. */
  const addGuestByPhoneMutation = useMutation({
    mutationFn: async (vars: { eventId: string; phone: string; name: string }) => {
      await insertGuestInvitePhone(vars.eventId, vars.phone, vars.name);
      return { phone: vars.phone, fresh: await fetchEventById(vars.eventId) };
    },
    onSuccess: ({ fresh }) => {
      if (fresh === null) return;
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) => (event.id === fresh.id ? fresh : event)),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const addGuestByPhone = useCallback(
    async (eventId: string, phone: string, name: string): Promise<Guest | null> => {
      const { fresh } = await addGuestByPhoneMutation.mutateAsync({ eventId, phone, name });
      return fresh?.guests.find((guest) => guest.phone === phone) ?? null;
    },
    [addGuestByPhoneMutation],
  );

  /** Batch equivalent of addGuestByPhoneMutation — same refetch-single-event
   * shape, one round trip for the whole batch via the upsert RPC rather than
   * N inserts. */
  const addGuestsBatchMutation = useMutation({
    mutationFn: async (vars: { eventId: string; guests: BulkGuestEntry[] }) => {
      await upsertGuestInvitesBatch(vars.eventId, vars.guests);
      return fetchEventById(vars.eventId);
    },
    onSuccess: (fresh) => {
      if (fresh === null) return;
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) => (event.id === fresh.id ? fresh : event)),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const addGuestsBatch = useCallback(
    async (eventId: string, guests: BulkGuestEntry[]): Promise<void> => {
      await addGuestsBatchMutation.mutateAsync({ eventId, guests });
    },
    [addGuestsBatchMutation],
  );

  const markWhatsAppSentMutation = useMutation({
    mutationFn: ({ guestId }: { eventId: string; guestId: string }) => markGuestWhatsAppSent(guestId),
    onMutate: ({ eventId, guestId }) => {
      const sentAt = new Date().toISOString();
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) =>
          event.id === eventId
            ? {
                ...event,
                guests: event.guests.map((guest) =>
                  guest.id === guestId ? { ...guest, whatsappSentAt: sentAt } : guest,
                ),
              }
            : event,
        ),
      );
    },
    onError: (error) => {
      reportSupabaseError(error);
      void queryClient.invalidateQueries({ queryKey });
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  });
  const markWhatsAppSent = useCallback(
    async (eventId: string, guestId: string): Promise<void> => {
      await markWhatsAppSentMutation.mutateAsync({ eventId, guestId });
    },
    [markWhatsAppSentMutation],
  );

  const isPrimaryOwner = useCallback(
    (event: AppEvent | undefined) => event !== undefined && user !== null && event.owner_id === user.id,
    [user],
  );

  const isOwner = useCallback(
    (event: AppEvent | undefined) =>
      isPrimaryOwner(event) ||
      (event !== undefined &&
        user !== null &&
        event.coOrganizers.some((member) => member.role === 'co_organizer' && member.userId === user.id)),
    [isPrimaryOwner, user],
  );

  const isRestaurant = useCallback(
    (event: AppEvent | undefined) =>
      event !== undefined &&
      user !== null &&
      event.coOrganizers.some((member) => member.role === 'restaurant' && member.userId === user.id),
    [user],
  );

  const isVenueManager = useCallback(
    (event: AppEvent | undefined) => isOwner(event) || isRestaurant(event),
    [isOwner, isRestaurant],
  );

  // Refetch rather than patch: the insert trigger may link user_id server-side.
  const addCoOrganizerMutation = useMutation({
    mutationFn: async (vars: {
      eventId: string;
      phone: string;
      name: string;
      role: 'co_organizer' | 'restaurant';
    }) => {
      await insertCoOrganizer(vars.eventId, vars.phone, vars.name, vars.role);
      return fetchEventById(vars.eventId);
    },
    onSuccess: (fresh) => {
      if (fresh !== null) {
        queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
          current.map((event) => (event.id === fresh.id ? fresh : event)),
        );
      }
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const addCoOrganizer = useCallback(
    async (eventId: string, phone: string, name: string, role: 'co_organizer' | 'restaurant'): Promise<void> => {
      await addCoOrganizerMutation.mutateAsync({ eventId, phone, name, role });
    },
    [addCoOrganizerMutation],
  );

  const myCoOrganizerRole = useCallback(
    (event: AppEvent | undefined) => {
      if (event === undefined || user === null) return null;
      const member = event.coOrganizers.find((m) => m.userId === user.id);
      if (member === undefined) return null;
      if (member.role === 'restaurant') return 'restaurant';
      return member.relation ?? 'co_organizer';
    },
    [user],
  );

  const removeCoOrganizerMutation = useMutation({
    mutationFn: ({ memberId }: { eventId: string; memberId: string }) => removeCoOrganizerRow(memberId),
    onSuccess: (_data, { eventId, memberId }) => {
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) =>
          event.id === eventId
            ? { ...event, coOrganizers: event.coOrganizers.filter((member) => member.id !== memberId) }
            : event,
        ),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const removeCoOrganizer = useCallback(
    async (eventId: string, memberId: string): Promise<void> => {
      await removeCoOrganizerMutation.mutateAsync({ eventId, memberId });
    },
    [removeCoOrganizerMutation],
  );

  const respondToInviteMutation = useMutation({
    mutationFn: (vars: { eventId: string; status: Exclude<RsvpStatus, 'pending'>; plusOne?: boolean }) => {
      if (user === null) throw new Error('Not signed in.');
      return respondToInviteRow(vars.eventId, user.id, displayName ?? user.label, vars.status, vars.plusOne);
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['spontaneous', vars.eventId] });
    },
    onError: (error) => {
      // guard_spot_limit (20261022000002_spontaneous_events.sql): no spots left.
      if (supabaseErrorMessage(error).includes('event_full')) {
        showDialog({ title: i18n.t('spontaneous.fullTitle'), message: i18n.t('spontaneous.fullBody') });
        return;
      }
      reportSupabaseError(error);
    },
  });
  const respondToInvite = useCallback(
    (eventId: string, status: Exclude<RsvpStatus, 'pending'>, plusOne?: boolean) =>
      respondToInviteMutation.mutate({ eventId, status, plusOne }),
    [respondToInviteMutation],
  );

  const updateDietaryMutation = useMutation({
    mutationFn: (vars: { eventId: string; preferences: string[] }) => {
      if (user === null) throw new Error('Not signed in.');
      return updateDietaryPreferencesRow(vars.eventId, user.id, vars.preferences);
    },
    onMutate: ({ eventId, preferences }) => {
      // Optimistic: RLS already limits a non-organizer's event.guests to just
      // their own row, so index 0 is "my" row — same convention used
      // throughout (myRsvp, myInvitations).
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) =>
          event.id === eventId
            ? {
                ...event,
                guests: event.guests.map((guest, index) =>
                  index === 0 ? { ...guest, dietaryPreferences: preferences } : guest,
                ),
              }
            : event,
        ),
      );
    },
    // The optimistic onMutate patch above already covers the common case
    // instantly, but this still confirms against the server on success — a
    // stale RLS-rejected write would otherwise look applied locally forever
    // with nothing to correct it until the next unrelated refetch.
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
    onError: (error) => {
      reportSupabaseError(error);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const updateMyDietaryPreferences = useCallback(
    (eventId: string, preferences: string[]) =>
      updateDietaryMutation.mutate({ eventId, preferences }),
    [updateDietaryMutation],
  );

  const updateMenuChoiceMutation = useMutation({
    mutationFn: (vars: { eventId: string; menuOptionId: string | null }) => {
      if (user === null) throw new Error('Not signed in.');
      return updateMenuChoiceRow(vars.eventId, user.id, vars.menuOptionId);
    },
    // Optimistic, on my own row (a co-organizer sees the whole list, so not index 0).
    onMutate: ({ eventId, menuOptionId }) => {
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) =>
          event.id === eventId
            ? {
                ...event,
                guests: event.guests.map((guest) => (guest.userId === user?.id ? { ...guest, menuOptionId } : guest)),
              }
            : event,
        ),
      );
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
    onError: (error) => {
      // menu_choice_closed is an expected rejection (deadline passed while the
      // screen was open), not a bug; the refetch below restores the real pick.
      if (!(error instanceof Object && 'message' in error && error.message === 'menu_choice_closed')) {
        reportSupabaseError(error);
      }
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const updateMyMenuChoice = useCallback(
    (eventId: string, menuOptionId: string | null) => updateMenuChoiceMutation.mutate({ eventId, menuOptionId }),
    [updateMenuChoiceMutation],
  );

  const setPlanTierMutation = useMutation({
    mutationFn: (vars: { eventId: string; planTier: string }) =>
      setEventPlanTierRow(vars.eventId, vars.planTier),
    onSuccess: (_result, { eventId, planTier }) => {
      const purchasedAt = new Date().toISOString();
      queryClient.setQueryData<AppEvent[]>(queryKey, (current = []) =>
        current.map((event) =>
          event.id === eventId ? { ...event, planTier, planPurchasedAt: purchasedAt } : event,
        ),
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const setPlanTier = useCallback(
    async (eventId: string, planTier: string): Promise<void> => {
      await setPlanTierMutation.mutateAsync({ eventId, planTier });
    },
    [setPlanTierMutation],
  );

  return {
    events,
    hydrated,
    getEvent,
    createEvent,
    updateEvent,
    respondToInvite,
    removeGuest,
    updateGuest,
    setGuestRole,
    deleteEvent,
    addGuest,
    addGuestByPhone,
    addGuestsBatch,
    markWhatsAppSent,
    updateMyDietaryPreferences,
    updateMyMenuChoice,
    setPlanTier,
    isOwner,
    isPrimaryOwner,
    isRestaurant,
    isVenueManager,
    addCoOrganizer,
    removeCoOrganizer,
    myCoOrganizerRole,
  };
}
