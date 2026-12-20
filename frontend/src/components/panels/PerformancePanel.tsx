// Extracted from frontend/src/components/PanelViews.tsx (issue #144, PR 3).
import React from 'react';
import { Student, User, UserRole } from '../../types';
import { PageHeader } from './PanelShared';
import { MetricCard } from '../Card';
import { Users, BarChart3, Award, ShieldAlert } from 'lucide-react';
import { MAX_FLN_LEVEL } from '../../data/skillProgressionMap';

export const PerformancePanel: React.FC<{ studentStatsBySchool: Record<string, { students: number; certified: number; pendingDiagnostic: number; totalLevel: number }>; topStudents: Student[]; currentUser: User }> = ({ studentStatsBySchool, topStudents, currentUser }) => {
    const isTeacher = currentUser.role === UserRole.TEACHER || currentUser.role === UserRole.VOLUNTEER;
    const summary = Object.values(studentStatsBySchool).reduce((total, stats) => ({
      students: total.students + stats.students,
      certified: total.certified + stats.certified,
      pendingDiagnostic: total.pendingDiagnostic + stats.pendingDiagnostic,
      totalLevel: total.totalLevel + stats.totalLevel,
    }), { students: 0, certified: 0, pendingDiagnostic: 0, totalLevel: 0 });
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <MetricCard title="Total Students" value={summary.students} subtext="Active roster" icon={Users} />
          <MetricCard title="Avg Level" value={`L${summary.students ? Math.round(summary.totalLevel / summary.students) : 0}`} subtext="Class average" icon={BarChart3} />
          <MetricCard title="Certified" value={`${summary.certified}`} subtext="Level 5+ achieved" icon={Award} />
          <MetricCard title="Pending Diagnostic" value={summary.pendingDiagnostic} subtext="Need placement" icon={ShieldAlert} />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm">
          <PageHeader title={isTeacher ? "Class Performance" : "School Performance"} desc="FLN level distribution and trends" />
          <div className="space-y-3">
            <h4 className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400 uppercase">Top Performing Students</h4>
            <div className="space-y-2">{topStudents.map(s => (
              <div key={s.id} className="flex justify-between items-center p-3 border border-slate-100 dark:border-slate-700 rounded-lg">
                <div className="flex items-center gap-3"><span className="text-sm font-semibold">{s.name}</span><span className="text-xs text-slate-400 dark:text-slate-500">{s.classGroup}</span></div>
                <div className="flex items-center gap-4"><div className="w-32 h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 rounded-full" style={{width: `${Math.min(100,Math.max(0, (s.currentLevel / MAX_FLN_LEVEL) * 100))}%`}} /></div><span className="font-mono font-bold text-sm">L{s.currentLevel}</span></div>
              </div>
            ))}</div>
          </div>
        </div>
      </div>
    );
};
