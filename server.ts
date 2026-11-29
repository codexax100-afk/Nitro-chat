import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { ServerWsEvent } from './src/types.ts';
import {
  clearSessionCookie,
  extractAuthFromRequest,
  extractUserIdFromUpgrade,
  hashPassword,
  setSessionCookie,
  verifyCsrfForCookieMutation,
  verifyPassword,
  verifySessionToken,
  createSessionToken,
} from './server/auth.ts';
import { ChatStore } from './server/store.ts';

interface AuthenticatedRequest extends Request {
  authUserId?: string;
  authToken?: string;
}

interface AuthedWebSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap(): Promise<void> {
  const store = new ChatStore();
  await store.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  if (allowedOrigin) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin === allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      }
      next();
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const onlineSockets = new Map<string, Set<AuthedWebSocket>>();

  function isUserOnline(userId: string): boolean {
    const sockets = onlineSockets.get(userId);
    if (!sockets || sockets.size === 0) return false;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) return true;
    }
    return false;
  }

  function sendToUser(userId: string, event: ServerWsEvent): void {
    const sockets = onlineSockets.get(userId);
    if (!sockets) return;
    const payload = JSON.stringify(event);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }

  function broadcastPresenceToFriends(userId: string, online: boolean): void {
    const friendIds = store.getFriendIds(userId);
    for (const fid of friendIds) {
      sendToUser(fid, { type: 'presence:update', userId, online });
    }
  }

  function attachSocketToUser(ws: AuthedWebSocket, userId: string): void {
    if (ws.userId === userId) return;
    if (ws.userId) {
      detachSocketFromUser(ws);
    }

    const wasOnline = isUserOnline(userId);
    ws.userId = userId;
    let set = onlineSockets.get(userId);
    if (!set) {
      set = new Set();
      onlineSockets.set(userId, set);
    }
    set.add(ws);

    sendToUser(userId, { type: 'auth:ok', userId });
    if (!wasOnline) {
      broadcastPresenceToFriends(userId, true);
    }
  }

  function detachSocketFromUser(ws: AuthedWebSocket): void {
    const userId = ws.userId;
    if (!userId) return;
    const set = onlineSockets.get(userId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        onlineSockets.delete(userId);
        broadcastPresenceToFriends(userId, false);
      }
    }
    ws.userId = undefined;
  }

  wss.on('connection', (ws: AuthedWebSocket, req) => {
    ws.isAlive = true;

    const cookieUserId = extractUserIdFromUpgrade(req);
    if (cookieUserId && store.getUserById(cookieUserId)) {
      attachSocketToUser(ws, cookieUserId);
    }

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          token?: string;
          friendId?: string;
          isTyping?: boolean;
        };

        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const userId = verifySessionToken(msg.token);
          if (!userId || !store.getUserById(userId)) {
            ws.send(JSON.stringify({ type: 'auth:error', message: 'جلسة غير صالحة' }));
            return;
          }
          attachSocketToUser(ws, userId);
          return;
        }

        if (msg.type === 'typing' && ws.userId && typeof msg.friendId === 'string') {
          if (store.areFriends(ws.userId, msg.friendId)) {
            sendToUser(msg.friendId, {
              type: 'typing:update',
              userId: ws.userId,
              isTyping: Boolean(msg.isTyping),
            });
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      detachSocketFromUser(ws);
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      const sock = client as AuthedWebSocket;
      if (sock.isAlive === false) {
        sock.terminate();
        continue;
      }
      sock.isAlive = false;
      sock.ping();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const auth = extractAuthFromRequest(req);
    if (!auth) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
      return;
    }

    const user = store.getUserById(auth.userId);
    if (!user) {
      res.status(401).json({ error: 'الحساب غير موجود' });
      return;
    }

    if (auth.viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!verifyCsrfForCookieMutation(req)) {
        res.status(403).json({ error: 'طلب غير مصرح به' });
        return;
      }
    }

    req.authUserId = auth.userId;
    req.authToken = auth.token;
    next();
  }

  // Auth routes
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const { firstName, lastName, password } = (req.body ?? {}) as {
        firstName?: unknown;
        lastName?: unknown;
        password?: unknown;
      };

      if (typeof firstName !== 'string' || typeof lastName !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'يرجى إدخال الاسم الأول والثاني وكلمة المرور' });
        return;
      }

      const cleanFirst = firstName.trim().replace(/\s+/g, ' ');
      const cleanLast = lastName.trim().replace(/\s+/g, ' ');

      if (cleanFirst.length < 1 || cleanFirst.length > 30) {
        res.status(400).json({ error: 'الاسم الأول يجب أن يكون بين حرف و30 حرفاً' });
        return;
      }
      if (cleanLast.length < 1 || cleanLast.length > 30) {
        res.status(400).json({ error: 'الاسم الثاني يجب أن يكون بين حرف و30 حرفاً' });
        return;
      }
      if (password.length < 4 || password.length > 100) {
        res.status(400).json({ error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل' });
        return;
      }

      const passwordHash = await hashPassword(password);
      const user = await store.createUser(cleanFirst, cleanLast, passwordHash);
      const token = createSessionToken(user.id);
      setSessionCookie(req, res, token);

      res.status(201).json({
        user: store.toPublicUser(user),
        token,
      });
    } catch {
      res.status(500).json({ error: 'حدث خطأ أثناء إنشاء الحساب' });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { identifier, password } = (req.body ?? {}) as {
        identifier?: unknown;
        password?: unknown;
      };

      if (typeof identifier !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'يرجى إدخال الاسم أو الرمز وكلمة المرور' });
        return;
      }

      const cleanId = identifier.trim().replace(/\s+/g, ' ');
      if (!cleanId || !password) {
        res.status(400).json({ error: 'يرجى ملء جميع الحقول' });
        return;
      }

      let matchedUser = undefined;

      if (/^\d{5}$/.test(cleanId)) {
        matchedUser = store.getUserByCode(cleanId);
      } else {
        const candidates = store.getUsersByNormalizedName(cleanId.toLowerCase());
        if (candidates.length === 1) {
          matchedUser = candidates[0];
        } else if (candidates.length > 1) {
          for (const candidate of candidates) {
            if (await verifyPassword(password, candidate.passwordHash)) {
              matchedUser = candidate;
              break;
            }
          }
          if (!matchedUser) {
            res.status(401).json({
              error: 'يوجد أكثر من حساب بنفس الاسم، يرجى تسجيل الدخول برمزك المكون من 5 أرقام أو التحقق من كلمة المرور',
            });
            return;
          }
        }
      }

      if (!matchedUser || !(await verifyPassword(password, matchedUser.passwordHash))) {
        res.status(401).json({ error: 'الاسم/الرمز أو كلمة المرور غير صحيحة' });
        return;
      }

      const token = createSessionToken(matchedUser.id);
      setSessionCookie(req, res, token);

      res.json({
        user: store.toPublicUser(matchedUser),
        token,
      });
    } catch {
      res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الدخول' });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = store.getUserById(req.authUserId!);
    if (!user) {
      res.status(401).json({ error: 'الحساب غير موجود' });
      return;
    }
    res.json({
      user: store.toPublicUser(user),
      token: req.authToken,
    });
  });

  // Friends & Requests routes
  app.get('/api/friends', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const overview = store.getFriendsOverview(req.authUserId!, isUserOnline);
    res.json(overview);
  });

  app.post('/api/friends/request', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const meId = req.authUserId!;
      const { code } = req.body as { code?: unknown };

      if (typeof code !== 'string' || !/^\d{5}$/.test(code.trim())) {
        res.status(400).json({ error: 'يرجى إدخال رمز صحيح مكون من 5 أرقام' });
        return;
      }

      const cleanCode = code.trim();
      const targetUser = store.getUserByCode(cleanCode);
      if (!targetUser) {
        res.status(404).json({ error: 'لم يتم العثور على مستخدم بهذا الرمز' });
        return;
      }

      if (targetUser.id === meId) {
        res.status(400).json({ error: 'لا يمكنك إضافة نفسك كصديق' });
        return;
      }

      if (store.areFriends(meId, targetUser.id)) {
        res.status(409).json({ error: 'أنتما أصدقاء بالفعل' });
        return;
      }

      const existingPending = store.getPendingRequestBetween(meId, targetUser.id);
      if (existingPending) {
        if (existingPending.fromUserId === meId) {
          res.status(409).json({ error: 'تم إرسال طلب صداقة لهذا المستخدم مسبقاً وهو قيد الانتظار' });
          return;
        }
        // The other user already sent us a request — accept it automatically!
        const { request } = await store.respondToFriendRequest(existingPending.id, 'accept');
        const meUser = store.getUserById(meId)!;
        const friendForMe = store.buildFriendItem(meId, targetUser, isUserOnline(targetUser.id));
        const friendForOther = store.buildFriendItem(targetUser.id, meUser, isUserOnline(meId));

        sendToUser(targetUser.id, {
          type: 'friend_request:updated',
          requestId: request.id,
          status: 'accepted',
          friend: friendForOther,
        });

        res.status(200).json({
          autoAccepted: true,
          friend: friendForMe,
          message: `أنتما الآن أصدقاء مع ${targetUser.firstName} ${targetUser.lastName}`,
        });
        return;
      }

      const created = await store.createFriendRequest(meId, targetUser.id);
      const meUser = store.getUserById(meId)!;

      sendToUser(targetUser.id, {
        type: 'friend_request:received',
        request: {
          id: created.id,
          status: created.status,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
          user: store.toPublicUser(meUser),
        },
      });

      res.status(201).json({
        autoAccepted: false,
        request: {
          id: created.id,
          status: created.status,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
          user: store.toPublicUser(targetUser),
        },
        message: `تم إرسال طلب الصداقة إلى ${targetUser.firstName} ${targetUser.lastName}`,
      });
    } catch {
      res.status(500).json({ error: 'حدث خطأ أثناء إرسال طلب الصداقة' });
    }
  });

  app.post('/api/friends/requests/:id/respond', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const meId = req.authUserId!;
      const requestId = String(req.params.id);
      const { action } = req.body as { action?: unknown };

      if (action !== 'accept' && action !== 'decline') {
        res.status(400).json({ error: 'إجراء غير صالح' });
        return;
      }

      const existing = store.getFriendRequestById(requestId);
      if (!existing || existing.status !== 'pending') {
        res.status(404).json({ error: 'طلب الصداقة غير موجود أو تمت معالجته' });
        return;
      }

      if (existing.toUserId !== meId) {
        res.status(403).json({ error: 'غير مصرح لك بالرد على هذا الطلب' });
        return;
      }

      const { request } = await store.respondToFriendRequest(requestId, action);
      const meUser = store.getUserById(meId)!;
      const senderUser = store.getUserById(request.fromUserId);

      if (action === 'accept' && senderUser) {
        const friendForMe = store.buildFriendItem(meId, senderUser, isUserOnline(senderUser.id));
        const friendForSender = store.buildFriendItem(senderUser.id, meUser, isUserOnline(meId));

        sendToUser(senderUser.id, {
          type: 'friend_request:updated',
          requestId: request.id,
          status: 'accepted',
          friend: friendForSender,
        });

        res.json({ status: 'accepted', friend: friendForMe });
        return;
      }

      if (senderUser) {
        sendToUser(senderUser.id, {
          type: 'friend_request:updated',
          requestId: request.id,
          status: 'declined',
        });
      }

      res.json({ status: 'declined' });
    } catch {
      res.status(500).json({ error: 'حدث خطأ أثناء معالجة الطلب' });
    }
  });

  app.delete('/api/friends/requests/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const meId = req.authUserId!;
      const requestId = String(req.params.id);
      const existing = store.getFriendRequestById(requestId);

      if (!existing || existing.status !== 'pending') {
        res.status(404).json({ error: 'الطلب غير موجود' });
        return;
      }

      if (existing.fromUserId !== meId) {
        res.status(403).json({ error: 'لا يمكنك إلغاء هذا الطلب' });
        return;
      }

      await store.cancelFriendRequest(requestId);
      sendToUser(existing.toUserId, {
        type: 'friend_request:cancelled',
        requestId,
      });

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'تعذر إلغاء الطلب' });
    }
  });

  // Messages routes
  app.get('/api/messages/:friendId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const meId = req.authUserId!;
      const friendId = String(req.params.friendId);

      if (!store.areFriends(meId, friendId)) {
        res.status(403).json({ error: 'يمكنك مراسلة الأصدقاء فقط' });
        return;
      }

      const readAt = await store.markMessagesRead(meId, friendId);
      if (readAt !== null) {
        sendToUser(friendId, {
          type: 'message:read',
          byUserId: meId,
          readAt,
        });
      }

      const messages = store.getConversationMessages(meId, friendId);
      res.json({ messages });
    } catch {
      res.status(500).json({ error: 'تعذر تحميل الرسائل' });
    }
  });

  app.post('/api/messages/:friendId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const meId = req.authUserId!;
      const friendId = String(req.params.friendId);
      const { text } = req.body as { text?: unknown };

      if (!store.areFriends(meId, friendId)) {
        res.status(403).json({ error: 'يمكنك مراسلة الأصدقاء فقط' });
        return;
      }

      if (typeof text !== 'string') {
        res.status(400).json({ error: 'نص الرسالة غير صالح' });
        return;
      }

      const cleanText = text.trim();
      if (cleanText.length === 0 || cleanText.length > 2000) {
        res.status(400).json({ error: 'الرسالة يجب أن تكون بين حرف واحد و2000 حرف' });
        return;
      }

      const message = await store.addMessage(meId, friendId, cleanText);

      // Clear typing indicator on send
      sendToUser(friendId, { type: 'typing:update', userId: meId, isTyping: false });

      // Broadcast message to both receiver and sender (multi-tab sync)
      sendToUser(friendId, { type: 'message:new', message });
      sendToUser(meId, { type: 'message:new', message });

      res.status(201).json({ message });
    } catch {
      res.status(500).json({ error: 'تعذر إرسال الرسالة' });
    }
  });

  app.post('/api/messages/:friendId/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const meId = req.authUserId!;
      const friendId = String(req.params.friendId);

      if (!store.areFriends(meId, friendId)) {
        res.status(403).json({ error: 'غير مصرح' });
        return;
      }

      const readAt = await store.markMessagesRead(meId, friendId);
      if (readAt !== null) {
        sendToUser(friendId, {
          type: 'message:read',
          byUserId: meId,
          readAt,
        });
      }

      res.json({ readAt });
    } catch {
      res.status(500).json({ error: 'تعذر تحديث حالة القراءة' });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Wasel chat server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
