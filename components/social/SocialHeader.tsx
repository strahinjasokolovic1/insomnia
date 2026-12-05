"use client";

import { forwardRef, useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';
import { useLongPress } from './useLongPress';
import { useSocial } from '../../context/SocialContext';
import { TrophyIcon } from '../ui-icons';
import { hasStory, moodOf, rankMedal, tableName, type LeaderboardEntry } from '../../utils/social';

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

const OwnPill = forwardRef<HTMLButtonElement>(function OwnPill(_props, ref) {
  const { ownEntry, currentTableId, unreadGiftCount, openLeaderboard } = useSocial();
  const own = ownEntry ?? { idTable: Number(currentTableId) || 0, username: null, party_photo: null, rank: null, description: null, mood: null };
  const medal = rankMedal(own.rank);
  const needsStory = !hasStory(own);

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => openLeaderboard({ tableId: own.idTable })}
      aria-label={`Rang lista i moj profil${own.rank ? `, ${own.rank}. mesto` : ''}${unreadGiftCount ? `, ${unreadGiftCount} novih poklona` : ''}`}
      // Frosted glass: the statuses scroll underneath the pill.
      style={{ background: 'color-mix(in srgb, var(--panel) 62%, transparent)' }}
      className="absolute left-3 top-0 z-10 flex h-[62px] items-center gap-2 rounded-full border border-[var(--line)] p-1.5 pr-3.5 shadow-[var(--soft-shadow)] backdrop-blur-xl backdrop-saturate-150 transition-transform active:scale-95"
    >
      <Avatar
        table={own}
        size={48}
        badge={needsStory && (
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 flex h-[20px] w-[20px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-[var(--blue)] text-[14px] font-bold leading-none text-white">
            +
          </span>
        )}
      />
      <span className="flex flex-col items-start leading-none">
        <span className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-soft)]">
          <TrophyIcon size={11} />
          Rang lista
        </span>
        <span className="max-w-[78px] truncate text-[16px] font-bold tabular-nums text-[var(--text)]">
          {own.rank ? (medal ? `${medal} ${own.rank}.` : `#${own.rank}`) : 'Moj sto'}
        </span>
      </span>
      {unreadGiftCount > 0 && (
        <span aria-hidden className="absolute left-8 -top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-pink-600 px-1 text-[11px] font-bold tabular-nums text-white">
          <span className="absolute inset-0 animate-ping rounded-full bg-pink-500 opacity-40" />
          🎁{unreadGiftCount > 9 ? '9+' : unreadGiftCount}
        </span>
      )}
    </button>
  );
});

export default function SocialHeader() {
  const { storyEntries, loaded, openLeaderboard } = useSocial();
  const pillRef = useRef<HTMLButtonElement>(null);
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
    <div className="relative -mx-3">
      <OwnPill ref={pillRef} />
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
