import type { OrderHistoryEntry } from './types';

export const isGiftOrder = (order: OrderHistoryEntry) =>
  order.orderKind === 'gift' || order.recipientTableId != null;
