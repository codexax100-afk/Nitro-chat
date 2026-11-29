import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, MessageCircle, UserPlus, ArrowLeft } from 'lucide-react';
import { API_BASE_URL, loginUser, registerUser } from '../lib/api';
import type { PublicUser } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: PublicUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isStaticGitHubPagesWithoutBackend =
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io') &&
    !API_BASE_URL;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'register') {
        const res = await registerUser(firstName, lastName, password);
        onAuthenticated(res.user);
      } else {
        const res = await loginUser(identifier, password);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ غير متوقع');
    } finally {
      setLoading(false);
    }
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
              سجّل باسمك وكلمة المرور فقط بدون بريد إلكتروني أو تعقيد، واحصل على رمز خاص بك لتضيف أصدقاءك وتبدأ المحادثة فوراً.
            </p>
          </div>

          <div className="mt-10 pt-8 border-t border-white/15 space-y-5">
            <div className="flex items-start gap-4">
              <span className="w-7 h-7 rounded-lg bg-white/15 text-sm font-bold flex items-center justify-center shrink-0 font-mono-code">
                1
              </span>
              <div>
                <h2 className="font-semibold text-white text-sm">أنشئ حسابك المحلي في ثوانٍ</h2>
                <p className="text-emerald-100/80 text-xs mt-0.5 leading-relaxed">
                  أدخل اسمك الأول والثاني وكلمة المرور ليتم إنشاء رمز عشوائي لك من 5 أرقام.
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
                  بمجرد قبول الطلب يظهر صديقك في خانة الأصدقاء وتتبادلان الرسائل فوراً.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Left side (RTL end): Registration / Login Form */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-7 sm:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-7">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              حساب جديد
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              تسجيل الدخول
            </button>
          </div>

          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'register' ? 'ابدأ حسابك الآن' : 'مرحباً بعودتك'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'register'
                ? 'سيتم توليد رمز عشوائي من 5 أرقام لحسابك فور التسجيل.'
                : 'سجّل الدخول برمزك (5 أرقام) أو باسمك الأول والثاني.'}
            </p>
          </div>

          {isStaticGitHubPagesWithoutBackend && (
            <div className="mb-5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
              هذا الرابط يعمل على GitHub Pages كواجهة فقط بدون خادم Node.js. لتسجيل الحسابات والدردشة الحية، شغّل المشروع على استضافة تدعم Node.js مثل Render أو Railway.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' ? (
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
            ) : (
              <div>
                <label htmlFor="identifier" className="block text-sm font-medium text-slate-700 mb-1.5">
                  الاسم الكامل أو الرمز (5 أرقام)
                </label>
                <input
                  id="identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="مثال: 48291 أو أحمد محمد"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
                />
              </div>
            )}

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
              {loading ? (
                <span>جاري التحميل...</span>
              ) : mode === 'register' ? (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>إنشاء الحساب والحصول على الرمز</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>دخول إلى المحادثات</span>
                  <ArrowLeft className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
