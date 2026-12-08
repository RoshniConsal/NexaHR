import type { CanDeactivateFn } from '@angular/router';
import type { AiAnalysisWorkspace } from './ai-analysis-workspace';

export const aiAnalysisNavigationGuard: CanDeactivateFn<AiAnalysisWorkspace> = (workspace) =>
  workspace.canLeave();
