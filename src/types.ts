export interface PublicUser {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  code: string;
  avatarColor: string;
  createdAt: number;
}

export interface FriendItem extends PublicUser {
  online: boolean;
  lastMessage: ChatMessage | null;
  unreadCount: number;
}

export interface FriendRequestItem {
  id: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  updatedAt: number;
  user: PublicUser;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  text: string;
  createdAt: number;
  readAt: number | null;
}

export interface FriendsOverview {
  friends: FriendItem[];
  incomingRequests: FriendRequestItem[];
  sentRequests: FriendRequestItem[];
}

export type ServerWsEvent =
  | { type: 'auth:ok'; userId: string }
  | { type: 'auth:error'; message: string }
  | { type: 'presence:update'; userId: string; online: boolean }
  | { type: 'friend_request:received'; request: FriendRequestItem }
  | {
      type: 'friend_request:updated';
      requestId: string;
      status: 'accepted' | 'declined';
      friend?: FriendItem;
    }
  | { type: 'friend_request:cancelled'; requestId: string }
  | { type: 'message:new'; message: ChatMessage }
  | { type: 'message:read'; byUserId: string; readAt: number }
  | { type: 'typing:update'; userId: string; isTyping: boolean };
