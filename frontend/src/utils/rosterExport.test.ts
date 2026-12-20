import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportMatchingStudentsCsv, fetchAllMatchingRosterStudents } from './rosterExport';

function makeStudents(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const id = start + idx;
    return {
      id: `s_${id}`,
      displayId: `ID-${id}`,
      name: `Student ${id}`,
      classGroup: 'Class 2',
      currentLevel: (id % 5) + 1,
    };
  });
}

describe('rosterExport (#754 all-matching CSV export)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('never skips offset=0 when initialTotal is 0 or stale below the real server count', async () => {
    const rows25 = makeStudents(0, 25);
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(rows25), {
        status: 200,
        headers: { 'X-Total-Count': '25' },
      });
    }));

    const fromZero = await fetchAllMatchingRosterStudents({ token: 'tok', initialTotal: 0 });
    expect(calls).toHaveLength(1);
    expect(fromZero).toHaveLength(25);

    const fromStaleSmall = await fetchAllMatchingRosterStudents({ token: 'tok', initialTotal: 3 });
    expect(calls).toHaveLength(2);
    expect(fromStaleSmall).toHaveLength(25);
  });

  it('handles stale high initialTotal when live search actually has 0 empty results', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'X-Total-Count': '0' },
      });
    }));

    const empty = await fetchAllMatchingRosterStudents({ token: 'tok', q: 'qqqzzzxxx', initialTotal: 290 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('q=qqqzzzxxx');
    expect(empty).toEqual([]);
  });

  it('aborts in-flight export cleanly without downloading CSV when search/filter changes before completion', async () => {
    const controller = new AbortController();
    const createObjectURL = vi.fn(() => 'blob:should-not-download');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      controller.abort();
      if (init?.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      return new Response(JSON.stringify(makeStudents(0, 10)), { status: 200, headers: { 'X-Total-Count': '10' } });
    }));

    await expect(
      exportMatchingStudentsCsv({ token: 'tok', q: 'Meena', signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('fetches large multi-page exports (>2,000 rows) and recovers tail records after concurrent pagination shift duplicates', async () => {
    const all2050 = makeStudents(0, 2050);
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes('offset=0')) {
        return new Response(JSON.stringify(all2050.slice(0, 1000)), {
          status: 200,
          headers: { 'X-Total-Count': '2050' },
        });
      }
      if (url.includes('offset=1000')) {
        // Concurrent insert shifted s_999 onto page 2 while returning 1,000 rows (only 999 new)
        return new Response(JSON.stringify([all2050[999], ...all2050.slice(1000, 1999)]), {
          status: 200,
          headers: { 'X-Total-Count': '2050' },
        });
      }
      // offset=2000 must still be requested so s_1999..s_2049 are never dropped
      return new Response(JSON.stringify(all2050.slice(1999, 2050)), {
        status: 200,
        headers: { 'X-Total-Count': '2050' },
      });
    }));

    const rows = await fetchAllMatchingRosterStudents({
      token: 'tok-1',
      q: 'Patel',
      classGroup: 'Class 2',
      section: 'A',
      schoolId: 'SCH_1',
    });

    expect(calls).toHaveLength(3);
    expect(calls[0]).toContain('offset=0');
    expect(calls[0]).toContain('q=Patel');
    expect(calls[0]).toContain('classGroup=Class+2');
    expect(calls[0]).toContain('section=A');
    expect(calls[0]).toContain('schoolId=SCH_1');
    expect(calls[1]).toContain('offset=1000');
    expect(calls[2]).toContain('offset=2000');
    expect(rows).toHaveLength(2050);
    expect(new Set(rows.map(r => r.id)).size).toBe(2050);
  });

  it('rejects cleanly on failed page requests and never writes a partial CSV', async () => {
    const createObjectURL = vi.fn(() => 'blob:partial');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('offset=1000')) {
        return new Response(JSON.stringify({ error: 'Database unavailable' }), { status: 500 });
      }
      return new Response(JSON.stringify(makeStudents(0, 1000)), {
        status: 200,
        headers: { 'X-Total-Count': '1200' },
      });
    }));

    await expect(exportMatchingStudentsCsv({ token: 'tok' })).rejects.toThrow(/HTTP 500/);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('throws cleanly on incomplete export when server stops before X-Total-Count or sends invalid count', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const emptySecond = url.includes('offset=10');
      return new Response(JSON.stringify(emptySecond ? [] : makeStudents(0, 10)), {
        status: 200,
        headers: { 'X-Total-Count': '20' },
      });
    }));

    await expect(
      fetchAllMatchingRosterStudents({ token: 'tok', initialTotal: 20 }),
    ).rejects.toThrow(/returned 10 of 20 matching students/);

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify([]), { status: 200, headers: { 'X-Total-Count': '-5' } }),
    ));
    await expect(fetchAllMatchingRosterStudents({ token: 'tok' })).rejects.toThrow(/invalid student count/);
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
      }),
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
