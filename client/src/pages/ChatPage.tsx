import { useEffect } from 'react';
import { useMatch } from 'react-router-dom';
import { ChatWindow } from '../components/chat/ChatWindow';
import { IconChat, IconLock } from '../components/common/Icons';
import { Sidebar } from '../components/sidebar/Sidebar';
import { useRealtime } from '../hooks/useRealtime';
import { useUI } from '../store/uiStore';

/**
 * WhatsApp-Web layout: list on the left, open chat on the right.
 * Below the md breakpoint they become separate screens: the list at "/",
 * the chat at "/c/:id".
 */
export default function ChatPage() {
  const match = useMatch('/c/:conversationId');
  const conversationId = match?.params.conversationId ?? null;

  useRealtime();

  useEffect(() => {
    useUI.getState().setActiveConversation(conversationId);
    return () => useUI.getState().setActiveConversation(null);
  }, [conversationId]);

  return (
    <div className="flex h-dvh overflow-hidden bg-white dark:bg-surface-dark">
      <aside
        className={`${conversationId ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-r border-line md:w-[340px] lg:w-[400px] dark:border-line-dark`}
      >
        <Sidebar />
      </aside>
      <main className={`${conversationId ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
        {conversationId ? <ChatWindow key={conversationId} conversationId={conversationId} /> : <NoChatSelected />}
      </main>
    </div>
  );
}

function NoChatSelected() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 border-b-[6px] border-brand bg-panel px-8 text-center dark:bg-panel-dark">
      <IconChat className="h-16 w-16 text-brand/70" />
      <h2 className="text-2xl font-light">LinkUp for the web</h2>
      <p className="max-w-sm text-sm text-muted dark:text-muted-dark">
        Pick a conversation on the left, or search for someone to start a new chat.
      </p>
      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted dark:text-muted-dark">
        <IconLock className="h-3.5 w-3.5" /> Only members of a chat can read its messages
      </p>
    </div>
  );
}
