import { memo } from 'react';
import { Link } from 'react-router-dom';
import {
  conversationImage,
  conversationTitle,
  messagePreview,
  otherMember,
  otherMemberIds,
  typingLabel,
} from '../../lib/conversation';
import { formatListTime } from '../../lib/format';
import { receiptStatus } from '../../lib/receipts';
import { usePresence, useTypingNames } from '../../store/realtimeStore';
import type { Conversation } from '../../types';
import { ReadReceipt } from '../chat/ReadReceipt';
import { Avatar } from '../common/Avatar';

interface Props {
  conversation: Conversation;
  meId: string;
  active: boolean;
}

export const ConversationItem = memo(function ConversationItem({ conversation, meId, active }: Props) {
  const isGroup = conversation.type === 'group';
  const other = otherMember(conversation, meId);
  const presence = usePresence(other);
  const typing = typingLabel(useTypingNames(conversation._id), isGroup);
  const title = conversationTitle(conversation, meId);
  const last = conversation.lastMessage;
  const unread = conversation.unreadCount;
  const showReceipt = last && last.sender._id === meId && last.type !== 'system' && !last.deletedAt;

  return (
    <Link
      to={`/c/${conversation._id}`}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 px-3 transition-colors ${
        active ? 'bg-panel dark:bg-panel-dark' : 'hover:bg-panel/70 dark:hover:bg-panel-dark/60'
      }`}
    >
      <Avatar
        name={title}
        src={conversationImage(conversation, meId)}
        group={isGroup}
        seed={other?._id ?? conversation._id}
        online={!isGroup && presence.isOnline}
      />
      <div className="min-w-0 flex-1 border-b border-line py-3 dark:border-line-dark">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{title}</span>
          {last && (
            <span className={`shrink-0 text-xs ${unread > 0 ? 'font-medium text-brand' : 'text-muted dark:text-muted-dark'}`}>
              {formatListTime(conversation.lastMessageAt)}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1 text-sm text-muted dark:text-muted-dark">
            {typing ? (
              <span className="truncate font-medium text-brand">{typing}</span>
            ) : (
              <>
                {showReceipt && <ReadReceipt status={receiptStatus(last, otherMemberIds(conversation, meId))} />}
                <span className="truncate">
                  {messagePreview(last, meId, isGroup) || (isGroup ? 'Group created' : 'No messages yet')}
                </span>
              </>
            )}
          </p>
          {unread > 0 && (
            <span
              className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white"
              aria-label={`${unread} unread messages`}
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
});
