import { describe, expect, it } from 'vitest';
import { formatZoomPercent, MAX_ZOOM, MIN_ZOOM } from './zoom.ts';

describe('formatZoomPercent', () => {
  it('formats in-range zoom as a whole percentage', () => {
    expect(formatZoomPercent(1.25)).toBe('125%');
    expect(formatZoomPercent(1)).toBe('100%');
  });

  it('clamps out-of-range zoom before formatting', () => {
    expect(formatZoomPercent(MAX_ZOOM + 1)).toBe('150%');
    expect(formatZoomPercent(MIN_ZOOM - 0.5)).toBe('75%');
  });

  it('falls back to the default zoom for non-finite values', () => {
    expect(formatZoomPercent(Number.NaN)).toBe('100%');
    expect(formatZoomPercent(Number.POSITIVE_INFINITY)).toBe('100%');
  });
});
