import { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { LogIn, LogOut, Plus } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { DepartmentsView } from './components/DepartmentsView';
import { IssueStatusView } from './components/IssueStatusView';
import { ReportIssueView } from './components/ReportIssueView';
import { seedSampleIncidents, subscribePublicTickets } from './lib/civicService';
import { auth, googleProvider } from './lib/firebase';
import type { AppView, CivicTicket, SubmissionConfirmation } from './types/civic';

const DEFAULT_CITY_CENTER = { lat: 37.7749, lng: -122.4194 };

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [tickets, setTickets] = useState<CivicTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState<string | null>(null);

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number }>(
    DEFAULT_CITY_CENTER
  );
  const [confirmation, setConfirmation] = useState<SubmissionConfirmation | null>(null);
  const [focusedTicketId, setFocusedTicketId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Google Maps Platform Case A Quota Listener
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Detect user's city coordinates for initial map centering
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        // Keep default municipal coordinates cleanly
      },
      { timeout: 6000, maximumAge: 60000 }
    );
  }, []);

  // Live Firestore public civic tickets subscription
  useEffect(() => {
    if (!authReady) return;
    setTicketsLoading(true);
    const unsubscribe = subscribePublicTickets(
      (items) => {
        setTickets(items);
        setTicketsLoading(false);
        setTicketsError(null);
      },
      (err) => {
        setTicketsError(err.message);
        setTicketsLoading(false);
      }
    );
    return unsubscribe;
  }, [authReady]);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setTicketsError(null);
      return cred.user;
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setTicketsError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
      return null;
    }
  }, []);

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await handleSignIn();
      }
      if (!activeUser) return;
      await seedSampleIncidents(activeUser, userLocation);
    } catch (err) {
      setTicketsError(
        err instanceof Error ? err.message : 'Unable to load sample municipal incidents.'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSubmittedRedirect = (result: SubmissionConfirmation) => {
    setConfirmation(result);
    setFocusedTicketId(result.ticketId);
    setActiveView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInspectTicket = (ticketId: string) => {
    setFocusedTicketId(ticketId);
    setActiveView('status');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <APIProvider apiKey={mapsApiKey} libraries={['marker']} language="en" region="US">
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Strict 3-Zone Top Bar Contract */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single text element wordmark */}
            <button
              type="button"
              onClick={() => setActiveView('dashboard')}
              className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
            >
              CivicLens
            </button>

            {/* Zone 2: 4 concise single-line navigation links */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium"
            >
              {(
                [
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'report', label: 'Report Issue' },
                  { id: 'status', label: 'Issue Status' },
                  { id: 'departments', label: 'Departments' },
                ] as const
              ).map((item) => {
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveView(item.id)}
                    className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                      isActive
                        ? 'text-blue-700 border-blue-700'
                        : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 Primary Action */}
            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setActiveView('report')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Report Issue
              </button>
            </div>
          </div>
        </header>

        {/* Secondary Workspace Toolbar (Mobile nav + Auth bar) */}
        <div className="bg-white/80 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex md:hidden items-center gap-2 overflow-x-auto">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'report', label: 'Report Issue' },
                  { id: 'status', label: 'Issue Status' },
                  { id: 'departments', label: 'Departments' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 ${
                    activeView === item.id
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="hidden md:flex items-center gap-2 text-slate-500">
              <span>Municipal Vision & Dispatch</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{tickets.length} synced reports</span>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              {!authReady ? (
                <span className="text-slate-400">Checking session...</span>
              ) : user ? (
                <div className="flex items-center gap-3">
                  <span className="text-slate-700 truncate max-w-[200px]">
                    {user.displayName || user.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-900 font-medium whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Main Content Viewport */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {ticketsError && (
            <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-800">
              Unable to sync live municipal database: {ticketsError}
            </div>
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              tickets={tickets}
              loading={ticketsLoading}
              user={user}
              userLocation={userLocation}
              confirmation={confirmation}
              onDismissConfirmation={() => setConfirmation(null)}
              onNavigate={setActiveView}
              onInspectTicket={handleInspectTicket}
              onSeedSamples={handleSeedSamples}
              seeding={seeding}
            />
          )}

          {activeView === 'report' && (
            <ReportIssueView
              user={user}
              initialCenter={userLocation}
              onSignIn={handleSignIn}
              onSubmittedRedirect={handleSubmittedRedirect}
              onCancel={() => setActiveView('dashboard')}
            />
          )}

          {activeView === 'status' && (
            <IssueStatusView
              tickets={tickets}
              loading={ticketsLoading}
              user={user}
              focusedTicketId={focusedTicketId}
              onSelectTicketId={setFocusedTicketId}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'departments' && <DepartmentsView tickets={tickets} />}
        </main>

        <footer className="border-t border-slate-200 bg-white py-5 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span>CivicLens Municipal Infrastructure Dispatch</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className="hover:text-slate-800 whitespace-nowrap"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => setActiveView('report')}
                className="hover:text-slate-800 whitespace-nowrap"
              >
                Report Issue
              </button>
              <button
                type="button"
                onClick={() => setActiveView('status')}
                className="hover:text-slate-800 whitespace-nowrap"
              >
                Issue Status
              </button>
            </div>
          </div>
        </footer>
      </div>
    </APIProvider>
  );
}
