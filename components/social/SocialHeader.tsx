"use client";

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import Avatar from './Avatar';
import { useLongPress } from './useLongPress';
import { useSocial } from '../../context/SocialContext';
import { MenuIcon, TrophyIcon } from '../ui-icons';
import {
  avatarGradient,
  avatarText,
  hasStory,
  moodOf,
  partyPhotoUrl,
  rankLabel,
  rankMedal,
  tableName,
  type LeaderboardEntry,
} from '../../utils/social';

const CIRCLE = 54;

function StoryCircle({ entry }: { entry: LeaderboardEntry }) {
  const { isUnseen, openStories, startGift } = useSocial();
  const press = useLongPress(() => startGift(entry), () => openStories(entry.idTable));
  const ring = hasStory(entry) ? (isUnseen(entry) ? 'unseen' : 'seen') : 'none';
  const mood = moodOf(entry.mood);

  return (
    <li className="shrink-0">
      <button
        type="button"
        {...press}
        aria-label={`${tableName(entry)}${entry.rank ? `, ${entry.rank}. mesto` : ''}. Dodirni za status, drži za poklon.`}
        className="flex w-[66px] select-none flex-col items-center gap-1 [-webkit-touch-callout:none] active:scale-95 transition-transform"
      >
        <Avatar
          table={entry}
          size={CIRCLE}
          ring={ring === 'none' ? 'blank' : ring}
          showRank
          badge={mood && (
            <span aria-hidden className="absolute -left-0.5 -top-0.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-[var(--panel-strong)] text-[12px] leading-none">
              {mood.emoji}
            </span>
          )}
          className={ring === 'none' ? 'opacity-90' : ''}
        />
        <span className={`w-full truncate text-center text-[12px] leading-tight ${ring === 'unseen' ? 'font-semibold text-[var(--text)]' : 'font-medium text-[var(--text-soft)]'}`}>
          {tableName(entry)}
        </span>
      </button>
    </li>
  );
}

// Own table: just the picture with a plus, so the strip has room for more statuses.
function OwnPill() {
  const { ownEntry, currentTableId, unreadGiftCount, openLeaderboard } = useSocial();
  const own = ownEntry ?? { idTable: Number(currentTableId) || 0, username: null, party_photo: null, rank: null, description: null, mood: null };

  return (
    <button
      type="button"
      onClick={() => openLeaderboard({ tableId: own.idTable })}
      aria-label={`Moj profil i rang lista${own.rank ? `, ${own.rank}. mesto` : ''}${unreadGiftCount ? `, ${unreadGiftCount} novih poklona` : ''}`}
      // Frosted glass: the statuses scroll underneath it.
      style={{ background: 'color-mix(in srgb, var(--panel) 62%, transparent)' }}
      className="relative flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] shadow-[var(--soft-shadow)] backdrop-blur-xl backdrop-saturate-150 transition-transform active:scale-95"
    >
      <Avatar
        table={own}
        size={50}
        badge={(
          <span aria-hidden className="absolute -bottom-1 -right-1 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-[var(--blue)] text-[15px] font-bold leading-none text-white">
            +
          </span>
        )}
      />
      {unreadGiftCount > 0 && (
        <span aria-hidden className="absolute -right-2 -top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-pink-600 px-1 text-[11px] font-bold tabular-nums text-white">
          <span className="absolute inset-0 animate-ping rounded-full bg-pink-500 opacity-40" />
          🎁{unreadGiftCount > 9 ? '9+' : unreadGiftCount}
        </span>
      )}
    </button>
  );
}

function CollapsedStrip() {
  const { storyEntries, loaded, openLeaderboard } = useSocial();
  const pillRef = useRef<HTMLDivElement>(null);
  // The strip spans the full width; it starts right of the pill and scrolls under it.
  const [pillWidth, setPillWidth] = useState(150);

  useEffect(() => {
    const pill = pillRef.current;
    if (!pill) return;
    const observer = new ResizeObserver(() => setPillWidth(pill.offsetWidth));
    observer.observe(pill);
    return () => observer.disconnect();
  }, []);

  // Circles fade out as they slide under the pill, and at the right edge.
  const stripMask = `linear-gradient(to right, transparent ${pillWidth - 8}px, black ${pillWidth + 22}px, black calc(100% - 24px), transparent)`;

  return (
    <div className="relative">
      <div ref={pillRef} className="absolute left-3 top-0 z-10 flex h-[62px] items-center gap-1">
        <button
          type="button"
          onClick={() => openLeaderboard({ focus: 'list' })}
          aria-label="Rang lista"
          className="flex h-[62px] w-9 shrink-0 items-center justify-center rounded-full text-[var(--text)] transition-transform active:scale-90"
        >
          <MenuIcon size={24} />
        </button>
        <OwnPill />
      </div>
      <div
        data-swipe-ignore
        className="no-scrollbar overflow-x-auto"
        style={{
          touchAction: 'pan-x',
          paddingLeft: pillWidth + 12 + 8,
          paddingRight: 12,
          maskImage: stripMask,
          WebkitMaskImage: stripMask,
        }}
      >
        <ul aria-label="Statusi stolova" className="flex w-max gap-1.5">
          {!loaded && Array.from({ length: 4 }).map((_, index) => (
            <li key={index} aria-hidden className="flex w-[66px] shrink-0 flex-col items-center gap-1.5">
              <div className="h-[62px] w-[62px] animate-pulse rounded-full bg-[var(--panel-2)]" />
              <div className="h-2.5 w-10 animate-pulse rounded-full bg-[var(--panel-2)]" />
            </li>
          ))}
          {loaded && storyEntries.map((entry) => <StoryCircle key={entry.idTable} entry={entry} />)}
          {loaded && storyEntries.length === 0 && (
            <li className="flex h-[62px] items-center pl-1 text-[13px] font-medium leading-snug text-[var(--text-soft)]">
              Još niko nije aktivan.<br />Budi prvi!
            </li>
          )}
          {loaded && (
            <li className="shrink-0">
              <button
                type="button"
                onClick={() => openLeaderboard({ focus: 'list' })}
                className="flex w-[66px] flex-col items-center gap-1 transition-transform active:scale-95"
              >
                <span className="flex h-[62px] w-[62px] items-center justify-center rounded-full border border-dashed border-[var(--line-strong)] bg-[var(--panel-2)] text-[var(--blue)]">
                  <TrophyIcon size={22} />
                </span>
                <span className="text-[12px] font-semibold leading-tight text-[var(--blue)]">Svi →</span>
              </button>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Expanded strip: pulled down at the top of the page, the circles become tall
// cards with the picture, like stories on Facebook. Same taps and holds.
// ---------------------------------------------------------------------------
const CARD_W = 100;
const CARD_H = 168;

function StoryCard({ entry }: { entry: LeaderboardEntry }) {
  const { isUnseen, openStories, startGift } = useSocial();
  const press = useLongPress(() => startGift(entry), () => openStories(entry.idTable));
  const photo = partyPhotoUrl(entry.party_photo);
  const mood = moodOf(entry.mood);
  const unseen = hasStory(entry) && isUnseen(entry);
  const medal = rankMedal(entry.rank);

  return (
    <li className="shrink-0">
      <button
        type="button"
        {...press}
        aria-label={`${tableName(entry)}${entry.rank ? `, ${entry.rank}. mesto` : ''}. Dodirni za status, drži za poklon.`}
        className={`relative block select-none overflow-hidden rounded-2xl text-left [-webkit-touch-callout:none] transition-transform active:scale-[0.97] ${
          unseen ? 'ring-[2.5px] ring-pink-500 ring-offset-2 ring-offset-[var(--app-bg)]' : ''
        }`}
        style={{ width: CARD_W, height: CARD_H, background: avatarGradient(entry.idTable) }}
      >
        {photo ? (
          <Image fill src={photo} alt="" sizes={`${CARD_W}px`} className="object-cover" draggable={false} />
        ) : (
          <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[40px] font-bold text-white/90">
            {mood?.emoji ?? avatarText(entry)}
          </span>
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/75" />
        <span
          aria-hidden
          className="absolute left-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-black/50 px-1 text-[12px] font-bold tabular-nums text-white backdrop-blur-sm"
        >
          {entry.idTable}
        </span>
        {entry.rank != null && (
          <span className="absolute right-1.5 top-1.5 text-[17px] font-bold leading-none text-white drop-shadow">
            {medal ?? <span className="rounded-full bg-black/45 px-1.5 py-0.5 text-[11px] tabular-nums backdrop-blur-sm">{rankLabel(entry.rank)}</span>}
          </span>
        )}
        <span className="absolute inset-x-2 bottom-2 text-[13px] font-semibold leading-tight text-white drop-shadow">
          {mood && <span aria-hidden className="mr-0.5">{mood.emoji}</span>}
          <span className="line-clamp-2">{tableName(entry)}</span>
        </span>
      </button>
    </li>
  );
}

function OwnCard() {
  const { ownEntry, currentTableId, unreadGiftCount, openLeaderboard } = useSocial();
  const own = ownEntry ?? { idTable: Number(currentTableId) || 0, username: null, party_photo: null, rank: null, description: null, mood: null };
  const photo = partyPhotoUrl(own.party_photo);

  return (
    <li className="shrink-0">
      <button
        type="button"
        onClick={() => openLeaderboard({ tableId: own.idTable })}
        aria-label={`Moj profil i rang lista${unreadGiftCount ? `, ${unreadGiftCount} novih poklona` : ''}`}
        className="relative flex flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] transition-transform active:scale-[0.97]"
        style={{ width: CARD_W, height: CARD_H }}
      >
        <span className="relative block h-[112px] w-full shrink-0" style={{ background: avatarGradient(own.idTable) }}>
          {photo ? (
            <Image fill src={photo} alt="" sizes={`${CARD_W}px`} className="object-cover" />
          ) : (
            <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[34px] font-bold text-white/90">
              {avatarText(own)}
            </span>
          )}
        </span>
        <span aria-hidden className="absolute left-1/2 top-[112px] flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-[var(--panel-strong)] bg-[var(--blue)] text-[20px] font-bold leading-none text-white">
          +
        </span>
        <span className="flex flex-1 items-end justify-center pb-2.5 text-[13px] font-semibold text-[var(--text)]">
          Moj profil
        </span>
        {unreadGiftCount > 0 && (
          <span aria-hidden className="absolute right-1.5 top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-pink-600 px-1 text-[11px] font-bold tabular-nums text-white">
            🎁{unreadGiftCount > 9 ? '9+' : unreadGiftCount}
          </span>
        )}
      </button>
    </li>
  );
}

function ExpandedStrip() {
  const { storyEntries, loaded, openLeaderboard } = useSocial();

  return (
    <div data-swipe-ignore className="no-scrollbar overflow-x-auto px-3 py-1.5" style={{ touchAction: 'pan-x' }}>
      <ul aria-label="Statusi stolova" className="flex w-max gap-2">
        <OwnCard />
        {!loaded && Array.from({ length: 3 }).map((_, index) => (
          <li key={index} aria-hidden className="shrink-0 animate-pulse rounded-2xl bg-[var(--panel-2)]" style={{ width: CARD_W, height: CARD_H }} />
        ))}
        {storyEntries.map((entry) => <StoryCard key={entry.idTable} entry={entry} />)}
        <li className="shrink-0">
          <button
            type="button"
            onClick={() => openLeaderboard({ focus: 'list' })}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--panel-2)] text-[13px] font-semibold text-[var(--blue)] transition-transform active:scale-[0.97]"
            style={{ width: CARD_W, height: CARD_H }}
          >
            <TrophyIcon size={26} />
            Rang lista →
          </button>
        </li>
      </ul>
    </div>
  );
}

const COLLAPSED_H = 81;
const EXPANDED_H = CARD_H + 12;
const BADGE_ROOM = 8;
// Pull distance at which the cards are fully open.
const PULL_FULL = 130;
const SPRING = { type: 'spring', stiffness: 420, damping: 42, mass: 0.9 } as const;

// One value drives everything: 0 = circles, 1 = cards. The finger sets it
// directly while pulling at the top, a spring settles it on release, and
// scrolling the page down folds the cards back to circles.
function useStripProgress() {
  const progress = useMotionValue(1);
  const openRef = useRef(true);

  const settle = useCallback((open: boolean) => {
    openRef.current = open;
    animate(progress, open ? 1 : 0, SPRING);
  }, [progress]);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let pulling = false;
    const blocked = (target: EventTarget | null) =>
      target instanceof Element && !!target.closest('#cart-container, [role="dialog"], [data-sonner-toaster]');

    const onStart = (event: TouchEvent) => {
      start = null;
      pulling = false;
      if (openRef.current || event.touches.length !== 1 || window.scrollY > 1 || blocked(event.target)) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!pulling) {
        // Decide once: a mostly vertical pull down at the top of the page.
        if (Math.hypot(dx, dy) < 6) return;
        if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 1) {
          start = null;
          return;
        }
        pulling = true;
        progress.stop();
      }
      // A little resistance, like a rubber band, then it follows the finger.
      progress.set(Math.max(0, Math.min(1, dy / PULL_FULL)));
    };
    const onEnd = () => {
      if (pulling) {
        const open = progress.get() > 0.4;
        settle(open);
        if (open) navigator.vibrate?.(10);
      }
      start = null;
      pulling = false;
    };
    const onScroll = () => {
      if (openRef.current && window.scrollY > 8) settle(false);
    };
    const onWheel = (event: WheelEvent) => {
      if (window.scrollY > 1 || blocked(event.target)) return;
      if (!openRef.current && event.deltaY < -30) settle(true);
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onWheel);
    };
  }, [progress, settle]);

  return progress;
}

function useIsOpen(progress: MotionValue<number>) {
  const [open, setOpen] = useState(progress.get() > 0.5);
  useMotionValueEvent(progress, 'change', (value) => {
    const next = value > 0.5;
    setOpen((current) => (current === next ? current : next));
  });
  return open;
}

export default function SocialHeader() {
  const progress = useStripProgress();
  const open = useIsOpen(progress);

  // The header grows with the value, so the menu below moves with the finger.
  const height = useTransform(progress, [0, 1], [COLLAPSED_H + BADGE_ROOM, EXPANDED_H + BADGE_ROOM]);
  const circlesOpacity = useTransform(progress, [0, 0.45], [1, 0]);
  const circlesY = useTransform(progress, [0, 1], [0, 24]);
  const cardsOpacity = useTransform(progress, [0.15, 0.7], [0, 1]);
  const cardsScale = useTransform(progress, [0, 1], [0.82, 1]);

  return (
    // Clipped, so the two layers never spill over the search bar while they cross-fade.
    <motion.div className="relative -mx-3 -mt-2 overflow-hidden" style={{ height }}>
      <motion.div
        className="absolute inset-x-0"
        aria-hidden={open}
        style={{ top: BADGE_ROOM, opacity: circlesOpacity, y: circlesY, pointerEvents: open ? 'none' : 'auto' }}
      >
        <CollapsedStrip />
      </motion.div>
      <motion.div
        className="absolute inset-x-0"
        aria-hidden={!open}
        style={{
          top: BADGE_ROOM - 6,
          opacity: cardsOpacity,
          scale: cardsScale,
          transformOrigin: '0% 0%',
          pointerEvents: open ? 'auto' : 'none',
        }}
      >
        <ExpandedStrip />
      </motion.div>
    </motion.div>
  );
}
