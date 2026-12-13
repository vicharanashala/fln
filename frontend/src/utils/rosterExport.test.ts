import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportMatchingStudentsCsv, fetchAllMatchingRosterStudents } from './rosterExport';

describe('rosterExport (#754 all-matching CSV export)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('fetches every page above 1,000 rows, forwards active filters, and deduplicates overlapping page shifts', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      id: `s_${i}`,
      displayId: `ID-${i}`,
      name: `Student ${i}`,
      classGroup: 'Class 2',
      currentLevel: 5,
    }));
    // Simulate 1 record inserted concurrently pushing s_999 onto page 2 alongside s_1000..s_1049
    const page2 = [
      page1[999],
      ...Array.from({ length: 50 }, (_, i) => ({
        id: `s_${1000 + i}`,
        displayId: `ID-${1000 + i}`,
        name: `Student ${1000 + i}`,
        classGroup: 'Class 2',
        currentLevel: 4,
      })),
    ];

    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      const isSecond = url.includes('offset=1000');
      return new Response(JSON.stringify(isSecond ? page2 : page1), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-Total-Count': '1050',
        },
      });
    }));

    const rows = await fetchAllMatchingRosterStudents({
      token: 'tok-1',
      q: 'Patel',
      classGroup: 'Class 2',
      section: 'A',
      schoolId: 'SCH_1',
    });

    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('limit=1000');
    expect(calls[0]).toContain('offset=0');
    expect(calls[0]).toContain('q=Patel');
    expect(calls[0]).toContain('classGroup=Class+2');
    expect(calls[0]).toContain('section=A');
    expect(calls[0]).toContain('schoolId=SCH_1');
    expect(calls[1]).toContain('offset=1000');
    expect(rows).toHaveLength(1050);
    expect(new Set(rows.map(r => r.id)).size).toBe(1050);
  });

  it('throws cleanly if server returns fewer matching students than X-Total-Count', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const emptySecond = url.includes('offset=10');
      const firstRows = Array.from({ length: 10 }, (_, i) => ({ id: `s_${i}`, name: `N${i}` }));
      return new Response(JSON.stringify(emptySecond ? [] : firstRows), {
        status: 200,
        headers: { 'X-Total-Count': '20' },
      });
    }));

    await expect(
      fetchAllMatchingRosterStudents({ token: 'tok', initialTotal: 20 })
    ).rejects.toThrow(/returned 10 of 20 matching students/);
  });

  it('falls back to legacy id when displayId is missing and neutralizes formula cells in exported CSV', async () => {
    const mockRows = [
      { id: 'stu-legacy-002', name: '=CMD()', classGroup: 'Class 2', currentLevel: 6 },
      { id: 's_228', displayId: '04-1-1-01-2-228', name: 'Meena Patel', classGroup: 'Class 2', currentLevel: null },
    ];
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify(mockRows), {
        status: 200,
        headers: { 'X-Total-Count': '2' },
      })
    ));

    let capturedBlobText = '';
    const createObjectURL = vi.fn((blob: Blob) => {
      blob.text().then(t => { capturedBlobText = t; });
      return 'blob:mock-csv';
    });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const click = vi.fn();
    vi.stubGlobal('document', {
      createElement: () => ({ href: '', download: '', click }),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
    });

    await exportMatchingStudentsCsv({ token: 'tok' });
    await new Promise(r => setTimeout(r, 10));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(capturedBlobText).toContain('"Student ID","Name","Class","Level"');
    expect(capturedBlobText).toContain('"stu-legacy-002","\'=CMD()","Class 2","6"');
    expect(capturedBlobText).toContain('"04-1-1-01-2-228","Meena Patel","Class 2",""');
  });
});
