export type HrTransitionTarget = 'UnderReview' | 'Shortlisted' | 'Rejected';

export function allowedHrTargets(currentStage: string): readonly HrTransitionTarget[] {
  switch (currentStage) {
    case 'Applied':
      return ['UnderReview'];

    case 'UnderReview':
      return ['Shortlisted', 'Rejected'];

    case 'Shortlisted':
      return ['UnderReview', 'Rejected'];

    case 'OfferSent':
    case 'OfferDeclined':
      // Conditional: backend verifies persisted offer history.
      return ['UnderReview'];

    default:
      return [];
  }
}

export function requiresTransitionReason(
  currentStage: string,
  target: HrTransitionTarget,
): boolean {
  return (
    target === 'Rejected' ||
    (target === 'UnderReview' && ['OfferSent', 'OfferDeclined'].includes(currentStage))
  );
}

export function requiresConfirmedReview(currentStage: string, target: HrTransitionTarget): boolean {
  return (
    (currentStage === 'Applied' && target === 'UnderReview') ||
    (currentStage === 'UnderReview' && target === 'Shortlisted')
  );
}

export function validTransitionReason(value: string, required: boolean): boolean {
  const trimmed = value.trim();

  return (
    value.length <= 2000 &&
    (!required || trimmed.length > 0) &&
    !/[\u0000-\u001f\u007f-\u009f]/.test(trimmed)
  );
}

export function validApplicationRowVersion(value: string | null | undefined): boolean {
  if (!value || value.length !== 12) return false;

  try {
    const decoded = atob(value);
    return decoded.length === 8 && btoa(decoded) === value;
  } catch {
    return false;
  }
}
