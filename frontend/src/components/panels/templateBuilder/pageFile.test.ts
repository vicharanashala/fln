import { describe, expect, it } from 'vitest';
import { targetSize } from './pageFile';

describe('page photos', () => {
  it('are reduced to A4 at 200 DPI and never enlarged', () => {
    expect(targetSize(3024, 4032)).toEqual({ width: 1754, height: 2339 });
    expect(targetSize(4032, 3024)).toEqual({ width: 2339, height: 1754 });
    expect(targetSize(1240, 1754)).toEqual({ width: 1240, height: 1754 });
  });
});
