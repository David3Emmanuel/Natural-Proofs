import type { ConclusionStatus } from '../logic/entailment';

export const STATUS_TEXT: Record<ConclusionStatus, string> = {
  'must-be-true': 'must be true',
  'must-be-false': 'must be false',
  undetermined: 'cannot be determined',
  unknown: "couldn't settle",
  inconsistent: 'premises conflict',
};

export function StatusBadge({ status }: { status: ConclusionStatus }) {
  return <span className={`badge badge--${status}`}>{STATUS_TEXT[status]}</span>;
}
