import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCheck,
  Copy,
  MessageCircle,
  SendHorizontal,
  Smile,
  UserPlus,
} from 'lucide-react';
import type { ChatMessage, FriendItem, PublicUser } from '../types';
import { Avatar } from './Avatar';

interface ChatPaneProps {
  currentUser: PublicUser;
  friend: FriendItem | null;
  messages: ChatMessage[];
  loadingMessages: boolean;
  isFriendTyping: boolean;
  onBackToSidebar: () => void;
  onOpenAddFriend: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
}

const QUICK_EMOJIS = ['😊', '😂', '❤️', '👍', '🙏', '🔥', '🎉', '👋', '😍', '🤝', '✨', '👌'];

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDayLabel(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'اليوم';
  if (diffDays === 1) return 'أمس';
  return date.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  currentUser,
  friend,
  messages,
  loadingMessages,
  isFriendTyping,
  onBackToSidebar,
  onOpenAddFriend,
  onSendMessage,
  onTypingChange,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingSentRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isFriendTyping, friend?.id]);

  useEffect(() => {
    setDraft('');
    setShowEmojis(false);
    isTypingSentRef.current = false;
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
  }, [friend?.id]);

  const handleCopyMyCode = async () => {
    try {
      await navigator.clipboard.writeText(currentUser.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const notifyTyping = (value: string) => {
    if (!friend) return;
    const hasText = value.trim().length > 0;

    if (hasText && !isTypingSentRef.current) {
      isTypingSentRef.current = true;
      onTypingChange(true);
    }

    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }

    if (hasText) {
      typingTimeoutRef.current = window.setTimeout(() => {
        isTypingSentRef.current = false;
        onTypingChange(false);
      }, 2000);
    } else if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      onTypingChange(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!friend || sending) return;
    const text = draft.trim();
    if (!text) return;

    setDraft('');
    setShowEmojis(false);
    setSending(true);

    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      onTypingChange(false);
    }

    try {
      await onSendMessage(text);
    } catch {
      setDraft(text);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  if (!friend) {
    return (
      <section className="flex-1 h-full bg-slate-50 flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-5">
            <MessageCircle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">أهلاً بك يا {currentUser.firstName}</h2>
          <p className="text-sm text-slate-500 leading-relaxed mb-6">
            اختر صديقاً من القائمة للبدء في المحادثة، أو شارك رمزك الشخصي مع أصدقائك ليتمكنوا من إضافتك.
          </p>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 mb-5">
            <span className="block text-xs text-slate-500 mb-1">رمزك الخاص لإضافتك</span>
            <div className="flex items-center justify-center gap-3">
              <span
                className="text-2xl font-bold font-mono-code tracking-[0.25em] text-emerald-800"
                dir="ltr"
              >
                {currentUser.code}
              </span>
              <button
                type="button"
                onClick={handleCopyMyCode}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-300 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'تم النسخ' : 'نسخ'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAddFriend}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة صديق جديد برمزه</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex-1 h-full flex flex-col bg-[#EFEAE2] min-w-0">
      {/* Chat Header */}
      <header className="h-[64px] px-3 sm:px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToSidebar}
            aria-label="العودة للقائمة"
            className="md:hidden min-h-[44px] min-w-[44px] rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ArrowRight className="w-5 h-5" />
          </button>

          <Avatar
            firstName={friend.firstName}
            lastName={friend.lastName}
            color={friend.avatarColor}
            size="md"
            online={friend.online}
          />

          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">{friend.fullName}</h2>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
              {isFriendTyping ? (
                <span className="text-emerald-700 font-semibold">يكتب الآن...</span>
              ) : (
                <span>{friend.online ? 'متصل الآن' : 'غير متصل'}</span>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono-code" dir="ltr">
                #{friend.code}
              </span>
            </p>
          </div>
        </div>
      </header>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto chat-wallpaper px-3 sm:px-6 py-4 thin-scrollbar">
        {loadingMessages ? (
          <div className="space-y-3 max-w-3xl mx-auto py-4">
            <div className="h-11 w-48 bg-white/70 rounded-2xl animate-pulse" />
            <div className="h-11 w-64 bg-emerald-100/70 rounded-2xl mr-auto animate-pulse" />
            <div className="h-11 w-52 bg-white/70 rounded-2xl animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="bg-white/95 backdrop-blur-xs border border-slate-200/80 rounded-2xl px-6 py-5 text-center max-w-sm shadow-xs">
              <p className="text-sm font-bold text-slate-900 mb-1">ابدأ محادثتك مع {friend.firstName}</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                أنتما الآن أصدقاء! اكتب أول رسالة في الأسفل لتصل فوراً.
              </p>
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-2">
            {messages.map((msg, idx) => {
              const isMine = msg.senderId === currentUser.id;
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const currentDay = getDayLabel(msg.createdAt);
              const prevDay = prevMsg ? getDayLabel(prevMsg.createdAt) : null;
              const showDayHeader = currentDay !== prevDay;

              return (
                <React.Fragment key={msg.id}>
                  {showDayHeader && (
                    <div className="flex justify-center my-3">
                      <span className="px-3 py-1 rounded-lg bg-white/90 text-slate-600 text-[11px] font-semibold shadow-2xs">
                        {currentDay}
                      </span>
                    </div>
                  )}

                  <div className={`flex ${isMine ? 'justify-start' : 'justify-end'}`}>
                    <div
                      className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 shadow-2xs ${
                        isMine
                          ? 'bg-[#D9FDD3] text-slate-900 rounded-tr-xs'
                          : 'bg-white text-slate-900 border border-slate-200/60 rounded-tl-xs'
                      }`}
                    >
                      <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
                      <div
                        className={`flex items-center gap-1 mt-1 text-[10px] font-mono-code ${
                          isMine ? 'justify-end text-slate-600' : 'justify-start text-slate-400'
                        }`}
                      >
                        <span>{formatClock(msg.createdAt)}</span>
                        {isMine &&
                          (msg.readAt ? (
                            <CheckCheck className="w-3.5 h-3.5 text-emerald-700" aria-label="تمت القراءة" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-slate-500" aria-label="تم الإرسال" />
                          ))}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <footer className="bg-slate-50 border-t border-slate-200 px-3 sm:px-5 py-2.5 shrink-0 relative">
        {showEmojis && (
          <div className="absolute bottom-full right-3 sm:right-5 mb-2 p-2 bg-white border border-slate-200 rounded-2xl shadow-lg grid grid-cols-6 gap-1 z-20">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  const next = `${draft}${emoji}`;
                  setDraft(next);
                  notifyTyping(next);
                }}
                className="w-10 h-10 rounded-xl hover:bg-slate-100 text-lg flex items-center justify-center cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto flex items-end gap-2">
          <button
            type="button"
            onClick={() => setShowEmojis((prev) => !prev)}
            aria-label="إضافة رمز تعبيري"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors flex items-center justify-center cursor-pointer shrink-0"
          >
            <Smile className="w-5 h-5" />
          </button>

          <textarea
            rows={1}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              notifyTyping(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder="اكتب رسالة..."
            className="flex-1 min-h-[44px] max-h-32 py-2.5 px-4 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />

          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="إرسال الرسالة"
            className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white transition-colors flex items-center justify-center cursor-pointer shrink-0"
          >
            <SendHorizontal className="w-5 h-5 rotate-180" />
          </button>
        </form>
      </footer>
    </section>
  );
};
