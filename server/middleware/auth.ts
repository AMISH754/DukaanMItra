import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Shop } from '../../src/types/dukaan.ts';
import {
  createAuthVerificationClient,
  createUserSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase.ts';
import { DEMO_USER_ID, demoStore } from '../lib/demoStore.ts';

export interface AuthContext {
  userId: string;
  email: string | null;
  accessToken: string;
  supabase: SupabaseClient | null;
  isDemo: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      shop?: Shop;
    }
  }
}

export const DEMO_ACCESS_TOKEN = 'demo-session-token';

/**
 * Validates the caller's Supabase access token (or demo token when Supabase is not yet configured).
 * Always rejects missing or invalid credentials with 401 Unauthorized.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Missing Authorization Bearer token.',
      },
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Empty access token.',
      },
    });
    return;
  }

  // When Supabase credentials are not configured yet, allow the explicit preview demo token only.
  if (!isSupabaseConfigured()) {
    if (token !== DEMO_ACCESS_TOKEN) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid token. Configure Supabase credentials or sign in with the demo workspace.',
        },
      });
      return;
    }

    req.auth = {
      userId: DEMO_USER_ID,
      email: 'rahul@example.com',
      accessToken: token,
      supabase: null,
      isDemo: true,
    };
    next();
    return;
  }

  try {
    const verifier = createAuthVerificationClient();
    const { data, error } = await verifier.auth.getUser(token);
    if (error || !data?.user) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid or expired Supabase session token.',
        },
      });
      return;
    }

    req.auth = {
      userId: data.user.id,
      email: data.user.email ?? null,
      accessToken: token,
      supabase: createUserSupabaseClient(token),
      isDemo: false,
    };
    next();
  } catch (err) {
    console.error('Supabase token validation error:', err instanceof Error ? err.message : 'unknown');
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication check failed.',
      },
    });
  }
}

/**
 * Resolves the authenticated user's shop and enforces strict ownership.
 */
export async function requireShop(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.auth) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    });
    return;
  }

  if (req.auth.isDemo) {
    const shop = demoStore.getShopByOwner(req.auth.userId);
    if (!shop) {
      res.status(404).json({
        success: false,
        error: { code: 'SHOP_NOT_FOUND', message: 'Shop onboarding not completed yet.' },
      });
      return;
    }
    req.shop = shop;
    next();
    return;
  }

  try {
    const { data, error } = await req.auth.supabase!
      .from('shops')
      .select('*')
      .eq('owner_id', req.auth.userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: error.message },
      });
      return;
    }

    if (!data) {
      res.status(404).json({
        success: false,
        error: {
          code: 'SHOP_NOT_FOUND',
          message: 'No shop found for this account. Complete shop setup first.',
        },
      });
      return;
    }

    if (data.owner_id !== req.auth.userId) {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not own this shop.' },
      });
      return;
    }

    req.shop = data as Shop;
    next();
  } catch (err) {
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Failed to load shop context.',
      },
    });
  }
}
