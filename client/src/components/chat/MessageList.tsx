import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { messagesApi } from '../../api/endpoints';
import { keys } from '../../lib/cache';
import { otherMemberIds } from '../../lib/conversation';
import { formatDayLabel, isSameDay } from '../../lib/format';
import { useAuth } from '../../store/authStore';
import type { Conversation, Message } from '../../types';
import { IconArrowDown, IconChat } from '../common/Icons';
import { EmptyState, Spinner } from '../common/ui';
import { MessageBubble } from './MessageBubble';

const RUN_GAP_MS = 5 * 60 * 1000;

interface Props {
  conversation: Conversation;
  scrollRef: RefObject<HTMLDivElement | null>;
  onReply: (message: Message) => void;
  onEdit: (message: Message) => void;
}

/**
 * The scroll container uses `flex-direction: column-reverse`, so the newest
 * message sits at the bottom and older pages are added at the top without the
 * view jumping. In this mode scrollTop is 0 at the bottom and negative above it.
 */
export function MessageList({ conversation, scrollRef, onReply, onEdit }: Props) {
  const me = useAuth((s) => s.user)!;
  const query = useInfiniteQuery({
    queryKey: keys.messages(conversation._id),
    queryFn: ({ pageParam }) => messagesApi.list(conversation._id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? (last.nextCursor ?? undefined) : undefined),
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  // Oldest → newest
  const messages = useMemo(() => (query.data ? [...query.data.pages].reverse().flatMap((p) => p.messages) : []), [query.data]);
  const otherIds = useMemo(() => otherMemberIds(conversation, me._id), [conversation, me._id]);
  const isGroup = conversation.type === 'group';

  // Infinite scroll upwards: load the previous page when the top sentinel comes into view.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || !hasNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { root, rootMargin: '300px 0px 0px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, scrollRef, messages.length]);

  const [awayFromBottom, setAwayFromBottom] = useState(false);

  // One section per day, so each sticky date chip only sticks while its own day is on screen.
  const days: { iso: string; bubbles: ReactNode[] }[] = [];
  messages.forEach((message, i) => {
    const prev = messages[i - 1];
    const newDay = !prev || !isSameDay(prev.createdAt, message.createdAt);
    if (newDay) days.push({ iso: message.createdAt, bubbles: [] });
    const startsRun =
      newDay ||
      !prev ||
      prev.type === 'system' ||
      prev.sender._id !== message.sender._id ||
      Date.parse(message.createdAt) - Date.parse(prev.createdAt) > RUN_GAP_MS;
    days[days.length - 1]!.bubbles.push(
      <MessageBubble
        key={message.clientId ?? message._id}
        message={message}
        meId={me._id}
        isGroup={isGroup}
        startsRun={startsRun}
        otherIds={otherIds}
        onReply={onReply}
        onEdit={onEdit}
      />,
    );
  });
  // column-reverse: the first DOM child is drawn at the bottom, so newest day goes first.
  const items = days
    .map((day) => (
      // Keyed by calendar day (not first message) so loading older pages doesn't remount it.
      <section key={new Date(day.iso).toDateString()} aria-label={formatDayLabel(day.iso)}>
        <DaySeparator iso={day.iso} />
        {day.bubbles}
      </section>
    ))
    .reverse();

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={(e) => setAwayFromBottom(-e.currentTarget.scrollTop > 400)}
        // overflow-anchor:none — column-reverse already pins the bottom; browser scroll
        // anchoring would otherwise nudge the view when the input area changes height.
        className="scrollbar-thin flex min-h-0 flex-1 flex-col-reverse overflow-y-auto bg-chat px-3 py-2 [overflow-anchor:none] sm:px-[5%] dark:bg-chat-dark"
        role="log"
        aria-label="Messages"
        aria-live="polite"
      >
        {query.isPending ? (
          <div className="flex flex-1 items-center justify-center text-brand">
            <Spinner className="h-7 w-7" />
          </div>
        ) : query.isError ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState title="Couldn't load messages">
              <button type="button" className="btn-ghost mt-2" onClick={() => void query.refetch()}>
                Try again
              </button>
            </EmptyState>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="rounded-xl bg-white/80 shadow-sm dark:bg-panel-dark/80">
              <EmptyState icon={<IconChat className="h-10 w-10" />} title="No messages yet">
                Say hi 👋 and start the conversation.
              </EmptyState>
            </div>
          </div>
        ) : (
          <>
            {items}
            <div ref={sentinelRef} className="flex min-h-8 items-center justify-center py-2">
              {isFetchingNextPage && <Spinner className="h-5 w-5 text-brand" />}
              {!hasNextPage && (
                <span className="rounded-lg bg-white/80 px-3 py-1 text-xs text-muted dark:bg-panel-dark dark:text-muted-dark">
                  Start of the conversation
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {awayFromBottom && (
        <button
          type="button"
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          className="absolute right-4 bottom-4 flex h-10 w-10 items-center justify-center rounded-full bg-white text-muted shadow-md dark:bg-panel-dark dark:text-muted-dark"
          aria-label="Scroll to latest messages"
        >
          <IconArrowDown />
        </button>
      )}
    </div>
  );
}

function DaySeparator({ iso }: { iso: string }) {
  return (
    <div className="sticky top-1 z-[1] my-2 flex justify-center">
      <span className="rounded-lg bg-white px-3 py-1 text-xs text-muted shadow-sm dark:bg-panel-dark dark:text-muted-dark">{formatDayLabel(iso)}</span>
    </div>
  );
}
