"use client";

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import Avatar from './Avatar';
import { useSocial } from '../../context/SocialContext';
import { GiftIcon, TrophyIcon, XIcon } from '../ui-icons';
import {
  TITLES,
  avatarGradient,
  avatarText,
  moodOf,
  partyPhotoUrl,
  rankMedal,
  tableName,
  type LeaderboardEntry,
} from '../../utils/social';

const BASE_MS = 5500;
const LONG_TEXT_MS = 8000;
const SWIPE_PX = 70;
const CLOSE_PX = 110;
const HOLD_MS = 180;

export default function StoryViewer() {
  const { storyViewerStart } = useSocial();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  if (!mounted || storyViewerStart == null) return null;
  return createPortal(<Viewer startId={storyViewerStart} />, document.body);
}

function Viewer({ startId }: { startId: number }) {
  const { storyEntries, entries, closeStories, markSeen, startGift, openLeaderboard } = useSocial();
  // The order is frozen on open, so a rank change does not reshuffle the stories being watched.
  const [order] = useState(() => {
    const ids = storyEntries.map((entry) => entry.idTable);
    return ids.includes(startId) ? ids : [startId, ...ids];
  });
  const [index, setIndex] = useState(() => Math.max(0, order.indexOf(startId)));
  const [direction, setDirection] = useState(1);
  const [restartKey, setRestartKey] = useState(0);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [drag, setDrag] = useState({ x: 0, y: 0 });

  const gesture = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const holdTimer = useRef(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  const entry = entries.find((candidate) => candidate.idTable === order[index]) ?? null;
  const paused = held || hidden;

  const go = useCallback((step: 1 | -1) => {
    const next = index + step;
    if (next >= order.length) {
      closeStories();
    } else if (next < 0) {
      setRestartKey((key) => key + 1);
    } else {
      setDirection(step);
      setIndex(next);
    }
  }, [closeStories, index, order.length]);

  useEffect(() => {
    if (entry) markSeen(entry);
    else closeStories();
  }, [entry, markSeen, closeStories]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onVisibility = () => setHidden(document.visibilityState !== 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(holdTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeStories();
      else if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeStories, go]);

  if (!entry) return null;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { x: event.clientX, y: event.clientY, t: Date.now(), moved: false };
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setHeld(true), HOLD_MS);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 8) return;
    start.moved = true;
    setDrag(Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: Math.max(0, dy) });
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    gesture.current = null;
    window.clearTimeout(holdTimer.current);
    setHeld(false);
    setDrag({ x: 0, y: 0 });
    if (!start) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
    } else if (dy > CLOSE_PX && dy > Math.abs(dx)) {
      closeStories();
    } else if (!start.moved && Date.now() - start.t < 260) {
      const { left, width } = event.currentTarget.getBoundingClientRect();
      go(event.clientX - left < width / 3 ? -1 : 1);
    }
  };

  const duration = (entry.description?.length ?? 0) > 80 ? LONG_TEXT_MS : BASE_MS;
  const closeProgress = Math.min(1, drag.y / 300);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Statusi stolova"
      className="fixed inset-0 z-[10001] flex items-stretch justify-center"
      style={{ background: `rgba(0,0,0,${1 - closeProgress * 0.6})` }}
    >
      <div
        className="relative h-full w-full max-w-md overflow-hidden sm:my-6 sm:h-auto sm:rounded-[2rem]"
        style={{
          transform: `translate(${drag.x * 0.35}px, ${drag.y}px) scale(${1 - closeProgress * 0.12})`,
          transition: drag.x || drag.y ? 'none' : 'transform 220ms cubic-bezier(.2,.8,.2,1)',
          borderRadius: drag.y > 0 ? 28 : undefined,
        }}
      >
        <AnimatePresence initial={false} custom={direction}>
          <motion.div
            key={entry.idTable}
            custom={direction}
            variants={{
              enter: (dir: number) => ({ x: `${dir * 100}%`, opacity: 0.4 }),
              center: { x: 0, opacity: 1 },
              exit: (dir: number) => ({ x: `${dir * -35}%`, opacity: 0 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            className="absolute inset-0"
          >
            <StorySlide entry={entry} />
          </motion.div>
        </AnimatePresence>

        {/* Gesture surface: tap the left third for back, the rest for next, hold to pause, swipe to switch or close. */}
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-[132px] top-[84px] touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(event) => event.preventDefault()}
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 via-black/30 to-transparent px-3 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex gap-1">
            {order.map((id, position) => (
              <div key={id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                {position < index && <div className="h-full w-full bg-white" />}
                {position === index && (
                  <div
                    key={`${entry.idTable}-${restartKey}`}
                    className="h-full w-full origin-left bg-white"
                    style={{
                      animation: `story-progress ${duration}ms linear forwards`,
                      animationPlayState: paused ? 'paused' : 'running',
                    }}
                    onAnimationEnd={() => go(1)}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="pointer-events-auto mt-3 flex items-center gap-2.5">
            <Avatar table={entry} size={38} />
            <div className="min-w-0 flex-1 leading-tight text-white">
              <p className="truncate text-[16px] font-semibold drop-shadow">{tableName(entry)}</p>
              <p className="text-[13px] font-medium text-white/75">
                Sto {entry.idTable}
                {entry.rank ? ` · ${rankMedal(entry.rank) ? `${rankMedal(entry.rank)} ` : ''}${entry.rank}. mesto` : ''}
              </p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={closeStories}
              aria-label="Zatvori statuse"
              className="flex h-11 w-11 items-center justify-center rounded-full text-white active:scale-90"
            >
              <XIcon size={24} />
            </button>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-16">
          <div className="sr-only">
            <button type="button" onClick={() => go(-1)}>Prethodni status</button>
            <button type="button" onClick={() => go(1)}>Sledeći status</button>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => startGift(entry)}
              className="flex h-14 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-pink-600 text-[17px] font-semibold text-white shadow-lg shadow-pink-600/30 transition-transform active:scale-[0.97]"
            >
              <GiftIcon size={20} />
              Pošalji piće
            </button>
            <button
              type="button"
              onClick={() => {
                closeStories();
                openLeaderboard({ tableId: entry.idTable });
              }}
              aria-label={`Profil: ${tableName(entry)}`}
              className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-white backdrop-blur-md transition-transform active:scale-90"
            >
              <TrophyIcon size={22} />
            </button>
          </div>
          <p className="mt-2.5 text-center text-[12px] font-medium text-white/55">
            Dodirni za sledeći · drži za pauzu · povuci dole za izlaz
          </p>
        </div>
      </div>
    </div>
  );
}

function StorySlide({ entry }: { entry: LeaderboardEntry }) {
  const photo = partyPhotoUrl(entry.party_photo);
  const mood = moodOf(entry.mood);
  const description = entry.description?.trim();

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {photo ? (
        <>
          <Image fill src={photo} alt="" sizes="100vw" className="scale-110 object-cover opacity-50 blur-2xl" draggable={false} />
          <Image fill src={photo} alt={`Fotografija stola ${tableName(entry)}`} sizes="(max-width: 448px) 100vw, 448px" className="object-contain" draggable={false} priority />
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-4" style={{ background: avatarGradient(entry.idTable) }}>
          <span className="text-[120px] leading-none drop-shadow-lg">{mood?.emoji ?? ''}</span>
          {!mood && (
            <span className="text-[96px] font-black tracking-tight text-white/90 drop-shadow-lg">{avatarText(entry)}</span>
          )}
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-[132px] flex flex-col items-center gap-3 px-6 text-center">
        {entry.titles.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {entry.titles.map((title) => (
              <span key={title} className="rounded-full bg-amber-400/90 px-3 py-1 text-[13px] font-bold text-black shadow">
                {TITLES[title].emoji} {TITLES[title].label}
              </span>
            ))}
          </div>
        )}
        {mood && (
          <span className="rounded-full bg-white/20 px-4 py-1.5 text-[16px] font-semibold text-white backdrop-blur-md">
            {mood.emoji} {mood.label}
          </span>
        )}
        {description ? (
          <p className="max-w-sm rounded-2xl bg-black/35 px-4 py-3 text-[20px] font-semibold leading-snug text-white backdrop-blur-sm">
            {description}
          </p>
        ) : !photo && !mood ? (
          <p className="text-[16px] font-medium text-white/80">Ovaj sto još nije objavio status.</p>
        ) : null}
      </div>
    </div>
  );
}
