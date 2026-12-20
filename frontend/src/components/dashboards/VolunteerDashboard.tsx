// ==========================================
// 5. VOLUNTEER DASHBOARD
// ==========================================
//this directory has been splitted from frontend/src/components/RoleDashboards.tsx for easy deployment
import React, { useState, useEffect, useRef } from 'react';
import { apiFetch, withBase } from '../../services/apiClient';
import { User, Student, ClassGroup, DashboardProps } from '../../types';
import { DiagnosticWorkflow } from '../DiagnosticWorkflow';
import { BaselineUpload } from '../BaselineUpload';
import { SkillGraphPanel } from '../SkillGraphPanel';
import { LEVEL_SKILL_MAP } from '../../data/skillProgressionMap';
import { Table, Column } from '../Table';
import { LevelBadge } from '../RoleDashboards';
import { DashboardSkeleton } from '../ui/DashboardSkeleton';
import { RosterSkeleton } from '../ui/RosterSkeleton';
import { EmptyStateCard } from '../ui/EmptyStateCard';
import { School } from 'lucide-react';
import { exportMatchingStudentsCsv } from '../../utils/rosterExport';

const ROSTER_PAGE_SIZE = 200;


export const VolunteerDashboard: React.FC<DashboardProps> = ({ user, token }) => {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [activeClass, setActiveClass] = useState<ClassGroup | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState('');
  const [exportingRoster, setExportingRoster] = useState(false);
  const [exportError, setExportError] = useState('');
  const [totalStudents, setTotalStudents] = useState(0);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);

  const [diagnosticStudent, setDiagnosticStudent] = useState<Student | null>(null);
  const [baselineStudent, setBaselineStudent] = useState<Student | null>(null);
  const [showSkillGraph, setShowSkillGraph] = useState(false);

  // Issue #166: per-student "Print L{level}.{sub}" action kept on the roster
  // (it's a per-row interaction, not an operational tool). State below is the
  // indicator banners + handler — same shape as before, just no longer paired
  // with the now-removed bulk/level-batch cards.
  const [levelPdfLoading, setLevelPdfLoading] = useState(false);
  const [levelPdfError, setLevelPdfError] = useState('');

  const handlePrintLevelWorksheet = async (student: Student) => {
    setLevelPdfLoading(true);
    setLevelPdfError('');
    try {
      const res = await apiFetch('/api/worksheets/generate-level-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ studentId: student.id })
      });
      const data = await res.json();
      if (res.ok && data.pdfUrl) {
        window.open(withBase(data.pdfUrl), '_blank');
      } else {
        setLevelPdfError(data.error || 'Failed to generate level worksheet.');
      }
    } catch {
      setLevelPdfError('Network error generating level worksheet.');
    } finally {
      setLevelPdfLoading(false);
    }
  };

  const refreshStudents = () => setRefreshVersion(value => value + 1);

  const fetchVolunteerData = async () => {
    setDashboardLoading(true);
    try {
      const clsRes = await apiFetch('/api/classes', { headers: { Authorization: 'Bearer ' + token } });
      if (!clsRes.ok) throw new Error('Unable to load assigned classes');
      const clsData = await clsRes.json();
      if (Array.isArray(clsData)) {
        setClasses(clsData);
        setActiveClass(current => current && clsData.some((item: ClassGroup) => item.id === current.id) ? current : (clsData[0] || null));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setDashboardLoading(false);
    }
  };
  useEffect(() => {
    fetchVolunteerData();
  }, [token]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery, debouncedSearch]);

  useEffect(() => {
    if (!activeClass) {
      setStudents([]);
      setTotalStudents(0);
      setStudentsLoading(false);
      setStudentsError('');
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setStudentsLoading(true);
    setStudentsError('');
    const params = new URLSearchParams({
      limit: String(ROSTER_PAGE_SIZE),
      offset: String((page - 1) * ROSTER_PAGE_SIZE),
      sort: 'latest',
      classGroup: activeClass.className,
      section: activeClass.section,
    });
    if (activeClass.schoolId) params.set('schoolId', activeClass.schoolId);
    if (debouncedSearch) params.set('q', debouncedSearch);
    apiFetch('/api/students?' + params.toString(), {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    }).then(async response => {
        if (!response.ok) throw new Error('Unable to load classroom roster');
        const data = await response.json();
        if (cancelled) return;
        if (!Array.isArray(data)) throw new Error('Unexpected student list response');
        setStudents(data as Student[]);
        const count = Number(response.headers.get('X-Total-Count') || data.length);
        setTotalStudents(Number.isFinite(count) ? count : data.length);
      }).catch(err => {
        if (cancelled || err?.name === 'AbortError') return;
        console.error(err);
        setStudents([]);
        setTotalStudents(0);
        setStudentsError(err?.message || 'Unable to load classroom roster');
      }).finally(() => {
        if (!cancelled) setStudentsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [token, activeClass?.id, activeClass?.className, activeClass?.section, activeClass?.schoolId, page, debouncedSearch, refreshVersion]);

  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    exportAbortRef.current?.abort();
    return () => {
      exportAbortRef.current?.abort();
    };
  }, [token, activeClass?.id, activeClass?.className, activeClass?.section, activeClass?.schoolId, searchQuery, debouncedSearch, refreshVersion]);

  const handleExportRosterCsv = async () => {
    if (!activeClass || exportingRoster || totalStudents === 0 || searchQuery.trim() !== debouncedSearch) return;
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportingRoster(true);
    setExportError('');
    try {
      await exportMatchingStudentsCsv({
        token,
        q: debouncedSearch || undefined,
        classGroup: activeClass.className,
        section: activeClass.section,
        schoolId: activeClass.schoolId || undefined,
        sort: 'latest',
        signal: controller.signal,
      });
    } catch (error: any) {
      if (error?.name === 'AbortError' || controller.signal.aborted) return;
      setExportError(error?.message || 'Unable to export the complete classroom roster.');
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
        setExportingRoster(false);
      }
    }
  };

  if (diagnosticStudent) {
    return (
      <DiagnosticWorkflow
        student={diagnosticStudent}
        token={token}
        onComplete={() => {
          setDiagnosticStudent(null);
          refreshStudents();
        }}
        onCancel={() => {
          setDiagnosticStudent(null);
        }}
      />
    );
  }

  if (baselineStudent) {
    return (
      <BaselineUpload
        student={baselineStudent}
        token={token}
        onPlaced={() => setRefreshVersion(value => value + 1)}
        onBack={() => setBaselineStudent(null)}
      />
    );
  }

  const classStudents = students;

  if (dashboardLoading) {
    return (
      <div className="space-y-6" id="volunteer-dashboard">
        <DashboardSkeleton metricCount={3} />
        <RosterSkeleton columns={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6" id="volunteer-dashboard">
      {levelPdfLoading && (
        <div className="bg-indigo-50 border border-indigo-200 text-indigo-800 p-4 rounded-xl text-xs font-mono animate-pulse flex items-center gap-2">
          <span className="animate-spin text-lg">⏳</span>
          Generating Personalized Level-Wise Worksheet via Levels_wise_question_generator pipeline...
        </div>
      )}
      {levelPdfError && (
        <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 p-4 rounded-xl text-xs font-mono">
          ⚠️ {levelPdfError}
        </div>
      )}
      <div className="border-b border-zinc-200 dark:border-zinc-700 pb-4 flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-display font-semibold text-zinc-900 dark:text-white tracking-tight">Classroom Workspace</h1>
          <p className="text-zinc-550 dark:text-zinc-400 text-sm mt-0.5 font-medium">Volunteer: {user.name}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowSkillGraph(true)}
            className="bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 font-mono text-xs font-semibold px-4 py-2.5 rounded-lg transition-colors cursor-pointer"
          >
            🧠 Skill Progression ({LEVEL_SKILL_MAP.length} levels)
          </button>

        </div>
      </div>



      {classes.length === 0 && (
        <EmptyStateCard
          illustration={<School className="h-6 w-6" />}
          title="No classrooms assigned"
          description="There are no classrooms assigned to your volunteer account yet. Contact your coordinator if you expect an assignment."
        />
      )}

      {classes.length > 0 && (
        <>
      <div className="flex gap-2 border-b border-zinc-200 dark:border-zinc-700 pb-px">
        {classes.map(c => (
          <button
            key={c.id}
            onClick={() => { setActiveClass(c); setPage(1); }}
            className={`px-4 py-2 text-sm font-display font-medium border-b-2 transition-all ${
              activeClass?.id === c.id ? 'border-zinc-900 dark:border-white text-zinc-900 dark:text-white font-semibold' : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
            }`}
          >
            {c.className} - {c.section}
          </button>
        ))}
      </div>

      {activeClass && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="search"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            placeholder="Search classroom students by name or ID"
            aria-label="Search classroom students"
            className="w-full max-w-md px-3 py-2 text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-slate-900"
          />
          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {studentsLoading ? 'Loading…' : totalStudents.toLocaleString() + ' students'}
            </span>
            <button
              type="button"
              onClick={handleExportRosterCsv}
              disabled={studentsLoading || exportingRoster || totalStudents === 0 || searchQuery.trim() !== debouncedSearch}
              className="px-3 py-2 text-xs font-semibold border border-zinc-200 dark:border-zinc-700 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              {exportingRoster ? 'Exporting…' : 'Export all matching CSV'}
            </button>
          </div>
        </div>
      )}
      {(exportError || studentsError) && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {exportError || studentsError}
        </p>
      )}
      {activeClass && (classStudents.length > 0 || studentsLoading ? (
        <div className="space-y-6">
          {/* Issue #166: Diagnostic Paper Generator + Level-Wise Paper Generator
              + Exam Worksheets Engine cards removed from this dashboard. They
              now live in:
                - Assessment -> Diagnostic Test (BulkDiagnosticWorkflow + FLN
                  Framework modal — DiagnosticTestPanel.tsx)
                - Worksheets (Level-Wise batch generator + Open Personalization
                  Portal + ICR Answer Sheet Scanner launchers — WorksheetsPanel.tsx)
              Per-row actions (Run Diagnostic, Upload Sheet, Print L…, 🌐
              Interactive) remain because they are roster interactions, not
              operational tools. */}

          <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-zinc-150 dark:border-zinc-800 flex justify-between items-center bg-zinc-50/50 dark:bg-zinc-800/50">
              <h3 className="font-display font-medium text-zinc-900 dark:text-white text-sm">Classroom Student Roster ({totalStudents})</h3>
            </div>
            <div className="p-4">
              {(() => {
                const studentColumns: Column<Student>[] = [
                  { header: 'ID', accessor: (s) => s.displayId || s.id, exportValue: (s) => s.displayId || s.id, sortKey: 'id', className: 'font-mono text-xs text-slate-400 dark:text-slate-500' },
                  { header: 'Student Name', accessor: 'name', sortKey: 'name', className: 'font-medium text-slate-900 dark:text-slate-100' },
                  {
                    header: 'Current Level',
                    accessor: (s) => <LevelBadge level={s.currentLevel} subLevel={s.currentSubLevel} />,
                    exportValue: (s) => s.currentLevel ?? ''
                  },
                  {
                    header: 'Target Level',
                    accessor: (s) => <span className="font-mono text-slate-500 dark:text-slate-400 text-xs">Level {s.targetLevel}</span>,
                    exportValue: (s) => s.targetLevel != null ? `Level ${s.targetLevel}` : ''
                  },
                  {
                    header: 'Diagnostic Status',
                    exportValue: (s) => s.levelHistory.length === 0
                      ? 'Pending'
                      : `${s.levelHistory[s.levelHistory.length - 1].reason} Done`,
                    accessor: (s) => s.levelHistory.length === 0 ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setDiagnosticStudent(s)}
                          className="bg-amber-600 hover:bg-amber-700 text-white font-mono text-[10px] font-bold px-2 py-1 rounded cursor-pointer"
                        >
                          Run Diagnostic
                        </button>
                        <button
                          onClick={() => setBaselineStudent(s)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-mono text-[10px] font-bold px-2 py-1 rounded cursor-pointer"
                        >
                          Upload Sheet
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-green-700 dark:text-green-400 font-mono text-[9px] font-bold uppercase bg-green-50 dark:bg-green-950/40 px-2 py-0.5 rounded border border-green-200 dark:border-green-800">
                          {s.levelHistory[s.levelHistory.length - 1].reason} Done · {new Date(s.levelHistory[s.levelHistory.length - 1].date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                        <button
                          onClick={() => handlePrintLevelWorksheet(s)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-mono text-[9px] font-bold px-2 py-0.5 rounded cursor-pointer transition-all active:scale-95"
                          title="Generate and print level-wise question paper using Levels_wise_question_generator pipeline"
                        >
                          Print L{s.currentLevel}.{s.currentSubLevel || 0}
                        </button>
                        <a
                          href={withBase(`/worksheets/levels_main.html?level=${s.currentLevel}&sub=${s.currentSubLevel || 0}`)}
                          target="_blank"
                          rel="noreferrer"
                          className="bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-mono text-[9px] font-bold px-2 py-0.5 rounded cursor-pointer transition-all active:scale-95 inline-flex items-center gap-1"
                          title="Open in-browser interactive generator for this specific level"
                        >
                          🌐 Interactive
                        </a>
                      </div>
                    )
                  }
                ];
                return (
                  <Table key={activeClass.id} data={classStudents} columns={studentColumns} loading={studentsLoading} hideControls />
                );
              })()}
              <div className="mt-4 flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <span>{totalStudents === 0 ? '0 records' : 'Showing ' + ((page - 1) * ROSTER_PAGE_SIZE + 1).toLocaleString() + '–' + Math.min(page * ROSTER_PAGE_SIZE, totalStudents).toLocaleString() + ' of ' + totalStudents.toLocaleString()}</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setPage(value => Math.max(1, value - 1))} disabled={page <= 1 || studentsLoading} className="px-3 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-40">Previous</button>
                  <span>Page {page} of {Math.max(1, Math.ceil(totalStudents / ROSTER_PAGE_SIZE))}</span>
                  <button type="button" onClick={() => setPage(value => Math.min(Math.max(1, Math.ceil(totalStudents / ROSTER_PAGE_SIZE)), value + 1))} disabled={studentsLoading || page >= Math.max(1, Math.ceil(totalStudents / ROSTER_PAGE_SIZE))} className="px-3 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-40">Next</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : studentsError ? (
        <EmptyStateCard
          illustration={<School className="h-6 w-6" />}
          title="Unable to load classroom roster"
          description={studentsError}
          actions={[{ label: 'Retry', onClick: refreshStudents, variant: 'secondary' }]}
        />
      ) : (
        <EmptyStateCard
          illustration={<School className="h-6 w-6" />}
          title={debouncedSearch ? 'No students match your search' : 'No students in this classroom'}
          description={debouncedSearch
            ? 'Try another name or student ID, or clear the search to see the classroom roster.'
            : 'This classroom does not have any registered students yet. Choose another assigned classroom to continue.'}
          actions={debouncedSearch
            ? [{ label: 'Clear search', onClick: () => { setSearchQuery(''); setDebouncedSearch(''); setPage(1); }, variant: 'secondary' }]
            : []}
        />
      ))}
      </>
      )}
      <SkillGraphPanel open={showSkillGraph} onClose={() => setShowSkillGraph(false)} />
    </div>
  );
};