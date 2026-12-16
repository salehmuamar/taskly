import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import { auth } from '@/shared/lib/auth';
import { db } from '@/shared/db';
import { handleError } from '@/shared/errors';
import { broadcastToProject } from '@/shared/lib/broadcast';
import { canAccessProject, canAccessTask } from '@/shared/lib/access';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

// The client-supplied filename is never trusted: the stored extension is derived
// from a server-side MIME allowlist so an .html/.svg payload cannot be planted.
const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'application/zip': 'zip',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

const uploadSchema = z.object({
  projectId: z.string().min(1),
  taskId: z.string().min(1).optional(),
});

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 });

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id;

    const formData = await request.formData();
    const file = formData.get('file');
    const parsed = uploadSchema.safeParse({
      projectId: formData.get('projectId'),
      taskId: formData.get('taskId') || undefined,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 422 });
    }
    const { projectId, taskId } = parsed.data;

    // Membership is checked before any bytes are written.
    if (!(await canAccessProject(userId, projectId))) return forbidden();
    if (taskId) {
      if (!(await canAccessTask(userId, taskId))) return forbidden();
      const belongs = await db.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!belongs) {
        return NextResponse.json({ error: 'Task does not belong to this project' }, { status: 422 });
      }
    }

    if (!file || typeof (file as File).arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'No file provided' }, { status: 422 });
    }
    const blob = file as File;
    if (blob.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 422 });
    }
    const ext = MIME_TO_EXT[blob.type];
    if (!ext) {
      return NextResponse.json({ error: 'File type not allowed' }, { status: 422 });
    }

    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const uploadDir = join(process.cwd(), 'public', 'uploads');
    await mkdir(uploadDir, { recursive: true });
    await writeFile(join(uploadDir, filename), Buffer.from(await blob.arrayBuffer()));

    const attachment = await db.attachment.create({
      data: {
        filename,
        originalName: blob.name,
        mimeType: blob.type,
        size: blob.size,
        taskId: taskId || undefined,
        projectId,
        userId,
      },
      include: {
        user: { select: { id: true, name: true, image: true } },
      },
    });

    broadcastToProject(projectId, 'attachment:created', attachment);
    return NextResponse.json({ data: attachment }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 422 });
    }
    const { message, statusCode } = handleError(error);
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id;

    const { searchParams } = new URL(request.url);
    const taskId = searchParams.get('taskId');
    const projectId = searchParams.get('projectId');

    // A bare listing would expose every user's files. Require a scope we can authorize.
    if (!taskId && !projectId) {
      return NextResponse.json({ error: 'Specify taskId or projectId' }, { status: 400 });
    }
    if (projectId && !(await canAccessProject(userId, projectId))) return forbidden();
    if (taskId && !(await canAccessTask(userId, taskId))) return forbidden();

    const where: Record<string, string> = {};
    if (taskId) where.taskId = taskId;
    if (projectId) where.projectId = projectId;

    const attachments = await db.attachment.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, image: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ data: attachments });
  } catch (error) {
    const { message, statusCode } = handleError(error);
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
