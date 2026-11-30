import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { conversationsApi, usersApi } from '../../api/endpoints';
import { errorMessage } from '../../api/http';
import { useConversations } from '../../hooks/useConversations';
import { useDebounce } from '../../hooks/utils';
import { upsertConversation } from '../../lib/cache';
import { conversationTitle } from '../../lib/conversation';
import {
  disableNotifications,
  enableNotifications,
  notificationsEnabled,
  notificationsSupported,
} from '../../lib/notifications';
import { useAuth } from '../../store/authStore';
import { usePresence } from '../../store/realtimeStore';
import { useUI } from '../../store/uiStore';
import type { User } from '../../types';
import { Avatar } from '../common/Avatar';
import { IconBell, IconBellOff, IconChat, IconLogout, IconMoon, IconSearch, IconSun, IconUserPlus, IconX } from '../common/Icons';
import { EmptyState, Spinner } from '../common/ui';
import { ConversationItem } from './ConversationItem';
import { NewGroupModal, ProfileModal } from './Modals';

export function Sidebar() {
  const me = useAuth((s) => s.user)!;
  const logout = useAuth((s) => s.logout);
  const theme = useUI((s) => s.theme);
  const toggleTheme = useUI((s) => s.toggleTheme);
  const connected = useUI((s) => s.connected);
  const activeId = useUI((s) => s.activeConversationId);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [notifyOn, setNotifyOn] = useState(notificationsEnabled);

  const conversations = useConversations();
  const term = query.trim().toLowerCase();
  const q = useDebounce(query.trim(), 300);
  const people = useQuery({
    queryKey: ['userSearch', q],
    queryFn: () => usersApi.search(q),
    enabled: q.length > 0,
    staleTime: 10_000,
  });

  const chats = useMemo(
    () =>
      term
        ? conversations.data?.filter((c) => conversationTitle(c, me._id).toLowerCase().includes(term))
        : conversations.data,
    [conversations.data, term, me._id],
  );

  // Unread total in the browser tab title, e.g. "(3) LinkUp"
  const totalUnread = conversations.data?.reduce((sum, c) => sum + c.unreadCount, 0) ?? 0;
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) LinkUp` : 'LinkUp';
  }, [totalUnread]);

  const startChat = useMutation({
    mutationFn: (userId: string) => conversationsApi.createDirect(userId),
    onSuccess: (conversation) => {
      upsertConversation(qc, conversation);
      setQuery('');
      navigate(`/c/${conversation._id}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const toggleNotifications = async () => {
    if (!notificationsSupported()) {
      toast.error('This browser does not support notifications');
      return;
    }
    if (notifyOn) {
      disableNotifications();
      setNotifyOn(false);
      toast('Notifications turned off');
      return;
    }
    const permission = await enableNotifications();
    if (permission === 'granted') {
      setNotifyOn(true);
      toast.success('You will be notified about new messages');
    } else {
      toast.error('Notifications are blocked. Allow them in your browser settings.');
    }
  };

  return (
    <>
      <header className="flex h-[60px] shrink-0 items-center justify-between gap-2 bg-panel px-3 dark:bg-panel-dark">
        <button type="button" onClick={() => setProfileOpen(true)} className="rounded-full" aria-label="Your profile" title="Your profile">
          <Avatar name={me.name} src={me.avatar} seed={me._id} size="sm" />
        </button>
        <div className="flex items-center">
          <button type="button" className="icon-btn" onClick={toggleNotifications} title={notifyOn ? 'Turn off notifications' : 'Turn on notifications'} aria-label="Toggle notifications">
            {notifyOn ? <IconBell /> : <IconBellOff />}
          </button>
          <button type="button" className="icon-btn" onClick={toggleTheme} title="Toggle dark mode" aria-label="Toggle dark mode">
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <button type="button" className="icon-btn" onClick={() => setGroupOpen(true)} title="New group" aria-label="New group">
            <IconUserPlus />
          </button>
          <button type="button" className="icon-btn" onClick={() => void logout()} title="Log out" aria-label="Log out">
            <IconLogout />
          </button>
        </div>
      </header>

      {!connected && (
        <div className="flex items-center gap-2 bg-amber-100 px-4 py-2 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" role="status">
          <Spinner className="h-3 w-3" /> Connecting… messages will sync when the connection is back.
        </div>
      )}

      <div className="border-b border-line px-3 py-2 dark:border-line-dark">
        <div className="relative">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted dark:text-muted-dark" />
          <input
            className="w-full rounded-lg bg-panel py-2 pr-9 pl-10 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-brand/30 dark:bg-panel-dark dark:placeholder:text-muted-dark"
            placeholder="Search chats or find people"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search chats or people"
          />
          {query && (
            <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-muted dark:text-muted-dark" onClick={() => setQuery('')} aria-label="Clear search">
              <IconX className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto">
        {conversations.isPending ? (
          <ListSkeleton />
        ) : conversations.isError ? (
          <EmptyState title="Couldn't load your chats">
            <button type="button" className="btn-ghost mt-2" onClick={() => void conversations.refetch()}>
              Try again
            </button>
          </EmptyState>
        ) : (
          <>
            {term && <SectionLabel>Chats</SectionLabel>}
            {chats && chats.length > 0
              ? chats.map((c) => <ConversationItem key={c._id} conversation={c} meId={me._id} active={c._id === activeId} />)
              : !term && (
                  <EmptyState icon={<IconChat className="h-12 w-12" />} title="No chats yet">
                    Search for a name or email above to start a conversation.
                  </EmptyState>
                )}
            {term && chats?.length === 0 && <p className="px-4 py-2 text-sm text-muted dark:text-muted-dark">No matching chats</p>}

            {term && (
              <>
                <SectionLabel>People</SectionLabel>
                {people.isFetching && !people.data ? (
                  <div className="flex justify-center py-4 text-brand">
                    <Spinner />
                  </div>
                ) : people.data?.length === 0 ? (
                  <p className="px-4 py-2 text-sm text-muted dark:text-muted-dark">No people found</p>
                ) : (
                  people.data?.map((user) => (
                    <PersonRow key={user._id} user={user} busy={startChat.isPending && startChat.variables === user._id} onClick={() => startChat.mutate(user._id)} />
                  ))
                )}
              </>
            )}
          </>
        )}
      </div>

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
      <NewGroupModal open={groupOpen} onClose={() => setGroupOpen(false)} />
    </>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <p className="px-4 pt-4 pb-1 text-xs font-medium tracking-wide text-brand uppercase">{children}</p>;
}

function PersonRow({ user, busy, onClick }: { user: User; busy: boolean; onClick: () => void }) {
  const presence = usePresence(user);
  return (
    <button type="button" onClick={onClick} disabled={busy} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-panel/70 dark:hover:bg-panel-dark/60">
      <Avatar name={user.name} src={user.avatar} seed={user._id} online={presence.isOnline} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{user.name}</span>
        <span className="block truncate text-sm text-muted dark:text-muted-dark">{user.email}</span>
      </span>
      {busy && <Spinner className="h-4 w-4 text-brand" />}
    </button>
  );
}

function ListSkeleton() {
  return (
    <div className="animate-pulse" aria-label="Loading chats">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <div className="h-12 w-12 rounded-full bg-panel dark:bg-panel-dark" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/2 rounded bg-panel dark:bg-panel-dark" />
            <div className="h-3 w-3/4 rounded bg-panel dark:bg-panel-dark" />
          </div>
        </div>
      ))}
    </div>
  );
}
