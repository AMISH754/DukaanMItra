import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { PreferredLanguage, Profile, Shop } from '../types/dukaan';
import { getSupabaseBrowserClient, isFrontendSupabaseConfigured } from '../lib/supabase';
import { api, setApiAccessToken, type HealthStatus } from '../lib/api';

const DEMO_TOKEN = 'demo-session-token';

interface AuthContextValue {
  loading: boolean;
  backendMode: 'supabase' | 'demo';
  health: HealthStatus | null;
  isAuthenticated: boolean;
  isDemoMode: boolean;
  needsShopOnboarding: boolean;
  profile: Profile | null;
  shop: Shop | null;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (params: { email: string; password: string; fullName: string; phone?: string }) => Promise<{ confirmationRequired: boolean }>;
  signInWithGoogle: () => Promise<void>;
  enterDemoWorkspace: () => Promise<void>;
  completeShopOnboarding: (payload: {
    shop_name: string;
    address: string;
    phone: string;
    preferred_language: PreferredLanguage;
    currency: string;
  }) => Promise<Shop>;
  updatePassword: (newPassword: string) => Promise<void>;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAccountData = useCallback(async () => {
    const [loadedProfile, loadedShop] = await Promise.all([api.getProfile(), api.getShop()]);
    setProfile(loadedProfile);
    setShop(loadedShop);
  }, []);

  const enterDemoWorkspace = useCallback(async () => {
    setError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setApiAccessToken(DEMO_TOKEN);
      setIsDemoMode(true);
      try {
        await loadAccountData();
      } catch (err) {
        setApiAccessToken(null);
        setIsDemoMode(false);
        setError(err instanceof Error ? err.message : 'Unable to start demo workspace.');
        throw err;
      }
      return;
    }

    try {
      const demoAuth = await api.enterDemoSession();
      if (demoAuth.mode === 'supabase' && demoAuth.access_token && demoAuth.refresh_token) {
        setApiAccessToken(demoAuth.access_token);
        const { data, error: sessionErr } = await supabase.auth.setSession({
          access_token: demoAuth.access_token,
          refresh_token: demoAuth.refresh_token,
        });
        if (sessionErr) throw sessionErr;
        setSession(data.session);
        setIsDemoMode(false);
        await loadAccountData();
        return;
      }

      setApiAccessToken(demoAuth.demo_token || DEMO_TOKEN);
      setIsDemoMode(true);
      await loadAccountData();
    } catch (err) {
      setApiAccessToken(null);
      setIsDemoMode(false);
      const message = err instanceof Error ? err.message : 'Unable to start demo workspace.';
      setError(message);
      throw err;
    }
  }, [loadAccountData]);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();

    async function bootstrap() {
      try {
        const h = await api.getHealth();
        if (active) setHealth(h);
      } catch {
        // Ignore transient health errors; fallback gracefully
      }

      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';

      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        if (data.session) {
          setSession(data.session);
          setApiAccessToken(data.session.access_token);
          try {
            await loadAccountData();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load profile.');
          }
        }
      } else if (autostart) {
        try {
          await enterDemoWorkspace();
        } catch {
          // handled above
        }
      }

      if (active) setLoading(false);
    }

    bootstrap();

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: subscription } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setIsDemoMode(false);
      if (nextSession?.access_token) {
        setApiAccessToken(nextSession.access_token);
        try {
          await loadAccountData();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to load account data.');
        }
      } else {
        setApiAccessToken(null);
        setProfile(null);
        setShop(null);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [enterDemoWorkspace, loadAccountData]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setError(null);
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        // When Supabase env vars are not yet configured, allow signing into the local demo workspace
        await enterDemoWorkspace();
        return;
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        throw signInError;
      }
      if (data.session?.access_token) {
        setSession(data.session);
        setApiAccessToken(data.session.access_token);
        await loadAccountData();
      }
    },
    [enterDemoWorkspace, loadAccountData],
  );

  const signUp = useCallback(
    async (params: { email: string; password: string; fullName: string; phone?: string }) => {
      setError(null);
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        await enterDemoWorkspace();
        return { confirmationRequired: false };
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: params.email.trim(),
        password: params.password,
        options: {
          data: {
            full_name: params.fullName.trim(),
            phone: params.phone?.trim() || null,
          },
        },
      });
      if (signUpError) {
        setError(signUpError.message);
        throw signUpError;
      }

      if (data.session?.access_token) {
        setSession(data.session);
        setApiAccessToken(data.session.access_token);
        await loadAccountData();
        return { confirmationRequired: false };
      }
      return { confirmationRequired: true };
    },
    [enterDemoWorkspace, loadAccountData],
  );

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error(
        'Configure VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and enable Google OAuth in the Supabase Dashboard first.',
      );
    }
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      throw oauthErr;
    }
  }, []);

  const completeShopOnboarding = useCallback(
    async (payload: {
      shop_name: string;
      address: string;
      phone: string;
      preferred_language: PreferredLanguage;
      currency: string;
    }) => {
      const created = await api.createShop(payload);
      setShop(created);
      return created;
    },
    [],
  );

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error('Password updates require live Supabase Authentication.');
    }
    const { error: pwErr } = await supabase.auth.updateUser({ password: newPassword });
    if (pwErr) throw pwErr;
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (supabase && session) {
      await supabase.auth.signOut();
    }
    setApiAccessToken(null);
    setSession(null);
    setIsDemoMode(false);
    setProfile(null);
    setShop(null);
    setError(null);
  }, [session]);

  const backendMode: 'supabase' | 'demo' =
    isFrontendSupabaseConfigured && health?.mode === 'supabase' ? 'supabase' : 'demo';

  const isAuthenticated = Boolean(session || isDemoMode);
  const needsShopOnboarding = isAuthenticated && !shop;

  return (
    <AuthContext.Provider
      value={{
        loading,
        backendMode,
        health,
        isAuthenticated,
        isDemoMode,
        needsShopOnboarding,
        profile,
        shop,
        error,
        signIn,
        signUp,
        signInWithGoogle,
        enterDemoWorkspace,
        completeShopOnboarding,
        updatePassword,
        refreshAccount: loadAccountData,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
