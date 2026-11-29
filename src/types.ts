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
  friendshipId: string;
  online: boolean;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: number;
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
