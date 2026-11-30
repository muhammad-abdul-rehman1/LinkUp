/**
 * Helpers that apply socket events to the React Query cache, so the UI
 * updates instantly without refetching.
 *
 * Messages are stored as an infinite query: pages[0] is the NEWEST page and
 * each later page is older. Inside a page, messages are oldest → newest.
 */
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { Conversation, Message, MessagesPage, ReceiptEvent } from '../types';

export const keys = {
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  messages: (id: string) => ['messages', id] as const,
};

export type MessagesData = InfiniteData<MessagesPage, string | undefined>;

function mapMessages(data: MessagesData, fn: (m: Message) => Message): MessagesData {
  return { ...data, pages: data.pages.map((page) => ({ ...page, messages: page.messages.map(fn) })) };
}

function dedupe(pages: MessagesPage[]): MessagesPage[] {
  const seen = new Set<string>();
  return pages.map((page) => ({
    ...page,
    messages: page.messages.filter((m) => (seen.has(m._id) ? false : (seen.add(m._id), true))),
  }));
}

/**
 * Inserts or replaces a message. `clientId` matches an optimistic bubble so
 * it's swapped for the saved message in place (and keeps its React key).
 */
export function upsertMessage(qc: QueryClient, message: Message, clientId?: string | null): void {
  qc.setQueryData<MessagesData>(keys.messages(message.conversation), (data) => {
    if (!data || data.pages.length === 0) return data;
    let found = false;
    const pages = data.pages.map((page) => ({
      ...page,
      messages: page.messages.map((m) => {
        if (m._id === message._id || (clientId && m.clientId === clientId)) {
          found = true;
          return { ...message, clientId: m.clientId };
        }
        return m;
      }),
    }));
    if (!found) {
      const newest = pages[0]!;
      pages[0] = { ...newest, messages: [...newest.messages, message] };
    }
    return { ...data, pages: dedupe(pages) };
  });
}

export function removeMessageByClientId(qc: QueryClient, conversationId: string, clientId: string): void {
  qc.setQueryData<MessagesData>(keys.messages(conversationId), (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((p) => ({ ...p, messages: p.messages.filter((m) => m.clientId !== clientId) })),
        }
      : data,
  );
}

/** Applies an edit/delete to the message and to any reply quotes that point at it. */
export function patchMessage(qc: QueryClient, message: Message): void {
  qc.setQueryData<MessagesData>(keys.messages(message.conversation), (data) =>
    data
      ? mapMessages(data, (m) => {
          if (m._id === message._id) return { ...message, clientId: m.clientId };
          if (m.replyTo?._id === message._id) {
            return { ...m, replyTo: { ...m.replyTo, content: message.content, attachment: message.attachment, deletedAt: message.deletedAt } };
          }
          return m;
        })
      : data,
  );
  qc.setQueryData<Conversation[]>(keys.conversations, (list) =>
    list?.map((c) => (c.lastMessage?._id === message._id ? { ...c, lastMessage: message } : c)),
  );
}

/** "User X has received/seen everything up to time T" (see server message.service.ts). */
export function applyReceipt(qc: QueryClient, event: ReceiptEvent): void {
  const limit = Date.parse(event.upTo);
  const apply = (m: Message): Message => {
    if (m.pending || m.type === 'system' || m.sender._id === event.userId || Date.parse(m.createdAt) > limit) return m;
    let { deliveredTo, seenBy } = m;
    if (!deliveredTo.some((r) => r.user === event.userId)) {
      deliveredTo = [...deliveredTo, { user: event.userId, at: event.upTo }];
    }
    if (event.kind === 'seen' && !seenBy.some((r) => r.user === event.userId)) {
      seenBy = [...seenBy, { user: event.userId, at: event.upTo }];
    }
    return deliveredTo === m.deliveredTo && seenBy === m.seenBy ? m : { ...m, deliveredTo, seenBy };
  };

  qc.setQueryData<MessagesData>(keys.messages(event.conversationId), (data) => (data ? mapMessages(data, apply) : data));
  qc.setQueryData<Conversation[]>(keys.conversations, (list) =>
    list?.map((c) => (c._id === event.conversationId && c.lastMessage ? { ...c, lastMessage: apply(c.lastMessage) } : c)),
  );
}

// ── Conversation list ───────────────────────────────────

const byRecent = (a: Conversation, b: Conversation) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);

export function upsertConversation(qc: QueryClient, conversation: Conversation): void {
  qc.setQueryData<Conversation[]>(keys.conversations, (list) => {
    if (!list) return list;
    const exists = list.some((c) => c._id === conversation._id);
    const next = exists ? list.map((c) => (c._id === conversation._id ? conversation : c)) : [conversation, ...list];
    return next.sort(byRecent);
  });
}

/** Moves the conversation to the top with its new last message. Returns false if it isn't cached. */
export function applyNewMessageToList(qc: QueryClient, message: Message, countAsUnread: boolean): boolean {
  let known = false;
  qc.setQueryData<Conversation[]>(keys.conversations, (list) => {
    if (!list) return list;
    const target = list.find((c) => c._id === message.conversation);
    if (!target) return list;
    known = true;
    const updated: Conversation = {
      ...target,
      lastMessage: message,
      lastMessageAt: message.createdAt,
      unreadCount: target.unreadCount + (countAsUnread ? 1 : 0),
    };
    return list.map((c) => (c._id === target._id ? updated : c)).sort(byRecent);
  });
  return known;
}

export function setUnread(qc: QueryClient, conversationId: string, unreadCount: number): void {
  qc.setQueryData<Conversation[]>(keys.conversations, (list) =>
    list?.map((c) => (c._id === conversationId && c.unreadCount !== unreadCount ? { ...c, unreadCount } : c)),
  );
}

export function getConversation(qc: QueryClient, conversationId: string): Conversation | undefined {
  return qc.getQueryData<Conversation[]>(keys.conversations)?.find((c) => c._id === conversationId);
}

export function removeConversation(qc: QueryClient, conversationId: string): void {
  qc.setQueryData<Conversation[]>(keys.conversations, (list) => list?.filter((c) => c._id !== conversationId));
  qc.removeQueries({ queryKey: keys.messages(conversationId) });
  qc.removeQueries({ queryKey: keys.conversation(conversationId) });
}
