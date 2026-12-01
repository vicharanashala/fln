// Issue #754: attendance-style exam history is a browse-only roster view.
// Load only the visible page; the summary endpoint supplies system-wide cards.
import React, { useEffect, useState } from 'react';
import { Student, EvaluationReport } from '../../types';
import { PageHeader } from './PanelShared';
import { MetricCard } from '../Card';
import { Users, FileText, BarChart3, Award, Calendar, CheckCircle2, XCircle, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';

const PAGE_SIZE = 200;

export const AttendancePanel: React.FC<{ token: string; reportsList: EvaluationReport[] }> = ({ token, reportsList }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [totalStudents, setTotalStudents] = useState(0);
  const [totalMatching, setTotalMatching] = useState(0);
  const [pendingDiagnostic, setPendingDiagnostic] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => { setPage(1); }, [debouncedQuery]);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/students/summary', { headers: { Authorization: 'Bearer ' + token } })
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load student summary');
        return response.json();
      })
      .then(data => {
        if (cancelled || !data?.totals) return;
        setTotalStudents(Number(data.totals.students || 0));
        setTotalMatching(Number(data.totals.students || 0));
        setPendingDiagnostic(Number(data.totals.pendingDiagnostic || 0));
      })
      .catch(() => {
        if (!cancelled) {
          setTotalStudents(0);
          setPendingDiagnostic(0);
        }
      });
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String((page - 1) * PAGE_SIZE),
      sort: 'latest',
    });
    if (debouncedQuery) params.set('q', debouncedQuery);

    apiFetch('/api/students?' + params.toString(), { headers: { Authorization: 'Bearer ' + token } })
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load exam attendance roster');
        const data = await response.json();
        if (cancelled) return;
        if (!Array.isArray(data)) throw new Error('Unexpected student list response');
        setStudents(data as Student[]);
        const count = Number(response.headers.get('X-Total-Count') || data.length);
        setTotalMatching(Number.isFinite(count) ? count : data.length);
      })
      .catch(err => {
        if (cancelled) return;
        setStudents([]);
        setTotalMatching(0);
        setError(err?.message || 'Unable to load students');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, page, debouncedQuery]);

  const examAttendance = students.map(student => {
    const reports = reportsList.filter(report => report.studentId === student.id);
    const examsGiven = reports.length;
    const lastExam = examsGiven > 0
      ? new Date(Math.max(...reports.map(report => new Date(report.timestamp).getTime()))).toLocaleDateString()
      : 'N/A';
    const avgScore = examsGiven > 0
      ? Math.round(reports.reduce((sum, report) => sum + (report.score / report.totalQuestions) * 100, 0) / examsGiven)
      : 0;
    return {
      id: student.id,
      student: student.name,
      class: student.classGroup + ' - ' + student.section,
      examsGiven,
      lastExam,
      avgScore,
      placed: student.levelHistory.length > 0,
    };
  });

  const totalExams = reportsList.length;
  const placedStudents = Math.max(0, totalStudents - pendingDiagnostic);
  const totalPages = Math.max(1, Math.ceil(totalMatching / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <MetricCard title="Total Students" value={totalStudents} subtext="Assigned roster" icon={Users} />
        <MetricCard title="Exams Conducted" value={totalExams} subtext="Across all students" icon={FileText} />
        <MetricCard title="Avg Exams/Student" value={totalStudents ? (totalExams / totalStudents).toFixed(1) : '0.0'} subtext="Participation rate" icon={BarChart3} />
        <MetricCard title="Placed Students" value={placedStudents} subtext="Have level history" icon={Award} />
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm">
        <PageHeader title="Exam Attendance Records" desc="Track which students have appeared for assessments and their performance" icon={<Calendar className="h-5 w-5" />} />
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)}
              placeholder="Search students by name, ID, school or class" aria-label="Search attendance students"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800" />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">{loading ? 'Loading…' : totalStudents.toLocaleString() + ' students'}</span>
        </div>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mt-3">{error}</p>}
        <div className="space-y-2 mt-4">
          {loading && students.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading attendance records…</p>
          ) : examAttendance.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{debouncedQuery ? 'No students match this search.' : 'No students found.'}</p>
          ) : examAttendance.map(record => (
            <div key={record.id} className="flex items-center gap-4 p-3 border border-slate-100 dark:border-slate-700 rounded-lg">
              <div className="flex items-center gap-3 w-8">{record.examsGiven > 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <XCircle className="w-4 h-4 text-slate-300 dark:text-slate-600" />}</div>
              <div className="flex-1 min-w-0"><span className="text-sm font-medium">{record.student}</span><span className="text-xs text-slate-400 dark:text-slate-500 ml-2">{record.class}</span></div>
              <div className="flex items-center gap-6 text-sm shrink-0">
                <div className="text-center"><div className="font-bold text-slate-900 dark:text-white">{record.examsGiven}</div><div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono uppercase">Exams</div></div>
                <div className="text-center"><div className={'font-bold ' + (record.avgScore >= 70 ? 'text-emerald-600' : record.avgScore >= 50 ? 'text-amber-600' : 'text-red-600')}>{record.examsGiven > 0 ? record.avgScore + '%' : '—'}</div><div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono uppercase">Avg Score</div></div>
                <div className="text-center"><div className="text-xs text-slate-500 dark:text-slate-400 font-mono">{record.lastExam}</div><div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono uppercase">Last Exam</div></div>
                <span className={'text-[10px] font-mono font-bold px-2 py-0.5 rounded ' + (record.placed ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800' : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800')}>{record.placed ? 'Placed' : 'Pending'}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 mt-4">
          <span>{totalMatching === 0 ? '0 records' : 'Showing ' + ((page - 1) * PAGE_SIZE + 1).toLocaleString() + '–' + Math.min(page * PAGE_SIZE, totalMatching).toLocaleString() + ' of ' + totalMatching.toLocaleString()}</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPage(value => Math.max(1, value - 1))} disabled={page <= 1 || loading} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" /> Previous</button>
            <span>Page {page} of {totalPages}</span>
            <button type="button" onClick={() => setPage(value => Math.min(totalPages, value + 1))} disabled={page >= totalPages || loading} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">Next <ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>
    </div>
  );
};
