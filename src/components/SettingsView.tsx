import React, { useEffect, useState } from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import type { PreferredLanguage, Profile, Shop } from '../types/dukaan';
import { api } from '../lib/api';

interface SettingsViewProps {
  shop: Shop;
  profile: Profile | null;
  isDemoMode: boolean;
  theme: 'light' | 'dark';
  onThemeChange: (next: 'light' | 'dark') => void;
  spokenResponses: boolean;
  onSpokenResponsesChange: (next: boolean) => void;
  playbackSpeed: number;
  onPlaybackSpeedChange: (next: number) => void;
  onUpdatePassword: (newPassword: string) => Promise<void>;
  onRefreshAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  shop,
  profile,
  isDemoMode,
  theme,
  onThemeChange,
  spokenResponses,
  onSpokenResponsesChange,
  playbackSpeed,
  onPlaybackSpeedChange,
  onUpdatePassword,
  onRefreshAccount,
  onSignOut,
}: SettingsViewProps) {
  const [shopName, setShopName] = useState(shop.shop_name);
  const [ownerName, setOwnerName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(shop.phone || profile?.phone || '');
  const [currency, setCurrency] = useState(shop.currency || 'INR');
  const [address, setAddress] = useState(shop.address || '');
  const [language, setLanguage] = useState<PreferredLanguage>(shop.preferred_language || 'Hinglish');

  const [newPassword, setNewPassword] = useState('');
  const [micPermission, setMicPermission] = useState<string>('Checking...');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setShopName(shop.shop_name);
    setOwnerName(profile?.full_name || '');
    setPhone(shop.phone || profile?.phone || '');
    setCurrency(shop.currency || 'INR');
    setAddress(shop.address || '');
    setLanguage(shop.preferred_language || 'Hinglish');
  }, [shop, profile]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => setMicPermission(status.state))
        .catch(() => setMicPermission('Browser prompt'));
    } else {
      setMicPermission('Browser prompt');
    }
  }, []);

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await Promise.all([
        api.updateShop({
          shop_name: shopName.trim(),
          phone: phone.trim(),
          address: address.trim(),
          currency,
          preferred_language: language,
        }),
        ownerName.trim()
          ? api.updateProfile({ full_name: ownerName.trim(), phone: phone.trim() || null })
          : Promise.resolve(),
      ]);
      await onRefreshAccount();
      setFeedback({ type: 'success', text: 'Shop profile and language settings saved.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLanguageChange = async (next: PreferredLanguage) => {
    setLanguage(next);
    try {
      await api.updateShop({ preferred_language: next });
      await onRefreshAccount();
    } catch {
      // handled on explicit save
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword.length < 6) {
      setFeedback({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    setSaving(true);
    try {
      await onUpdatePassword(newPassword);
      setNewPassword('');
      setFeedback({ type: 'success', text: 'Account password updated successfully.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
          {isDemoMode
            ? 'Demo mode active · Connect Supabase in .env to persist across server restarts.'
            : 'All changes sync directly with your Supabase PostgreSQL profile & shop.'}
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-[#BCE3D0] bg-[#E9F5EE] text-[#1E5C45]'
              : 'border-[#F2C6C2] bg-[#FDECEB] text-[#A62B1E]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 2-Column Layout (Matches PDF Page 10) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Shop Profile + Account */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-[#E6ECE9] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Shop profile</h2>
            <form onSubmit={handleSaveShop} className="mt-4 space-y-4">
              <div>
                <label htmlFor="set-shop-name" className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                  Shop name
                </label>
                <input
                  id="set-shop-name"
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <div>
                <label htmlFor="set-owner-name" className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                  Owner name
                </label>
                <input
                  id="set-owner-name"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="set-phone" className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                    Phone
                  </label>
                  <input
                    id="set-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  />
                </div>
                <div>
                  <label htmlFor="set-currency" className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                    Currency
                  </label>
                  <select
                    id="set-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="set-address" className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                  Address
                </label>
                <input
                  id="set-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-[#2A484E] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E353A] disabled:opacity-60 cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-[#E6ECE9] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Account</h2>
            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="text-[#546E74] dark:text-[#9EC4B2]">Email</span>
              <span className="font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                {profile?.email || 'rahul@example.com'}
              </span>
            </div>

            <form onSubmit={handlePasswordChange} className="mt-4 space-y-3">
              <div>
                <label htmlFor="set-new-pw" className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]">
                  Change password
                </label>
                <input
                  id="set-new-pw"
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3.5 py-2.5 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="submit"
                  disabled={saving || !newPassword}
                  className="rounded-xl border border-[#DCE6E1] bg-white py-2.5 text-xs font-semibold text-[#1A3338] hover:bg-[#F3F8F5] disabled:opacity-50 cursor-pointer dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                >
                  Update password
                </button>
                <button
                  type="button"
                  onClick={() => onSignOut()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FCECE6] py-2.5 text-xs font-semibold text-[#A62B1E] hover:bg-[#F8DBD0] cursor-pointer dark:bg-[#492A26] dark:text-[#F6B4A6]"
                >
                  <LogOut className="h-3.5 w-3.5" /> Log out
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right: Language + Appearance + Voice */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-[#E6ECE9] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Language</h2>
            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[#E9F2EC] p-1.5 dark:bg-[#1B3136]">
              {(['Hindi', 'Hinglish', 'English'] as PreferredLanguage[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => handleLanguageChange(lang)}
                  className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    language === lang
                      ? 'bg-[#2A484E] text-white'
                      : 'text-[#4F686E] hover:text-[#1A3338] dark:text-[#B4D1C2]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#E6ECE9] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Appearance</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                aria-pressed={theme === 'light'}
                className={`flex flex-col items-center rounded-xl border-2 p-3 transition-colors cursor-pointer ${
                  theme === 'light'
                    ? 'border-[#2A484E] bg-[#F9FAF8]'
                    : 'border-[#DCE6E1] bg-white dark:border-[#35565D] dark:bg-[#1B3136]'
                }`}
              >
                <span className="h-10 w-full rounded-lg border border-[#E6ECE9] bg-white" />
                <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                  <Sun className="h-3.5 w-3.5" /> Light
                </span>
              </button>

              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                aria-pressed={theme === 'dark'}
                className={`flex flex-col items-center rounded-xl border-2 p-3 transition-colors cursor-pointer ${
                  theme === 'dark'
                    ? 'border-[#BCE3D0] bg-[#2A484E]'
                    : 'border-[#DCE6E1] bg-white dark:border-[#35565D] dark:bg-[#1B3136]'
                }`}
              >
                <span className="h-10 w-full rounded-lg bg-[#2A484E] border border-[#3E646B]" />
                <span
                  className={`mt-2 inline-flex items-center gap-1.5 text-xs font-semibold ${
                    theme === 'dark' ? 'text-[#DDEFE3]' : 'text-[#1A3338] dark:text-[#DDEFE3]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" /> Dark
                </span>
              </button>
            </div>
            <p className="mt-2.5 text-xs text-[#607A80] dark:text-[#9EC4B2]">
              Dark mode palette: #2A484E surfaces with #DDEFE3 text.
            </p>
          </section>

          <section className="rounded-2xl border border-[#E6ECE9] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]">
            <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">Voice</h2>

            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Spoken responses
                  </div>
                  <div className="text-[11px] text-[#607A80] dark:text-[#9EC4B2]">
                    Assistant bolkar jawab dega
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={spokenResponses}
                  aria-label="Toggle spoken responses"
                  onClick={() => onSpokenResponsesChange(!spokenResponses)}
                  className={`relative h-6 w-11 rounded-full transition-colors cursor-pointer ${
                    spokenResponses ? 'bg-[#366E6A]' : 'bg-[#CBD7D1]'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full bg-white transition-transform ${
                      spokenResponses ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div>
                <label
                  htmlFor="set-speed"
                  className="block text-xs font-semibold text-[#546E74] dark:text-[#9EC4B2]"
                >
                  Playback speed
                </label>
                <select
                  id="set-speed"
                  value={String(playbackSpeed)}
                  onChange={(e) => onPlaybackSpeedChange(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#D4E0DA] bg-white px-3 py-2 text-sm text-[#1A3338] dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
                >
                  <option value="0.85">Slow (0.85x)</option>
                  <option value="1">Normal (1.0x)</option>
                  <option value="1.15">Fast (1.15x)</option>
                </select>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-[#E9F5EE] px-4 py-3 dark:bg-[#1B3136]">
                <div>
                  <div className="text-xs font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                    Microphone
                  </div>
                  <div className="text-[11px] text-[#607A80] dark:text-[#9EC4B2]">
                    Browser permission status
                  </div>
                </div>
                <span className="text-xs font-bold capitalize text-[#1E7E5A] dark:text-[#8EE0B9]">
                  {micPermission}
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
