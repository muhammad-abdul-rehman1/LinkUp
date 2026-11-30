import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { conversationsApi } from '../api/endpoints';
import { keys, upsertConversation } from '../lib/cache';

export function useConversations() {
  return useQuery({ queryKey: keys.conversations, queryFn: conversationsApi.list });
}

/**
 * One conversation, read from the sidebar list when it's there. If it isn't
 * (e.g. opened by URL), it's fetched on its own and added to the list.
 */
export function useConversation(conversationId: string) {
  const qc = useQueryClient();
  const list = useConversations();
  const fromList = list.data?.find((c) => c._id === conversationId);

  const single = useQuery({
    queryKey: keys.conversation(conversationId),
    queryFn: () => conversationsApi.get(conversationId),
    enabled: list.isSuccess && !fromList,
  });

  useEffect(() => {
    if (single.data) upsertConversation(qc, single.data);
  }, [single.data, qc]);

  return {
    conversation: fromList ?? single.data ?? null,
    isLoading: list.isPending || (!fromList && single.isPending && single.fetchStatus !== 'idle'),
    isError: list.isError || (!fromList && single.isError),
  };
}
