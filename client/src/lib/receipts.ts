import type { Message, Receipt } from '../types';

export type ReceiptStatus = 'pending' | 'sent' | 'delivered' | 'seen';

const has = (receipts: Receipt[], userId: string) => receipts.some((r) => r.user === userId);

/**
 * ✓ sent      – saved on the server
 * ✓✓ grey     – delivered to every other member
 * ✓✓ blue     – seen by every other member
 */
export function receiptStatus(message: Message, otherMemberIds: string[]): ReceiptStatus {
  if (message.pending) return 'pending';
  if (otherMemberIds.length === 0) return 'sent';
  if (otherMemberIds.every((id) => has(message.seenBy, id))) return 'seen';
  if (otherMemberIds.every((id) => has(message.deliveredTo, id) || has(message.seenBy, id))) return 'delivered';
  return 'sent';
}
