import { db } from '../db';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** A user can reach a project when they own it or are an explicit member. */
export async function canAccessProject(userId: string, projectId: string): Promise<boolean> {
  if (!SAFE_ID.test(projectId)) return false;
  const project = await db.project.findFirst({
    where: {
      id: projectId,
      OR: [{ ownerId: userId }, { members: { some: { userId } } }],
    },
    select: { id: true },
  });
  return Boolean(project);
}

/** A user can reach a task when they can reach the project that contains it. */
export async function canAccessTask(userId: string, taskId: string): Promise<boolean> {
  if (!SAFE_ID.test(taskId)) return false;
  const task = await db.task.findFirst({
    where: {
      id: taskId,
      project: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    },
    select: { id: true },
  });
  return Boolean(task);
}

/** All projects a user may join — used to subscribe to live events. */
export async function getUserProjectIds(userId: string): Promise<string[]> {
  const projects = await db.project.findMany({
    where: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    select: { id: true },
  });
  return projects.map((p) => p.id);
}
