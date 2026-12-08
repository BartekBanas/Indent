import { DEFAULT_SETTINGS } from './types.ts';

export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 1.5;
export const ZOOM_STEP = 0.05;

export function normalizeZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return DEFAULT_SETTINGS.zoom;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 100) / 100;
}

export function formatZoomPercent(zoom: number): string {
  return `${Math.round(normalizeZoom(zoom) * 100)}%`;
}
