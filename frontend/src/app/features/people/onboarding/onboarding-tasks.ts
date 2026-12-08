import { Component, Injector, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { canReviewCompletion, TaskCompletion } from './task-completion';
import { employeeDate, employeeGuid, employeeTime } from '../employees/employee-view';
import { OnboardingPolicyOrigin } from './onboarding-policy-origin';
import { OnboardingTask } from './onboarding.models';

@Component({
  selector: 'app-onboarding-tasks',
  imports: [RouterLink, TaskCompletion],
  templateUrl: './onboarding-tasks.html',
  styleUrl: './onboarding.scss',
})
export class OnboardingTasks {
  private readonly injector = inject(Injector);
  readonly profile = inject(AuthService).profile;
  private readonly selected = signal<{ task: OnboardingTask; actorId: string } | null>(null);
  readonly completed = output<boolean>();
  readonly reloadRequested = output<void>();
  readonly canReview = canReviewCompletion;
  readonly employeeChecklist = input(false);
  readonly tasks = input.required<readonly OnboardingTask[]>();
  readonly hr = input(false);
  readonly showEmployeeLinks = input(false);
  readonly employeeNames = input<ReadonlyMap<string, string>>(new Map());
  readonly activeReview = computed(() => {
    const selected = this.selected();
    const user = this.profile();
    return selected && selected.actorId === user?.userId && this.tasks().includes(selected.task) &&
      this.canReview(selected.task, user) ? selected.task : null;
  });
  readonly date = employeeDate;
  readonly time = employeeTime;

  policyOrigin(task: OnboardingTask): OnboardingPolicyOrigin | null {
    const user = this.profile();
    const policyId = task.policyId?.length === 36 ? employeeGuid(task.policyId) : undefined;
    const employeeId = task.employeeId.length === 36 ? employeeGuid(task.employeeId) : undefined;
    const taskId = task.taskId.length === 36 ? employeeGuid(task.taskId) : undefined;
    const version = task.policyVersion;
    if (user?.role !== 'Employee' || !user.isActive || !user.emailConfirmed || !task.canAcknowledgePolicy ||
        task.taskType !== 'PolicyAcknowledgement' || task.status !== 'Pending' || task.ownerRole !== 'Employee' ||
        task.assignedUserId !== user.userId || !policyId || !employeeId || !taskId || version === null ||
        !Number.isInteger(version) || version < 1 || version > 2147483647 || task.taskVersion !== version) return null;
    return new OnboardingPolicyOrigin(user.userId, employeeId, taskId, policyId, version, this.employeeChecklist());
  }

  open(task: OnboardingTask): void {
    const user = this.profile();
    if (user && !this.activeReview() && this.canReview(task, user)) this.selected.set({ task, actorId: user.userId });
  }

  close(button: HTMLButtonElement): void {
    this.selected.set(null);
    afterNextRender(() => button.focus(), { injector: this.injector });
  }
}
