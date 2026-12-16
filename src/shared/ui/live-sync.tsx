'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { apiClient, setCacheUser } from '@/shared/lib/api-client';
import { useSocket } from '@/shared/hooks/use-socket';

/**
 * One subscription for the whole dashboard. It joins every project the signed-in
 * user belongs to, so task/comment/member/attachment broadcasts actually reach
 * the UI. On any event it invalidates the API cache and refreshes server data.
 */
export function LiveSync() {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const router = useRouter();
  const [projectIds, setProjectIds] = useState<string[]>([]);

  useEffect(() => {
    if (!userId) return;
    setCacheUser(userId);
    let active = true;
    apiClient
      .get<{ data: Array<{ id: string }> }>('/api/projects')
      .then((res) => { if (active) setProjectIds(res.data.map((p) => p.id)); })
      .catch(() => {});
    return () => { active = false; };
  }, [userId]);

  useSocket({
    projectIds,
    onTaskCreated: () => {},
    onTaskUpdated: () => {},
    onTaskDeleted: () => {},
    onCommentAdded: () => {},
    onMemberChanged: () => {},
    onAttachmentCreated: () => {},
    onAnyEvent: () => router.refresh(),
  });

  return null;
}
