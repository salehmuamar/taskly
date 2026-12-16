import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/shared/db', () => ({
  db: {
    project: { findUnique: vi.fn() },
    projectMember: { findUnique: vi.fn() },
    task: { aggregate: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    activityLog: { create: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}));

vi.mock('@/shared/lib/notifications', () => ({
  notifyAssignee: vi.fn().mockResolvedValue(undefined),
  notifyComment: vi.fn().mockResolvedValue(undefined),
  notifyStatusChange: vi.fn().mockResolvedValue(undefined),
}));

import { db } from '@/shared/db';
import { taskService } from '@/features/tasks/task.service';
import { ForbiddenError } from '@/shared/errors';

const mockDb = db as unknown as {
  project: { findUnique: ReturnType<typeof vi.fn> };
  task: {
    aggregate: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  activityLog: { create: ReturnType<typeof vi.fn> };
};

const ownedProject = { id: 'p1', ownerId: 'u1', members: [] };

describe('task creation and movement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.project.findUnique.mockResolvedValue(ownedProject);
    mockDb.task.aggregate.mockResolvedValue({ _max: { order: 2 } });
    mockDb.task.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 't1', title: data.title, status: data.status,
    }));
    mockDb.task.findUnique.mockResolvedValue({
      id: 't1', projectId: 'p1', status: 'TODO', assigneeId: null, title: 'Task',
    });
    mockDb.task.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 't1', title: 'Task', status: data.status, completedAt: data.completedAt,
    }));
    mockDb.activityLog.create.mockResolvedValue({});
  });

  it('creates a task at the next order with default TODO status', async () => {
    const task = await taskService.create('p1', 'u1', { title: 'Write tests' });
    expect(task.id).toBe('t1');
    const call = mockDb.task.create.mock.calls[0][0];
    expect(call.data.title).toBe('Write tests');
    expect(call.data.status).toBe('TODO');
    expect(call.data.order).toBe(3);
    expect(mockDb.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'TASK_CREATED' }) }),
    );
  });

  it('moves a task to IN_PROGRESS and clears completedAt', async () => {
    const task = await taskService.update('t1', 'u1', { status: 'IN_PROGRESS' });
    expect(task.status).toBe('IN_PROGRESS');
    const call = mockDb.task.update.mock.calls[0][0];
    expect(call.data.status).toBe('IN_PROGRESS');
    expect(call.data.completedAt).toBeNull();
    expect(mockDb.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'TASK_UPDATED' }) }),
    );
  });

  it('sets completedAt when a task moves to DONE', async () => {
    await taskService.update('t1', 'u1', { status: 'DONE' });
    expect(mockDb.task.update.mock.calls[0][0].data.completedAt).toBeInstanceOf(Date);
  });

  it('refuses to let a viewer create a task', async () => {
    mockDb.project.findUnique.mockResolvedValue({
      id: 'p1', ownerId: 'someone-else', members: [{ userId: 'u1', role: 'VIEWER' }],
    });
    await expect(taskService.create('p1', 'u1', { title: 'Nope' })).rejects.toBeInstanceOf(ForbiddenError);
    expect(mockDb.task.create).not.toHaveBeenCalled();
  });
});
