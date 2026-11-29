import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ChatMessage, FriendItem, FriendRequestItem, PublicUser } from '../src/types.ts';

export interface StoredUser {
  id: string;
  firstName: string;
  lastName: string;
  fullNameNormalized: string;
  code: string;
  passwordHash: string;
  avatarColor: string;
  createdAt: number;
}

export interface StoredFriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  updatedAt: number;
}

export interface StoredFriendship {
  id: string;
  userAId: string;
  userBId: string;
  createdAt: number;
}

interface StoreData {
  users: StoredUser[];
  friendRequests: StoredFriendRequest[];
  friendships: StoredFriendship[];
  messages: ChatMessage[];
}

const AVATAR_PALETTE = [
  '#0F766E',
  '#0369A1',
  '#B45309',
  '#4338CA',
  '#BE123C',
  '#15803D',
  '#7C2D12',
  '#0E7490',
];

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'chat-store.json');

export class ChatStore {
  private data: StoreData = {
    users: [],
    friendRequests: [],
    friendships: [],
    messages: [],
  };

  private writeQueue: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      const raw = await fs.readFile(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      this.data = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
        friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        await this.persist();
      } else {
        throw err;
      }
    }
  }

  private persist(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2);
    const nextWrite = this.writeQueue
      .catch(() => undefined)
      .then(async () => {
        await fs.mkdir(DATA_DIR, { recursive: true });
        const tmpFile = `${DATA_FILE}.${crypto.randomUUID()}.tmp`;
        await fs.writeFile(tmpFile, snapshot, 'utf8');
        await fs.rename(tmpFile, DATA_FILE);
      });
    this.writeQueue = nextWrite;
    return nextWrite;
  }

  normalizeName(firstName: string, lastName: string): string {
    return `${firstName} ${lastName}`.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: `${user.firstName} ${user.lastName}`,
      code: user.code,
      avatarColor: user.avatarColor,
      createdAt: user.createdAt,
    };
  }

  private generateUniqueCode(): string {
    const existing = new Set(this.data.users.map((u) => u.code));
    for (let attempt = 0; attempt < 1000; attempt++) {
      const num = crypto.randomInt(10000, 100000);
      const code = String(num);
      if (!existing.has(code)) {
        return code;
      }
    }
    throw new Error('Unable to allocate unique 5-digit code');
  }

  getUserById(userId: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === userId);
  }

  getUserByCode(code: string): StoredUser | undefined {
    return this.data.users.find((u) => u.code === code);
  }

  getUsersByNormalizedName(normalizedName: string): StoredUser[] {
    return this.data.users.filter((u) => u.fullNameNormalized === normalizedName);
  }

  async createUser(firstName: string, lastName: string, passwordHash: string): Promise<StoredUser> {
    const cleanFirst = firstName.trim().replace(/\s+/g, ' ');
    const cleanLast = lastName.trim().replace(/\s+/g, ' ');
    const user: StoredUser = {
      id: crypto.randomUUID(),
      firstName: cleanFirst,
      lastName: cleanLast,
      fullNameNormalized: this.normalizeName(cleanFirst, cleanLast),
      code: this.generateUniqueCode(),
      passwordHash,
      avatarColor: AVATAR_PALETTE[crypto.randomInt(0, AVATAR_PALETTE.length)],
      createdAt: Date.now(),
    };
    this.data.users.push(user);
    await this.persist();
    return user;
  }

  areFriends(userAId: string, userBId: string): boolean {
    const [a, b] = userAId < userBId ? [userAId, userBId] : [userBId, userAId];
    return this.data.friendships.some((f) => f.userAId === a && f.userBId === b);
  }

  getFriendIds(userId: string): string[] {
    const ids: string[] = [];
    for (const f of this.data.friendships) {
      if (f.userAId === userId) ids.push(f.userBId);
      else if (f.userBId === userId) ids.push(f.userAId);
    }
    return ids;
  }

  getPendingRequestBetween(userAId: string, userBId: string): StoredFriendRequest | undefined {
    return this.data.friendRequests.find(
      (r) =>
        r.status === 'pending' &&
        ((r.fromUserId === userAId && r.toUserId === userBId) ||
          (r.fromUserId === userBId && r.toUserId === userAId)),
    );
  }

  async createFriendRequest(fromUserId: string, toUserId: string): Promise<StoredFriendRequest> {
    const now = Date.now();
    const request: StoredFriendRequest = {
      id: crypto.randomUUID(),
      fromUserId,
      toUserId,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    this.data.friendRequests.push(request);
    await this.persist();
    return request;
  }

  getFriendRequestById(requestId: string): StoredFriendRequest | undefined {
    return this.data.friendRequests.find((r) => r.id === requestId);
  }

  async respondToFriendRequest(
    requestId: string,
    action: 'accept' | 'decline',
  ): Promise<{ request: StoredFriendRequest; friendshipCreated: boolean }> {
    const req = this.data.friendRequests.find((r) => r.id === requestId);
    if (!req) {
      throw new Error('Request not found');
    }
    req.status = action === 'accept' ? 'accepted' : 'declined';
    req.updatedAt = Date.now();

    let friendshipCreated = false;
    if (action === 'accept' && !this.areFriends(req.fromUserId, req.toUserId)) {
      const [userAId, userBId] =
        req.fromUserId < req.toUserId
          ? [req.fromUserId, req.toUserId]
          : [req.toUserId, req.fromUserId];
      this.data.friendships.push({
        id: crypto.randomUUID(),
        userAId,
        userBId,
        createdAt: Date.now(),
      });
      friendshipCreated = true;
    }

    await this.persist();
    return { request: req, friendshipCreated };
  }

  async cancelFriendRequest(requestId: string): Promise<StoredFriendRequest | null> {
    const idx = this.data.friendRequests.findIndex((r) => r.id === requestId && r.status === 'pending');
    if (idx === -1) return null;
    const [removed] = this.data.friendRequests.splice(idx, 1);
    await this.persist();
    return removed;
  }

  getConversationMessages(userAId: string, userBId: string): ChatMessage[] {
    return this.data.messages
      .filter(
        (m) =>
          (m.senderId === userAId && m.receiverId === userBId) ||
          (m.senderId === userBId && m.receiverId === userAId),
      )
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  async addMessage(senderId: string, receiverId: string, text: string): Promise<ChatMessage> {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      senderId,
      receiverId,
      text,
      createdAt: Date.now(),
      readAt: null,
    };
    this.data.messages.push(msg);
    await this.persist();
    return msg;
  }

  async markMessagesRead(readerId: string, senderId: string): Promise<number | null> {
    const now = Date.now();
    let changed = false;
    for (const msg of this.data.messages) {
      if (msg.senderId === senderId && msg.receiverId === readerId && msg.readAt === null) {
        msg.readAt = now;
        changed = true;
      }
    }
    if (!changed) return null;
    await this.persist();
    return now;
  }

  buildFriendItem(viewerId: string, friendUser: StoredUser, online: boolean): FriendItem {
    const convo = this.getConversationMessages(viewerId, friendUser.id);
    const lastMessage = convo.length > 0 ? convo[convo.length - 1] : null;
    const unreadCount = convo.filter(
      (m) => m.senderId === friendUser.id && m.receiverId === viewerId && m.readAt === null,
    ).length;

    return {
      ...this.toPublicUser(friendUser),
      online,
      lastMessage,
      unreadCount,
    };
  }

  getFriendsOverview(
    userId: string,
    isOnlineFn: (uid: string) => boolean,
  ): {
    friends: FriendItem[];
    incomingRequests: FriendRequestItem[];
    sentRequests: FriendRequestItem[];
  } {
    const friendIds = this.getFriendIds(userId);
    const friends: FriendItem[] = [];
    for (const fid of friendIds) {
      const friendUser = this.getUserById(fid);
      if (friendUser) {
        friends.push(this.buildFriendItem(userId, friendUser, isOnlineFn(fid)));
      }
    }

    friends.sort((a, b) => {
      const aTime = a.lastMessage ? a.lastMessage.createdAt : a.createdAt;
      const bTime = b.lastMessage ? b.lastMessage.createdAt : b.createdAt;
      return bTime - aTime;
    });

    const incomingRequests: FriendRequestItem[] = [];
    const sentRequests: FriendRequestItem[] = [];

    for (const req of this.data.friendRequests) {
      if (req.status !== 'pending') continue;
      if (req.toUserId === userId) {
        const sender = this.getUserById(req.fromUserId);
        if (sender) {
          incomingRequests.push({
            id: req.id,
            status: req.status,
            createdAt: req.createdAt,
            updatedAt: req.updatedAt,
            user: this.toPublicUser(sender),
          });
        }
      } else if (req.fromUserId === userId) {
        const recipient = this.getUserById(req.toUserId);
        if (recipient) {
          sentRequests.push({
            id: req.id,
            status: req.status,
            createdAt: req.createdAt,
            updatedAt: req.updatedAt,
            user: this.toPublicUser(recipient),
          });
        }
      }
    }

    incomingRequests.sort((a, b) => b.createdAt - a.createdAt);
    sentRequests.sort((a, b) => b.createdAt - a.createdAt);

    return { friends, incomingRequests, sentRequests };
  }
}
