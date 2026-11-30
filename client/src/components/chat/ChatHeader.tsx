import { useNavigate } from 'react-router-dom';
import { conversationImage, conversationTitle, otherMember, typingLabel } from '../../lib/conversation';
import { formatLastSeen } from '../../lib/format';
import { useAuth } from '../../store/authStore';
import { usePresence, useTypingNames } from '../../store/realtimeStore';
import type { Conversation } from '../../types';
import { Avatar } from '../common/Avatar';
import { IconArrowLeft } from '../common/Icons';

export function ChatHeader({ conversation, onOpenInfo }: { conversation: Conversation; onOpenInfo: () => void }) {
  const me = useAuth((s) => s.user)!;
  const navigate = useNavigate();
  const isGroup = conversation.type === 'group';
  const other = otherMember(conversation, me._id);
  const presence = usePresence(other);
  const typing = typingLabel(useTypingNames(conversation._id), isGroup);

  const subtitle =
    typing ??
    (isGroup
      ? conversation.members
          .map((m) => (m.user._id === me._id ? 'You' : m.user.name))
          .sort((a, b) => (a === 'You' ? 1 : b === 'You' ? -1 : a.localeCompare(b)))
          .join(', ')
      : presence.isOnline
        ? 'online'
        : formatLastSeen(presence.lastSeen));

  return (
    <header className="flex h-[60px] shrink-0 items-center gap-1 border-l border-line bg-panel px-2 sm:px-4 dark:border-line-dark dark:bg-panel-dark">
      <button type="button" className="icon-btn md:hidden" onClick={() => navigate('/')} aria-label="Back to chats">
        <IconArrowLeft />
      </button>
      <button
        type="button"
        onClick={onOpenInfo}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left"
        title={isGroup ? 'Group info' : 'Contact info'}
      >
        <Avatar
          name={conversationTitle(conversation, me._id)}
          src={conversationImage(conversation, me._id)}
          seed={other?._id ?? conversation._id}
          group={isGroup}
          size="sm"
        />
        <span className="min-w-0">
          <span className="block truncate font-medium">{conversationTitle(conversation, me._id)}</span>
          <span className={`block truncate text-xs ${typing ? 'font-medium text-brand' : 'text-muted dark:text-muted-dark'}`} aria-live="polite">
            {subtitle}
          </span>
        </span>
      </button>
    </header>
  );
}
