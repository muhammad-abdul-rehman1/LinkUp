import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { messagesApi } from '../../api/endpoints';
import { errorMessage } from '../../api/http';
import { useClickOutside, useObjectUrl } from '../../hooks/utils';
import { applyNewMessageToList, patchMessage, removeMessageByClientId, upsertMessage } from '../../lib/cache';
import { messageText } from '../../lib/conversation';
import { ATTACHMENT_ACCEPT, isImage, validateFile } from '../../lib/files';
import { formatBytes } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import { useAuth } from '../../store/authStore';
import { useUI } from '../../store/uiStore';
import type { Conversation, Message } from '../../types';
import { IconCheck, IconFile, IconPaperclip, IconPencil, IconSend, IconSmile, IconX } from '../common/Icons';
import { Spinner } from '../common/ui';

const EmojiPickerPopover = lazy(() => import('./EmojiPickerPopover'));

const MAX_LENGTH = 4000;

/** crypto.randomUUID needs a secure context; plain-http LAN testing doesn't have one. */
function makeClientId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Sends typing:start (re-sent every 3s while typing) and typing:stop after 2.5s idle. */
function useTypingEmitter(conversationId: string) {
  const state = useRef({ typing: false, lastStart: 0, stopTimer: 0 });

  const stop = useCallback(() => {
    const s = state.current;
    window.clearTimeout(s.stopTimer);
    if (s.typing) {
      getSocket()?.emit('typing:stop', { conversationId });
      s.typing = false;
    }
  }, [conversationId]);

  const ping = useCallback(() => {
    const s = state.current;
    const now = Date.now();
    if (!s.typing || now - s.lastStart > 3000) {
      getSocket()?.emit('typing:start', { conversationId });
      s.typing = true;
      s.lastStart = now;
    }
    window.clearTimeout(s.stopTimer);
    s.stopTimer = window.setTimeout(stop, 2500);
  }, [conversationId, stop]);

  useEffect(() => stop, [stop]);
  return { ping, stop };
}

interface Props {
  conversation: Conversation;
  replyTo: Message | null;
  editing: Message | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSent: () => void;
}

export function MessageInput({ conversation, replyTo, editing, onCancelReply, onCancelEdit, onSent }: Props) {
  const me = useAuth((s) => s.user)!;
  const dark = useUI((s) => s.theme === 'dark');
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const preview = useObjectUrl(file && isImage(file.type) ? file : null);
  const typing = useTypingEmitter(conversation._id);
  const closeEmoji = useCallback(() => setEmojiOpen(false), []);
  useClickOutside(emojiRef, closeEmoji, emojiOpen);

  // Load the message into the box when editing starts; focus when replying.
  useEffect(() => {
    if (editing) {
      setText(editing.content);
      setFile(null);
    }
    if (editing || replyTo) textareaRef.current?.focus();
  }, [editing, replyTo]);

  // Grow the textarea with its content, up to ~6 lines.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const pickFile = (picked: File | undefined | null) => {
    if (!picked) return;
    if (editing) {
      toast.error('Finish editing before attaching a file');
      return;
    }
    const error = validateFile(picked);
    if (error) toast.error(error);
    else setFile(picked);
  };

  const cancelEdit = () => {
    setText('');
    onCancelEdit();
  };

  const saveEdit = async (content: string) => {
    if (!editing) return;
    if (!content) {
      toast.error("A message can't be empty");
      return;
    }
    if (content === editing.content) {
      cancelEdit();
      return;
    }
    setSaving(true);
    try {
      patchMessage(qc, await messagesApi.edit(editing._id, content));
      cancelEdit();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const send = async () => {
    const content = text.trim();
    if (content.length > MAX_LENGTH) {
      toast.error(`Message is too long (max ${MAX_LENGTH} characters)`);
      return;
    }
    if (editing) return saveEdit(content);
    if (!content && !file) return;

    // Optimistic bubble: shown immediately with a clock icon, swapped for the
    // saved message (matched by clientId) when the server responds.
    const clientId = makeClientId();
    const now = new Date().toISOString();
    const sentFile = file;
    const localUrl = sentFile && isImage(sentFile.type) ? URL.createObjectURL(sentFile) : '';
    const optimistic: Message = {
      _id: `temp-${clientId}`,
      clientId,
      pending: true,
      conversation: conversation._id,
      sender: { _id: me._id, name: me.name, avatar: me.avatar },
      type: sentFile ? (isImage(sentFile.type) ? 'image' : 'file') : 'text',
      content,
      attachment: sentFile ? { url: localUrl, name: sentFile.name, size: sentFile.size, mimeType: sentFile.type } : null,
      replyTo: replyTo
        ? { _id: replyTo._id, content: replyTo.content, type: replyTo.type, attachment: replyTo.attachment, sender: replyTo.sender, deletedAt: replyTo.deletedAt }
        : null,
      deliveredTo: [],
      seenBy: [],
      editedAt: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    upsertMessage(qc, optimistic);
    setText('');
    setFile(null);
    setEmojiOpen(false);
    onCancelReply();
    typing.stop();
    onSent();

    try {
      const saved = await messagesApi.send(conversation._id, {
        content,
        clientId,
        replyTo: replyTo?._id,
        file: sentFile ?? undefined,
      });
      upsertMessage(qc, saved, clientId);
      applyNewMessageToList(qc, saved, false);
    } catch (err) {
      removeMessageByClientId(qc, conversation._id, clientId);
      toast.error(errorMessage(err, 'Message not sent'));
      // Put the draft back so nothing is lost.
      setText((current) => current || content);
      if (sentFile) setFile((current) => current ?? sentFile);
    } finally {
      if (localUrl) window.setTimeout(() => URL.revokeObjectURL(localUrl), 10_000);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      if (editing) cancelEdit();
      else if (replyTo) onCancelReply();
      return;
    }
    // Enter sends on desktop; on touch keyboards Enter inserts a new line.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const canSend = (text.trim().length > 0 || file !== null) && !saving;

  return (
    <div className="shrink-0 border-l border-line bg-panel px-2 py-2 sm:px-4 dark:border-line-dark dark:bg-panel-dark">
      {(replyTo || editing) && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border-l-4 border-brand bg-white/80 py-1.5 pr-1 pl-3 dark:bg-black/20">
          {editing && <IconPencil className="h-4 w-4 shrink-0 text-brand" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-brand">
              {editing ? 'Editing message' : `Replying to ${replyTo!.sender._id === me._id ? 'yourself' : replyTo!.sender.name}`}
            </p>
            <p className="truncate text-sm text-muted dark:text-muted-dark">{messageText((editing ?? replyTo)!)}</p>
          </div>
          <button type="button" className="icon-btn h-8 w-8" onClick={editing ? cancelEdit : onCancelReply} aria-label={editing ? 'Cancel editing' : 'Cancel reply'}>
            <IconX className="h-4 w-4" />
          </button>
        </div>
      )}

      {file && (
        <div className="mb-2 flex items-center gap-3 rounded-lg bg-white/80 p-2 dark:bg-black/20">
          {preview ? (
            <img src={preview} alt="" className="h-14 w-14 rounded object-cover" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded bg-brand/15 text-brand">
              <IconFile className="h-6 w-6" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted dark:text-muted-dark">{formatBytes(file.size)} · add a caption below (optional)</p>
          </div>
          <button type="button" className="icon-btn h-8 w-8" onClick={() => setFile(null)} aria-label="Remove attachment">
            <IconX className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex items-end gap-1">
        <div ref={emojiRef} className="relative">
          <button type="button" className="icon-btn" onClick={() => setEmojiOpen((o) => !o)} aria-label="Emoji" aria-expanded={emojiOpen}>
            <IconSmile className="h-6 w-6" />
          </button>
          {emojiOpen && (
            <div className="absolute bottom-12 left-0 z-20 shadow-xl">
              <Suspense
                fallback={
                  <div className="flex h-[380px] w-[320px] items-center justify-center rounded-lg bg-white text-brand dark:bg-elevated-dark">
                    <Spinner />
                  </div>
                }
              >
                <EmojiPickerPopover onPick={insertEmoji} dark={dark} />
              </Suspense>
            </div>
          )}
        </div>

        <button type="button" className="icon-btn" onClick={() => fileInputRef.current?.click()} disabled={Boolean(editing)} aria-label="Attach a file" title="Attach an image or file (max 5 MB)">
          <IconPaperclip className="h-6 w-6" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          className="hidden"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          maxLength={MAX_LENGTH}
          onChange={(e) => {
            setText(e.target.value);
            if (!editing) {
              if (e.target.value.trim()) typing.ping();
              else typing.stop();
            }
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const pasted = e.clipboardData.files[0];
            if (pasted) {
              e.preventDefault();
              pickFile(pasted);
            }
          }}
          placeholder={file ? 'Add a caption' : 'Type a message'}
          aria-label="Message"
          className="scrollbar-thin mx-1 min-h-[42px] flex-1 resize-none rounded-lg bg-white px-3 py-2.5 text-[15px] leading-snug outline-none placeholder:text-muted dark:bg-[#2a3942] dark:placeholder:text-muted-dark"
        />

        <button
          type="button"
          onClick={() => void send()}
          disabled={!canSend}
          aria-label={editing ? 'Save edit' : 'Send message'}
          className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:opacity-40"
        >
          {saving ? <Spinner className="h-4 w-4" /> : editing ? <IconCheck /> : <IconSend className="h-5 w-5" />}
        </button>
      </div>
    </div>
  );
}
