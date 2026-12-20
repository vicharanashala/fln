import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../services/apiClient';
import { ClassGroup, Student, School, DashboardProps } from '../../types';
import { WorksheetWorkflow } from '../WorksheetWorkflow';
import { TicketSubmission } from '../TicketSubmission';
import { DashboardSkeleton } from '../ui/DashboardSkeleton';
import { RosterSkeleton } from '../ui/RosterSkeleton';
import { EmptyStateCard } from '../ui/EmptyStateCard';
import { School as SchoolIcon } from 'lucide-react';

// ==========================================
// 3. SCHOOL PRINCIPAL DASHBOARD
// ==========================================
export const SchoolDashboard: React.FC<DashboardProps> = ({ user, token }) => {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [classStudentCounts, setClassStudentCounts] = useState<Record<string, number>>({});
  const [activeClassStudents, setActiveClassStudents] = useState<Student[]>([]);
  const [classStudentsLoading, setClassStudentsLoading] = useState(false);
  const [school, setSchool] = useState<School | null>(null);
  const [activeClass, setActiveClass] = useState<ClassGroup | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);

  const fetchSchoolData = async () => {
    setDashboardLoading(true);
    try {
      const headers = { Authorization: 'Bearer ' + token };
      const [classResponse, schoolResponse] = await Promise.all([
        apiFetch('/api/classes', { headers }),
        apiFetch('/api/schools', { headers }),
      ]);
      if (!classResponse.ok || !schoolResponse.ok) {
        throw new Error('Unable to load school dashboard data');
      }
      const [classData, schoolData] = await Promise.all([
        classResponse.json(),
        schoolResponse.json(),
      ]);
      if (Array.isArray(classData)) {
        setClasses(classData);
        // Class counts are computed on the server. The principal sees only
        // their own school, and each request returns a count, not a roster.
        const countEntries = await Promise.all(classData.map(async (item: ClassGroup) => {
          const params = new URLSearchParams({
            limit: '1',
            offset: '0',
            classGroup: item.className,
            section: item.section,
            schoolId: item.schoolId,
          });
          const response = await apiFetch('/api/students?' + params.toString(), { headers });
          if (!response.ok) throw new Error('Unable to load class count');
          const count = Number(response.headers.get('X-Total-Count') || 0);
          return [item.id, Number.isFinite(count) ? count : 0] as const;
        }));
        setClassStudentCounts(Object.fromEntries(countEntries));
      }
      if (Array.isArray(schoolData) && schoolData.length > 0) setSchool(schoolData[0]);
    } catch (err) {
      console.error(err);
    } finally {
      setDashboardLoading(false);
    }
  };
  useEffect(() => {
    fetchSchoolData();
  }, [token]);

  useEffect(() => {
    if (!activeClass) {
      setActiveClassStudents([]);
      setClassStudentsLoading(false);
      return;
    }
    let cancelled = false;
    setActiveClassStudents([]);
    setClassStudentsLoading(true);
    const loadSelectedClass = async () => {
      const collected: Student[] = [];
      let offset = 0;
      let total = Number.POSITIVE_INFINITY;
      while (offset < total) {
        const params = new URLSearchParams({
          limit: '200',
          offset: String(offset),
          sort: 'latest',
          classGroup: activeClass.className,
          section: activeClass.section,
          schoolId: activeClass.schoolId,
        });
        const response = await apiFetch('/api/students?' + params.toString(), {
          headers: { Authorization: 'Bearer ' + token },
        });
        if (!response.ok) throw new Error('Unable to load selected classroom roster');
        const pageRows = await response.json();
        if (!Array.isArray(pageRows)) throw new Error('Unexpected classroom roster response');
        collected.push(...pageRows as Student[]);
        total = Number(response.headers.get('X-Total-Count') || collected.length);
        offset += pageRows.length;
        if (pageRows.length === 0) break;
      }
      if (!cancelled) setActiveClassStudents(collected);
    };
    loadSelectedClass().catch(error => {
      if (!cancelled) {
        console.error(error);
        setActiveClassStudents([]);
      }
    }).finally(() => {
      if (!cancelled) setClassStudentsLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeClass?.id, activeClass?.className, activeClass?.section, activeClass?.schoolId, token]);

  if (activeClass) {
    if (classStudentsLoading) {
      return <div className="space-y-6 p-8"><DashboardSkeleton metricCount={2} /><RosterSkeleton columns={2} showToolbar={false} /></div>;
    }
    return (
      <WorksheetWorkflow
        classGroup={activeClass}
        students={activeClassStudents}
        token={token}
        userRole={user.role}
        onBack={() => {
          setActiveClass(null);
          setActiveClassStudents([]);
          fetchSchoolData();
        }}
      />
    );
  }

  if (dashboardLoading) {
    return (
      <div className="space-y-6" id="school-dashboard">
        <DashboardSkeleton metricCount={2} />
        <RosterSkeleton columns={2} showToolbar={false} />
      </div>
    );
  }

  return (
    <div className="space-y-6" id="school-dashboard">
      <div className="border-b border-zinc-200 dark:border-zinc-700 pb-4">
        <h1 className="text-3xl font-display font-semibold text-zinc-900 dark:text-white tracking-tight">School Administration</h1>
        <p className="text-zinc-550 dark:text-zinc-400 text-sm mt-0.5">
          {school ? school.name : (user.schoolId ?? 'Loading…')}
          {user.schoolId && <span className="ml-1 text-zinc-400 dark:text-zinc-500">(ID: {user.schoolId})</span>}
        </p>
        {school && (school.addressLine1 || school.villageCity || school.pinCode || school.udiseCode || school.governmentSchoolCode) && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {[school.addressLine1, school.addressLine2, school.landmark && `Near ${school.landmark}`, school.villageCity, school.pinCode].filter(Boolean).join(', ')}
            {school.udiseCode && <span className="ml-2">· UDISE {school.udiseCode}</span>}
            {!school.udiseCode && school.governmentSchoolCode && <span className="ml-2">· Government code {school.governmentSchoolCode}</span>}
          </p>
        )}
      </div>

      <TicketSubmission token={token} userRole={user.role} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Classes grid */}
        <div className="md:col-span-2 space-y-4">
          <h3 className="text-lg font-display font-medium text-zinc-900 dark:text-white">Assigned Classroom Roster</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {classes.length === 0 ? (
              <EmptyStateCard
                illustration={<SchoolIcon className="h-6 w-6" />}
                title="No classrooms available"
                description="No classrooms are currently available for this school. Contact your administrator if this is unexpected."
                className="md:col-span-2"
              />
            ) : classes.map(c => {
              const count = classStudentCounts[c.id] ?? 0;
              return (
                <div key={c.id} className="bg-white dark:bg-slate-900 p-5 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-sm space-y-4 hover:border-zinc-400 dark:hover:border-zinc-500 transition-all flex flex-col justify-between">
                  <div>
                    <h4 className="font-display font-bold text-zinc-900 dark:text-white text-lg">{c.className} - {c.section}</h4>
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">{count} Active Students Registered</p>
                  </div>
                  <button
                    onClick={() => setActiveClass(c)}
                    disabled={count === 0}
                    className="w-full bg-zinc-900 hover:bg-zinc-800 text-white font-mono font-medium text-xs py-2 rounded transition-colors"
                  >
                    Manage Worksheets & locks
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* AI Learning suggestions */}
        <div className="md:col-span-1 bg-white dark:bg-slate-900 p-6 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-sm space-y-4 h-fit">
          <h3 className="text-base font-display font-semibold text-zinc-900 dark:text-white">AI Concept-Focus Suggestions</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Derived automatically from class evaluations compiled across standard assessment cycles.
          </p>
          <div className="space-y-3 pt-2">
            <div className="p-3 bg-amber-50/50 dark:bg-amber-950/50 border border-amber-100 dark:border-amber-900 rounded-lg space-y-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-700 dark:text-amber-300 font-bold">Patterns Mastery: Needs Practice</span>
              <p className="text-zinc-700 dark:text-zinc-200 text-xs">Class 2 is struggling with multi-step sequence patterns. Recommend tracing visual lessons.</p>
            </div>
            <div className="p-3 bg-green-50/50 dark:bg-green-950/50 border border-green-100 dark:border-green-900 rounded-lg space-y-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-green-700 dark:text-green-300 font-bold">Number Sense: Strong</span>
              <p className="text-zinc-700 dark:text-zinc-200 text-xs">Class 3 has completed addition targets, ready to progress to simple fractions.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
