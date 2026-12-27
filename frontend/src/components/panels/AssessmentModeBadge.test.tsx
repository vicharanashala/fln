import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { AssessmentModeBadge } from './AssessmentModeBadge';

const render = (mode?: 'written' | 'observed' | 'both' | null) =>
  renderToString(<AssessmentModeBadge mode={mode} />);

describe('AssessmentModeBadge (#703)', () => {
  it('shows written in grey', () => {
    const html = render('written');
    expect(html).toContain('>written<');
    expect(html).toContain('bg-zinc-100');
    expect(html).not.toContain('bg-amber-100');
    expect(html).not.toContain('bg-blue-100');
  });

  it('shows observed in amber', () => {
    const html = render('observed');
    expect(html).toContain('>observed<');
    expect(html).toContain('bg-amber-100');
    expect(html).not.toContain('bg-zinc-100');
    expect(html).not.toContain('bg-blue-100');
  });

  it('shows both in blue', () => {
    const html = render('both');
    expect(html).toContain('>both<');
    expect(html).toContain('bg-blue-100');
    expect(html).not.toContain('bg-zinc-100');
    expect(html).not.toContain('bg-amber-100');
  });

  it('shows a question saved with no mode as written in grey', () => {
    for (const none of [undefined, null]) {
      const html = render(none);
      expect(html).toContain('>written<');
      expect(html).toContain('bg-zinc-100');
    }
  });
});
