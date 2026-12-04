import { Component, input } from '@angular/core';
import { OnboardingProgress as Progress } from './onboarding.models';

@Component({
  selector: 'app-onboarding-progress',
  styleUrl: './onboarding.scss',
  template: `
    <section class="panel section" aria-label="Overall onboarding progress">
      <h2>Overall progress</h2>
      @let summary = progress();
      <p class="section">{{ summary.completedTasks }} of {{ summary.totalTasks }} tasks completed
        ({{ summary.completionPercentage }}%)</p>
      <progress max="100" [value]="summary.completionPercentage" aria-label="Tasks completed"></progress>
      <p class="muted">{{ summary.pendingTasks }} pending · {{ summary.overdueTasks }} overdue
        @if (summary.isComplete) { · Onboarding complete }
      </p>
    </section>
  `,
})
export class OnboardingProgress {
  readonly progress = input.required<Progress>();
}
