import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { ChatPane } from './components/ChatPane';
import { Sidebar, type SidebarTab } from './components/Sidebar';
import {
  API_BASE_URL,
  cancelFriendRequest,
  fetchCurrentUser,
  fetchFriendsOverview,
  fetchMessages,
  getAuthToken,
  logoutUser,
  markConversationRead,
  respondToFriendRequest,
  sendFriendRequest,
  sendMessage,
} from './lib/api';
import type { ChatMessage, FriendItem, FriendRequestItem, PublicUser, ServerWsEvent } from './types';

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);

  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [sentRequests, setSentRequests] = useState<FriendRequestItem[]>([]);
  const [activeTab, setActiveTab] = useState<SidebarTab>('friends');
  const [activeFriendId, setActiveFriendId] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [messagesByFriend, setMessagesByFriend] = useState<Record<string, ChatMessage[]>>({});
  const [loadingFriendId, setLoadingFriendId] = useState<string | null>(null);
  const [typingByUserId, setTypingByUserId] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeFriendIdRef = useRef<string | null>(null);
  const currentUserRef = useRef<PublicUser | null>(null);

  activeFriendIdRef.current = activeFriendId;
  currentUserRef.current = currentUser;

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => {
      setToast((prev) => (prev === text ? null : prev));
    }, 3500);
  }, []);

  // Restore session on initial mount if HttpOnly cookie is present
  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then((res) => {
        if (!cancelled) {
          setCurrentUser(res.user);
        }
      })
      .catch(() => {
        // Not logged in yet
      })
      .finally(() => {
        if (!cancelled) setAuthChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const overview = await fetchFriendsOverview();
      setFriends(overview.friends);
      setIncomingRequests(overview.incomingRequests);
      setSentRequests(overview.sentRequests);
    } catch {
      // Ignore transient errors
    }
  }, []);

  // Fetch initial friends & requests once authenticated
  useEffect(() => {
    if (!currentUser) return;
    void loadOverview();
  }, [currentUser, loadOverview]);

  // Real-time WebSocket connection with auto-reconnect
  useEffect(() => {
    if (!currentUser) return;

    let disposed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      let wsUrl: string;
      if (API_BASE_URL) {
        const parsed = new URL(API_BASE_URL);
        const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
        wsUrl = `${wsProto}//${parsed.host}/ws`;
      } else {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        wsUrl = `${protocol}//${window.location.host}/ws`;
      }
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        const token = getAuthToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
        void loadOverview();
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as ServerWsEvent;
          const me = currentUserRef.current;
          if (!me) return;

          switch (data.type) {
            case 'presence:update': {
              setFriends((prev) =>
                prev.map((f) => (f.id === data.userId ? { ...f, online: data.online } : f)),
              );
              break;
            }

            case 'friend_request:received': {
              setIncomingRequests((prev) => {
                if (prev.some((r) => r.id === data.request.id)) return prev;
                return [data.request, ...prev];
              });
              showToast(`طلب صداقة جديد من ${data.request.user.fullName}`);
              break;
            }

            case 'friend_request:updated': {
              setSentRequests((prev) => prev.filter((r) => r.id !== data.requestId));
              if (data.status === 'accepted' && data.friend) {
                const newFriend = data.friend;
                setFriends((prev) => {
                  if (prev.some((f) => f.id === newFriend.id)) return prev;
                  return [newFriend, ...prev];
                });
                showToast(`وافق ${newFriend.fullName} على طلب الصداقة!`);
              }
              break;
            }

            case 'friend_request:cancelled': {
              setIncomingRequests((prev) => prev.filter((r) => r.id !== data.requestId));
              break;
            }

            case 'message:new': {
              const msg = data.message;
              const partnerId = msg.senderId === me.id ? msg.receiverId : msg.senderId;
              const isOpenChat = activeFriendIdRef.current === partnerId;

              setMessagesByFriend((prev) => {
                const existing = prev[partnerId] || [];
                if (existing.some((m) => m.id === msg.id)) return prev;
                return {
                  ...prev,
                  [partnerId]: [...existing, msg],
                };
              });

              if (isOpenChat && msg.senderId === partnerId) {
                void markConversationRead(partnerId);
              }

              setFriends((prev) => {
                const updated = prev.map((f) => {
                  if (f.id !== partnerId) return f;
                  const nextUnread =
                    msg.senderId === partnerId && !isOpenChat ? f.unreadCount + 1 : f.unreadCount;
                  return {
                    ...f,
                    lastMessage: msg,
                    unreadCount: nextUnread,
                  };
                });
                return updated.sort((a, b) => {
                  const aTime = a.lastMessage ? a.lastMessage.createdAt : a.createdAt;
                  const bTime = b.lastMessage ? b.lastMessage.createdAt : b.createdAt;
                  return bTime - aTime;
                });
              });
              break;
            }

            case 'message:read': {
              const readerId = data.byUserId;
              setMessagesByFriend((prev) => {
                const list = prev[readerId];
                if (!list) return prev;
                return {
                  ...prev,
                  [readerId]: list.map((m) =>
                    m.senderId === me.id && m.readAt === null ? { ...m, readAt: data.readAt } : m,
                  ),
                };
              });
              break;
            }

            case 'typing:update': {
              setTypingByUserId((prev) => ({
                ...prev,
                [data.userId]: data.isTyping,
              }));
              break;
            }

            default:
              break;
          }
        } catch {
          // Ignore invalid socket messages
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (!disposed) {
          const delay = Math.min(1000 * Math.pow(1.6, attempt), 10000);
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [currentUser, loadOverview, showToast]);

  const handleSelectFriend = async (friendId: string) => {
    setActiveFriendId(friendId);
    setMobileShowChat(true);

    setFriends((prev) => prev.map((f) => (f.id === friendId ? { ...f, unreadCount: 0 } : f)));

    setLoadingFriendId(friendId);
    try {
      const res = await fetchMessages(friendId);
      setMessagesByFriend((prev) => ({
        ...prev,
        [friendId]: res.messages,
      }));
    } finally {
      setLoadingFriendId((prev) => (prev === friendId ? null : prev));
    }
  };

  const handleSendFriendRequest = async (code: string): Promise<string> => {
    const res = await sendFriendRequest(code);
    if (res.autoAccepted && res.friend) {
      const acceptedFriend = res.friend;
      setFriends((prev) => {
        if (prev.some((f) => f.id === acceptedFriend.id)) return prev;
        return [acceptedFriend, ...prev];
      });
      setIncomingRequests((prev) => prev.filter((r) => r.user.id !== acceptedFriend.id));
    } else if (res.request) {
      const newReq = res.request;
      setSentRequests((prev) => {
        if (prev.some((r) => r.id === newReq.id)) return prev;
        return [newReq, ...prev];
      });
    }
    return res.message;
  };

  const handleRespondRequest = async (requestId: string, action: 'accept' | 'decline') => {
    const res = await respondToFriendRequest(requestId, action);
    setIncomingRequests((prev) => prev.filter((r) => r.id !== requestId));

    if (res.status === 'accepted' && res.friend) {
      const newFriend = res.friend;
      setFriends((prev) => {
        if (prev.some((f) => f.id === newFriend.id)) return prev;
        return [newFriend, ...prev];
      });
      setActiveTab('friends');
      await handleSelectFriend(newFriend.id);
    }
  };

  const handleCancelSentRequest = async (requestId: string) => {
    await cancelFriendRequest(requestId);
    setSentRequests((prev) => prev.filter((r) => r.id !== requestId));
  };

  const handleSendMessage = async (text: string) => {
    if (!activeFriendId) return;
    const res = await sendMessage(activeFriendId, text);
    const msg = res.message;

    setMessagesByFriend((prev) => {
      const list = prev[activeFriendId] || [];
      if (list.some((m) => m.id === msg.id)) return prev;
      return {
        ...prev,
        [activeFriendId]: [...list, msg],
      };
    });

    setFriends((prev) => {
      const updated = prev.map((f) => (f.id === activeFriendId ? { ...f, lastMessage: msg } : f));
      return updated.sort((a, b) => {
        const aTime = a.lastMessage ? a.lastMessage.createdAt : a.createdAt;
        const bTime = b.lastMessage ? b.lastMessage.createdAt : b.createdAt;
        return bTime - aTime;
      });
    });
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!activeFriendId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'typing',
        friendId: activeFriendId,
        isTyping,
      }),
    );
  };

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
    setFriends([]);
    setIncomingRequests([]);
    setSentRequests([]);
    setMessagesByFriend({});
    setActiveFriendId(null);
    setMobileShowChat(false);
    setTypingByUserId({});
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <p className="text-sm font-medium text-slate-500">جاري التحميل...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setActiveTab('friends');
        }}
      />
    );
  }

  const activeFriend = friends.find((f) => f.id === activeFriendId) ?? null;
  const activeMessages = activeFriendId ? messagesByFriend[activeFriendId] || [] : [];

  return (
    <div className="h-dvh w-full bg-slate-200/70 md:p-3 lg:p-4 flex items-center justify-center overflow-hidden">
      {toast && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      <main className="w-full max-w-[1400px] h-full bg-white md:rounded-2xl md:border md:border-slate-200 overflow-hidden flex shadow-sm">
        {/* Sidebar (Friends, Add Friend, Requests) */}
        <div
          className={`w-full md:w-[360px] lg:w-[390px] shrink-0 h-full ${
            mobileShowChat ? 'hidden md:block' : 'block'
          }`}
        >
          <Sidebar
            currentUser={currentUser}
            friends={friends}
            incomingRequests={incomingRequests}
            sentRequests={sentRequests}
            activeFriendId={activeFriendId}
            activeTab={activeTab}
            typingByUserId={typingByUserId}
            onSelectTab={setActiveTab}
            onSelectFriend={(fid) => void handleSelectFriend(fid)}
            onSendFriendRequest={handleSendFriendRequest}
            onRespondRequest={handleRespondRequest}
            onCancelSentRequest={handleCancelSentRequest}
            onLogout={() => void handleLogout()}
          />
        </div>

        {/* Active Chat Viewport */}
        <div className={`flex-1 min-w-0 h-full ${mobileShowChat ? 'block' : 'hidden md:block'}`}>
          <ChatPane
            currentUser={currentUser}
            friend={activeFriend}
            messages={activeMessages}
            loadingMessages={loadingFriendId === activeFriendId}
            isFriendTyping={activeFriend ? Boolean(typingByUserId[activeFriend.id]) : false}
            onBackToSidebar={() => setMobileShowChat(false)}
            onOpenAddFriend={() => {
              setMobileShowChat(false);
              setActiveTab('add');
            }}
            onSendMessage={handleSendMessage}
            onTypingChange={handleTypingChange}
          />
        </div>
      </main>
    </div>
  );
}
