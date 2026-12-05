// Shared vocabulary of the guest social layer. Mood and reaction keys must
// stay in step with supabase/functions/_shared/social.ts and the CHECK
// constraints in 20261205164327_social_moods_and_gift_reactions.sql.

export type MoodKey = 'palimo' | 'plesemo' | 'rodjendan' | 'slavimo' | 'chill' | 'upoznajmo';
export type ReactionKey = 'fire' | 'cheers' | 'love' | 'thanks';
export type TitleKey = 'top' | 'giver' | 'popular';

export const MOODS: { key: MoodKey; emoji: string; label: string }[] = [
  { key: 'palimo', emoji: '🔥', label: 'Palimo' },
  { key: 'plesemo', emoji: '💃', label: 'Plešemo' },
  { key: 'rodjendan', emoji: '🎂', label: 'Rođendan' },
  { key: 'slavimo', emoji: '🥂', label: 'Slavimo' },
  { key: 'chill', emoji: '😎', label: 'Chill' },
  { key: 'upoznajmo', emoji: '👋', label: 'Upoznajmo se' },
];

export const REACTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'fire', emoji: '🔥', label: 'Vatra' },
  { key: 'cheers', emoji: '🍻', label: 'Živeli' },
  { key: 'love', emoji: '❤️', label: 'Obožavam' },
  { key: 'thanks', emoji: '🙏', label: 'Hvala' },
];

export const TITLES: Record<TitleKey, { emoji: string; label: string }> = {
  top: { emoji: '👑', label: 'Prvi na listi' },
  giver: { emoji: '🎁', label: 'Najveći dobrotvor' },
  popular: { emoji: '💝', label: 'Najviše poklona' },
};

export type LeaderboardEntry = {
  idTable: number;
  username: string | null;
  description: string | null;
  party_photo: string | null;
  mood: MoodKey | null;
  updatedAt: string | null;
  rank: number | null;
  titles: TitleKey[];
  active: boolean;
  total_spent?: number;
};

export type GiftItem = {
  quantity: number;
  product: { productName: string | null } | null;
};

export type TableRef = { idTable: number; username: string | null } | null;

export type GiftMessage = {
  idOrder: number;
  orderKind?: string | null;
  orderTime: string;
  specialRequests: string;
  reaction: ReactionKey | null;
  senderTable: TableRef;
  orderItems: GiftItem[];
};

export type SentGift = {
  idOrder: number;
  orderTime: string;
  message: string;
  reaction: ReactionKey | null;
  reactionAt: string | null;
  recipientTable: TableRef;
  orderItems: GiftItem[];
};

export const moodOf = (key: string | null | undefined) => MOODS.find((mood) => mood.key === key) ?? null;
export const reactionOf = (key: string | null | undefined) => REACTIONS.find((reaction) => reaction.key === key) ?? null;

export function tableName(table: { idTable: number; username?: string | null } | null | undefined) {
  if (!table) return 'Nepoznat sto';
  return table.username?.trim() || `Sto ${table.idTable}`;
}

export function hasStory(entry: Pick<LeaderboardEntry, 'party_photo' | 'description' | 'mood'>) {
  return Boolean(entry.party_photo || entry.description?.trim() || entry.mood);
}

export function rankMedal(rank: number | null | undefined) {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return null;
}

export function rankLabel(rank: number | null | undefined) {
  return rank ? `#${rank}` : '–';
}

export function giftItemsLabel(items: GiftItem[]) {
  return items
    .filter((item) => item.product?.productName)
    .map((item) => `${item.quantity}× ${item.product!.productName}`)
    .join(', ');
}

// Text of a gift message without the prefix older orders carried.
export function giftMessageText(text: string | null | undefined) {
  return (text ?? '').replace(/🎁 POKLON ZA STO \d+/, '').replace('| Poruka: ', '').trim();
}

const GRADIENTS = [
  ['#ff2d55', '#ff9500'],
  ['#af52de', '#ff2d55'],
  ['#0a84ff', '#5e5ce6'],
  ['#30d158', '#0a84ff'],
  ['#ff9f0a', '#ff375f'],
  ['#64d2ff', '#bf5af2'],
  ['#ff453a', '#bf5af2'],
  ['#34c759', '#ffd60a'],
];

export function avatarGradient(idTable: number) {
  const [from, to] = GRADIENTS[Math.abs(idTable) % GRADIENTS.length];
  return `linear-gradient(135deg, ${from}, ${to})`;
}

// Initials of the name, or the table number when the table has no name.
export function avatarText(table: { idTable: number; username?: string | null }) {
  const name = table.username?.trim();
  if (!name) return String(table.idTable);
  const words = name.split(/\s+/).filter(Boolean);
  const letters = words.length > 1
    ? `${Array.from(words[0])[0]}${Array.from(words[1])[0]}`
    : Array.from(words[0]).slice(0, 2).join('');
  return letters.toUpperCase();
}

export const partyPhotoUrl = (fileName: string | null | undefined) =>
  fileName ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/party-photos/${fileName}` : null;
