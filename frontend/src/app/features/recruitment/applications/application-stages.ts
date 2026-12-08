export const APPLICATION_STAGES = [
  'Applied',
  'UnderReview',
  'Shortlisted',
  'Interview',
  'OfferSent',
  'OfferAccepted',
  'Hired',
  'Rejected',
  'Withdrawn',
  'OfferDeclined',
] as const;

const LABELS: Record<string, string> = {
  Applied: 'Applied',
  UnderReview: 'Under review',
  Shortlisted: 'Shortlisted',
  Interview: 'Interview',
  OfferSent: 'Offer sent',
  OfferAccepted: 'Offer accepted',
  Hired: 'Hired',
  Rejected: 'Rejected',
  Withdrawn: 'Withdrawn',
  OfferDeclined: 'Offer declined',
};

export function applicationStageLabel(stage: string): string {
  return LABELS[stage] ?? 'Unknown status';
}

export function applicationStageTone(stage: string): string {
  if (['Hired', 'OfferAccepted'].includes(stage)) return 'positive';
  if (['Rejected', 'Withdrawn', 'OfferDeclined'].includes(stage)) return 'closed';
  return 'neutral';
}
