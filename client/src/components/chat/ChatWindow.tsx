import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConversation } from '../../hooks/useConversations';
import { useDocumentVisible } from '../../hooks/utils';
import { markConversationRead } from '../../lib/readReceipts';
import type { Message } from '../../types';
import { EmptyState, Spinner } from '../common/ui';
import { InfoPanel } from '../group/InfoPanel';
import { ChatHeader } from './ChatHeader';
import { MessageInput } from './MessageInput';
import { MessageList } from './MessageList';

export function ChatWindow({ conversationId }: { conversationId: string }) {
  const { conversation, isLoading, isError } = useConversation(conversationId);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const visible = useDocumentVisible();
  const unread = conversation?.unreadCount ?? 0;

  // Opening the chat (or returning to the tab) marks its messages as seen.
  useEffect(() => {
    if (visible && unread > 0) markConversationRead(conversationId);
  }, [conversationId, unread, visible]);

  const onReply = useCallback((message: Message) => {
    setEditing(null);
    setReplyTo(message);
  }, []);
  const onEdit = useCallback((message: Message) => {
    setReplyTo(null);
    setEditing(message);
  }, []);
  // Wait a frame so the new bubble (and the shrunken input) are rendered first.
  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }));
  }, []);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center bg-chat text-brand dark:bg-chat-dark">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (isError || !conversation) {
    return (
      <div className="flex flex-1 items-center justify-center bg-chat dark:bg-chat-dark">
        <EmptyState title="Conversation not found">
          It may have been deleted, or you're no longer a member.
          <div className="mt-3">
            <Link to="/" className="btn-ghost">
              Back to chats
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      {/* Below xl the info panel replaces the chat instead of squeezing it. */}
      <section className={`min-w-0 flex-1 flex-col ${infoOpen ? 'hidden xl:flex' : 'flex'}`}>
        <ChatHeader conversation={conversation} onOpenInfo={() => setInfoOpen(true)} />
        <MessageList conversation={conversation} scrollRef={scrollRef} onReply={onReply} onEdit={onEdit} />
        <MessageInput
          conversation={conversation}
          replyTo={replyTo}
          editing={editing}
          onCancelReply={() => setReplyTo(null)}
          onCancelEdit={() => setEditing(null)}
          onSent={scrollToBottom}
        />
      </section>
      {infoOpen && <InfoPanel conversation={conversation} onClose={() => setInfoOpen(false)} />}
    </div>
  );
}
