// Keep in step with utils/social.ts and the CHECK constraints in
// 20261205120000_social_moods_and_gift_reactions.sql.
export const MOOD_KEYS = [
  "palimo",
  "plesemo",
  "rodjendan",
  "slavimo",
  "chill",
  "upoznajmo",
] as const;

export const REACTION_KEYS = ["fire", "cheers", "love", "thanks"] as const;

export function isMoodKey(value: unknown): value is (typeof MOOD_KEYS)[number] {
  return typeof value === "string" && (MOOD_KEYS as readonly string[]).includes(value);
}

export function isReactionKey(value: unknown): value is (typeof REACTION_KEYS)[number] {
  return typeof value === "string" && (REACTION_KEYS as readonly string[]).includes(value);
}
