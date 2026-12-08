import type { CanDeactivateFn } from '@angular/router';

import type { CvReviewWorkspace } from './cv-review-workspace';

export const cvReviewWorkspaceNavigationGuard: CanDeactivateFn<CvReviewWorkspace> = (component) =>
  component.canLeave();
