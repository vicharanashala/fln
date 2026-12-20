// ==========================================
// SHARED PANEL DATA HOOK
// ==========================================
// Extracted from frontend/src/components/PanelViews.tsx (issue #144, PR 1 of
// the panel-split sequence) so every per-panel file can pull the same
// fetched data + aggregation helpers without re-fetching or
// re-declaring them. See the design proposal on #144 for the full usage map
// this hook's return shape is based on.
import { useState, useEffect } from 'react';
import { apiFetch } from '../../services/apiClient';
import { User, UserRole, Student, School, EvaluationReport, Worksheet } from '../../types';
import { DISTRICT_NAMES, BLOCK_NAMES } from '../../constants';

// Panels that do not consume the shared student roster. Browse-only panels
// fetch their own bounded pages; dashboard panels use the compact summary API.
// Skipping the `?all=1` request avoids transferring the national roster to
// screens that need only a page of records or aggregate counts.
const STUDENT_SUMMARY_PANELS = new Set(['assigned_schools', 'districts', 'blocks', 'analytics', 'performance']);

// Only these panels need the complete role-scoped roster:
// student_profile needs the selector and class comparisons; diagnostic_test
// needs pending/completed lists and batch paper selection. Others use pages or summaries.
const FULL_ROSTER_PANELS = new Set(['student_profile', 'diagnostic_test']);

export function usePanelData(token: string, currentUser: User, activePanel: string) {
  const [apiStudents, setApiStudents] = useState<Student[]>([]);
  const [studentStatsBySchool, setStudentStatsBySchool] = useState<Record<string, { students: number; certified: number; pendingDiagnostic: number; averageLevel: number; totalLevel: number }>>({});
  const [topStudents, setTopStudents] = useState<Student[]>([]);
  // Distinct from apiStudents.length === 0 — issue #292: that condition is
  // true both "fetch hasn't resolved yet" and "fetch succeeded, roster is
  // genuinely empty" (a brand-new teacher account), and code that can't
  // tell those apart was previously substituting hardcoded demo students
  // for the second case too. studentsLoading lets consumers show a real
  // empty state instead.
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [apiSchools, setApiSchools] = useState<School[]>([]);
  const [schoolsLoading, setSchoolsLoading] = useState(true);
  const [schoolsError, setSchoolsError] = useState<string | null>(null);
  const [apiUsers, setApiUsers] = useState<any[]>([]);
  const [apiReports, setApiReports] = useState<EvaluationReport[]>([]);
  const [apiWorksheets, setApiWorksheets] = useState<Worksheet[]>([]);
  const [apiTeachers, setApiTeachers] = useState<any[]>([]);

  const fetchSchools = () => {
    setSchoolsLoading(true);
    setSchoolsError(null);
    const headers = { 'Authorization': `Bearer ${token}` };
    apiFetch('/api/schools', { headers })
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        if (Array.isArray(d)) setApiSchools(d);
      })
      .catch(err => {
        setSchoolsError(err?.message || 'Failed to load school data');
      })
      .finally(() => setSchoolsLoading(false));
  };

  useEffect(() => {
    fetchSchools();
    const headers = { 'Authorization': `Bearer ${token}` };
    apiFetch('/api/admin/coordinators', { headers }).then(r => r.json()).then(d => { if (Array.isArray(d)) setApiUsers(d); }).catch(() => { });
    apiFetch('/api/evaluation/reports', { headers }).then(r => r.json()).then(d => { if (Array.isArray(d)) setApiReports(d); }).catch(() => { });
    apiFetch('/api/worksheets', { headers }).then(r => r.json()).then(d => { if (Array.isArray(d)) setApiWorksheets(d); }).catch(() => { });
    if (currentUser.role === UserRole.SCHOOL || currentUser.role === UserRole.BLOCK_ADMIN) {
      apiFetch('/api/teachers', { headers }).then(r => r.json()).then(d => { if (Array.isArray(d)) setApiTeachers(d); }).catch(() => { });
    }
  }, [token, currentUser.role]);

  // This full-roster URL is fetched only for FULL_ROSTER_PANELS below;
  // every other panel uses bounded pages, direct APIs, or summary aggregates.
  const studentsUrl = '/api/students?all=1';

  // Aggregate-only dashboards receive compact per-school metrics. They never
  // download individual student documents just to render counts or averages.
  useEffect(() => {
    if (!STUDENT_SUMMARY_PANELS.has(activePanel)) return;
    const headers = { 'Authorization': 'Bearer ' + token };
    apiFetch('/api/students/summary', { headers })
      .then(async r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const data = await r.json();
        if (data && typeof data.bySchool === 'object' && data.bySchool !== null) {
          setStudentStatsBySchool(data.bySchool);
          setTopStudents(Array.isArray(data.topStudents) ? data.topStudents : []);
        } else {
          setStudentStatsBySchool({});
          setTopStudents([]);
        }
      })
      .catch(() => { setStudentStatsBySchool({}); setTopStudents([]); });
  }, [token, activePanel]);
  useEffect(() => {
    if (!FULL_ROSTER_PANELS.has(activePanel)) { setStudentsLoading(false); return; }
    if (apiStudents.length > 0) { setStudentsLoading(false); return; }
    setStudentsLoading(true);
    const headers = { 'Authorization': `Bearer ${token}` };
    apiFetch(studentsUrl, { headers })
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setApiStudents(d); })
      .catch(() => { })
      .finally(() => setStudentsLoading(false));
  }, [token, activePanel, apiStudents.length, studentsUrl]);

  const students = apiStudents;
  const schools = apiSchools;
  const usersList = apiUsers;
  const reportsList: EvaluationReport[] = apiReports;
  const worksheetsList: Worksheet[] = apiWorksheets;
  const teachersList = apiTeachers;

  // District/block rollups use database aggregates, not a downloaded roster.
  const getDistrictStats = (stateCode: string) => {
    const stateSchools = schools.filter(s => s.stateCode === stateCode);
    const codes: string[] = Array.from(new Set(stateSchools.map(s => s.districtCode)));
    return codes.map(code => {
      const distSchools = stateSchools.filter(s => s.districtCode === code);
      const stats = distSchools.reduce((totals, school) => {
        const value = studentStatsBySchool[school.id];
        if (value) { totals.students += value.students; totals.certified += value.certified; }
        return totals;
      }, { students: 0, certified: 0 });
      return { code, name: DISTRICT_NAMES[code] || code, state: stateCode, schools: distSchools.length,
        students: stats.students,
        certifiedRate: stats.students > 0 ? Math.round((stats.certified / stats.students) * 100) : 0 };
    });
  };

  const getBlockStats = (districtCode: string) => {
    const distSchools = schools.filter(s => s.districtCode === districtCode);
    const codes: string[] = Array.from(new Set(distSchools.map(s => s.blockCode)));
    return codes.map(code => {
      const blockSchools = distSchools.filter(s => s.blockCode === code);
      const stats = blockSchools.reduce((totals, school) => {
        const value = studentStatsBySchool[school.id];
        if (value) { totals.students += value.students; totals.certified += value.certified; }
        return totals;
      }, { students: 0, certified: 0 });
      return { code, name: BLOCK_NAMES[code] || code, district: districtCode, schools: blockSchools.length,
        students: stats.students,
        certifiedRate: stats.students > 0 ? Math.round((stats.certified / stats.students) * 100) : 0 };
    });
  };

  // Named mutator instead of exposing setApiStudents directly — the only
  // shared-data mutation anywhere in PanelViews.tsx (student_profile's
  // saveProfile optimistic update after PATCH /api/students/:id/profile).
  const updateStudentLocally = (studentId: string, patch: Partial<Student>) => {
    setApiStudents(prev => prev.map(st => st.id === studentId ? { ...st, ...patch } : st));
  };

  const refreshStudents = () => {
    const headers = { 'Authorization': `Bearer ${token}` };
    apiFetch(studentsUrl, { headers }).then(r => r.json()).then(d => { if (Array.isArray(d)) setApiStudents(d); }).catch(() => { });
  };

  return {
    students, studentsLoading, studentStatsBySchool, topStudents, schools, schoolsLoading, schoolsError, refreshSchools: fetchSchools, usersList, reportsList, worksheetsList, teachersList,
    getDistrictStats, getBlockStats, updateStudentLocally, refreshStudents,
  };
}
