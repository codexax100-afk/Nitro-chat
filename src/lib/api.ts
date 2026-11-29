import type { ChatMessage, FriendItem, FriendRequestItem, FriendsOverview, PublicUser } from '../types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'WaselApp');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || 'حدث خطأ في الاتصال بالخادم');
  }
  return data;
}

export async function registerUser(
  firstName: string,
  lastName: string,
  password: string,
): Promise<{ user: PublicUser; token: string }> {
  const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ firstName, lastName, password }),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginUser(
  identifier: string,
  password: string,
): Promise<{ user: PublicUser; token: string }> {
  const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  setAuthToken(res.token);
  return res;
}

export async function fetchCurrentUser(): Promise<{ user: PublicUser; token: string }> {
  const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/me');
  setAuthToken(res.token);
  return res;
}

export async function logoutUser(): Promise<void> {
  try {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken(null);
  }
}

export function fetchFriendsOverview(): Promise<FriendsOverview> {
  return apiRequest<FriendsOverview>('/api/friends');
}

export function sendFriendRequest(code: string): Promise<{
  autoAccepted: boolean;
  friend?: FriendItem;
  request?: FriendRequestItem;
  message: string;
}> {
  return apiRequest('/api/friends/request', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function respondToFriendRequest(
  requestId: string,
  action: 'accept' | 'decline',
): Promise<{ status: 'accepted' | 'declined'; friend?: FriendItem }> {
  return apiRequest(`/api/friends/requests/${encodeURIComponent(requestId)}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export function cancelFriendRequest(requestId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/friends/requests/${encodeURIComponent(requestId)}`, {
    method: 'DELETE',
  });
}

export function fetchMessages(friendId: string): Promise<{ messages: ChatMessage[] }> {
  return apiRequest(`/api/messages/${encodeURIComponent(friendId)}`);
}

export function sendMessage(friendId: string, text: string): Promise<{ message: ChatMessage }> {
  return apiRequest(`/api/messages/${encodeURIComponent(friendId)}`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function markConversationRead(friendId: string): Promise<{ readAt: number | null }> {
  return apiRequest(`/api/messages/${encodeURIComponent(friendId)}/read`, {
    method: 'POST',
  });
}
