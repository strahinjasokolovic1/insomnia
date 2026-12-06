"use client";

import Image from 'next/image';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type MotionValue,
} from 'motion/react';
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

// The header strip is one set of tiles that morph with a single value:
// 0 = small circles, 1 = tall picture cards. Each tile grows in width,
// height and corner radius, and the header grows with it, so the menu below
// moves exactly as far as the tiles stretch. Nothing is swapped or clipped.

const TILE = {
  w: [62, 104] as [number, number],
  h: [62, 172] as [number, number],
  outerRadius: [31, 18] as [number, number],
  innerRadius: [27, 14] as [number, number],
};
// Room for the name under a circle; inside the card it sits on the picture.
const LABEL_ROOM = 19;
const BURGER_W = 36;
const OWN_GAP = 4;
const EDGE = 12;
// Pull distance at which the cards are fully open.
const PULL_FULL = 140;
const SPRING = { type: 'spring', stiffness: 420, damping: 42, mass: 0.9 } as const;

const lerp = (from: number, to: number) => (p: number) => from + (to - from) * p;

const ProgressContext = createContext<MotionValue<number> | null>(null);

function useProgress() {
  const progress = useContext(ProgressContext);
  if (!progress) throw new Error('useProgress outside SocialHeader');
  return progress;
}

function useTileStyle() {
  const p = useProgress();
  return {
    width: useTransform(p, [0, 1], TILE.w),
    height: useTransform(p, [0, 1], TILE.h),
    borderRadius: useTransform(p, [0, 1], TILE.outerRadius),
    innerRadius: useTransform(p, [0, 1], TILE.innerRadius),
    // Circle details fade out early, card details fade in late.
    circleOnly: useTransform(p, [0, 0.35], [1, 0]),
    cardOnly: useTransform(p, [0.55, 1], [0, 1]),
    fallbackSize: useTransform(p, [0, 1], [21, 38]),
  };
}

const RING_BACKGROUND = {
  unseen: 'conic-gradient(from 210deg, #ff2d55, #ff9500, #ffd60a, #ff2d55, #bf5af2, #ff2d55)',
  seen: 'rgba(142,142,147,0.45)',
  none: 'transparent',
} as const;

function TileFace({
  table,
  innerRadius,
  fallbackSize,
  fallback,
  children,
}: {
  table: { idTable: number; username?: string | null; party_photo?: string | null };
  innerRadius: MotionValue<number>;
  fallbackSize: MotionValue<number>;
  fallback?: string;
  children?: React.ReactNode;
}) {
  const photo = partyPhotoUrl(table.party_photo);
  return (
    <motion.span
      className="relative block h-full w-full overflow-hidden border-2 border-[var(--app-bg)]"
      style={{ borderRadius: innerRadius, background: avatarGradient(table.idTable) }}
    >
      {photo ? (
        <Image fill src={photo} alt="" sizes="104px" className="object-cover" draggable={false} />
      ) : (
        <motion.span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center font-bold tracking-tight text-white/95"
          style={{ fontSize: fallbackSize }}
        >
          {fallback ?? avatarText(table)}
        </motion.span>
      )}
      {children}
    </motion.span>
  );
}

function StoryTile({ entry }: { entry: LeaderboardEntry }) {
  const { isUnseen, openStories, startGift } = useSocial();
  const press = useLongPress(() => startGift(entry), () => openStories(entry.idTable));
  const style = useTileStyle();
  const ring = hasStory(entry) ? (isUnseen(entry) ? 'unseen' : 'seen') : 'none';
  const mood = moodOf(entry.mood);
  const medal = rankMedal(entry.rank);

  return (
    <li className="relative shrink-0">
      <motion.button
        type="button"
        {...press}
        aria-label={`${tableName(entry)}${entry.rank ? `, ${entry.rank}. mesto` : ''}. Dodirni za status, drži za poklon.`}
        className="relative block select-none p-[2px] [-webkit-touch-callout:none] transition-transform active:scale-95"
        style={{ width: style.width, height: style.height, borderRadius: style.borderRadius, background: RING_BACKGROUND[ring] }}
      >
        <TileFace table={entry} innerRadius={style.innerRadius} fallbackSize={style.fallbackSize} fallback={mood?.emoji}>
          <motion.span aria-hidden style={{ opacity: style.cardOnly }} className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/75" />
          <motion.span
            aria-hidden
            style={{ opacity: style.cardOnly }}
            className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-black/50 px-1 text-[12px] font-bold tabular-nums text-white backdrop-blur-sm"
          >
            {entry.idTable}
          </motion.span>
          {entry.rank != null && (
            <motion.span aria-hidden style={{ opacity: style.cardOnly }} className="absolute right-1.5 top-1.5 text-[17px] font-bold leading-none text-white drop-shadow">
              {medal ?? <span className="rounded-full bg-black/50 px-1.5 py-0.5 text-[11px] tabular-nums backdrop-blur-sm">{rankLabel(entry.rank)}</span>}
            </motion.span>
          )}
          <motion.span aria-hidden style={{ opacity: style.cardOnly }} className="absolute inset-x-2 bottom-2 text-left text-[13px] font-semibold leading-tight text-white drop-shadow">
            {mood && <span className="mr-0.5">{mood.emoji}</span>}
            <span className="line-clamp-2">{tableName(entry)}</span>
          </motion.span>
        </TileFace>

        {/* Circle badges: mood top left, rank bottom right. */}
        {mood && (
          <motion.span aria-hidden style={{ opacity: style.circleOnly }} className="absolute -left-0.5 -top-0.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-[var(--panel-strong)] text-[12px] leading-none">
            {mood.emoji}
          </motion.span>
        )}
        {entry.rank != null && (
          <motion.span
            aria-hidden
            style={{ opacity: style.circleOnly }}
            className={`absolute -bottom-0.5 -right-0.5 flex min-w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] px-1 font-bold tabular-nums leading-none ${
              medal ? 'h-6 bg-[var(--app-bg)] text-[15px]' : 'h-[22px] bg-[var(--panel-strong)] text-[11px] text-[var(--text)]'
            }`}
          >
            {medal ?? rankLabel(entry.rank)}
          </motion.span>
        )}
      </motion.button>
      <motion.span
        aria-hidden
        style={{ opacity: style.circleOnly }}
        className={`pointer-events-none absolute inset-x-0 top-full mt-1 truncate text-center text-[12px] leading-tight ${
          ring === 'unseen' ? 'font-semibold text-[var(--text)]' : 'font-medium text-[var(--text-soft)]'
        }`}
      >
        {tableName(entry)}
      </motion.span>
    </li>
  );
}

function SkeletonTile() {
  const style = useTileStyle();
  return (
    <li aria-hidden className="shrink-0">
      <motion.div className="animate-pulse bg-[var(--panel-2)]" style={{ width: style.width, height: style.height, borderRadius: style.borderRadius }} />
    </li>
  );
}

function AllTile() {
  const { openLeaderboard } = useSocial();
  const style = useTileStyle();
  return (
    <li className="relative shrink-0">
      <motion.button
        type="button"
        onClick={() => openLeaderboard({ focus: 'list' })}
        aria-label="Cela rang lista"
        className="flex flex-col items-center justify-center gap-1.5 border border-dashed border-[var(--line-strong)] bg-[var(--panel-2)] text-[var(--blue)] transition-transform active:scale-95"
        style={{ width: style.width, height: style.height, borderRadius: style.borderRadius }}
      >
        <TrophyIcon size={22} />
        <motion.span style={{ opacity: style.cardOnly }} className="text-[13px] font-semibold">Rang lista →</motion.span>
      </motion.button>
      <motion.span aria-hidden style={{ opacity: style.circleOnly }} className="pointer-events-none absolute inset-x-0 top-full mt-1 text-center text-[12px] font-semibold leading-tight text-[var(--blue)]">
        Svi →
      </motion.span>
    </li>
  );
}

// Own table, pinned on the left; the others scroll under it.
function OwnTile() {
  const { ownEntry, currentTableId, unreadGiftCount, openLeaderboard } = useSocial();
  const own = ownEntry ?? { idTable: Number(currentTableId) || 0, username: null, party_photo: null };
  const style = useTileStyle();

  return (
    <motion.button
      type="button"
      onClick={() => openLeaderboard({ tableId: own.idTable })}
      aria-label={`Moj profil i rang lista${unreadGiftCount ? `, ${unreadGiftCount} novih poklona` : ''}`}
      className="relative block shrink-0 border border-[var(--line)] p-[2px] shadow-[var(--soft-shadow)] backdrop-blur-xl transition-transform active:scale-95"
      style={{
        width: style.width,
        height: style.height,
        borderRadius: style.borderRadius,
        background: 'color-mix(in srgb, var(--panel) 62%, transparent)',
      }}
    >
      <TileFace table={own} innerRadius={style.innerRadius} fallbackSize={style.fallbackSize}>
        <motion.span aria-hidden style={{ opacity: style.cardOnly }} className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/75" />
        <motion.span aria-hidden style={{ opacity: style.cardOnly }} className="absolute inset-x-0 bottom-2 flex flex-col items-center gap-1.5 text-[13px] font-semibold text-white drop-shadow">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--blue)] text-[19px] font-bold leading-none">+</span>
          Moj profil
        </motion.span>
      </TileFace>
      <motion.span
        aria-hidden
        style={{ opacity: style.circleOnly }}
        className="absolute -bottom-1 -right-1 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-[var(--blue)] text-[15px] font-bold leading-none text-white"
      >
        +
      </motion.span>
      {unreadGiftCount > 0 && (
        <span aria-hidden className="absolute -right-2 -top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-pink-600 px-1 text-[11px] font-bold tabular-nums text-white">
          🎁{unreadGiftCount > 9 ? '9+' : unreadGiftCount}
        </span>
      )}
    </motion.button>
  );
}

// The finger sets the value directly while pulling down at the top of the
// page, a spring settles it on release, and scrolling down folds it back.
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
  const { storyEntries, loaded, openLeaderboard } = useSocial();

  const burgerWidth = useTransform(progress, lerp(BURGER_W, 0));
  const burgerGap = useTransform(progress, lerp(OWN_GAP, 0));
  const burgerOpacity = useTransform(progress, [0, 0.3], [1, 0]);
  // Right edge of the pinned block (burger + own tile): the strip starts after it.
  const ownRight = useTransform(progress, (p) => EDGE + (BURGER_W + OWN_GAP) * (1 - p) + lerp(TILE.w[0], TILE.w[1])(p));
  const stripPadLeft = useTransform(ownRight, (x) => x + 8);
  const fadeFrom = useTransform(ownRight, (x) => x - 8);
  const fadeTo = useTransform(ownRight, (x) => x + 22);
  const mask = useMotionTemplate`linear-gradient(to right, transparent ${fadeFrom}px, black ${fadeTo}px, black calc(100% - 24px), transparent)`;
  const labelRoom = useTransform(progress, lerp(LABEL_ROOM, 6));

  return (
    <ProgressContext.Provider value={progress}>
      <div className="relative -mx-3">
        <div className="absolute top-2 z-10 flex items-start" style={{ left: EDGE }}>
          <motion.button
            type="button"
            onClick={() => openLeaderboard({ focus: 'list' })}
            aria-label="Rang lista"
            aria-hidden={open}
            tabIndex={open ? -1 : 0}
            className="flex h-[62px] shrink-0 items-center justify-start overflow-hidden text-[var(--text)]"
            style={{ width: burgerWidth, marginRight: burgerGap, opacity: burgerOpacity, pointerEvents: open ? 'none' : 'auto' }}
          >
            <MenuIcon size={24} className="ml-1.5 shrink-0" />
          </motion.button>
          <OwnTile />
        </div>

        <motion.div
          data-swipe-ignore
          className="no-scrollbar overflow-x-auto pt-2"
          style={{
            touchAction: 'pan-x',
            paddingLeft: stripPadLeft,
            paddingRight: EDGE,
            paddingBottom: labelRoom,
            maskImage: mask,
            WebkitMaskImage: mask,
          }}
        >
          <ul aria-label="Statusi stolova" className="flex w-max items-start gap-2">
            {!loaded && Array.from({ length: 4 }).map((_, index) => <SkeletonTile key={index} />)}
            {storyEntries.map((entry) => <StoryTile key={entry.idTable} entry={entry} />)}
            {loaded && storyEntries.length === 0 && (
              <li className="flex h-[62px] items-center pl-1 text-[13px] font-medium leading-snug text-[var(--text-soft)]">
                Još niko nije aktivan.<br />Budi prvi!
              </li>
            )}
            {loaded && <AllTile />}
          </ul>
        </motion.div>
      </div>
    </ProgressContext.Provider>
  );
}
