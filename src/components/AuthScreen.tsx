import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { Eye, EyeOff, LogOut, MessageCircle, UserPlus } from 'lucide-react';
import { auth, firebaseProjectId, googleProvider } from '../lib/firebase';
import { createUserProfile } from '../lib/chatService';
import type { PublicUser } from '../types';

interface AuthScreenProps {
  firebaseUser: User | null;
  needsProfileSetup: boolean;
  onProfileCreated: (user: PublicUser) => void;
}

function splitDisplayName(displayName: string | null): { first: string; last: string } {
  const clean = (displayName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return { first: '', last: '' };
  const parts = clean.split(' ');
  if (parts.length === 1) return { first: parts[0].slice(0, 30), last: '' };
  return {
    first: parts[0].slice(0, 30),
    last: parts.slice(1).join(' ').slice(0, 30),
  };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  firebaseUser,
  needsProfileSetup,
  onProfileCreated,
}) => {
  const initialNames = splitDisplayName(firebaseUser?.displayName ?? null);
  const [firstName, setFirstName] = useState(initialNames.first);
  const [lastName, setLastName] = useState(initialNames.last);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseUser) {
      const names = splitDisplayName(firebaseUser.displayName);
      setFirstName((prev) => prev || names.first);
      setLastName((prev) => prev || names.last);
    }
  }, [firebaseUser]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setError(
          `النطاق (${host}) غير مضاف بعد في إعدادات Firebase Authentication. أضف "${host}" إلى Authorized domains في مشروع (${firebaseProjectId}) داخل Firebase Console.`,
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/popup-blocked') {
        setError('المتصفح منع فتح نافذة تسجيل الدخول، يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.');
      } else {
        setError('تعذر تسجيل الدخول بحساب جوجل، يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setLoading(true);
    try {
      const created = await createUserProfile(firebaseUser.uid, firstName, lastName, password);
      onProfileCreated(created);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('{')) {
        setError('تعذر حفظ البيانات في قاعدة البيانات، يرجى المحاولة مرة أخرى.');
      } else {
        setError(msg || 'حدث خطأ أثناء إنشاء الحساب');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError(null);
    await signOut(auth);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Right side (RTL start): Intro & How it works */}
        <div className="lg:col-span-6 bg-emerald-800 text-white rounded-2xl p-8 sm:p-10 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center">
                <MessageCircle className="w-6 h-6 text-white" />
              </div>
              <span className="text-2xl font-bold tracking-tight">واصل</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold leading-snug mb-4 [text-wrap:balance]">
              دردشة فورية بسيطة وسريعة برمز من 5 أرقام
            </h1>
            <p className="text-emerald-100/90 text-base leading-relaxed max-w-md">
              سجّل اسمك واحصل فوراً على رمز عشوائي من 5 أرقام لتضيف أصدقاءك وتتبادل الرسائل الفورية من أي مكان.
            </p>
          </div>

          <div className="mt-10 pt-8 border-t border-white/15 space-y-5">
            <div className="flex items-start gap-4">
              <span className="w-7 h-7 rounded-lg bg-white/15 text-sm font-bold flex items-center justify-center shrink-0 font-mono-code">
                1
              </span>
              <div>
                <h2 className="font-semibold text-white text-sm">سجّل حسابك واكتب اسمك</h2>
                <p className="text-emerald-100/80 text-xs mt-0.5 leading-relaxed">
                  اكتب اسمك الأول والثاني وكلمة المرور ليتم توليد رمز عشوائي خاص بك من 5 أرقام.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <span className="w-7 h-7 rounded-lg bg-white/15 text-sm font-bold flex items-center justify-center shrink-0 font-mono-code">
                2
              </span>
              <div>
                <h2 className="font-semibold text-white text-sm">أضف صديقك برمزه</h2>
                <p className="text-emerald-100/80 text-xs mt-0.5 leading-relaxed">
                  اكتب رمز صديقك المكون من 5 أرقام وأرسل له طلب صداقة ليصله في نفس اللحظة.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <span className="w-7 h-7 rounded-lg bg-white/15 text-sm font-bold flex items-center justify-center shrink-0 font-mono-code">
                3
              </span>
              <div>
                <h2 className="font-semibold text-white text-sm">اقبل الطلب وابدأ الشات</h2>
                <p className="text-emerald-100/80 text-xs mt-0.5 leading-relaxed">
                  بمجرد القبول يظهر صديقك في خانة الأصدقاء وتبدأ المحادثة الفورية مباشرة.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Left side (RTL end): Auth / Profile Setup */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-7 sm:p-10 flex flex-col justify-center">
          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium leading-relaxed"
            >
              {error}
            </div>
          )}

          {!firebaseUser ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">تسجيل الدخول إلى واصل</h2>
                <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                  سجّل الدخول بحساب جوجل للربط الفوري مع السحابة وحفظ محادثاتك وأصدقائك بأمان.
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-3 cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{loading ? 'جاري تسجيل الدخول...' : 'المتابعة بحساب جوجل'}</span>
              </button>

              <p className="text-xs text-slate-400 text-center leading-relaxed">
                بعد تسجيل الدخول ستختار اسمك الأول والثاني وتحصل على رمزك المكون من 5 أرقام.
              </p>
            </div>
          ) : needsProfileSetup ? (
            <div>
              <div className="flex items-start justify-between gap-3 mb-6">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">أكمل بيانات ملفك</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    اكتب اسمك الأول والثاني ليظهر لأصدقائك مع رمزك المكون من 5 أرقام.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>تبديل الحساب</span>
                </button>
              </div>

              <form onSubmit={handleProfileSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="firstName" className="block text-sm font-medium text-slate-700 mb-1.5">
                      الاسم الأول
                    </label>
                    <input
                      id="firstName"
                      type="text"
                      required
                      maxLength={30}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="مثال: أحمد"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="lastName" className="block text-sm font-medium text-slate-700 mb-1.5">
                      الاسم الثاني
                    </label>
                    <input
                      id="lastName"
                      type="text"
                      required
                      maxLength={30}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="مثال: محمد"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      maxLength={100}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="4 أحرف على الأقل"
                      className="w-full h-11 pl-11 pr-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] mt-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{loading ? 'جاري الإنشاء...' : 'إنشاء الحساب والحصول على الرمز'}</span>
                </button>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
