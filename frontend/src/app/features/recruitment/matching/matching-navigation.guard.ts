import type { CanDeactivateFn } from '@angular/router';

export const matchingNavigationGuard: CanDeactivateFn<{ canLeave(): boolean }> = (workspace) =>
  workspace.canLeave();
