import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MailCheck,
  MapPin,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { loadTicketEvents, updateTicketStatus } from '../lib/civicService';
import type {
  AppView,
  CivicTicket,
  TicketEventItem,
  TicketStatus,
} from '../types/civic';

interface IssueStatusViewProps {
  tickets: CivicTicket[];
  loading: boolean;
  user: User | null;
  focusedTicketId: string | null;
  onSelectTicketId: (id: string | null) => void;
  onNavigate: (view: AppView) => void;
}

const NEXT_STATUS_FLOW: Record<TicketStatus, TicketStatus | null> = {
  Reported: 'Dispatched',
  Dispatched: 'In Progress',
  'In Progress': 'Resolved',
  Resolved: null,
};

function StatusIndicator({ status }: { status: TicketStatus }) {
  if (status === 'Resolved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Resolved
      </span>
    );
  }
  if (status === 'In Progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5" />
        In Progress
      </span>
    );
  }
  if (status === 'Dispatched') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5" />
        Dispatched
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
      <ShieldAlert className="w-3.5 h-3.5" />
      Reported
    </span>
  );
}

export function IssueStatusView({
  tickets,
  loading,
  user,
  focusedTicketId,
  onSelectTicketId,
  onNavigate,
}: IssueStatusViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TicketStatus>('All');
  const [events, setEvents] = useState<TicketEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      const matchStatus = statusFilter === 'All' || t.status === statusFilter;
      if (!matchStatus) return false;
      if (!q) return true;
      return (
        t.trackingId.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        t.streetAddress.toLowerCase().includes(q)
      );
    });
  }, [tickets, searchQuery, statusFilter]);

  const activeTicket = useMemo(() => {
    if (focusedTicketId) {
      const found = tickets.find((t) => t.id === focusedTicketId);
      if (found) return found;
    }
    return filteredTickets[0] || null;
  }, [focusedTicketId, tickets, filteredTickets]);

  useEffect(() => {
    if (!activeTicket) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    setLoadingEvents(true);
    setStatusError(null);
    loadTicketEvents(activeTicket.id)
      .then((list) => {
        if (!cancelled) setEvents(list);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTicket]);

  const isAdminUser = user?.email === 'arnavgarg833@gmail.com' && user?.emailVerified;
  const canUpdateActive =
    Boolean(user && activeTicket) &&
    activeTicket!.status !== 'Resolved' &&
    (activeTicket!.reporterUid === user!.uid || isAdminUser);

  const handleAdvanceStatus = async (nextStatus: TicketStatus) => {
    if (!user || !activeTicket) return;
    setUpdatingStatus(true);
    setStatusError(null);
    try {
      await updateTicketStatus({
        ticketId: activeTicket.id,
        actorUid: user.uid,
        nextStatus,
      });
      const refreshed = await loadTicketEvents(activeTicket.id);
      setEvents(refreshed);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to update ticket status.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Reported Issues & Live Status
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track every submitted maintenance ticket, department assignment, email dispatch confirmation, and resolution timeline.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('report')}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors self-start whitespace-nowrap"
        >
          + Report New Issue
        </button>
      </div>

      {/* Search & Status Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Tracking ID (CL-2026-...), street, or category"
            className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-700"
          />
        </div>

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
      </div>

      {/* Main Split: Status Table + Ticket Inspection Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Tracking ID</th>
                  <th className="py-3 px-4">Issue & Location</th>
                  <th className="py-3 px-4 text-right">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Email Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500 text-xs">
                      Loading municipal ticket records...
                    </td>
                  </tr>
                ) : filteredTickets.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500 text-sm">
                      No tickets match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredTickets.map((ticket) => {
                    const selected = activeTicket?.id === ticket.id;
                    return (
                      <tr
                        key={ticket.id}
                        onClick={() => onSelectTicketId(ticket.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {ticket.trackingId}
                        </td>
                        <td className="py-3 px-4 min-w-[200px]">
                          <div className="font-medium text-slate-900 truncate max-w-[240px]">
                            {ticket.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[240px]">
                            {ticket.category} · {ticket.streetAddress}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {ticket.priorityScore}/100
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusIndicator status={ticket.status} />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {ticket.emailAlertStatus}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ticket Inspection Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          {!activeTicket ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Select any ticket row to inspect its evidence photo, department routing, and status history.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <div className="font-mono-tabular text-xs font-semibold text-blue-700">
                    {activeTicket.trackingId}
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-0.5 leading-snug">
                    {activeTicket.title}
                  </h2>
                  <div className="mt-1 text-xs text-slate-500">
                    {activeTicket.category} · {activeTicket.severity} Severity · Priority{' '}
                    <span className="font-mono-tabular font-semibold text-slate-700">
                      {activeTicket.priorityScore}/100
                    </span>
                  </div>
                </div>
                <StatusIndicator status={activeTicket.status} />
              </div>

              {activeTicket.imageUrl && !brokenImages[activeTicket.id] ? (
                <img
                  src={activeTicket.imageUrl}
                  alt={activeTicket.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenImages((prev) => ({ ...prev, [activeTicket.id]: true }))
                  }
                  className="w-full h-48 object-cover rounded-lg border border-slate-200 bg-slate-100"
                />
              ) : (
                <div className="w-full h-40 rounded-lg border border-slate-200 bg-slate-100 flex flex-col items-center justify-center text-slate-400 text-xs">
                  <MapPin className="w-5 h-5 mb-1" />
                  <span>{activeTicket.category} Evidence</span>
                </div>
              )}

              <p className="text-sm text-slate-700 leading-relaxed">{activeTicket.description}</p>

              {activeTicket.detectedFeatures.length > 0 && (
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Vision Cues: </span>
                  {activeTicket.detectedFeatures.join(' · ')}
                </div>
              )}

              <div className="border-t border-slate-100 pt-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Department</span>
                  <span className="font-medium text-slate-900 text-right">
                    {activeTicket.department}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Assigned Unit</span>
                  <span className="font-medium text-slate-900 text-right">
                    {activeTicket.assignedAuthority}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Location</span>
                  <span className="font-medium text-slate-900 text-right">
                    {activeTicket.streetAddress}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Coordinates</span>
                  <span className="font-mono-tabular text-slate-700">
                    {activeTicket.lat.toFixed(5)}, {activeTicket.lng.toFixed(5)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Email Alert</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 text-right">
                    <MailCheck className="w-3.5 h-3.5 text-emerald-700" />
                    {activeTicket.emailAlertStatus} ({activeTicket.departmentEmail})
                  </span>
                </div>
                {activeTicket.emailAlertPreviewUrl && (
                  <div className="flex justify-end">
                    <a
                      href={activeTicket.emailAlertPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                    >
                      Inspect sent email message
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>

              {/* Status Progression Controls */}
              {canUpdateActive && NEXT_STATUS_FLOW[activeTicket.status] && (
                <div className="border-t border-slate-100 pt-4">
                  <div className="text-xs font-medium text-slate-700 mb-2">
                    Update Maintenance Lifecycle
                  </div>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() =>
                      void handleAdvanceStatus(NEXT_STATUS_FLOW[activeTicket.status]!)
                    }
                    className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {updatingStatus
                      ? 'Updating database...'
                      : `Advance Status to ${NEXT_STATUS_FLOW[activeTicket.status]}`}
                  </button>
                  {statusError && (
                    <div className="mt-2 text-xs text-red-700">{statusError}</div>
                  )}
                </div>
              )}

              {/* Audit Timeline */}
              <div className="border-t border-slate-100 pt-4">
                <div className="text-xs font-semibold text-slate-800 mb-2.5">
                  Dispatch & Status Timeline
                </div>
                {loadingEvents ? (
                  <div className="text-xs text-slate-400">Loading timeline...</div>
                ) : events.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    Ticket created on{' '}
                    <span className="font-mono-tabular">
                      {new Date(activeTicket.createdAtMs).toLocaleString()}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {events.map((ev) => (
                      <div key={ev.id} className="text-xs border-b border-slate-100 pb-2 last:border-b-0">
                        <div className="text-slate-800 font-medium">{ev.summary}</div>
                        <div className="text-slate-400 font-mono-tabular mt-0.5">
                          {ev.statusAfter} · {new Date(ev.createdAtMs).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
