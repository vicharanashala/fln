import { Student } from '../types';
import { apiFetch } from '../services/apiClient';
import { buildCsv, downloadCsv } from './csv';

export interface RosterQueryScope {
  token: string;
  q?: string;
  classGroup?: string;
  section?: string;
  schoolId?: string;
  sort?: 'latest' | 'level';
  initialTotal?: number;
  signal?: AbortSignal;
}

/**
 * Fetches every student matching the caller's scoped roster query using
 * bounded 1,000-row API pages and deduplicates across concurrent page shifts.
 */
export async function fetchAllMatchingRosterStudents(scope: RosterQueryScope): Promise<Student[]> {
  const headers = { Authorization: 'Bearer ' + scope.token };
  const collected: Student[] = [];
  const seenIds = new Set<string>();
  let expectedTotal = scope.initialTotal ?? Number.POSITIVE_INFINITY;
  let offset = 0;
  let fetchedRaw = 0;

  while (fetchedRaw < expectedTotal) {
    const params = new URLSearchParams({
      limit: '1000',
      offset: String(offset),
      sort: scope.sort || 'latest',
    });
    if (scope.q) params.set('q', scope.q);
    if (scope.classGroup) params.set('classGroup', scope.classGroup);
    if (scope.section) params.set('section', scope.section);
    if (scope.schoolId) params.set('schoolId', scope.schoolId);

    const response = await apiFetch('/api/students?' + params.toString(), {
      headers,
      signal: scope.signal,
    });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' while loading students');

    const responseCount = response.headers.get('X-Total-Count');
    if (offset === 0 && responseCount !== null) {
      const parsedCount = Number(responseCount);
      if (!Number.isFinite(parsedCount) || parsedCount < 0) {
        throw new Error('The server returned an invalid student count.');
      }
      expectedTotal = parsedCount;
    }

    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Unexpected student list response');
    if (rows.length === 0) break;

    for (const student of rows as Student[]) {
      if (student?.id && seenIds.has(student.id)) continue;
      if (student?.id) seenIds.add(student.id);
      collected.push(student);
    }

    fetchedRaw += rows.length;
    offset += rows.length;
    if (expectedTotal === Number.POSITIVE_INFINITY && rows.length < 1000) break;
  }

  if (Number.isFinite(expectedTotal) && collected.length < expectedTotal) {
    throw new Error(`Export returned ${collected.length} of ${expectedTotal} matching students. Please retry.`);
  }

  return collected;
}

export async function exportMatchingStudentsCsv(
  scope: RosterQueryScope,
  filename = 'students.csv',
): Promise<Student[]> {
  const exportedStudents = await fetchAllMatchingRosterStudents(scope);
  const csvRows = exportedStudents.map(student => [
    student.displayId || student.id,
    student.name,
    student.classGroup,
    student.currentLevel ?? '',
  ]);
  downloadCsv(filename, buildCsv(['Student ID', 'Name', 'Class', 'Level'], csvRows));
  return exportedStudents;
}
