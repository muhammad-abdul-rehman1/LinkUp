import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { conversationsApi, usersApi } from '../../api/endpoints';
import { errorMessage } from '../../api/http';
import { useObjectUrl } from '../../hooks/utils';
import { upsertConversation } from '../../lib/cache';
import { useAuth } from '../../store/authStore';
import type { User } from '../../types';
import { ImagePicker } from '../common/ImagePicker';
import { Modal, Spinner } from '../common/ui';
import { UserPicker } from '../group/UserPicker';

// Each form lives in its own component so its state resets every time the modal opens.

export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Your profile">
      <ProfileForm onDone={onClose} />
    </Modal>
  );
}

function ProfileForm({ onDone }: { onDone: () => void }) {
  const me = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const [name, setName] = useState(me.name);
  const [avatar, setAvatar] = useState<File | null>(null);
  const preview = useObjectUrl(avatar);

  const save = useMutation({
    mutationFn: () =>
      usersApi.updateMe({ name: name.trim() !== me.name ? name.trim() : undefined, avatar: avatar ?? undefined }),
    onSuccess: (user) => {
      setUser({ ...me, ...user });
      toast.success('Profile updated');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const trimmed = name.trim();
  const valid = trimmed.length >= 2 && trimmed.length <= 50;
  const changed = trimmed !== me.name || avatar !== null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && changed) save.mutate();
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="flex justify-center">
        <ImagePicker name={me.name} src={preview ?? me.avatar} seed={me._id} onPick={setAvatar} />
      </div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} />
        {!valid && <span className="mt-1 block text-xs text-red-600">Name must be 2–50 characters</span>}
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Email</span>
        <input className="input opacity-70" value={me.email} readOnly />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={!valid || !changed || save.isPending}>
          {save.isPending && <Spinner className="h-4 w-4" />} Save
        </button>
      </div>
    </form>
  );
}

export function NewGroupModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="New group">
      <NewGroupForm onDone={onClose} />
    </Modal>
  );
}

function NewGroupForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [members, setMembers] = useState<User[]>([]);
  const preview = useObjectUrl(image);

  const create = useMutation({
    mutationFn: async () => {
      const group = await conversationsApi.createGroup(
        name.trim(),
        members.map((u) => u._id),
      );
      if (!image) return group;
      try {
        return await conversationsApi.update(group._id, { image });
      } catch (err) {
        toast.error(`Group created, but the photo failed: ${errorMessage(err)}`);
        return group;
      }
    },
    onSuccess: (group) => {
      upsertConversation(qc, group);
      onDone();
      navigate(`/c/${group._id}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const canCreate = name.trim().length > 0 && members.length > 0 && !create.isPending;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canCreate) create.mutate();
      }}
      className="space-y-4"
    >
      <div className="flex items-center gap-4">
        <ImagePicker name={name || 'Group'} src={preview} group size="lg" onPick={setImage} />
        <label className="block flex-1">
          <span className="mb-1.5 block text-sm font-medium">Group name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus placeholder="e.g. Weekend plans" />
        </label>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Members</p>
        <UserPicker selected={members} onChange={setMembers} />
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-xs text-muted dark:text-muted-dark">
          {members.length === 0 ? 'Add at least one person' : `${members.length} selected`}
        </span>
        <button type="submit" className="btn-primary" disabled={!canCreate}>
          {create.isPending && <Spinner className="h-4 w-4" />} Create group
        </button>
      </div>
    </form>
  );
}
