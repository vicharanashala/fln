// ==========================================
// 4. TEACHER DASHBOARD
// ==========================================
//this directory has been splitted from frontend/src/components/RoleDashboards.tsx for easy deployment
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiFetch, withBase } from '../../services/apiClient';
import { User, Student, School, DashboardProps } from '../../types';
import { DiagnosticWorkflow } from '../DiagnosticWorkflow';
import { BaselineUpload } from '../BaselineUpload';
import { SkillGraphPanel } from '../SkillGraphPanel';
import { LEVEL_SKILL_MAP } from '../../data/skillProgressionMap';
import { Table, Column } from '../Table';
import { LevelBadge } from '../RoleDashboards';

import { ClassSummaryBar } from './ClassSummaryBar';
import { useRosterFilters, savedRosterAppliesToSchool } from '../../hooks/useRosterFilters';
import { DashboardSkeleton } from '../ui/DashboardSkeleton';
import { RosterSkeleton } from '../ui/RosterSkeleton';
import { EmptyStateCard } from '../ui/EmptyStateCard';
import { UsersRound } from 'lucide-react';
import { exportMatchingStudentsCsv } from '../../utils/rosterExport';

const ROSTER_PAGE_SIZE = 200;

export function shouldShowTeacherWelcome(state: {
  studentsLoading: boolean;
  summaryLoaded: boolean;
  summaryError: string;
  studentsError: string;
  debouncedSearch: string;
  totalRosterStudents: number;
}): boolean {
  return !state.studentsLoading
    && state.summaryLoaded
    && !state.summaryError
    && !state.studentsError
    && !state.debouncedSearch
    && Number(state.totalRosterStudents || 0) === 0;
}

export function resolveRosterEmptyTitle(params: {
  studentsError: string;
  debouncedSearch: string;
}): string {
  if (params.studentsError) return 'Unable to load student roster';
  return params.debouncedSearch ? 'No students match your search' : 'No students in this classroom';
}


interface TeacherDashboardProps extends DashboardProps {
  // Issue #294: the welcome panel's Register/CSV-Upload actions live on the
  // Students section (a sibling panel, not part of this dashboard) — this
  // lets the welcome panel switch the app's active panel without
  // TeacherDashboard needing to own that navigation state itself.
  onNavigate?: (panel: string) => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ user, token, onNavigate }) => {
  const [students, setStudents] = useState<Student[]>([]);
  // Distinct from students.length === 0 (issue #294, same pattern as #292's
  // studentsLoading) — without it the welcome panel would flash on screen
  // for every teacher for a moment before their real roster loads in.
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [hasLoadedRoster, setHasLoadedRoster] = useState(false);
  const [studentsError, setStudentsError] = useState('');
  const [totalStudents, setTotalStudents] = useState(0);
  const [allStudentTotal, setAllStudentTotal] = useState(0);
  const [rosterSummary, setRosterSummary] = useState<{ totals: { students: number }; byClass: Record<string, { students: number; assessed: number; onTrack: number; regressed: number }>; topStudents: Student[] }>({ totals: { students: 0 }, byClass: {}, topStudents: [] });
  const [summaryLoaded, setSummaryLoaded] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [exportingRoster, setExportingRoster] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportAbortRef = useRef<AbortController | null>(null);
  const [page, setPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [classCounts, setClassCounts] = useState<Record<string, number>>({});
  // null = "All Students" tab; otherwise the exact classGroup string
  // ("Class 1", "Class 2", etc.). Derived from the actual student roster
  // rather than the ClassGroup table so a missing classGroup record never
  // hides a child from view.
  const [activeClassFilter, setActiveClassFilter] = useState<string | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [diagnosticStudent, setDiagnosticStudent] = useState<Student | null>(null);
  const [baselineStudent, setBaselineStudent] = useState<Student | null>(null);
  const [showSkillGraph, setShowSkillGraph] = useState(false);
  const { filters, setFilter, resetFilters } = useRosterFilters(user.id, user.role);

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

  const fetchTeacherData = () => setRefreshVersion(value => value + 1);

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
    exportAbortRef.current?.abort();
    return () => {
      exportAbortRef.current?.abort();
    };
  }, [token, searchQuery, debouncedSearch, activeClassFilter, refreshVersion]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setSummaryError('');
    const headers = { Authorization: 'Bearer ' + token };
    Promise.all([
      apiFetch('/api/students/summary', { headers, signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error('Unable to load roster summary');
        return response.json();
      }),
      apiFetch('/api/schools', { headers, signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error('Unable to load school');
        return response.json();
      }),
    ]).then(([summary, schoolData]) => {
      if (cancelled) return;
      const byClass = summary?.byClass && typeof summary.byClass === 'object' ? summary.byClass : {};
      setRosterSummary({ totals: summary?.totals || { students: 0 }, byClass, topStudents: Array.isArray(summary?.topStudents) ? summary.topStudents : [] });
      setSummaryLoaded(true);
      setClassCounts(Object.fromEntries(Object.entries(byClass).map(([name, row]: [string, any]) => [name, Number(row?.students || 0)])));
      const allCount = Number(summary?.totals?.students || 0);
      setAllStudentTotal(allCount);
      const savedGroup = filters.classGroup;
      if (savedRosterAppliesToSchool(filters, user.schoolId ?? null) && savedGroup && Number(byClass[savedGroup]?.students || 0) > 0) {
        setActiveClassFilter(prev => {
          if (prev !== savedGroup) setPage(1);
          return savedGroup;
        });
      } else {
        setActiveClassFilter(prev => {
          if (prev !== null) setPage(1);
          return null;
        });
      }
      if (Array.isArray(schoolData) && schoolData.length > 0) setSchool(schoolData[0]);
    }).catch(err => {
      if (cancelled || err?.name === 'AbortError') return;
      console.error(err);
      setSummaryError(err?.message || 'Unable to load roster summary');
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [token, filters, user.schoolId, refreshVersion]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setStudentsLoading(true);
    setStudentsError('');
    const params = new URLSearchParams({
      limit: String(ROSTER_PAGE_SIZE),
      offset: String((page - 1) * ROSTER_PAGE_SIZE),
      sort: 'latest',
    });
    if (activeClassFilter) params.set('classGroup', activeClassFilter);
    if (debouncedSearch) params.set('q', debouncedSearch);
    apiFetch('/api/students?' + params.toString(), {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    }).then(async response => {
        if (!response.ok) throw new Error('Unable to load student roster');
        const data = await response.json();
        if (cancelled) return;
        if (!Array.isArray(data)) throw new Error('Unexpected student list response');
        setStudents(data as Student[]);
        const count = Number(response.headers.get('X-Total-Count') || data.length);
        setTotalStudents(Number.isFinite(count) ? count : data.length);
        setHasLoadedRoster(true);
      }).catch(err => {
        if (cancelled || err?.name === 'AbortError') return;
        console.error(err);
        setStudents([]);
        setTotalStudents(0);
        setStudentsError(err?.message || 'Unable to load student roster');
        setHasLoadedRoster(true);
      }).finally(() => {
        if (!cancelled) setStudentsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [token, page, activeClassFilter, debouncedSearch, refreshVersion]);

  // Class tabs and their record counts come from indexed server-side summaries,
  // not whichever page of the roster happens to be visible.
  const distinctClasses = useMemo(() =>
    Object.entries(classCounts).sort(([a], [b]) => a.localeCompare(b)),
  [classCounts]);
  if (diagnosticStudent) {
    return (
      <DiagnosticWorkflow
        student={diagnosticStudent}
        token={token}
        onComplete={() => {
          setDiagnosticStudent(null);
          fetchTeacherData();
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
        onPlaced={() => fetchTeacherData()}
        onBack={() => setBaselineStudent(null)}
      />
    );
  }

  if (!hasLoadedRoster && studentsLoading) {
    return (
      <div className="space-y-6" id="teacher-dashboard">
        <DashboardSkeleton metricCount={3} />
        <RosterSkeleton columns={5} />
      </div>
    );
  }

  // Issue #294: CSV template matching the exact column schema
  // `POST /api/students/bulk-import` expects (see createStudentFromData in
  // backend/src/routes/students.ts) — required fields first (name,
  // classGroup, section, aadharNumber), then the optional fields the same
  // endpoint accepts. Generated client-side rather than a static file in
  // frontend/public/ so it can never silently drift from the real schema.
  const downloadCsvTemplate = () => {
    const headers = ['name', 'classGroup', 'section', 'aadharNumber', 'dob', 'gender', 'guardianName', 'guardianRelation', 'guardianContact', 'address'];
    const exampleRow = ['Aarav Sharma', 'Class 2', 'A', '123456789012', '2018-06-15', 'Male', 'Rakesh Sharma', 'Father', '9876543210', 'Village Road, Near School'];
    const csvContent = [headers.join(','), exampleRow.map(v => `"${v.replace(/"/g, '""')}"`).join(',')].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'fln_student_upload_template.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Export the complete server-side result, not the 200-row page held by the table.
  // Keep the request filters identical to the visible dashboard search/class tab.
  const handleExportRosterCsv = async () => {
    if (exportingRoster || totalStudents === 0 || searchQuery.trim() !== debouncedSearch) return;
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportingRoster(true);
    setExportError('');
    try {
      await exportMatchingStudentsCsv({
        token,
        q: debouncedSearch || undefined,
        classGroup: activeClassFilter || undefined,
        sort: 'latest',
        signal: controller.signal,
      });
    } catch (error: any) {
      if (error?.name === 'AbortError' || controller.signal.aborted) return;
      setExportError(error?.message || 'Unable to export the complete student roster.');
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
        setExportingRoster(false);
      }
    }
  };

  // Issue #294: a brand-new teacher with zero students previously landed on
  // a fully-populated dashboard layout (with honest zeros, at least — see
  // #292 for the fake-data version of this problem) and no guidance on
  // what to do next. Show a welcome state instead until they register or
  // import their first student.
  if (shouldShowTeacherWelcome({
    studentsLoading,
    summaryLoaded,
    summaryError,
    studentsError,
    debouncedSearch,
    totalRosterStudents: rosterSummary.totals.students,
  })) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-6" id="teacher-dashboard-welcome">
        <div>
          <h1 className="text-2xl font-display font-semibold text-zinc-900 dark:text-white">Welcome, {user.name}!</h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-2">
            You don't have any students registered yet. Get started by adding your first student below.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
          <button
            onClick={() => onNavigate?.('student_list')}
            className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-zinc-200 font-semibold text-sm px-5 py-4 rounded-xl transition-colors cursor-pointer text-center"
          >
            Register New Student
          </button>
          <button
            onClick={() => onNavigate?.('student_list')}
            className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 font-semibold text-sm px-5 py-4 rounded-xl transition-colors cursor-pointer text-center"
          >
            Smart CSV Upload
          </button>
        </div>
        <button
          onClick={downloadCsvTemplate}
          className="text-xs font-mono text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
        >
          ⬇ Download CSV template
        </button>
      </div>
    );
  }

  // Filter students under selected active class tab (null = "All Students")
  const classStudents = students;

  return (
    <div className="space-y-6" id="teacher-dashboard">
      {levelPdfLoading && (
        <div className="bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 p-4 rounded-xl text-xs font-mono animate-pulse flex items-center gap-2">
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
          <p className="text-zinc-550 dark:text-zinc-400 text-sm mt-0.5 font-medium">Teacher: {user.name} · School: {school ? school.name : (user.schoolId ?? 'Loading…')}</p>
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



      {/* Issue #172: real "how is my class doing today?" summary + #167's
          Top Performing Students, now that the standalone Performance page
          is gone. */}
      <ClassSummaryBar token={token} teacherId={user.id} rosterSummary={rosterSummary} />

      {/* Pedagogical & Process Feedback Tickets moved to the LHS sidebar
          (Layout.tsx → 'Pedagogical & Process Feedback' → activePanel ===
          'tickets'). It used to render here, which crowded the dashboard
          and forced teachers to leave the roster to file a ticket. */}

      {/* Class picker tabs — derived from the actual students in `students`,
       so a missing ClassGroup record can't hide a child from view. Counts
       in each tab make it obvious when a class is unexpectedly empty. */}
      <div className="flex gap-2 border-b border-zinc-200 dark:border-zinc-700 pb-px overflow-x-auto">
        <button
          onClick={() => { setActiveClassFilter(null); setPage(1); setFilter({ schoolId: null, classId: null, classGroup: null, section: null }); }}
          className={`px-4 py-2 text-sm font-display font-medium border-b-2 transition-all whitespace-nowrap ${
            activeClassFilter === null ? 'border-zinc-900 dark:border-white text-zinc-900 dark:text-white font-semibold' : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
          }`}
        >
          All Students ({allStudentTotal})
        </button>
        {distinctClasses.map(([classGroup, count]) => (
          <button
            key={classGroup}
            onClick={() => { setActiveClassFilter(classGroup); setPage(1); setFilter({ schoolId: user.schoolId ?? null, classId: null, classGroup, section: null }); }}
            className={`px-4 py-2 text-sm font-display font-medium border-b-2 transition-all whitespace-nowrap ${
              activeClassFilter === classGroup ? 'border-zinc-900 dark:border-white text-zinc-900 dark:text-white font-semibold' : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
            }`}
          >
            {classGroup} ({count})
          </button>
        ))}
        {activeClassFilter !== null && (
          <button
            onClick={() => { resetFilters(); setActiveClassFilter(null); setPage(1); }}
            className="ml-auto px-3 py-1.5 text-xs font-mono font-semibold text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        )}
      </div>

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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={searchQuery}
          onChange={event => setSearchQuery(event.target.value)}
          placeholder="Search by student name, ID, school, class or section"
          aria-label="Search students"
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
      {(exportError || studentsError || summaryError) && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {exportError || studentsError || summaryError}
        </p>
      )}
      {classStudents.length > 0 || studentsLoading ? (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-zinc-150 dark:border-zinc-800 flex justify-between items-center bg-zinc-50/50 dark:bg-zinc-800/50">
              <h3 className="font-display font-medium text-zinc-900 dark:text-white text-sm">
                {activeClassFilter === null
                  ? `All Students — School Roster (${totalStudents})`
                  : `${activeClassFilter} — Student Roster (${totalStudents})`}
              </h3>
              {classStudents.some(s => s.levelHistory.length === 0) && (
                <button
                  onClick={() => onNavigate?.('diagnostic_test')}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-mono text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  title="Generate diagnostic papers for a whole class at once, instead of one student at a time"
                >
                  📋 Run Diagnostic in Bulk
                </button>
              )}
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
                  <Table key={activeClassFilter ?? 'all'} data={classStudents} columns={studentColumns} hideControls loading={studentsLoading} />
                );
              })()}
              <div className="mt-4 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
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
          illustration={<UsersRound className="h-6 w-6" />}
          title="Unable to load student roster"
          description={studentsError}
          actions={[{ label: 'Retry', onClick: fetchTeacherData, variant: 'secondary' }]}
        />
      ) : (
        <EmptyStateCard
          illustration={<UsersRound className="h-6 w-6" />}
          title={resolveRosterEmptyTitle({ studentsError, debouncedSearch })}
          description={debouncedSearch
            ? 'Try another name or student ID, or clear the search to see the roster.'
            : 'This class does not have any registered students yet. Choose another class or return to the full school roster.'}
          actions={debouncedSearch
            ? [{ label: 'Clear search', onClick: () => { setSearchQuery(''); setDebouncedSearch(''); setPage(1); }, variant: 'secondary' }]
            : activeClassFilter === null ? [] : [{
                label: 'View all students',
                onClick: () => { setActiveClassFilter(null); setPage(1); },
                variant: 'secondary',
              }]}
        />
      )}
      <SkillGraphPanel open={showSkillGraph} onClose={() => setShowSkillGraph(false)} />
    </div>
  );
};
