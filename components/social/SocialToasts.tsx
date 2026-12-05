"use client";

import Avatar from './Avatar';
import {
  REACTIONS,
  giftItemsLabel,
  giftMessageText,
  reactionOf,
  tableName,
  type GiftMessage,
  type LeaderboardEntry,
  type ReactionKey,
  type SentGift,
} from '../../utils/social';

const shell = 'pointer-events-auto w-[min(92vw,380px)] rounded-[1.4rem] border border-[var(--line)] bg-[var(--card)] p-3.5 text-[var(--text)] shadow-[0_12px_40px_rgba(0,0,0,0.35)] backdrop-blur-2xl';

export function GiftToast({
  message,
  sender,
  onReact,
  onOpen,
}: {
  message: GiftMessage;
  sender: LeaderboardEntry | null;
  onReact: (reaction: ReactionKey) => void;
  onOpen: () => void;
}) {
  const senderTable = sender ?? message.senderTable ?? { idTable: 0, username: null };
  const name = tableName(message.senderTable ?? sender);
  const items = giftItemsLabel(message.orderItems ?? []);
  const text = giftMessageText(message.specialRequests);

  return (
    <div role="status" className={shell}>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 text-left">
        <Avatar table={senderTable} size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-snug">
            🎁 {name} ti šalje piće
          </p>
          {items && <p className="truncate text-[13px] font-medium text-pink-500">{items}</p>}
          {text && <p className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-[var(--text-soft)]">“{text}”</p>}
        </div>
      </button>
      <div className="mt-3 flex items-center gap-2">
        {REACTIONS.map((reaction) => (
          <button
            key={reaction.key}
            type="button"
            onClick={() => onReact(reaction.key)}
            aria-label={`Odgovori: ${reaction.label}`}
            className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-[var(--panel-2)] text-[22px] transition-transform active:scale-90"
          >
            {reaction.emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ReactionToast({ gift, recipient }: { gift: SentGift; recipient: LeaderboardEntry | null }) {
  const reaction = reactionOf(gift.reaction);
  const table = recipient ?? gift.recipientTable ?? { idTable: 0, username: null };

  return (
    <div role="status" className={`${shell} flex items-center gap-3`}>
      <Avatar table={table} size={40} />
      <p className="min-w-0 flex-1 leading-snug">
        <span className="block text-[13px] font-medium text-[var(--text-soft)]">Odgovor na tvoj poklon</span>
        <span className="block truncate text-[16px] font-semibold">{tableName(gift.recipientTable ?? recipient)}</span>
      </p>
      <span aria-label={reaction?.label} className="text-[30px] leading-none">{reaction?.emoji}</span>
    </div>
  );
}
