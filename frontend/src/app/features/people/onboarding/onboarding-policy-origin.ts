/** Transient Angular navigation info created by an authorized onboarding task view. */
export class OnboardingPolicyOrigin {
  constructor(
    readonly actorId: string,
    readonly employeeId: string,
    readonly taskId: string,
    readonly policyId: string,
    readonly version: number,
    readonly checklist: boolean,
  ) {}
}
