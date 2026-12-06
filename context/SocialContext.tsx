"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { supabase } from '../utils/supabase/client';
import { STORAGE_GIFTING_NAME, STORAGE_GIFTING_TO, STORAGE_SESSION_TOKEN, STORAGE_TABLE_UUID } from '../utils/storageKeys';
import { notifySessionExpired, readFunctionError } from '../utils/functionError';
import {
  hasStory,
  tableName,
  type GiftMessage,
  type LeaderboardEntry,
  type ReactionKey,
  type SentGift,
} from '../utils/social';
import { GiftToast, ReactionToast } from '../components/social/SocialToasts';

const SEEN_STORIES_KEY = '_st1';
const READ_GIFTS_KEY = '_st2';
const KNOWN_EVENTS_KEY = '_st3';
const POLL_MS = 30_000;
const MIN_FETCH_GAP_MS = 2_500;

export type LeaderboardOpenRequest = {
  tableId?: number;
  view?: 'profile' | 'messages';
  focus?: 'list';
};

type SocialContextValue = {
  currentTableId: string;
  entries: LeaderboardEntry[];
  ownEntry: LeaderboardEntry | null;
  /** Other active tables, best rank first: the header strip and the story viewer. */
  storyEntries: LeaderboardEntry[];
  messages: GiftMessage[];
  sentGifts: SentGift[];
  unreadGiftCount: number;
  loaded: boolean;
  refresh: () => void;
  /** Shows a change to the own profile at once; returns a function that undoes it. */
  patchOwn: (changes: OwnProfilePatch) => () => void;
  markGiftsRead: () => void;
  isUnseen: (entry: LeaderboardEntry) => boolean;
  markSeen: (entry: LeaderboardEntry) => void;
  react: (idOrder: number, reaction: ReactionKey) => Promise<boolean>;
  startGift: (entry: Pick<LeaderboardEntry, 'idTable' | 'username'>) => void;
  openLeaderboard: (request?: LeaderboardOpenRequest) => void;
  storyViewerStart: number | null;
  openStories: (idTable: number) => void;
  closeStories: () => void;
};

export type OwnProfilePatch = Partial<Pick<LeaderboardEntry, 'username' | 'description' | 'mood'>>;

const SocialContext = createContext<SocialContextValue | null>(null);

function readJsonStorage<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function SocialProvider({ currentTableId, children }: { currentTableId: string; children: ReactNode }) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [messages, setMessages] = useState<GiftMessage[]>([]);
  const [sentGifts, setSentGifts] = useState<SentGift[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Rendered only after the client-side login check, so storage is there.
  const [seen, setSeen] = useState<Record<string, string>>(() =>
    typeof window === 'undefined' ? {} : readJsonStorage(localStorage, SEEN_STORIES_KEY, {}));
  const [readGiftIds, setReadGiftIds] = useState<number[]>(() =>
    typeof window === 'undefined' ? [] : readJsonStorage(localStorage, READ_GIFTS_KEY, []));
  const [storyViewerStart, setStoryViewerStart] = useState<number | null>(null);

  const lastFetchRef = useRef(0);
  const fetchTimerRef = useRef(0);
  const inFlightRef = useRef(false);
  const pendingRef = useRef(false);
  const entriesRef = useRef<LeaderboardEntry[]>([]);
  const messagesRef = useRef<GiftMessage[]>([]);

  const openLeaderboard = useCallback((request: LeaderboardOpenRequest = {}) => {
    window.dispatchEvent(new CustomEvent<LeaderboardOpenRequest>('open-leaderboard', { detail: request }));
  }, []);

  const react = useCallback(async (idOrder: number, reaction: ReactionKey) => {
    const tableSessionToken = sessionStorage.getItem(STORAGE_SESSION_TOKEN);
    if (!tableSessionToken) {
      notifySessionExpired();
      return false;
    }

    const previous = messagesRef.current.find((message) => message.idOrder === idOrder)?.reaction ?? null;
    setMessages((current) => current.map((message) =>
      message.idOrder === idOrder ? { ...message, reaction } : message,
    ));

    const { error } = await supabase.functions.invoke('react-to-gift', {
      body: { tableSessionToken, idOrder, reaction },
    });
    if (!error) return true;

    setMessages((current) => current.map((message) =>
      message.idOrder === idOrder ? { ...message, reaction: previous } : message,
    ));
    const failure = await readFunctionError(error);
    if (failure.status === 401) notifySessionExpired();
    else toast.error('Reakcija nije poslata. Pokušajte ponovo.');
    return false;
  }, []);

  // Toasts for gifts and reactions that arrived since the last read. The
  // first read of a session only records what is already there.
  const announce = useCallback((nextMessages: GiftMessage[], nextSent: SentGift[]) => {
    const known = readJsonStorage<{ gifts: number[]; reactions: Record<string, string> } | null>(
      sessionStorage, KNOWN_EVENTS_KEY, null,
    );
    const nextKnown = {
      gifts: nextMessages.map((message) => message.idOrder),
      reactions: Object.fromEntries(
        nextSent.filter((gift) => gift.reaction).map((gift) => [String(gift.idOrder), gift.reaction as string]),
      ),
    };
    sessionStorage.setItem(KNOWN_EVENTS_KEY, JSON.stringify(nextKnown));
    if (!known) return;

    const knownGifts = new Set(known.gifts);
    nextMessages
      .filter((message) => !knownGifts.has(message.idOrder))
      .slice(0, 3)
      .forEach((message) => {
        const sender = entriesRef.current.find((entry) => entry.idTable === message.senderTable?.idTable) ?? null;
        toast.custom((id) => (
          <GiftToast
            message={message}
            sender={sender}
            onReact={async (reaction) => {
              toast.dismiss(id);
              const ok = await react(message.idOrder, reaction);
              if (ok) toast.success('Reakcija poslata', { duration: 1800 });
            }}
            onOpen={() => {
              toast.dismiss(id);
              openLeaderboard({ view: 'messages' });
            }}
          />
        ), { duration: 10_000 });
        navigator.vibrate?.([30, 40, 30]);
      });

    nextSent
      .filter((gift) => gift.reaction && known.reactions[String(gift.idOrder)] !== gift.reaction)
      .slice(0, 3)
      .forEach((gift) => {
        const recipient = entriesRef.current.find((entry) => entry.idTable === gift.recipientTable?.idTable) ?? null;
        toast.custom(() => <ReactionToast gift={gift} recipient={recipient} />, { duration: 6_000 });
      });
  }, [openLeaderboard, react]);

  const fetchNow = useCallback(async () => {
    const tableSessionToken = sessionStorage.getItem(STORAGE_SESSION_TOKEN);
    if (!tableSessionToken) return;
    if (inFlightRef.current) {
      pendingRef.current = true;
      return;
    }
    inFlightRef.current = true;
    lastFetchRef.current = Date.now();

    try {
      const { data, error } = await supabase.functions.invoke('leaderboard-data', {
        body: { tableSessionToken },
      });
      if (error) {
        if ((await readFunctionError(error)).status === 401) notifySessionExpired();
        return;
      }
      if (!data) return;

      const nextEntries: LeaderboardEntry[] = (data.leaderboard ?? []).map((entry: LeaderboardEntry) => ({
        ...entry,
        titles: entry.titles ?? [],
        rank: entry.rank ?? null,
        active: entry.active ?? true,
      }));
      const nextMessages: GiftMessage[] = data.messages ?? [];
      const nextSent: SentGift[] = data.sentGifts ?? [];

      entriesRef.current = nextEntries;
      messagesRef.current = nextMessages;
      setEntries(nextEntries);
      setMessages(nextMessages);
      setSentGifts(nextSent);
      setLoaded(true);
      announce(nextMessages, nextSent);
    } finally {
      inFlightRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        window.clearTimeout(fetchTimerRef.current);
        fetchTimerRef.current = window.setTimeout(() => void fetchNowRef.current(), MIN_FETCH_GAP_MS);
      }
    }
  }, [announce]);
  const fetchNowRef = useRef(fetchNow);
  useEffect(() => {
    fetchNowRef.current = fetchNow;
  }, [fetchNow]);

  // Collapses bursts of pings into one read, at most one per MIN_FETCH_GAP_MS.
  const refresh = useCallback((delay = 300) => {
    window.clearTimeout(fetchTimerRef.current);
    const wait = Math.max(delay, lastFetchRef.current + MIN_FETCH_GAP_MS - Date.now());
    fetchTimerRef.current = window.setTimeout(() => void fetchNow(), wait);
  }, [fetchNow]);

  useEffect(() => {
    if (!currentTableId) return;
    void fetchNow();
    const interval = window.setInterval(() => void fetchNow(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh(0);
    };
    const onRefresh = () => refresh(0);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('leaderboard-refresh', onRefresh);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(fetchTimerRef.current);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('leaderboard-refresh', onRefresh);
    };
  }, [currentTableId, fetchNow, refresh]);

  useEffect(() => {
    if (!currentTableId) return;
    const tableUuid = sessionStorage.getItem(STORAGE_TABLE_UUID);

    const leaderboardChannel = supabase
      .channel('leaderboard', { config: { private: false } })
      .on('broadcast', { event: 'refresh' }, () => refresh(1200))
      .subscribe();

    const giftsChannel = tableUuid
      ? supabase
        .channel(`gifts:${tableUuid}`, { config: { private: false } })
        .on('broadcast', { event: 'gift' }, () => refresh(0))
        .on('broadcast', { event: 'reaction' }, () => refresh(0))
        .subscribe()
      : null;

    return () => {
      void supabase.removeChannel(leaderboardChannel);
      if (giftsChannel) void supabase.removeChannel(giftsChannel);
    };
  }, [currentTableId, refresh]);

  const isUnseen = useCallback((entry: LeaderboardEntry) =>
    hasStory(entry) && seen[String(entry.idTable)] !== (entry.updatedAt ?? ''),
  [seen]);

  const markSeen = useCallback((entry: LeaderboardEntry) => {
    setSeen((current) => {
      const stamp = entry.updatedAt ?? '';
      if (current[String(entry.idTable)] === stamp) return current;
      const next = { ...current, [String(entry.idTable)]: stamp };
      localStorage.setItem(SEEN_STORIES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const markGiftsRead = useCallback(() => {
    setReadGiftIds((current) => {
      const next = Array.from(new Set([...messages.map((message) => message.idOrder), ...current])).slice(0, 300);
      localStorage.setItem(READ_GIFTS_KEY, JSON.stringify(next));
      return next;
    });
  }, [messages]);

  const startGift = useCallback((entry: Pick<LeaderboardEntry, 'idTable' | 'username'>) => {
    if (String(entry.idTable) === currentTableId) return;
    const name = tableName(entry);
    localStorage.setItem(STORAGE_GIFTING_TO, String(entry.idTable));
    localStorage.setItem(STORAGE_GIFTING_NAME, name);
    window.dispatchEvent(new CustomEvent('gifting-changed'));
    window.dispatchEvent(new CustomEvent('toggle-leaderboard', { detail: false }));
    setStoryViewerStart(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    navigator.vibrate?.(15);
    toast(`🎁 Biraš piće za ${name}`, { description: 'Dodaj piće u korpu i napiši poruku.', duration: 3500 });
  }, [currentTableId]);

  const patchOwn = useCallback((changes: OwnProfilePatch) => {
    const keys = Object.keys(changes) as (keyof OwnProfilePatch)[];
    const own = entriesRef.current.find((entry) => String(entry.idTable) === currentTableId);
    const previous: OwnProfilePatch = {};
    if (own) for (const key of keys) (previous as Record<string, unknown>)[key] = own[key];

    const apply = (values: OwnProfilePatch) => {
      const next = entriesRef.current.map((entry) =>
        String(entry.idTable) === currentTableId ? { ...entry, ...values } : entry,
      );
      entriesRef.current = next;
      setEntries(next);
    };
    apply(changes);
    // Only undoes the fields that still hold this change, so a newer one survives.
    return () => {
      const now = entriesRef.current.find((entry) => String(entry.idTable) === currentTableId);
      if (!now) return;
      const back: OwnProfilePatch = {};
      for (const key of keys) {
        if (now[key] === changes[key]) (back as Record<string, unknown>)[key] = previous[key];
      }
      apply(back);
    };
  }, [currentTableId]);

  const ownEntry = useMemo(
    () => entries.find((entry) => String(entry.idTable) === currentTableId) ?? null,
    [entries, currentTableId],
  );
  const storyEntries = useMemo(
    () => entries.filter((entry) => entry.active && String(entry.idTable) !== currentTableId),
    [entries, currentTableId],
  );
  const unreadGiftCount = useMemo(() => {
    const read = new Set(readGiftIds);
    return messages.filter((message) => !read.has(message.idOrder)).length;
  }, [messages, readGiftIds]);

  const value = useMemo<SocialContextValue>(() => ({
    currentTableId,
    entries,
    ownEntry,
    storyEntries,
    messages,
    sentGifts,
    unreadGiftCount,
    loaded,
    refresh: () => refresh(0),
    patchOwn,
    markGiftsRead,
    isUnseen,
    markSeen,
    react,
    startGift,
    openLeaderboard,
    storyViewerStart,
    openStories: setStoryViewerStart,
    closeStories: () => setStoryViewerStart(null),
  }), [currentTableId, entries, ownEntry, storyEntries, messages, sentGifts, unreadGiftCount, loaded, refresh, patchOwn, markGiftsRead, isUnseen, markSeen, react, startGift, openLeaderboard, storyViewerStart]);

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial() {
  const value = useContext(SocialContext);
  if (!value) throw new Error('useSocial must be used inside SocialProvider');
  return value;
}
