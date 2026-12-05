"use client";

import Image from 'next/image';
import { useState } from 'react';
import { avatarGradient, avatarText, partyPhotoUrl, rankLabel, rankMedal } from '../../utils/social';

type AvatarTable = {
  idTable: number;
  username?: string | null;
  party_photo?: string | null;
  rank?: number | null;
};

type AvatarProps = {
  table: AvatarTable;
  /** Diameter in px of the picture itself, ring excluded. */
  size: number;
  /** blank keeps the ring's space without drawing it, so circles line up. */
  ring?: 'unseen' | 'seen' | 'blank' | 'none';
  showRank?: boolean;
  badge?: React.ReactNode;
  className?: string;
};

// A table's picture: its party photo, or a gradient with its initials (or
// table number) so a table without a photo still looks alive.
export default function Avatar({ table, size, ring = 'none', showRank = false, badge, className = '' }: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = table.party_photo && failed !== table.party_photo ? partyPhotoUrl(table.party_photo) : null;
  const text = avatarText(table);
  const ringWidth = ring === 'none' ? 0 : Math.max(2, Math.round(size / 24));
  const gap = ring === 'none' ? 0 : Math.max(2, Math.round(size / 28));
  const outer = size + (ringWidth + gap) * 2;
  const medal = rankMedal(table.rank);

  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: outer, height: outer }}>
      {(ring === 'unseen' || ring === 'seen') && (
        <div
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{
            background: ring === 'unseen'
              ? 'conic-gradient(from 210deg, #ff2d55, #ff9500, #ffd60a, #ff2d55, #bf5af2, #ff2d55)'
              : 'var(--line-strong-neutral, rgba(142,142,147,0.45))',
          }}
        />
      )}
      <div
        className="absolute overflow-hidden rounded-full"
        style={{
          inset: ringWidth,
          padding: gap,
          background: ring === 'unseen' || ring === 'seen' ? 'var(--app-bg)' : 'transparent',
        }}
      >
        <div
          className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full text-white"
          style={{ background: avatarGradient(table.idTable) }}
        >
          {src ? (
            <Image
              key={table.party_photo}
              fill
              src={src}
              alt=""
              sizes={`${Math.ceil(size)}px`}
              className="object-cover"
              draggable={false}
              onError={() => setFailed(table.party_photo ?? null)}
            />
          ) : (
            <span
              aria-hidden
              className="select-none font-bold tracking-tight drop-shadow-sm"
              style={{ fontSize: Math.round(size * (text.length > 2 ? 0.3 : 0.38)) }}
            >
              {text}
            </span>
          )}
        </div>
      </div>
      {showRank && table.rank != null && (
        <span
          aria-hidden
          className={`absolute -bottom-0.5 -right-0.5 flex min-w-[22px] items-center justify-center rounded-full border-2 border-[var(--app-bg)] px-1 font-bold tabular-nums leading-none ${
            medal ? 'bg-[var(--app-bg)] text-[15px]' : 'h-[22px] bg-[var(--panel-strong)] text-[11px] text-[var(--text)]'
          }`}
          style={medal ? { height: 24 } : undefined}
        >
          {medal ?? rankLabel(table.rank)}
        </span>
      )}
      {badge}
    </div>
  );
}
