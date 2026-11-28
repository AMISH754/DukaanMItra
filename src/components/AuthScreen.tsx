import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Mic, Store } from 'lucide-react';
import type { PreferredLanguage } from '../types/dukaan';
import { useAuth } from '../contexts/AuthContext';

interface AuthScreenProps {
  initialMode?: 'login' | 'signup';
  onBackToLanding?: () => void;
}

export function AuthScreen({ initialMode = 'login', onBackToLanding }: AuthScreenProps) {
  const {
    backendMode,
    needsShopOnboarding,
    signIn,
    signUp,
    signInWithGoogle,
    enterDemoWorkspace,
    completeShopOnboarding,
    profile,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Shop onboarding fields
  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [shopPhone, setShopPhone] = useState(profile?.phone || '');
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>('Hinglish');
  const [currency, setCurrency] = useState('INR');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }
    if (mode === 'signup' && (!fullName.trim() || password.length < 6)) {
      setErrorMsg('Full name is required and password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        const res = await signUp({ email, password, fullName, phone });
        if (res.confirmationRequired) {
          setInfoMsg(
            'Account created! Please check your email inbox to confirm your address before signing in.',
          );
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (shopName.trim().length < 2) {
      setErrorMsg('Shop name must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await completeShopOnboarding({
        shop_name: shopName.trim(),
        address: shopAddress.trim(),
        phone: shopPhone.trim(),
        preferred_language: preferredLanguage,
        currency,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create shop.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoClick = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await enterDemoWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to launch demo workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setErrorMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in unavailable.');
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left Brand Panel (Matches PDF Page 11) */}
      <div className="flex flex-col justify-between bg-[#2A484E] p-8 text-white lg:p-14">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#BCE3D0] text-[#1E3B40]">
              <Mic className="h-4 w-4" />
            </span>
            DukaanMitra
          </div>
          {onBackToLanding && !needsShopOnboarding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#BCE3D0] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </button>
          )}
        </div>

        <div className="my-12 max-w-md">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            Your shop. Your voice. Your business, simplified.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#C6DFD3]">
            Bol kar stock, bikri aur udhaar sambhaalo. Hindi, Hinglish ya English me.
          </p>

          <div className="mt-8 space-y-3 rounded-2xl border border-white/10 bg-[#32545B] p-5">
            <div className="ml-auto w-fit rounded-xl bg-[#E9F5EE] px-4 py-2 text-xs font-medium text-[#1A3338]">
              Ramesh ne 500 rupaye udhaar liye
            </div>
            <div className="w-fit rounded-xl bg-[#3D6B68] px-4 py-2.5 text-xs font-medium text-white">
              ₹500 credit added for Ramesh. Balance ₹1,200.
            </div>
          </div>
        </div>

        <p className="text-xs text-[#9EC4B2]">
          {backendMode === 'supabase'
            ? 'Connected to Supabase Auth & PostgreSQL Row Level Security.'
            : 'Demo preview active until Supabase credentials are added to .env.'}
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center bg-[#F9FAF8] p-6 sm:p-12 dark:bg-[#192D31]">
        <div className="w-full max-w-md">
          {needsShopOnboarding ? (
            <div>
              <div className="flex items-center gap-2 text-[#366E6A] dark:text-[#BCE3D0]">
                <Store className="h-5 w-5" />
                <span className="text-xs font-semibold">Shop Onboarding</span>
              </div>
              <h2 className="mt-2 text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                Apni dukaan set karo
              </h2>
              <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
                Your inventory, sales, and Digital Khata will be securely isolated to this shop.
              </p>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-[#F2C6C2] bg-[#FDECEB] px-4 py-3 text-sm text-[#A62B1E]"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleShopSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="shop-name"
                    className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                  >
                    Shop name
                  </label>
                  <input
                    id="shop-name"
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="e.g. Rahul Kirana Store"
                    className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="shop-address"
                    className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                  >
                    Shop address
                  </label>
                  <input
                    id="shop-address"
                    type="text"
                    value={shopAddress}
                    onChange={(e) => setShopAddress(e.target.value)}
                    placeholder="Shop 12, Sector 61, Noida"
                    className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="shop-phone"
                      className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                    >
                      Phone
                    </label>
                    <input
                      id="shop-phone"
                      type="tel"
                      value={shopPhone}
                      onChange={(e) => setShopPhone(e.target.value)}
                      placeholder="9876543210"
                      className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="shop-currency"
                      className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                    >
                      Currency
                    </label>
                    <select
                      id="shop-currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]">
                    Preferred voice language
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2 rounded-lg bg-[#E9F2EC] p-1 dark:bg-[#233E44]">
                    {(['Hindi', 'Hinglish', 'English'] as PreferredLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setPreferredLanguage(lang)}
                        className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          preferredLanguage === lang
                            ? 'bg-[#2A484E] text-white'
                            : 'text-[#4F686E] hover:text-[#1A3338] dark:text-[#B4D1C2]'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#2A484E] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E353A] disabled:opacity-60 cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                >
                  {submitting ? 'Creating shop...' : 'Create Shop & Continue'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <h2 className="text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
                {mode === 'login'
                  ? 'Apni dukaan me login karo.'
                  : 'Apna DukaanMitra account banao aur voice se dukaan chalao.'}
              </p>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-[#F2C6C2] bg-[#FDECEB] px-4 py-3 text-sm text-[#A62B1E]"
                >
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="mt-4 rounded-lg border border-[#BCE3D0] bg-[#E9F5EE] px-4 py-3 text-sm text-[#1E5C45]">
                  {infoMsg}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
                {mode === 'signup' && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                      >
                        Full name
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Rahul Sharma"
                        className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-phone"
                        className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                      >
                        Phone (optional)
                      </label>
                      <input
                        id="auth-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="9876543210"
                        className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                  >
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="rahul@example.com"
                    className="mt-1.5 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-medium text-[#1A3338] dark:text-[#DDEFE3]"
                  >
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-[#D4E0DA] bg-white py-2.5 pl-3.5 pr-16 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#4F686E] hover:bg-[#EEF4F0] cursor-pointer dark:text-[#B4D1C2]"
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#2A484E] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E353A] disabled:opacity-60 cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Login'
                      : 'Create Account'}
                </button>
              </form>

              {backendMode === 'supabase' && (
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  className="mt-3 w-full rounded-lg border border-[#D4E0DA] bg-white py-2.5 text-sm font-medium text-[#1A3338] transition-colors hover:bg-[#F2F7F4] cursor-pointer dark:border-[#3A5D64] dark:bg-[#233E44] dark:text-[#DDEFE3]"
                >
                  Continue with Google
                </button>
              )}

              <div className="mt-5 rounded-xl border border-[#D5E6DC] bg-[#EDF7F1] p-4 dark:border-[#35565D] dark:bg-[#233E44]">
                <p className="text-xs leading-relaxed text-[#2D5056] dark:text-[#B4D1C2]">
                  {backendMode === 'supabase'
                    ? 'Want to skip login? Launch the seeded Rahul Kirana Store demo directly on your Supabase PostgreSQL database.'
                    : 'Supabase credentials are not set in .env yet. You can explore the full backend API and shop workflows right now in demo mode.'}
                </p>
                <button
                  type="button"
                  onClick={handleDemoClick}
                  disabled={submitting}
                  className="mt-3 w-full rounded-lg bg-[#366E6A] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2A5855] disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Opening Demo...'
                    : backendMode === 'supabase'
                      ? 'Skip Login · Open Seeded Demo Store'
                      : 'Open Rahul Kirana Store Demo'}
                </button>
              </div>

              <p className="mt-6 text-center text-sm text-[#546E74] dark:text-[#9EC4B2]">
                {mode === 'login' ? 'Naye ho? ' : 'Already have an account? '}
                <button
                  type="button"
                  onClick={() => {
                    setMode((m) => (m === 'login' ? 'signup' : 'login'));
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="font-semibold text-[#2A484E] underline underline-offset-4 cursor-pointer dark:text-[#BCE3D0]"
                >
                  {mode === 'login' ? 'Create account' : 'Login'}
                </button>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
