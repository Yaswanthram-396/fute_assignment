export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

// The status of a whole project update, from the statuses of its changes.
// Decisions are made on the whole update, so normally every change agrees. If
// they ever differ, anything still pending wins (it still needs a reviewer),
// then a rejection.
export function rollupStatus(statuses: ReviewStatus[]): ReviewStatus {
  if (statuses.includes('PENDING')) return 'PENDING';
  if (statuses.includes('REJECTED')) return 'REJECTED';
  return 'APPROVED';
}
