import { CanDeactivateFn } from '@angular/router';
import type { ApplicationDetails } from './application-details';

export const applicationDetailsNavigationGuard: CanDeactivateFn<ApplicationDetails> = (component) =>
  component.canLeave();
