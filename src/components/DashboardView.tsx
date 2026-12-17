import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  MailCheck,
  MapPin,
  Plus,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { CivicMap } from './CivicMap';
import type {
  AppView,
  CivicTicket,
  IssueCategory,
  SubmissionConfirmation,
  TicketStatus,
} from '../types/civic';

interface DashboardViewProps {
  tickets: CivicTicket[];
  loading: boolean;
  user: User | null;
  userLocation: { lat: number; lng: number };
  confirmation: SubmissionConfirmation | null;
  onDismissConfirmation: () => void;
  onNavigate: (view: AppView) => void;
  onInspectTicket: (ticketId: string) => void;
  onSeedSamples: () => Promise<void>;
  seeding: boolean;
}

function StatusLabel({ status }: { status: TicketStatus }) {
  if (status === 'Resolved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Resolved
      </span>
    );
  }
  if (status === 'In Progress') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5" />
        In Progress
      </span>
    );
  }
  if (status === 'Dispatched') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5" />
        Dispatched
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 whitespace-nowrap">
      <ShieldAlert className="w-3.5 h-3.5" />
      Reported
    </span>
  );
}

export function DashboardView({
  tickets,
  loading,
  user,
  userLocation,
  confirmation,
  onDismissConfirmation,
  onNavigate,
  onInspectTicket,
  onSeedSamples,
  seeding,
}: DashboardViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | TicketStatus>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | IssueCategory>('All');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      const matchStatus = statusFilter === 'All' || t.status === statusFilter;
      const matchCat = categoryFilter === 'All' || t.category === categoryFilter;
      return matchStatus && matchCat;
    });
  }, [tickets, statusFilter, categoryFilter]);

  const metrics = useMemo(() => {
    const openCount = tickets.filter((t) => t.status !== 'Resolved').length;
    const highPriorityCount = tickets.filter(
      (t) => t.status !== 'Resolved' && (t.severity === 'High' || t.severity === 'Critical')
    ).length;
    const resolvedCount = tickets.filter((t) => t.status === 'Resolved').length;
    const avgPriority =
      tickets.length > 0
        ? Math.round(tickets.reduce((sum, t) => sum + t.priorityScore, 0) / tickets.length)
        : 0;
    return { openCount, highPriorityCount, resolvedCount, avgPriority };
  }, [tickets]);

  const mapCenter = useMemo(() => {
    if (confirmation) {
      const created = tickets.find((t) => t.trackingId === confirmation.trackingId);
      if (created) return { lat: created.lat, lng: created.lng };
    }
    if (filteredTickets.length > 0) {
      return { lat: filteredTickets[0].lat, lng: filteredTickets[0].lng };
    }
    return userLocation;
  }, [confirmation, filteredTickets, tickets, userLocation]);

  return (
    <div className="space-y-6">
      {confirmation && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                <span>Issue submitted & routed to {confirmation.department}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-700">
                <span>
                  Tracking ID:{' '}
                  <strong className="font-mono-tabular text-slate-950">{confirmation.trackingId}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Priority <strong className="font-mono-tabular">{confirmation.priorityScore}/100</strong> ({confirmation.severity})
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MailCheck className="w-3.5 h-3.5 text-emerald-700" />
                  Email alert {confirmation.emailAlertStatus.toLowerCase()} to {confirmation.departmentEmail}
                </span>
                {confirmation.emailAlertPreviewUrl && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={confirmation.emailAlertPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                    >
                      View email dispatch
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onInspectTicket(confirmation.ticketId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Track Issue Status
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDismissConfirmation}
              aria-label="Dismiss confirmation"
              className="p-2 text-slate-500 hover:text-slate-800 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hero / Workspace Summary Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Municipal Issue Operations
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Real-time computer-vision triage, priority scoring, and live geographic dispatch across city maintenance departments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {tickets.length === 0 && (
            <button
              type="button"
              onClick={() => void onSeedSamples()}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-blue-700" />
              {seeding ? 'Loading incidents...' : 'Load Sample City Incidents'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Report New Issue
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Active Open Tickets</div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-900">
            {loading ? '—' : metrics.openCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Awaiting resolution</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">High / Critical Priority</div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-red-700">
            {loading ? '—' : metrics.highPriorityCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Immediate safety triage</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Mean Priority Score</div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-900">
            {loading ? '—' : `${metrics.avgPriority}/100`}
          </div>
          <div className="mt-1 text-xs text-slate-500">AI severity weighted</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Resolved Tickets</div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-emerald-700">
            {loading ? '—' : metrics.resolvedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Verified field closures</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['All', 'Reported', 'Dispatched', 'In Progress', 'Resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="dash-category" className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Category:
          </label>
          <select
            id="dash-category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | IssueCategory)}
            className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-700"
          >
            <option value="All">All Categories</option>
            <option value="Pothole">Pothole</option>
            <option value="Graffiti">Graffiti</option>
            <option value="Broken Streetlight">Broken Streetlight</option>
            <option value="Sidewalk Damage">Sidewalk Damage</option>
            <option value="Illegal Dumping">Illegal Dumping</option>
            <option value="Traffic Signal Issue">Traffic Signal Issue</option>
            <option value="Other">Other</option>
          </select>
        </div>
      </div>

      {/* Main Split: Interactive Map + Live Dispatch Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col">
          <CivicMap
            tickets={filteredTickets}
            center={mapCenter}
            selectedTicketId={selectedTicketId}
            onSelectTicket={(ticket) => setSelectedTicketId(ticket ? ticket.id : null)}
            onOpenTicketDetails={(ticket) => onInspectTicket(ticket.id)}
            heightClass="h-[460px] lg:h-[560px]"
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden lg:h-[560px]">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Active Dispatch Queue</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {filteredTickets.length} {filteredTickets.length === 1 ? 'incident' : 'incidents'} matching filter
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('status')}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              All Statuses →
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-5 space-y-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="animate-pulse space-y-2">
                    <div className="h-3 w-32 bg-slate-200 rounded" />
                    <div className="h-4 w-3/4 bg-slate-200 rounded" />
                    <div className="h-3 w-1/2 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-8 text-center flex flex-col items-center justify-center h-full">
                <MapPin className="w-8 h-8 text-slate-300 mb-3" />
                <div className="text-sm font-medium text-slate-900">No civic issues reported yet</div>
                <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
                  Upload a street photo to classify potholes, graffiti, or broken streetlights in real time, or load sample municipal incidents.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('report')}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Report First Issue
                  </button>
                  {tickets.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void onSeedSamples()}
                      disabled={seeding}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {user ? 'Load Samples' : 'Sign in & Load Samples'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              filteredTickets.map((ticket) => {
                const isSelected = selectedTicketId === ticket.id;
                return (
                  <div
                    key={ticket.id}
                    className={`p-4 transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedTicketId(ticket.id)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span className="font-mono-tabular font-medium text-slate-700">
                            {ticket.trackingId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ticket.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">Priority {ticket.priorityScore}/100</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-slate-900 truncate">
                          {ticket.title}
                        </div>
                        <div className="mt-1 text-xs text-slate-500 truncate">
                          {ticket.streetAddress} · {ticket.department}
                        </div>
                      </button>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <StatusLabel status={ticket.status} />
                        <button
                          type="button"
                          onClick={() => onInspectTicket(ticket.id)}
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
