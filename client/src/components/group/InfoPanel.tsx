import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { conversationsApi } from '../../api/endpoints';
import { errorMessage } from '../../api/http';
import { removeConversation, upsertConversation } from '../../lib/cache';
import { conversationImage, conversationTitle, otherMember } from '../../lib/conversation';
import { formatLastSeen } from '../../lib/format';
import { useAuth } from '../../store/authStore';
import { usePresence } from '../../store/realtimeStore';
import type { Conversation, Member, User } from '../../types';
import { Avatar } from '../common/Avatar';
import { ImagePicker } from '../common/ImagePicker';
import { IconCheck, IconLogout, IconPencil, IconUserPlus, IconX } from '../common/Icons';
import { Modal, Spinner } from '../common/ui';
import { UserPicker } from './UserPicker';

export function InfoPanel({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const isGroup = conversation.type === 'group';
  return (
    <aside className="flex w-full flex-col border-l border-line bg-white xl:w-[380px] xl:shrink-0 dark:border-line-dark dark:bg-surface-dark">
      <header className="flex h-[60px] shrink-0 items-center gap-3 bg-panel px-3 dark:bg-panel-dark">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close info">
          <IconX />
        </button>
        <h2 className="font-medium">{isGroup ? 'Group info' : 'Contact info'}</h2>
      </header>
      <div className="scrollbar-thin flex-1 overflow-y-auto">
        {isGroup ? <GroupInfo conversation={conversation} /> : <ContactInfo conversation={conversation} />}
      </div>
    </aside>
  );
}

function ContactInfo({ conversation }: { conversation: Conversation }) {
  const me = useAuth((s) => s.user)!;
  const other = otherMember(conversation, me._id);
  const presence = usePresence(other);
  if (!other) return null;
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
      <Avatar name={other.name} src={other.avatar} seed={other._id} size="xl" />
      <h3 className="mt-3 text-xl font-medium">{other.name}</h3>
      <p className="text-sm text-muted dark:text-muted-dark">{other.email}</p>
      <p className={`text-sm ${presence.isOnline ? 'text-brand' : 'text-muted dark:text-muted-dark'}`}>
        {presence.isOnline ? 'online' : formatLastSeen(presence.lastSeen)}
      </p>
    </div>
  );
}

function GroupInfo({ conversation }: { conversation: Conversation }) {
  const me = useAuth((s) => s.user)!;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const amAdmin = conversation.members.some((m) => m.user._id === me._id && m.role === 'admin');
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(conversation.name ?? '');
  const [addOpen, setAddOpen] = useState(false);

  const update = useMutation({
    mutationFn: (data: { name?: string; image?: File }) => conversationsApi.update(conversation._id, data),
    onSuccess: (updated) => {
      upsertConversation(qc, updated);
      setEditingName(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => conversationsApi.removeMember(conversation._id, userId),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const leave = useMutation({
    mutationFn: () => conversationsApi.removeMember(conversation._id, me._id),
    onSuccess: () => {
      removeConversation(qc, conversation._id);
      toast.success(`You left "${conversation.name ?? 'the group'}"`);
      navigate('/', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  // Admins first, then alphabetical; "You" at the very top.
  const members = [...conversation.members].sort((a, b) => {
    if (a.user._id === me._id) return -1;
    if (b.user._id === me._id) return 1;
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.user.name.localeCompare(b.user.name);
  });

  const saveName = () => {
    const trimmed = name.trim();
    if (!trimmed) return toast.error('Group name is required');
    if (trimmed === conversation.name) return setEditingName(false);
    update.mutate({ name: trimmed });
  };

  return (
    <>
      <div className="flex flex-col items-center gap-2 px-6 pt-8 pb-6 text-center">
        <ImagePicker
          name={conversationTitle(conversation, me._id)}
          src={conversationImage(conversation, me._id)}
          seed={conversation._id}
          group
          editable={amAdmin}
          busy={update.isPending && update.variables?.image !== undefined}
          onPick={(image) => update.mutate({ image })}
        />
        {editingName ? (
          <form
            className="mt-3 flex w-full items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              saveName();
            }}
          >
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus aria-label="Group name" />
            <button type="submit" className="icon-btn text-brand" aria-label="Save name" disabled={update.isPending}>
              {update.isPending ? <Spinner className="h-4 w-4" /> : <IconCheck />}
            </button>
            <button type="button" className="icon-btn" aria-label="Cancel" onClick={() => setEditingName(false)}>
              <IconX />
            </button>
          </form>
        ) : (
          <div className="mt-3 flex items-center gap-1">
            <h3 className="text-xl font-medium break-all">{conversation.name}</h3>
            {amAdmin && (
              <button
                type="button"
                className="icon-btn h-8 w-8"
                aria-label="Rename group"
                onClick={() => {
                  setName(conversation.name ?? '');
                  setEditingName(true);
                }}
              >
                <IconPencil className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <p className="text-sm text-muted dark:text-muted-dark">Group · {conversation.members.length} members</p>
      </div>

      <section className="border-t-8 border-panel dark:border-black/30">
        <p className="px-5 pt-4 pb-2 text-sm text-muted dark:text-muted-dark">{conversation.members.length} members</p>
        {amAdmin && (
          <button type="button" onClick={() => setAddOpen(true)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-panel dark:hover:bg-panel-dark">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-white">
              <IconUserPlus className="h-5 w-5" />
            </span>
            <span className="font-medium">Add members</span>
          </button>
        )}
        <ul>
          {members.map((member) => (
            <MemberRow
              key={member.user._id}
              member={member}
              isMe={member.user._id === me._id}
              canRemove={amAdmin && member.user._id !== me._id}
              removing={remove.isPending && remove.variables === member.user._id}
              onRemove={() => {
                if (window.confirm(`Remove ${member.user.name} from the group?`)) remove.mutate(member.user._id);
              }}
            />
          ))}
        </ul>
      </section>

      <section className="border-t-8 border-panel p-2 dark:border-black/30">
        <button
          type="button"
          disabled={leave.isPending}
          onClick={() => {
            if (window.confirm('Leave this group? You will stop receiving its messages.')) leave.mutate();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
        >
          {leave.isPending ? <Spinner className="h-5 w-5" /> : <IconLogout />}
          Leave group
        </button>
      </section>

      <AddMembersModal open={addOpen} onClose={() => setAddOpen(false)} conversation={conversation} />
    </>
  );
}

function MemberRow({ member, isMe, canRemove, removing, onRemove }: { member: Member; isMe: boolean; canRemove: boolean; removing: boolean; onRemove: () => void }) {
  const presence = usePresence(member.user);
  return (
    <li className="group flex items-center gap-3 px-5 py-2.5 hover:bg-panel/60 dark:hover:bg-panel-dark/60">
      <Avatar name={member.user.name} src={member.user.avatar} seed={member.user._id} size="sm" online={!isMe && presence.isOnline} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{isMe ? 'You' : member.user.name}</p>
        <p className="truncate text-xs text-muted dark:text-muted-dark">
          {isMe ? member.user.email : presence.isOnline ? 'online' : formatLastSeen(presence.lastSeen)}
        </p>
      </div>
      {member.role === 'admin' && <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[11px] font-medium text-brand">Admin</span>}
      {canRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={removing}
          className="rounded-full px-2 py-1 text-xs font-medium text-red-600 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 focus-visible:opacity-100 dark:text-red-400 dark:hover:bg-red-950/30 [@media(hover:none)]:opacity-100"
        >
          {removing ? <Spinner className="h-3 w-3" /> : 'Remove'}
        </button>
      )}
    </li>
  );
}

function AddMembersModal({ open, onClose, conversation }: { open: boolean; onClose: () => void; conversation: Conversation }) {
  return (
    <Modal open={open} onClose={onClose} title="Add members">
      <AddMembersForm conversation={conversation} onDone={onClose} />
    </Modal>
  );
}

function AddMembersForm({ conversation, onDone }: { conversation: Conversation; onDone: () => void }) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<User[]>([]);
  const add = useMutation({
    mutationFn: () =>
      conversationsApi.addMembers(
        conversation._id,
        selected.map((u) => u._id),
      ),
    onSuccess: (updated) => {
      upsertConversation(qc, updated);
      toast.success(selected.length === 1 ? `${selected[0]!.name} added` : `${selected.length} people added`);
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div className="space-y-4">
      <UserPicker selected={selected} onChange={setSelected} excludeIds={conversation.members.map((m) => m.user._id)} />
      <div className="flex justify-end">
        <button type="button" className="btn-primary" disabled={selected.length === 0 || add.isPending} onClick={() => add.mutate()}>
          {add.isPending && <Spinner className="h-4 w-4" />} Add {selected.length > 0 ? selected.length : ''}
        </button>
      </div>
    </div>
  );
}
