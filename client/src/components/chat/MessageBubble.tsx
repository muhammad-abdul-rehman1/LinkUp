import { memo, useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { messagesApi } from '../../api/endpoints';
import { errorMessage } from '../../api/http';
import { useClickOutside } from '../../hooks/utils';
import { patchMessage } from '../../lib/cache';
import { messageText } from '../../lib/conversation';
import { formatBytes, formatTime } from '../../lib/format';
import { receiptStatus } from '../../lib/receipts';
import type { Message, ReplyPreview } from '../../types';
import { Avatar } from '../common/Avatar';
import { IconBan, IconChevronDown, IconCopy, IconDownload, IconFile, IconPencil, IconReply, IconTrash } from '../common/Icons';
import { Spinner } from '../common/ui';
import { ReadReceipt } from './ReadReceipt';

const NAME_COLORS = ['text-rose-600', 'text-orange-600', 'text-amber-700', 'text-emerald-700', 'text-teal-600', 'text-sky-600', 'text-indigo-500', 'text-violet-600', 'text-fuchsia-600', 'text-pink-600'];

function nameColor(id: string): string {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return NAME_COLORS[hash % NAME_COLORS.length]!;
}

/** Scrolls to a loaded message and flashes it (used by reply quotes). */
function jumpToMessage(id: string) {
  const el = document.getElementById(`msg-${id}`);
  if (!el) {
    toast('Scroll up to load that message');
    return;
  }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.animate([{ backgroundColor: 'rgb(0 168 132 / 0.28)' }, { backgroundColor: 'transparent' }], { duration: 1600 });
}

interface Props {
  message: Message;
  meId: string;
  isGroup: boolean;
  /** First message of a run from the same sender: shows the name/avatar and a bubble tail. */
  startsRun: boolean;
  otherIds: string[];
  onReply: (message: Message) => void;
  onEdit: (message: Message) => void;
}

export const MessageBubble = memo(function MessageBubble({ message, meId, isGroup, startsRun, otherIds, onReply, onEdit }: Props) {
  if (message.type === 'system') {
    return (
      <div className="my-2 flex justify-center px-4">
        <span className="rounded-lg bg-white/90 px-3 py-1 text-center text-xs text-muted shadow-sm dark:bg-panel-dark dark:text-muted-dark">
          {message.content}
        </span>
      </div>
    );
  }
  return <ChatBubble message={message} meId={meId} isGroup={isGroup} startsRun={startsRun} otherIds={otherIds} onReply={onReply} onEdit={onEdit} />;
});

function ChatBubble({ message, meId, isGroup, startsRun, otherIds, onReply, onEdit }: Props) {
  const qc = useQueryClient();
  const isOwn = message.sender._id === meId;
  const deleted = Boolean(message.deletedAt);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useClickOutside(menuRef, closeMenu, menuOpen);

  const canAct = !deleted && !message.pending;
  const status = isOwn ? receiptStatus(message, otherIds) : null;
  const hasText = deleted || message.content.length > 0;
  const imageOnly = message.type === 'image' && !hasText;

  const remove = async () => {
    closeMenu();
    if (!window.confirm('Delete this message for everyone?')) return;
    try {
      patchMessage(qc, await messagesApi.remove(message._id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const copy = async () => {
    closeMenu();
    try {
      await navigator.clipboard.writeText(message.content);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  const meta = (
    <>
      {message.editedAt && !deleted && <span>edited</span>}
      <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
      {status && !deleted && <ReadReceipt status={status} />}
    </>
  );
  // Invisible spacer at the end of the text so the absolutely-positioned time never overlaps it.
  const metaWidth = 52 + (message.editedAt && !deleted ? 40 : 0) + (status && !deleted ? 20 : 0);

  return (
    <div id={`msg-${message._id}`} className={`flex items-end gap-1.5 rounded-lg ${isOwn ? 'justify-end' : 'justify-start'} ${startsRun ? 'mt-2' : 'mt-0.5'}`}>
      {isGroup && !isOwn && (
        <div className="w-7 shrink-0 self-start">
          {startsRun && <Avatar name={message.sender.name} src={message.sender.avatar} seed={message.sender._id} size="xs" />}
        </div>
      )}

      <div
        // Touch screens have no hover chevron: tap (or long-press) the bubble for options.
        onClick={(e) => {
          if (canAct && window.matchMedia('(hover: none)').matches && !(e.target as HTMLElement).closest('a,button')) {
            setMenuOpen(true);
          }
        }}
        onContextMenu={(e) => {
          if (!canAct || (e.target as HTMLElement).closest('a')) return;
          e.preventDefault();
          setMenuOpen(true);
        }}
        className={`group relative max-w-[85%] min-w-[90px] rounded-lg px-2 pt-1.5 pb-1 text-[14.5px] leading-snug shadow-sm sm:max-w-[65%] ${
          isOwn ? 'bg-bubble-out dark:bg-bubble-out-dark' : 'bg-white dark:bg-bubble-in-dark'
        } ${startsRun ? (isOwn ? 'rounded-tr-none' : 'rounded-tl-none') : ''} ${message.pending ? 'opacity-80' : ''}`}
      >
        {canAct && (
          <div ref={menuRef} className="absolute top-0.5 right-0.5 z-10">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Message options"
              aria-expanded={menuOpen}
              className={`rounded-full p-0.5 text-muted transition dark:text-muted-dark ${
                isOwn ? 'bg-bubble-out dark:bg-bubble-out-dark' : 'bg-white dark:bg-bubble-in-dark'
              } ${menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'} [@media(hover:none)]:invisible`}
            >
              <IconChevronDown className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div role="menu" className={`absolute top-6 w-40 overflow-hidden rounded-lg bg-white py-1 text-sm shadow-lg ring-1 ring-black/5 dark:bg-elevated-dark ${isOwn ? 'right-0' : 'left-0'}`}>
                <MenuItem icon={<IconReply className="h-4 w-4" />} onClick={() => { closeMenu(); onReply(message); }}>Reply</MenuItem>
                {message.content && <MenuItem icon={<IconCopy className="h-4 w-4" />} onClick={copy}>Copy text</MenuItem>}
                {isOwn && <MenuItem icon={<IconPencil className="h-4 w-4" />} onClick={() => { closeMenu(); onEdit(message); }}>Edit</MenuItem>}
                {isOwn && <MenuItem icon={<IconTrash className="h-4 w-4" />} onClick={remove} danger>Delete</MenuItem>}
              </div>
            )}
          </div>
        )}

        {isGroup && !isOwn && startsRun && (
          <p className={`mb-0.5 pr-5 text-[13px] font-semibold ${nameColor(message.sender._id)}`}>{message.sender.name}</p>
        )}

        {message.replyTo && !deleted && <ReplyQuote reply={message.replyTo} meId={meId} />}

        {!deleted && message.attachment && message.type === 'image' && (
          <a
            href={message.pending ? undefined : message.attachment.url}
            target="_blank"
            rel="noopener noreferrer"
            className="relative -mx-1 mb-1 block overflow-hidden rounded-md"
          >
            <img src={message.attachment.url} alt={message.attachment.name} loading="lazy" className="max-h-80 w-full min-w-40 bg-black/5 object-cover" />
            {message.pending && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white">
                <Spinner className="h-7 w-7" />
              </span>
            )}
            {imageOnly && (
              <span className="absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded-full bg-black/45 px-1.5 py-0.5 text-[11px] text-white">
                {meta}
              </span>
            )}
          </a>
        )}

        {!deleted && message.attachment && message.type === 'file' && (
          <a
            href={message.pending ? undefined : message.attachment.url}
            download={message.attachment.name}
            // Cloudinary files live on another origin, where `download` is ignored: open them in a new tab.
            target="_blank"
            rel="noopener noreferrer"
            className="mb-1 flex items-center gap-3 rounded-md bg-black/5 p-2.5 pr-3 dark:bg-black/20"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-brand/15 text-brand">
              <IconFile />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{message.attachment.name}</span>
              <span className="block text-xs text-muted dark:text-muted-dark">
                {(message.attachment.name.split('.').pop() ?? 'file').toUpperCase()} · {formatBytes(message.attachment.size)}
              </span>
            </span>
            {message.pending ? <Spinner className="h-4 w-4" /> : <IconDownload className="h-5 w-5 text-muted dark:text-muted-dark" />}
          </a>
        )}

        {hasText && (
          <p className={`pr-1 break-words whitespace-pre-wrap [overflow-wrap:anywhere] ${deleted ? 'flex items-center gap-1.5 text-muted italic dark:text-muted-dark' : ''}`}>
            {deleted ? (
              <>
                <IconBan className="h-4 w-4 shrink-0" />
                {isOwn ? 'You deleted this message' : 'This message was deleted'}
              </>
            ) : (
              message.content
            )}
            <span className="inline-block" style={{ width: metaWidth }} aria-hidden="true" />
          </p>
        )}

        {!imageOnly && (
          <span
            className={`flex items-center justify-end gap-1 text-[11px] leading-none text-muted dark:text-muted-dark ${
              hasText ? 'absolute right-2 bottom-1.5' : 'pt-0.5'
            }`}
          >
            {meta}
          </span>
        )}
      </div>
    </div>
  );
}

function ReplyQuote({ reply, meId }: { reply: ReplyPreview; meId: string }) {
  return (
    <button
      type="button"
      onClick={() => jumpToMessage(reply._id)}
      className="mb-1 flex w-full min-w-0 flex-col rounded-md border-l-4 border-brand bg-black/5 px-2 py-1 text-left dark:bg-black/20"
    >
      <span className="text-xs font-semibold text-brand">{reply.sender?._id === meId ? 'You' : (reply.sender?.name ?? 'Unknown')}</span>
      <span className="line-clamp-2 text-xs text-muted dark:text-muted-dark">{messageText(reply)}</span>
    </button>
  );
}

function MenuItem({ icon, children, onClick, danger = false }: { icon: React.ReactNode; children: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-panel dark:hover:bg-panel-dark ${danger ? 'text-red-600 dark:text-red-400' : ''}`}
    >
      {icon}
      {children}
    </button>
  );
}
