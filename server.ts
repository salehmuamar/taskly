import { createServer } from 'http';
import { parse } from 'url';
import next from 'next';
import { Server } from 'socket.io';
import { getToken } from 'next-auth/jwt';
import { getUserProjectIds } from './src/shared/lib/access';

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.HOSTNAME || 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

// Render injects RENDER_EXTERNAL_URL; NextAuth needs NEXTAUTH_URL in production.
if (!process.env.NEXTAUTH_URL && process.env.RENDER_EXTERNAL_URL) {
  process.env.NEXTAUTH_URL = process.env.RENDER_EXTERNAL_URL;
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url!, true);
    handle(req, res, parsedUrl);
  });

  const io = new Server(server, {
    cors: {
      origin: dev ? ['http://localhost:3000'] : false,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Authorize from the NextAuth session cookie. Never trust an ID sent by the client.
  io.use(async (socket, next) => {
    try {
      const token = await getToken({
        req: { headers: socket.handshake.headers as Record<string, string> },
        secret: process.env.NEXTAUTH_SECRET,
        secureCookie: process.env.NODE_ENV === 'production',
      });
      const userId = (token?.id ?? token?.sub) as string | undefined;
      if (!userId) return next(new Error('Unauthorized'));
      socket.data.userId = userId;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;

    // A socket may only ever join its own user room. No client-controlled join:user.
    socket.join(`user:${userId}`);

    // Cache the membership set for this connection; re-check on every join.
    let allowedProjects: Set<string> | null = null;

    socket.on('join:project', async (projectId: string, ack?: (ok: boolean) => void) => {
      if (typeof projectId !== 'string') return ack?.(false);
      try {
        if (!allowedProjects) {
          allowedProjects = new Set(await getUserProjectIds(userId));
        }
        if (!allowedProjects.has(projectId)) return ack?.(false);
        await socket.join(`project:${projectId}`);
        ack?.(true);
      } catch {
        ack?.(false);
      }
    });

    socket.on('leave:project', (projectId: string) => {
      if (typeof projectId === 'string') socket.leave(`project:${projectId}`);
    });
  });

  (global as Record<string, unknown>).__io = io;

  server.listen(port, hostname, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});
