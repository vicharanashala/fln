/**
 * Regression coverage for the explicit full-roster panel allowlist in Issue #754.
 *
 * Only the student profile selector/comparison and diagnostic batch workflow
 * receive the complete caller-scoped roster. Other panels use pages or
 * targeted aggregate APIs.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'frontend', 'src', 'components', 'panels', 'usePanelData.ts');

function readSource() {
  assert.ok(fs.existsSync(SOURCE), 'usePanelData.ts must exist in the repository');
  return fs.readFileSync(SOURCE, 'utf8');
}

function fullRosterPanels(src) {
  const match = src.match(/const FULL_ROSTER_PANELS = new Set\(\[([^\]]*)\]\);/);
  if (!match) return null;
  return [...match[1].matchAll(/'([^']+)'/g)].map(item => item[1]);
}

test('FULL_ROSTER_PANELS explicitly names only the profile and diagnostic workflows', () => {
  const src = readSource();
  const panels = fullRosterPanels(src);
  assert.deepEqual(panels, ['student_profile', 'diagnostic_test']);
});

test('the shared ?all=1 request is gated by the explicit full-roster allowlist', () => {
  const src = readSource();
  assert.ok(src.includes("const studentsUrl = '/api/students?all=1';"));
  assert.match(src, /if \(!FULL_ROSTER_PANELS\.has\(activePanel\)\)/);
});

test('paged, summary and self-fetch panels do not opt into the shared full roster', () => {
  const panels = fullRosterPanels(readSource());
  assert.ok(panels, 'missing FULL_ROSTER_PANELS declaration');
  for (const panel of [
    'student_list', 'students', 'student_progress', 'worksheets', 'performance',
    'assigned_schools', 'districts', 'blocks', 'analytics', 'attendance',
    'adaptive_test', 'certification_reviews', 'content',
    'question_bank', 'schools', 'security', 'system_settings', 'teachers',
    'template_builder', 'template_checks', 'test_history', 'users', 'worksheet_templates',
  ]) {
    assert.ok(!panels.includes(panel), panel + ' must not use the shared ?all=1 request');
  }
});
