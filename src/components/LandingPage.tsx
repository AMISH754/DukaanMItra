import {
  BarChart3,
  BookOpen,
  Languages,
  Mic,
  Package,
  ShoppingCart,
} from 'lucide-react';

interface LandingPageProps {
  onLogin: () => void;
  onGetStarted: () => void;
  onTryDemo: () => void;
  isSupabaseLive: boolean;
  demoLoading?: boolean;
  demoError?: string | null;
}

export function LandingPage({
  onLogin,
  onGetStarted,
  onTryDemo,
  isSupabaseLive,
  demoLoading = false,
  demoError = null,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#F9FAF8] text-[#1A2E33] dark:bg-[#192D31] dark:text-[#DDEFE3]">
      {/* Top Bar Contract: Brand | Nav links | Primary Action */}
      <header className="sticky top-0 z-30 border-b border-[#E6ECE9] bg-[#F9FAF8]/95 backdrop-blur-sm dark:border-[#35565D] dark:bg-[#192D31]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-[#1E3B40] dark:text-[#DDEFE3]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2A484E] text-[#BCE3D0] dark:bg-[#BCE3D0] dark:text-[#1E3B40]">
              <Mic className="h-4 w-4" />
            </span>
            DukaanMitra
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#4A6166] md:flex dark:text-[#B4D1C2]">
            <a href="#features" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1E3B40] dark:hover:text-white">
              Features
            </a>
            <a href="#how-it-works" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1E3B40] dark:hover:text-white">
              How it works
            </a>
            <a href="#languages" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1E3B40] dark:hover:text-white">
              Languages
            </a>
            <button
              type="button"
              onClick={onLogin}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1E3B40] dark:hover:text-white cursor-pointer"
            >
              Login
            </button>
          </nav>

          <button
            type="button"
            onClick={onGetStarted}
            className="whitespace-nowrap shrink-0 rounded-lg bg-[#2A484E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E353A] cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31] dark:hover:bg-[#A6D6BF]"
          >
            Get Started
          </button>
        </div>
      </header>

      {/* Hero Split */}
      <section
        id="top"
        className="mx-auto max-w-6xl px-6 pb-16 pt-12 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:pt-20"
      >
        <div className="lg:col-span-6">
          <p className="mb-4 text-xs font-semibold tracking-wide text-[#366E6A] dark:text-[#BCE3D0]">
            Hindi · Hinglish · English
          </p>
          <h1 className="max-w-lg text-4xl font-extrabold leading-[1.12] tracking-tight text-[#1A3338] sm:text-5xl dark:text-[#DDEFE3]">
            Your shop. Your voice. Your business, simplified.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4F686E] dark:text-[#B4D1C2]">
            DukaanMitra ek voice-first assistant hai kirana dukaan ke liye. Bolo “10 packet Maggi
            add karo” ya “Ramesh ne 200 wapas diye”, aur stock, bikri aur khata apne aap update ho
            jaata hai.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={isSupabaseLive ? onGetStarted : onTryDemo}
              className="whitespace-nowrap shrink-0 rounded-lg bg-[#2A484E] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E353A] cursor-pointer dark:bg-[#BCE3D0] dark:text-[#192D31]"
            >
              {isSupabaseLive ? 'Get Started' : 'Open Demo Workspace'}
            </button>
            <button
              type="button"
              onClick={onTryDemo}
              disabled={demoLoading}
              className="whitespace-nowrap shrink-0 rounded-lg border border-[#366E6A]/40 bg-[#E9F5EE] px-5 py-3 text-sm font-semibold text-[#1E3B40] transition-colors hover:bg-[#D8EDE1] disabled:opacity-60 cursor-pointer dark:border-[#3E646B] dark:bg-[#233E44] dark:text-[#BCE3D0]"
            >
              {demoLoading
                ? 'Loading Demo...'
                : isSupabaseLive
                  ? 'Try Demo (Skip Login)'
                  : 'Quick Demo'}
            </button>
            <a
              href="#features"
              className="whitespace-nowrap shrink-0 rounded-lg border border-[#2A484E]/30 bg-white px-5 py-3 text-sm font-semibold text-[#1E3B40] transition-colors hover:bg-[#EEF5F1] dark:border-[#3E646B] dark:bg-[#233E44] dark:text-[#DDEFE3]"
            >
              Explore Features
            </a>
            {!isSupabaseLive && (
              <button
                type="button"
                onClick={onLogin}
                className="whitespace-nowrap shrink-0 px-3 py-2 text-sm font-medium text-[#366E6A] underline-offset-4 hover:underline cursor-pointer dark:text-[#BCE3D0]"
              >
                Account Login
              </button>
            )}
          </div>
          {demoError && (
            <div
              role="alert"
              className="mt-4 max-w-xl rounded-lg border border-[#F2C6C2] bg-[#FDECEB] px-4 py-3 text-xs text-[#A62B1E]"
            >
              {demoError}
            </div>
          )}
        </div>

        {/* Right Preview Card */}
        <div className="mt-10 lg:col-span-6 lg:mt-0">
          <div className="rounded-2xl border border-[#DCE6E1] bg-white p-6 shadow-sm dark:border-[#35565D] dark:bg-[#233E44]">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
                Rahul Kirana Store
              </span>
              <span className="text-xs font-medium text-[#4F686E] dark:text-[#9EC4B2]">
                {isSupabaseLive ? 'Live PostgreSQL' : 'Interactive Preview'}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#F4F8F5] p-3.5 dark:bg-[#1D353A]">
                <div className="text-xs text-[#546E74] dark:text-[#9EC4B2]">Revenue</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                  ₹12,450
                </div>
              </div>
              <div className="rounded-xl bg-[#FDF7EC] p-3.5 dark:bg-[#2E3828]">
                <div className="text-xs text-[#8A5614] dark:text-[#F0C885]">Khata</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#9A5B0A] dark:text-[#F6D59B]">
                  ₹8,200
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F8F5] p-3.5 dark:bg-[#1D353A]">
                <div className="text-xs text-[#546E74] dark:text-[#9EC4B2]">Low stock</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                  5
                </div>
              </div>
            </div>

            {/* Clean inline SVG trend illustration */}
            <div className="mt-5 h-24 w-full">
              <svg viewBox="0 0 360 80" className="h-full w-full" aria-hidden="true">
                <defs>
                  <linearGradient id="heroChartFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#366E6A" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#366E6A" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 64 L55 48 L110 54 L170 30 L235 22 L300 10 L360 28 L360 80 L0 80 Z"
                  fill="url(#heroChartFill)"
                />
                <path
                  d="M0 64 L55 48 L110 54 L170 30 L235 22 L300 10 L360 28"
                  fill="none"
                  stroke="#2A484E"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#2A484E] px-4 py-3.5 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#BCE3D0] text-[#1E3B40]">
                  <Mic className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#BCE3D0]">Listening</div>
                  <div className="truncate text-sm font-medium text-white">
                    “Ramesh ne 500 rupaye udhaar liye”
                  </div>
                </div>
              </div>
              <div className="flex items-end gap-1 shrink-0" aria-hidden="true">
                <span className="h-3 w-1 rounded-full bg-[#BCE3D0]" />
                <span className="h-5 w-1 rounded-full bg-[#BCE3D0]" />
                <span className="h-4 w-1 rounded-full bg-[#BCE3D0]" />
                <span className="h-6 w-1 rounded-full bg-[#BCE3D0]" />
                <span className="h-3 w-1 rounded-full bg-[#BCE3D0]" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem -> Solution */}
      <section className="mx-auto max-w-6xl px-6 py-14">
        <p className="text-xs font-semibold text-[#366E6A] dark:text-[#BCE3D0]">
          Problem to Solution
        </p>
        <h2 className="mt-2 max-w-xl text-2xl font-bold tracking-tight text-[#1A3338] sm:text-3xl dark:text-[#DDEFE3]">
          Dukaan chalane me sabse zyada time hisaab me jaata hai
        </h2>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              problem: 'Stock haath se ginna padta hai',
              solution: 'Voice se stock add/check, low-stock alert apne aap',
            },
            {
              problem: 'Udhaar yaad rakhna mushkil',
              solution: 'Digital Khata me har customer ka hisaab saaf',
            },
            {
              problem: 'Hisaab likhne me bahut time',
              solution: 'Bolo aur record ho gaya, copy-register ki zaroorat nahi',
            },
            {
              problem: 'Pata nahi kya bik raha hai',
              solution: 'Simple charts aur insights se samajh aata hai',
            },
          ].map((card) => (
            <div
              key={card.problem}
              className="overflow-hidden rounded-xl border border-[#E6ECE9] bg-white dark:border-[#35565D] dark:bg-[#233E44]"
            >
              <div className="bg-[#FCECE6] px-4 py-3.5 dark:bg-[#3F2A27]">
                <div className="text-[11px] font-semibold text-[#A0412E] dark:text-[#F4B4A4]">
                  Problem
                </div>
                <p className="mt-1 text-sm font-semibold text-[#3A1F1B] dark:text-[#FBE2DC]">
                  {card.problem}
                </p>
              </div>
              <div className="bg-[#E9F5EE] px-4 py-4 dark:bg-[#233E44]">
                <div className="text-[11px] font-semibold text-[#2A5E57] dark:text-[#BCE3D0]">
                  DukaanMitra
                </div>
                <p className="mt-1 text-sm text-[#1E3B40] dark:text-[#DDEFE3]">{card.solution}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Dark Teal Features Section */}
      <section id="features" className="bg-[#2A484E] py-16 text-white">
        <div className="mx-auto max-w-6xl px-6">
          <p className="text-xs font-semibold text-[#BCE3D0]">Features</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Ek app, poori dukaan
          </h2>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Mic,
                title: 'Voice-powered management',
                desc: 'Mic dabao aur bolo. Stock, bikri aur udhaar sab ek awaaz me.',
              },
              {
                icon: Package,
                title: 'Smart inventory',
                desc: 'Products, SKU, min stock aur status. Kam stock par turant alert.',
              },
              {
                icon: BookOpen,
                title: 'Digital Khata',
                desc: 'Credit aur payment ka immutable ledger, har customer ka balance aur history.',
              },
              {
                icon: ShoppingCart,
                title: 'Sales tracking',
                desc: 'Har sale ka detail, discount, payment method aur atomic stock deduction.',
              },
              {
                icon: BarChart3,
                title: 'Business analytics',
                desc: 'Revenue, top products aur restock suggestions — actual database records se.',
              },
              {
                icon: Languages,
                title: 'Multilingual experience',
                desc: 'Hindi, Hinglish aur English me bolo ya type karo.',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-xl border border-white/10 bg-[#32545B] p-5"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#BCE3D0]/15 text-[#BCE3D0]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-white">{feat.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#C6DFD3]">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-6 py-16">
        <p className="text-xs font-semibold text-[#366E6A] dark:text-[#BCE3D0]">How it works</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#1A3338] sm:text-3xl dark:text-[#DDEFE3]">
          Teen simple steps
        </h2>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {[
            {
              step: '1',
              title: 'Speak naturally',
              body: '“Ramesh ne 500 rupaye udhaar liye.” Bas bolo, jaise dukaan par bolte ho.',
            },
            {
              step: '2',
              title: 'DukaanMitra understands',
              body: 'Assistant samajhta hai kya karna hai, zaroorat ho to ek sawaal poochta hai.',
            },
            {
              step: '3',
              title: 'Records update, results dikhte hain',
              body: 'Stock, sale ya khata PostgreSQL me safely update hota hai aur dashboard par verify kar sakte ho.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-[#E6ECE9] bg-white p-6 dark:border-[#35565D] dark:bg-[#233E44]"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#2A484E] text-sm font-bold text-[#BCE3D0]">
                {item.step}
              </span>
              <h3 className="mt-4 text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#546E74] dark:text-[#B4D1C2]">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Languages Strip */}
      <section id="languages" className="bg-[#E2F2E8] py-14 dark:bg-[#223B40]">
        <div className="mx-auto max-w-5xl px-6 text-center">
          <h2 className="text-2xl font-bold text-[#1A3338] dark:text-[#DDEFE3]">
            Apni boli me baat karo
          </h2>
          <div className="mt-7 grid gap-4 sm:grid-cols-3">
            {[
              { lang: 'हिन्दी', sample: '“चावल का स्टॉक कितना है?”' },
              { lang: 'Hinglish', sample: '“Aaj ki total sale batao”' },
              { lang: 'English', sample: '“Add 10 packets of Maggi”' },
            ].map((item) => (
              <div
                key={item.lang}
                className="rounded-xl border border-[#CFE6D8] bg-white px-5 py-5 dark:border-[#35565D] dark:bg-[#2A484E]"
              >
                <div className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
                  {item.lang}
                </div>
                <p className="mt-1.5 text-sm text-[#4F686E] dark:text-[#B4D1C2]">{item.sample}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="mx-auto max-w-5xl px-6 py-16">
        <div className="rounded-2xl bg-[#2A484E] px-6 py-12 text-center text-white">
          <h2 className="mx-auto max-w-lg text-2xl font-bold sm:text-3xl">
            Aaj hi apni dukaan ko voice-first banao
          </h2>
          <p className="mt-2 text-sm text-[#C6DFD3]">
            PostgreSQL Row Level Security aur atomic inventory protection ke saath.
          </p>
          <button
            type="button"
            onClick={isSupabaseLive ? onGetStarted : onTryDemo}
            className="mt-6 rounded-lg bg-[#BCE3D0] px-6 py-3 text-sm font-bold text-[#1A3338] transition-colors hover:bg-[#A8D7C0] cursor-pointer"
          >
            {isSupabaseLive ? 'Get Started' : 'Launch Demo Workspace'}
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E6ECE9] py-8 dark:border-[#35565D]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-[#546E74] dark:text-[#9EC4B2]">
          <div>
            <strong className="text-[#1A3338] dark:text-[#DDEFE3]">DukaanMitra</strong> · Your
            shop. Your voice. Your business, simplified.
          </div>
          <div className="flex items-center gap-5">
            <a href="#features" className="hover:text-[#1A3338] dark:hover:text-white">
              Features
            </a>
            <button
              type="button"
              onClick={onLogin}
              className="hover:text-[#1A3338] dark:hover:text-white cursor-pointer"
            >
              Login
            </button>
            <span>© 2026 DukaanMitra</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
