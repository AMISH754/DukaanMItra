import React from 'react';
import {
  BarChart3,
  BookOpen,
  LayoutGrid,
  Mic,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import type { Shop } from '../types/dukaan';
import { getInitials } from '../lib/format';

export type NavSection =
  | 'dashboard'
  | 'voice'
  | 'inventory'
  | 'khata'
  | 'sales'
  | 'expenses'
  | 'analytics'
  | 'settings';

interface LayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  shop: Shop;
  isDemoMode: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  tag?: string;
}> = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutGrid },
  { id: 'voice', label: 'Voice Assistant', mobileLabel: 'Voice', icon: Mic, tag: 'AI' },
  { id: 'inventory', label: 'Inventory', mobileLabel: 'Stock', icon: Package },
  { id: 'khata', label: 'Digital Khata', mobileLabel: 'Khata', icon: BookOpen },
  { id: 'sales', label: 'Sales', mobileLabel: 'Sales', icon: ShoppingCart },
  { id: 'expenses', label: 'Expenses', mobileLabel: 'Expenses', icon: Receipt },
  { id: 'analytics', label: 'Analytics', mobileLabel: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
];

export function Layout({
  activeSection,
  onNavigate,
  shop,
  isDemoMode,
  children,
}: LayoutProps) {
  return (
    <div className="flex min-h-screen bg-[#F9FAF8] text-[#1A2E33] dark:bg-[#192D31] dark:text-[#DDEFE3]">
      {/* Desktop Sidebar (#2A484E matching PDF) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-[#2A484E] px-4 py-5 text-white lg:flex">
        <div>
          <div className="flex items-center gap-2.5 px-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#BCE3D0] text-[#1E3B40]">
              <Mic className="h-4 w-4" />
            </span>
            <span className="text-lg font-bold tracking-tight text-white">DukaanMitra</span>
          </div>

          {/* Shop summary card */}
          <div className="mt-5 flex items-center gap-3 rounded-xl bg-[#34565D] px-3 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#3E6A70] text-xs font-bold text-[#BCE3D0]">
              {getInitials(shop.shop_name, 'DK')}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-white">{shop.shop_name}</div>
              <div className="truncate text-xs text-[#B4D1C2]">
                {shop.address || 'Kirana Store'}
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav aria-label="Main navigation" className="mt-5 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#BCE3D0] font-semibold text-[#1A3338]'
                      : 'text-[#DDEFE3] hover:bg-[#34565D]'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.tag && (
                    <span
                      className={`text-[11px] font-bold ${
                        isActive ? 'text-[#1A3338]' : 'text-[#BCE3D0]'
                      }`}
                    >
                      {item.tag}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom environment info */}
        <div className="rounded-xl bg-[#34565D] p-3.5 text-xs leading-relaxed text-[#C6DFD3]">
          <div className="font-semibold text-[#DDEFE3]">
            {isDemoMode ? 'Demo Workspace' : 'Supabase Connected'}
          </div>
          <p className="mt-1">
            {isDemoMode
              ? 'Demo data active. Add Supabase credentials in .env to connect PostgreSQL.'
              : 'Live PostgreSQL database with Row Level Security active.'}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Bar */}
        <header className="flex items-center justify-between border-b border-[#E6ECE9] bg-white px-4 py-3 lg:hidden dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2A484E] text-[#BCE3D0]">
              <Mic className="h-3.5 w-3.5" />
            </span>
            <span className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
              DukaanMitra
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              aria-label="Open Analytics"
              className="rounded-lg border border-[#E6ECE9] p-2 text-[#4F686E] dark:border-[#35565D] dark:text-[#DDEFE3]"
            >
              <BarChart3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              aria-label="Open Settings"
              className="rounded-lg border border-[#E6ECE9] p-2 text-[#4F686E] dark:border-[#35565D] dark:text-[#DDEFE3]"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1220px] flex-1 px-4 pb-24 pt-5 sm:px-7 lg:pb-10 lg:pt-7">
          {children}
        </main>

        {/* Mobile Bottom Navigation with Floating Center Voice Mic (Matches PDF Page 3) */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-[#E6ECE9] bg-white px-2 lg:hidden dark:border-[#35565D] dark:bg-[#233E44]"
        >
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
              activeSection === 'dashboard'
                ? 'text-[#2A484E] font-semibold dark:text-[#BCE3D0]'
                : 'text-[#607A80] dark:text-[#9EC4B2]'
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            Home
          </button>

          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
              activeSection === 'inventory'
                ? 'text-[#2A484E] font-semibold dark:text-[#BCE3D0]'
                : 'text-[#607A80] dark:text-[#9EC4B2]'
            }`}
          >
            <Package className="h-5 w-5" />
            Stock
          </button>

          <button
            type="button"
            onClick={() => onNavigate('voice')}
            aria-label="Open Voice Assistant"
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full border-4 border-[#F9FAF8] bg-[#2A484E] text-[#BCE3D0] shadow-md dark:border-[#192D31]"
          >
            <Mic className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('khata')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
              activeSection === 'khata'
                ? 'text-[#2A484E] font-semibold dark:text-[#BCE3D0]'
                : 'text-[#607A80] dark:text-[#9EC4B2]'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            Khata
          </button>

          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
              activeSection === 'sales'
                ? 'text-[#2A484E] font-semibold dark:text-[#BCE3D0]'
                : 'text-[#607A80] dark:text-[#9EC4B2]'
            }`}
          >
            <ShoppingCart className="h-5 w-5" />
            Sales
          </button>
        </nav>
      </div>
    </div>
  );
}
