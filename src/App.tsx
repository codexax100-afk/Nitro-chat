import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthScreen } from './components/AuthScreen';
import { ChatPane } from './components/ChatPane';
import { Sidebar, type SidebarTab } from './components/Sidebar';
import { auth } from './lib/firebase';
import {
  cancelFriendRequestDoc,
  getUserProfile,
  markMessagesRead,
  respondToFriendRequestDoc,
  sendChatMessage,
  sendFriendRequestByCode,
  setTypingStatus,
  subscribeFriendRequests,
  subscribeFriendships,
  subscribeFriendTyping,
  subscribeMessages,
  subscribeUserPresence,
  updatePresence,
} from './lib/chatService';
import type { ChatMessage, FriendItem, FriendRequestItem, PublicUser } from './types';

function friendlyErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (err.message.startsWith('{')) {
      return fallback;
    }
    return err.message;
  }
  return fallback;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [needsProfileSetup, setNeedsProfileSetup] = useState(false);

  const [friendsRaw, setFriendsRaw] = useState<FriendItem[]>([]);
  const [presenceByUserId, setPresenceByUserId] = useState<Record<string, boolean>>({});
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [sentRequests, setSentRequests] = useState<FriendRequestItem[]>([]);

  const [activeTab, setActiveTab] = useState<SidebarTab>('friends');
  const [activeFriendId, setActiveFriendId] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isFriendTyping, setIsFriendTyping] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const prevIncomingIdsRef = useRef<Set<string> | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => {
      setToast((prev) => (prev === text ? null : prev));
    }, 3500);
  }, []);

  // Firebase Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setCurrentUser(null);
        setNeedsProfileSetup(false);
        setFriendsRaw([]);
        setIncomingRequests([]);
        setSentRequests([]);
        setActiveFriendId(null);
        setMobileShowChat(false);
        setAuthReady(true);
        return;
      }

      try {
        const profile = await getUserProfile(fbUser.uid);
        if (profile) {
          setCurrentUser(profile);
          setNeedsProfileSetup(false);
        } else {
          setCurrentUser(null);
          setNeedsProfileSetup(true);
        }
      } catch {
        setCurrentUser(null);
        setNeedsProfileSetup(true);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // Online presence lifecycle
  useEffect(() => {
    if (!currentUser) return;
    void updatePresence(currentUser.id, true).catch(() => undefined);

    const handleBeforeUnload = () => {
      void updatePresence(currentUser.id, false).catch(() => undefined);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser]);

  // Subscribe to friendships and friend requests only when authenticated & profiled
  useEffect(() => {
    if (!currentUser) return;
    prevIncomingIdsRef.current = null;

    const unsubFriends = subscribeFriendships(currentUser.id, (list) => {
      setFriendsRaw(list);
    });

    const unsubRequests = subscribeFriendRequests(
      currentUser.id,
      (incoming) => {
        if (prevIncomingIdsRef.current !== null) {
          for (const req of incoming) {
            if (!prevIncomingIdsRef.current.has(req.id)) {
              showToast(`طلب صداقة جديد من ${req.user.fullName}`);
            }
          }
        }
        prevIncomingIdsRef.current = new Set(incoming.map((r) => r.id));
        setIncomingRequests(incoming);
      },
      (sent) => {
        setSentRequests(sent);
      },
    );

    return () => {
      unsubFriends();
      unsubRequests();
    };
  }, [currentUser, showToast]);

  // Subscribe to online presence for each friend
  const friendIdsKey = friendsRaw.map((f) => f.id).sort().join(',');
  useEffect(() => {
    if (!currentUser || friendsRaw.length === 0) {
      setPresenceByUserId({});
      return;
    }

    const unsubs = friendsRaw.map((friend) =>
      subscribeUserPresence(friend.id, (online) => {
        setPresenceByUserId((prev) => ({
          ...prev,
          [friend.id]: online,
        }));
      }),
    );

    return () => {
      for (const unsub of unsubs) unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, friendIdsKey]);

  const friends = useMemo(
    () =>
      friendsRaw.map((f) => ({
        ...f,
        online: Boolean(presenceByUserId[f.id]),
      })),
    [friendsRaw, presenceByUserId],
  );

  const activeFriend = useMemo(
    () => friends.find((f) => f.id === activeFriendId) ?? null,
    [friends, activeFriendId],
  );

  // Subscribe to messages & typing status for the active conversation
  useEffect(() => {
    if (!currentUser || !activeFriend) {
      setActiveMessages([]);
      setIsFriendTyping(false);
      setLoadingMessages(false);
      return;
    }

    setLoadingMessages(true);
    const unsubMsgs = subscribeMessages(activeFriend.friendshipId, currentUser.id, (msgs) => {
      setActiveMessages(msgs);
      setLoadingMessages(false);

      const unreadIds = msgs
        .filter((m) => m.receiverId === currentUser.id && m.readAt === null)
        .map((m) => m.id);
      if (unreadIds.length > 0) {
        void markMessagesRead(activeFriend.friendshipId, unreadIds).catch(() => undefined);
      }
    });

    const unsubTyping = subscribeFriendTyping(
      activeFriend.friendshipId,
      activeFriend.id,
      (typing) => {
        setIsFriendTyping(typing);
      },
    );

    return () => {
      unsubMsgs();
      unsubTyping();
    };
  }, [currentUser, activeFriend?.friendshipId, activeFriend?.id]);

  const handleSelectFriend = (friendId: string) => {
    setActiveFriendId(friendId);
    setMobileShowChat(true);
  };

  const handleSendFriendRequest = async (code: string): Promise<string> => {
    if (!currentUser) throw new Error('يرجى تسجيل الدخول');
    try {
      const res = await sendFriendRequestByCode(currentUser, code);
      return res.message;
    } catch (err) {
      throw new Error(friendlyErrorMessage(err, 'تعذر إرسال طلب الصداقة'));
    }
  };

  const handleRespondRequest = async (requestId: string, action: 'accept' | 'decline') => {
    try {
      const newFriendUid = await respondToFriendRequestDoc(requestId, action);
      if (action === 'accept' && newFriendUid) {
        setActiveTab('friends');
        setActiveFriendId(newFriendUid);
        setMobileShowChat(true);
      }
    } catch (err) {
      showToast(friendlyErrorMessage(err, 'تعذر معالجة طلب الصداقة'));
    }
  };

  const handleCancelSentRequest = async (requestId: string) => {
    try {
      await cancelFriendRequestDoc(requestId);
    } catch (err) {
      showToast(friendlyErrorMessage(err, 'تعذر إلغاء الطلب'));
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!currentUser || !activeFriend) return;
    try {
      await sendChatMessage(activeFriend.friendshipId, currentUser.id, activeFriend.id, text);
    } catch (err) {
      showToast(friendlyErrorMessage(err, 'تعذر إرسال الرسالة'));
      throw err;
    }
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!currentUser || !activeFriend) return;
    void setTypingStatus(activeFriend.friendshipId, currentUser.id, isTyping).catch(() => undefined);
  };

  const handleLogout = async () => {
    if (currentUser) {
      await updatePresence(currentUser.id, false).catch(() => undefined);
    }
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <p className="text-sm font-medium text-slate-500">جاري التحميل...</p>
      </div>
    );
  }

  if (!firebaseUser || needsProfileSetup || !currentUser) {
    return (
      <AuthScreen
        firebaseUser={firebaseUser}
        needsProfileSetup={needsProfileSetup}
        onProfileCreated={(user) => {
          setCurrentUser(user);
          setNeedsProfileSetup(false);
          setActiveTab('friends');
        }}
      />
    );
  }

  const typingMap: Record<string, boolean> = activeFriend && isFriendTyping
    ? { [activeFriend.id]: true }
    : {};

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
            typingByUserId={typingMap}
            onSelectTab={setActiveTab}
            onSelectFriend={handleSelectFriend}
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
            loadingMessages={loadingMessages}
            isFriendTyping={isFriendTyping}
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
