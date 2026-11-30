import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usersApi } from '../../api/endpoints';
import { useDebounce } from '../../hooks/utils';
import type { User } from '../../types';
import { Avatar } from '../common/Avatar';
import { IconCheck, IconSearch, IconX } from '../common/Icons';
import { Spinner } from '../common/ui';

interface Props {
  selected: User[];
  onChange: (users: User[]) => void;
  excludeIds?: string[];
}

/** Search users and pick several (new group, add members). */
export function UserPicker({ selected, onChange, excludeIds = [] }: Props) {
  const [query, setQuery] = useState('');
  const q = useDebounce(query.trim(), 300);
  const search = useQuery({
    queryKey: ['userSearch', q],
    queryFn: () => usersApi.search(q),
    enabled: q.length > 0,
    staleTime: 10_000,
  });

  const results = (search.data ?? []).filter((u) => !excludeIds.includes(u._id));
  const isSelected = (id: string) => selected.some((u) => u._id === id);
  const toggle = (user: User) =>
    onChange(isSelected(user._id) ? selected.filter((u) => u._id !== user._id) : [...selected, user]);

  return (
    <div>
      {selected.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2" aria-label="Selected people">
          {selected.map((user) => (
            <li key={user._id} className="flex items-center gap-1.5 rounded-full bg-panel py-1 pr-1 pl-1 text-sm dark:bg-panel-dark">
              <Avatar name={user.name} src={user.avatar} seed={user._id} size="xs" />
              <span className="max-w-32 truncate">{user.name}</span>
              <button
                type="button"
                className="rounded-full p-0.5 text-muted hover:bg-black/10 dark:text-muted-dark dark:hover:bg-white/10"
                onClick={() => toggle(user)}
                aria-label={`Remove ${user.name}`}
              >
                <IconX className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <IconSearch className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted dark:text-muted-dark" />
        <input
          className="input pl-9"
          placeholder="Search people by name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search people"
        />
      </div>

      <div className="mt-2 min-h-24">
        {!q && <p className="py-6 text-center text-sm text-muted dark:text-muted-dark">Type a name or email to find people.</p>}
        {q && search.isFetching && !search.data && (
          <div className="flex justify-center py-6 text-brand">
            <Spinner />
          </div>
        )}
        {q && search.isError && <p className="py-6 text-center text-sm text-red-600">Search failed. Try again.</p>}
        {q && search.data && results.length === 0 && (
          <p className="py-6 text-center text-sm text-muted dark:text-muted-dark">No people found.</p>
        )}
        <ul>
          {results.map((user) => {
            const checked = isSelected(user._id);
            return (
              <li key={user._id}>
                <button
                  type="button"
                  onClick={() => toggle(user)}
                  aria-pressed={checked}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-panel dark:hover:bg-panel-dark"
                >
                  <Avatar name={user.name} src={user.avatar} seed={user._id} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{user.name}</span>
                    <span className="block truncate text-xs text-muted dark:text-muted-dark">{user.email}</span>
                  </span>
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded border ${
                      checked ? 'border-brand bg-brand text-white' : 'border-muted dark:border-muted-dark'
                    }`}
                  >
                    {checked && <IconCheck className="h-3.5 w-3.5" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
