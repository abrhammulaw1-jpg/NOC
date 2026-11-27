import { useState } from 'react';
import { MapPin, Package, ShieldCheck, Smartphone } from 'lucide-react';
import { apiRequest, clearAuthTokens } from './shared/api.ts';
import { t } from './shared/i18n.ts';
import type { Language, UserBundle } from './shared/types.ts';
import { AuthModal } from './website/AuthAndCargoModals.tsx';
import { PublicMarketplace } from './website/PublicMarketplace.tsx';
import { AdminDashboard } from './admin/AdminDashboard.tsx';
import { MobileAppHub } from './mobile/MobileAppHub.tsx';
import { OfflineIndicator } from './mobile/PWAInstallControls.tsx';

type AppRoute = 'public' | 'mobile' | 'admin';
type PublicSection = 'marketplace' | 'corridors' | 'track' | 'workspace';

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [user, setUser] = useState<UserBundle | null>(null);
  const [route, setRoute] = useState<AppRoute>(() => {
    if (window.location.pathname.startsWith('/admin')) return 'admin';
    if (window.location.pathname.startsWith('/mobile')) return 'mobile';
    return 'public';
  });
  const [publicSection, setPublicSection] = useState<PublicSection>('marketplace');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [postCargoSignal, setPostCargoSignal] = useState(0);

  const copy = t(lang);

  const handleLanguageChange = async (next: Language) => {
    setLang(next);
    if (user) {
      try {
        await apiRequest('/auth/language', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLang: next }),
        });
      } catch {
        // Ignore network error on optional language preference sync
      }
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    clearAuthTokens();
    setUser(null);
    setPublicSection('marketplace');
  };

  const navigatePublic = (section: PublicSection, anchorId?: string) => {
    setRoute('public');
    setPublicSection(section);
    if (anchorId) {
      window.setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-[#0F172A] pb-16 md:pb-0">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 md:py-4 flex items-center justify-between gap-8">
          {/* Zone 1: Single clean text wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigatePublic('marketplace');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            {copy.brand}
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigatePublic('marketplace', 'marketplace-board')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === 'public' && publicSection === 'marketplace'
                  ? 'text-[#0F766E] font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              {copy.navMarketplace}
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('corridors', 'corridors-section')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === 'public' && publicSection === 'corridors'
                  ? 'text-[#0F766E] font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              {copy.navCorridors}
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('track', 'track-section')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === 'public' && publicSection === 'track'
                  ? 'text-[#0F766E] font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              {copy.navTrack}
            </button>
            <button
              type="button"
              onClick={() => setRoute('mobile')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === 'mobile' ? 'text-[#0F766E] font-semibold' : 'hover:text-slate-900'
              }`}
            >
              {copy.navMobileApp}
            </button>
            <button
              type="button"
              onClick={() => setRoute('admin')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                route === 'admin' ? 'text-[#0F766E] font-semibold' : 'hover:text-slate-900'
              }`}
            >
              {copy.navAdmin}
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copy.signOut} ({user.fullName.split(' ')[0]})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copy.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1">
        {route === 'admin' ? (
          <AdminDashboard
            lang={lang}
            user={user}
            onAuthenticated={(u) => setUser(u)}
          />
        ) : route === 'mobile' ? (
          <MobileAppHub
            lang={lang}
            onChangeLang={handleLanguageChange}
            user={user}
            onRequireAuth={() => setAuthModalOpen(true)}
            onLogout={handleLogout}
            onOpenAdmin={() => setRoute('admin')}
          />
        ) : (
          <PublicMarketplace
            lang={lang}
            onChangeLang={handleLanguageChange}
            user={user}
            onRefreshUser={async () => {
              const res = await apiRequest<{ user: UserBundle }>('/auth/me');
              setUser(res.user);
            }}
            onRequireAuth={() => setAuthModalOpen(true)}
            activeSection={publicSection}
            onNavigateSection={(sec) => setPublicSection(sec)}
            openPostCargoSignal={postCargoSignal}
            onOpenPostCargo={() => setPostCargoSignal((n) => n + 1)}
            onOpenMobileApp={() => setRoute('mobile')}
          />
        )}
      </div>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 mt-auto">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>NOC Logistics Ethiopia · Unified Web, Mobile PWA, Android &amp; Admin Operations · Currency: ETB</p>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => navigatePublic('marketplace')} className="hover:text-slate-900">
              {copy.navMarketplace}
            </button>
            <button type="button" onClick={() => setRoute('mobile')} className="hover:text-slate-900">
              {copy.navMobileApp}
            </button>
            <button type="button" onClick={() => setRoute('admin')} className="hover:text-slate-900">
              {copy.navAdmin}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (< md viewports) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center px-1"
      >
        <button
          type="button"
          onClick={() => navigatePublic('marketplace', 'marketplace-board')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            route === 'public' && publicSection !== 'track' ? 'text-[#0F766E] font-semibold' : 'text-slate-600'
          }`}
        >
          <Package className="w-5 h-5" />
          <span>{copy.navMarketplace}</span>
        </button>
        <button
          type="button"
          onClick={() => navigatePublic('track', 'track-section')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            route === 'public' && publicSection === 'track' ? 'text-[#0F766E] font-semibold' : 'text-slate-600'
          }`}
        >
          <MapPin className="w-5 h-5" />
          <span>{copy.navTrack}</span>
        </button>
        <button
          type="button"
          onClick={() => setRoute('mobile')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            route === 'mobile' ? 'text-[#0F766E] font-semibold' : 'text-slate-600'
          }`}
        >
          <Smartphone className="w-5 h-5" />
          <span>{copy.navMobileApp}</span>
        </button>
        <button
          type="button"
          onClick={() => setRoute('admin')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            route === 'admin' ? 'text-[#0F766E] font-semibold' : 'text-slate-600'
          }`}
        >
          <ShieldCheck className="w-5 h-5" />
          <span>{copy.navAdmin}</span>
        </button>
      </nav>

      <OfflineIndicator />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          setLang(u.preferredLang || lang);
          if (route !== 'mobile') {
            setPublicSection('workspace');
          }
        }}
        lang={lang}
      />
    </div>
  );
}
