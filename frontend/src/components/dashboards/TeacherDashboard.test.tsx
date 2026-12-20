import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  TeacherDashboard,
  shouldShowTeacherWelcome,
  resolveRosterEmptyTitle,
} from './TeacherDashboard';
import { UserRole } from '../../types';

describe('TeacherDashboard state transitions & single-search guardrails (#754)', () => {
  it('shows the empty welcome screen ONLY when summary is loaded, non-error, unsearched, and totals.students === 0', () => {
    expect(shouldShowTeacherWelcome({
      studentsLoading: false,
      summaryLoaded: true,
      summaryError: '',
      studentsError: '',
      debouncedSearch: '',
      totalRosterStudents: 0,
    })).toBe(true);

    // Search with no match must NEVER trigger the empty-school welcome screen
    expect(shouldShowTeacherWelcome({
      studentsLoading: false,
      summaryLoaded: true,
      summaryError: '',
      studentsError: '',
      debouncedSearch: 'qqqzzzxxx',
      totalRosterStudents: 0,
    })).toBe(false);

    // Real school with 290 students and 0 search matches
    expect(shouldShowTeacherWelcome({
      studentsLoading: false,
      summaryLoaded: true,
      summaryError: '',
      studentsError: '',
      debouncedSearch: 'qqqzzzxxx',
      totalRosterStudents: 290,
    })).toBe(false);

    // Summary failure must not masquerade as empty school
    expect(shouldShowTeacherWelcome({
      studentsLoading: false,
      summaryLoaded: false,
      summaryError: 'Unable to load roster summary',
      studentsError: '',
      debouncedSearch: '',
      totalRosterStudents: 0,
    })).toBe(false);
  });

  it('distinguishes empty search from empty class and API failure', () => {
    expect(resolveRosterEmptyTitle({ studentsError: '', debouncedSearch: 'qqqzzzxxx' }))
      .toBe('No students match your search');
    expect(resolveRosterEmptyTitle({ studentsError: '', debouncedSearch: '' }))
      .toBe('No students in this classroom');
    expect(resolveRosterEmptyTitle({ studentsError: 'Unable to load student roster', debouncedSearch: 'qqqzzzxxx' }))
      .toBe('Unable to load student roster');
  });

  it('renders loading skeleton cleanly on initial server render without crashing', () => {
    const html = renderToString(
      <TeacherDashboard
        user={{ id: 'u1', name: 'Teacher One', email: 't@fln.org', role: UserRole.TEACHER, schoolId: 'SCH_1' }}
        token="tok"
      />
    );
    expect(html).toContain('id="teacher-dashboard"');
    expect(html).not.toContain('Search this page by name');
  });
});
