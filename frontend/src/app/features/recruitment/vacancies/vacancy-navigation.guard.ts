import type { CanDeactivateFn } from '@angular/router';

export interface VacancyNavigationAware {
  canLeave(): boolean;
}

export const vacancyNavigationGuard: CanDeactivateFn<VacancyNavigationAware> = (component) =>
  component.canLeave();
