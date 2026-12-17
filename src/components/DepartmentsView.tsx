import { Mail, Clock, Building2 } from 'lucide-react';
import { DEPARTMENT_DIRECTORY, type CivicTicket } from '../types/civic';

interface DepartmentsViewProps {
  tickets: CivicTicket[];
}

export function DepartmentsView({ tickets }: DepartmentsViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Municipal Department Routing
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Automated computer-vision classification maps each verified civic hazard directly to the responsible municipal authority and triggers an immediate dispatch email alert.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {DEPARTMENT_DIRECTORY.map((route) => {
          const deptTickets = tickets.filter((t) => t.category === route.category);
          const openTickets = deptTickets.filter((t) => t.status !== 'Resolved').length;
          const avgScore =
            deptTickets.length > 0
              ? Math.round(
                  deptTickets.reduce((s, t) => s + t.priorityScore, 0) / deptTickets.length
                )
              : 0;

          return (
            <div
              key={route.category}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-blue-700">{route.category}</span>
                  <span className="font-mono-tabular text-xs text-slate-500">
                    {openTickets} open · {deptTickets.length} total
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900 mt-1 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{route.department}</span>
                </h2>
                <div className="text-xs font-medium text-slate-700 mt-1">
                  Unit: {route.assignedAuthority}
                </div>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{route.scopeSummary}</p>
              </div>

              <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-mono-tabular">{route.departmentEmail}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  SLA {route.defaultSlaHours}h
                  {deptTickets.length > 0 ? ` · Avg ${avgScore}/100` : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
