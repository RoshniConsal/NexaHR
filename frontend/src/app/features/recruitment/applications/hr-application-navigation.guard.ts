import { CanDeactivateFn } from '@angular/router';
import type { HrApplicationDetails } from './hr-application-details';

export const hrApplicationNavigationGuard: CanDeactivateFn<HrApplicationDetails> = (component) =>
  component.canLeave();
