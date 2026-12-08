import { CanDeactivateFn } from '@angular/router';
import { ApplicationCreate } from './application-create';

export const applicationNavigationGuard: CanDeactivateFn<ApplicationCreate> = (component) =>
  component.canLeave();
