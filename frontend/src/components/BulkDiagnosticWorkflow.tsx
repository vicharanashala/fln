import { apiFetch, withBase } from '../services/apiClient';
import React, { useState, useEffect } from 'react';
import { UserRole } from '../types';
import { FileText, Download, Clock, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { IcrScanner } from './IcrScanner';

interface BulkDiagnosticWorkflowProps {
  user: any;
  token: string;
  userRole: UserRole;
  // Optional so this can be embedded inline (e.g. issue #175's Diagnostic
  // Test panel) without the standalone "Back to Dashboard" header — pass it
  // only when this is used as its own full-screen step.
  onBack?: () => void;
}

interface JobStatus {
  jobId: string;
  classNumber: number;
  totalStudents: number;
  completed: number;
  status: 'running' | 'completed' | 'failed';
  pdfUrl: string;
  error: string;
  downloadUrl: string | null;
}

export const BulkDiagnosticWorkflow: React.FC<BulkDiagnosticWorkflowProps> = ({ user, token, userRole, onBack }) => {
  // 1-4 are Class 1-4; 0 is Balvatika, which has its own paper (built from the approved Template Builder templates).
  const [classLevel, setClassLevel] = useState<number>(2); // Default to Class 2
  const className = classLevel === 0 ? 'Balvatika' : `Class ${classLevel}`;
  const [classPaperDone, setClassPaperDone] = useState<string>('');
  const [totalStudents, setTotalStudents] = useState<number | ''>(30); // Default to 30 students
  const [enrolledStudents, setEnrolledStudents] = useState<Array<{ name: string; studentId: string }>>([]);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Scan & Upload is independent of `job` on purpose — in a pilot, an
  // answer sheet can come back hours or a day after the paper was printed,
  // long after `job` (in-memory, reset on refresh) is gone. Keep this
  // reachable regardless of any current generation job's state.
  const [showIcrScanner, setShowIcrScanner] = useState(false);

  // Fetch enrolled students when classLevel changes
  useEffect(() => {
    const fetchStudentsForClass = async () => {
      try {
        // all=1: the default page is the 10 most recent children, which left out most of a class.
        const res = await apiFetch('/api/students?all=1', { headers: { 'Authorization': `Bearer ${token}` } });
        if (res.ok) {
          const stdData = await res.json();
          if (Array.isArray(stdData)) {
                      const targetClassName = className;
                      const filtered = stdData.filter(s => {
                        const cg = (s.classGroup || '').toLowerCase().trim();
                        if (classLevel === 0) return cg === 'balvatika';
                        const cn = String(s.classNum ?? '').trim();
                        // Match by classGroup ("Class 2") OR by classNum (2) — seed data in
                        // constants.ts uses classNum while most consumers expect classGroup.
                        return cg === targetClassName.toLowerCase() ||
                               cg === String(classLevel) ||
                               cg.includes(`class ${classLevel}`) ||
                               cg.includes(`class_${classLevel}`) ||
                               cn === String(classLevel);
                      });
            const mapped = filtered.map(s => ({ name: s.name, studentId: s.id }));
            setEnrolledStudents(mapped);
            if (mapped.length > 0) {
              setTotalStudents(mapped.length);
            } else {
              setTotalStudents('');
            }
          }
        }
      } catch (err) {
        console.error('Failed to load enrolled students for class:', err);
      }
    };
    fetchStudentsForClass();
  }, [token, classLevel]);

  // Polling bulk job progress
  useEffect(() => {
    if (!job || job.status !== 'running') return;
    const interval = setInterval(async () => {
      try {
        const res = await apiFetch(`/api/diagnostic/bulk/${job.jobId}/progress`);
        if (res.ok) {
          const data = await res.json();
          setJob(data);
          if (data.status !== 'running') {
            clearInterval(interval);
          }
        } else {
          clearInterval(interval);
        }
      } catch {
        clearInterval(interval);
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [job?.jobId, job?.status]);

  /** Balvatika: one 5-question paper for the whole class, each child's name on their copy, and an answer key. */
  const handleGenerateBalvatika = async () => {
    setLoading(true);
    setError('');
    setJob(null);
    setClassPaperDone('');
    try {
      if (enrolledStudents.length === 0) {
        setError('No enrolled students found for Balvatika. Please add students to Balvatika first.');
        return;
      }
      const res = await apiFetch('/api/diagnostic/class-paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ classGroup: 'Balvatika', studentIds: enrolledStudents.map(s => s.studentId) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not build the Balvatika papers.');
        return;
      }
      const save = (base64: string, fileName: string) => {
        const url = window.URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(url), 30000);
      };
      save(data.paperPdfBase64, 'Balvatika_diagnostic_papers.pdf');
      save(data.keyPdfBase64, 'Balvatika_diagnostic_answer_key.pdf');
      setClassPaperDone(`${data.childCount} papers and the answer key downloaded. Questions from: ${data.levels.map((l: { levelNumber: number }) => `L${l.levelNumber}`).join(', ')}.`
        + (data.shortfalls.length > 0 ? ` No approved questions yet for ${data.shortfalls.map((x: { levelNumber: number }) => `L${x.levelNumber}`).join(', ')}.` : ''));
    } catch {
      setError('Network error building the Balvatika papers.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (classLevel !== 0 && !classLevel) { // 0 is Balvatika
      setError('Please select a class level.');
      return;
    }
    if (classLevel === 0) {
      await handleGenerateBalvatika();
      return;
    }
    const count = Number(totalStudents);
    if (!count || count <= 0) {
      setError('Please specify a valid positive number of students.');
      return;
    }

    setLoading(true);
    setError('');
    setJob(null);

    try {
      if (enrolledStudents.length === 0) {
        setError(`No enrolled students found in MongoDB for Class ${classLevel}. Please enroll students in Class ${classLevel} first.`);
        setLoading(false);
        return;
      }

      const payload: any = {
        classNumber: classLevel,
        count: enrolledStudents.length,
        students: enrolledStudents
      };

      const res = await apiFetch('/api/diagnostic/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        setJob(data);
      } else {
        setError(data.error || 'Failed to start bulk generation job.');
      }
    } catch {
      setError('Network error starting bulk diagnostic generation.');
    } finally {
      setLoading(false);
    }
  };

  const progressPercent = job ? Math.round((job.completed / job.totalStudents) * 100) : 0;

  // Sub-view: ICR Scanner — full-screen, with a Back to Bulk Generator button.
  if (showIcrScanner) {
    return (
      <IcrScanner
        token={token}
        user={user}
        onBack={() => setShowIcrScanner(false)}
      />
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in" id="bulk-diagnostic-workflow">
      <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-700 pb-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-zinc-900 dark:text-white tracking-tight">
            Bulk Diagnostic Generator
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Specify the class level and the number of students to generate and print baseline diagnostic papers
          </p>
        </div>
        {onBack && (
          <button
            onClick={onBack}
            className="text-zinc-400 dark:text-zinc-500 hover:text-zinc-600 dark:hover:text-zinc-300 font-medium text-sm border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            Back to Dashboard
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-xl flex items-center gap-3 text-sm text-red-700 dark:text-red-300">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Batch Control Form */}
      <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-6 shadow-sm">
        <form onSubmit={handleGenerateBulk} className="space-y-6">
          <div>
            <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 block mb-2">
              Baseline Class Level
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[0, 1, 2, 3, 4].map(lvl => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => { setClassLevel(lvl); setClassPaperDone(''); setError(''); }}
                  className={`py-3 text-center border font-display font-bold text-sm rounded-xl transition-all cursor-pointer ${
                    classLevel === lvl
                      ? 'bg-zinc-950 text-white border-zinc-950 shadow-sm'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  {lvl === 0 ? 'Balvatika' : `Class ${lvl}`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 block mb-2" htmlFor="total-students">
              Number of Students
            </label>
            <input
              id="total-students"
              type="number"
              min={1}
              max={1000}
              value={totalStudents}
              onChange={(e) => setTotalStudents(e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value) || 1))}
              placeholder="e.g. 30"
              className="w-full text-base rounded-xl border-zinc-300 dark:border-zinc-600 focus:ring-zinc-950 focus:border-zinc-950 text-zinc-905 px-4 py-3 bg-zinc-50 dark:bg-zinc-800 border font-mono"
            />
            {enrolledStudents.length > 0 ? (
              <p className="text-xs text-green-700 dark:text-green-400 mt-1.5 font-medium flex items-center gap-1.5">
                <span>👥 Enrolled Students in {className}:</span>
                <span className="font-bold">{enrolledStudents.map(s => s.name).join(', ')} ({enrolledStudents.length} Real Students)</span>
              </p>
            ) : (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5 font-medium flex items-center gap-1.5">
                <span>⚠️ No enrolled students found in MongoDB for {className}. Please add students to {className} first.</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || totalStudents === '' || totalStudents <= 0 || job?.status === 'running'}
            className="w-full bg-zinc-950 hover:bg-zinc-850 text-white font-semibold py-3 px-4 rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Initializing batch...
              </>
            ) : (
              <>
                <Download className="w-5 h-5" />
                Generate & Print {className} Papers ({totalStudents || 0} Sets)
              </>
            )}
          </button>
        </form>
      </div>

      {classPaperDone && (
        <div className="p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-xl text-sm text-green-800 dark:text-green-200">
          {classPaperDone}
        </div>
      )}

      {/* Bulk Job Progress / Output Status */}
      {job && (
        <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-display font-medium text-zinc-900 dark:text-white">
              Diagnostic Paper Batch Progress (Class {job.classNumber})
            </h3>
            <span className="text-xs font-mono text-zinc-400 dark:text-zinc-500">Job ID: {job.jobId}</span>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs font-mono text-zinc-500 dark:text-zinc-400">
              <span>Progress: {job.completed} / {job.totalStudents} sheets rendered</span>
              <span
                className={`font-semibold ${
                  job.status === 'running' ? 'text-blue-600' : job.status === 'completed' ? 'text-green-600' : 'text-red-600'
                }`}
              >
                {job.status === 'running' ? 'Generating...' : job.status === 'completed' ? 'Ready to Print' : 'Failed'}
              </span>
            </div>
            <div className="w-full bg-zinc-100 dark:bg-zinc-700 rounded-full h-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  job.status === 'completed' ? 'bg-green-500' : job.status === 'failed' ? 'bg-red-500' : 'bg-blue-500'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="text-center text-xs font-mono text-zinc-400 dark:text-zinc-500">{progressPercent}% completed</div>
          </div>

          {job.status === 'running' && (
            <div className="flex items-center gap-2 text-xs text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950 border border-blue-100 dark:border-blue-800 rounded-lg p-3">
              <Clock className="w-4 h-4 animate-spin text-blue-500" />
              <span>Generating and compiling baseline mathematics papers. Please keep this browser window open...</span>
            </div>
          )}

          {job.status === 'completed' && (
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={job.pdfUrl ? withBase(job.pdfUrl) : job.downloadUrl ? withBase(job.downloadUrl) : '#'}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white font-semibold text-sm py-3 px-6 rounded-xl transition-all shadow-sm cursor-pointer"
              >
                <FileText className="w-5 h-5" />
                🖨️ Print / Open PDF ({job.totalStudents} papers)
              </a>
            </div>
          )}

          {job.status === 'failed' && (
            <div className="p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
              <XCircle className="w-4 h-4 text-red-600" />
              <span>{job.error || 'Generation failed. Please try again.'}</span>
            </div>
          )}
        </div>
      )}

      {/*
        Scan & Upload — deliberately NOT gated on `job` or its status.
        In pilot testing an answer sheet can come back hours or a full day
        after the paper was generated, well after this component's local
        `job` state (or the whole browser session) is gone. This has to
        stay reachable on its own, every time this panel is open.
      */}
      <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-6 shadow-sm">
        <h3 className="font-display font-medium text-zinc-900 dark:text-white mb-1">
          Upload Scanned Sheet
        </h3>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
          Once a student's answer sheet is filled in — whether that's today or a few days from now — upload it here to evaluate it.
        </p>
        <button
          onClick={() => setShowIcrScanner(true)}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-semibold text-xs py-4 rounded-xl transition-colors shadow cursor-pointer"
        >
          📤 Upload Scanned Sheet
        </button>
      </div>
    </div>
  );
};
