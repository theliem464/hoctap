import type { StudyProgress } from './types';

/** Phần trăm hoàn thành (đã xong / tổng số bài đã đưa vào kế hoạch). */
export function studyProgressPct(progress: Pick<StudyProgress, 'total' | 'done'>): number {
  if (progress.total <= 0) return 0;
  return Math.round((progress.done / progress.total) * 100);
}
