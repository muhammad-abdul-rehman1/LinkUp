import type { ReceiptStatus } from '../../lib/receipts';
import { IconCheck, IconCheckDouble, IconClock } from '../common/Icons';

const LABELS: Record<ReceiptStatus, string> = {
  pending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  seen: 'Seen',
};

export function ReadReceipt({ status }: { status: ReceiptStatus }) {
  return (
    <span title={LABELS[status]} className="inline-flex shrink-0">
      <span className="sr-only">{LABELS[status]}</span>
      {status === 'pending' && <IconClock className="h-3.5 w-3.5" />}
      {status === 'sent' && <IconCheck className="h-4 w-4" />}
      {status === 'delivered' && <IconCheckDouble className="h-4 w-4" />}
      {status === 'seen' && <IconCheckDouble className="h-4 w-4 text-seen" />}
    </span>
  );
}
