import React, { useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  MessageSquare,
  Search,
  Send,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { FriendItem, FriendRequestItem, PublicUser } from '../types';
import { Avatar } from './Avatar';

export type SidebarTab = 'friends' | 'add' | 'requests';

interface SidebarProps {
  currentUser: PublicUser;
  friends: FriendItem[];
  incomingRequests: FriendRequestItem[];
  sentRequests: FriendRequestItem[];
  activeFriendId: string | null;
  activeTab: SidebarTab;
  typingByUserId: Record<string, boolean>;
  onSelectTab: (tab: SidebarTab) => void;
  onSelectFriend: (friendId: string) => void;
  onSendFriendRequest: (code: string) => Promise<string>;
  onRespondRequest: (requestId: string, action: 'accept' | 'decline') => Promise<void>;
  onCancelSentRequest: (requestId: string) => Promise<void>;
  onLogout: () => void;
}

function formatCompactTime(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  friends,
  incomingRequests,
  sentRequests,
  activeFriendId,
  activeTab,
  typingByUserId,
  onSelectTab,
  onSelectFriend,
  onSendFriendRequest,
  onRespondRequest,
  onCancelSentRequest,
  onLogout,
}) => {
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [addLoading, setAddLoading] = useState(false);
  const [addFeedback, setAddFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(currentUser.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback if clipboard API blocked
      setCopied(false);
    }
  };

  const handleCodeChange = (val: string) => {
    const digitsOnly = val.replace(/\D/g, '').slice(0, 5);
    setFriendCodeInput(digitsOnly);
    if (addFeedback) setAddFeedback(null);
  };

  const handleSendRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (friendCodeInput.length !== 5) {
      setAddFeedback({ type: 'error', text: 'الرمز يجب أن يتكون من 5 أرقام' });
      return;
    }
    setAddLoading(true);
    setAddFeedback(null);
    try {
      const msg = await onSendFriendRequest(friendCodeInput);
      setFriendCodeInput('');
      setAddFeedback({ type: 'success', text: msg });
    } catch (err) {
      setAddFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إرسال الطلب',
      });
    } finally {
      setAddLoading(false);
    }
  };

  const handleRespond = async (requestId: string, action: 'accept' | 'decline') => {
    setBusyRequestId(requestId);
    try {
      await onRespondRequest(requestId, action);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleCancelSent = async (requestId: string) => {
    setBusyRequestId(requestId);
    try {
      await onCancelSentRequest(requestId);
    } finally {
      setBusyRequestId(null);
    }
  };

  const filteredFriends = friends.filter((f) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return f.fullName.toLowerCase().includes(q) || f.code.includes(q);
  });

  const totalUnread = friends.reduce((acc, f) => acc + f.unreadCount, 0);

  return (
    <aside className="w-full h-full bg-white border-l border-slate-200 flex flex-col">
      {/* User Profile & 5-digit Code Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar
              firstName={currentUser.firstName}
              lastName={currentUser.lastName}
              color={currentUser.avatarColor}
              size="md"
              online={true}
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{currentUser.fullName}</p>
              <div className="flex items-center gap-2 text-xs text-slate-600 mt-0.5">
                <span>رمزك:</span>
                <span className="font-mono-code font-semibold text-emerald-800 tracking-wider" dir="ltr">
                  {currentUser.code}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer whitespace-nowrap"
                  title="نسخ رمزك"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="تسجيل الخروج"
            aria-label="تسجيل الخروج"
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>

        {/* 3 Segmented Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl mt-3.5">
          <button
            type="button"
            onClick={() => onSelectTab('friends')}
            className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === 'friends'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>الأصدقاء</span>
            {totalUnread > 0 && (
              <span className="font-mono-code text-[11px] font-bold text-emerald-700">
                ({totalUnread})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('add')}
            className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === 'add'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>إضافة صديق</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('requests')}
            className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === 'requests'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>الطلبات</span>
            {incomingRequests.length > 0 && (
              <span className="font-mono-code text-[11px] font-bold text-amber-700">
                ({incomingRequests.length})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto thin-scrollbar">
        {activeTab === 'friends' && (
          <div className="flex flex-col h-full">
            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث بالاسم أو الرمز..."
                  className="w-full h-10 pr-9 pl-3 rounded-xl bg-slate-100 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>

            {friends.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4">
                  <UserPlus className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-slate-900 mb-1">لا يوجد أصدقاء بعد</h3>
                <p className="text-xs text-slate-500 leading-relaxed max-w-xs mb-5">
                  اطلب من صديقك رمزه المكون من 5 أرقام وأضفه، أو شاركه رمزك ليضيفك.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectTab('add')}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  إضافة صديق بالرمز
                </button>
              </div>
            ) : filteredFriends.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                لا توجد نتائج مطابقة لـ "{searchQuery}"
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredFriends.map((friend) => {
                  const isActive = friend.id === activeFriendId;
                  const isTyping = Boolean(typingByUserId[friend.id]);

                  return (
                    <button
                      key={friend.id}
                      type="button"
                      onClick={() => onSelectFriend(friend.id)}
                      className={`w-full px-4 py-3.5 flex items-center gap-3 text-right transition-colors cursor-pointer ${
                        isActive ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <Avatar
                        firstName={friend.firstName}
                        lastName={friend.lastName}
                        color={friend.avatarColor}
                        online={friend.online}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {friend.fullName}
                          </span>
                          {friend.lastMessage && (
                            <span className="text-[11px] text-slate-400 font-mono-code shrink-0">
                              {formatCompactTime(friend.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-xs truncate">
                            {isTyping ? (
                              <span className="text-emerald-700 font-semibold">يكتب الآن...</span>
                            ) : friend.lastMessage ? (
                              <span className="text-slate-500">
                                {friend.lastMessage.senderId === currentUser.id ? 'أنت: ' : ''}
                                {friend.lastMessage.text}
                              </span>
                            ) : (
                              <span className="text-slate-400">ابدأ المحادثة الآن</span>
                            )}
                          </p>

                          {friend.unreadCount > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-700 text-white text-[11px] font-bold font-mono-code flex items-center justify-center shrink-0">
                              {friend.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'add' && (
          <div className="p-4 space-y-6">
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60">
              <h3 className="text-sm font-bold text-slate-900 mb-1">أرسل طلب صداقة بالرمز</h3>
              <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                اكتب رمز صديقك المكون من 5 أرقام واضغط إرسال. سيظهر له الطلب فوراً.
              </p>

              <form onSubmit={handleSendRequestSubmit} className="space-y-3">
                <div>
                  <label htmlFor="friendCodeInput" className="sr-only">
                    رمز الصديق المكون من 5 أرقام
                  </label>
                  <input
                    id="friendCodeInput"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    dir="ltr"
                    value={friendCodeInput}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    placeholder="00000"
                    className="w-full h-12 px-4 rounded-xl border border-slate-300 bg-white text-center text-xl font-bold tracking-[0.35em] font-mono-code text-slate-900 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
                  />
                </div>

                {addFeedback && (
                  <div
                    role="status"
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                      addFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {addFeedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={addLoading || friendCodeInput.length !== 5}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{addLoading ? 'جاري الإرسال...' : 'إرسال طلب الصداقة'}</span>
                </button>
              </form>
            </div>

            {sentRequests.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-slate-500 mb-2.5 px-1">
                  طلبات مرسلة ({sentRequests.length})
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {sentRequests.map((req) => (
                    <div key={req.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          firstName={req.user.firstName}
                          lastName={req.user.lastName}
                          color={req.user.avatarColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {req.user.fullName}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono-code" dir="ltr">
                              #{req.user.code}
                            </span>
                            <span className="mx-1.5">·</span>
                            <span>بانتظار القبول</span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyRequestId === req.id}
                        onClick={() => handleCancelSent(req.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                      >
                        إلغاء
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'requests' && (
          <div className="p-4">
            {incomingRequests.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                  <UserCheck className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">لا توجد طلبات صداقة واردة</p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  عندما يرسل لك أحد أصدقائك طلباً باستخدام رمزك{' '}
                  <span className="font-mono-code font-semibold text-slate-700" dir="ltr">
                    {currentUser.code}
                  </span>{' '}
                  سيظهر هنا فوراً.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {incomingRequests.map((req) => {
                  const busy = busyRequestId === req.id;
                  return (
                    <div
                      key={req.id}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-3"
                    >
                      <div className="flex items-center gap-3">
                        <Avatar
                          firstName={req.user.firstName}
                          lastName={req.user.lastName}
                          color={req.user.avatarColor}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {req.user.fullName}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            الرمز:{' '}
                            <span className="font-mono-code font-medium" dir="ltr">
                              {req.user.code}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespond(req.id, 'accept')}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          <span>قبول</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespond(req.id, 'decline')}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          <span>رفض</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
