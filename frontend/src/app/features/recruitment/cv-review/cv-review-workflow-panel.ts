import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, input, output, type TemplateRef } from '@angular/core';

import type { VacancyRevision } from '../vacancies/vacancy.models';
import { MAX_REVIEW_PAGE } from './cv-review-lifecycle';
import type {
  CvReviewHistoryResponse,
  CvReviewVersionResponse,
  CvReviewWorkspaceResponse,
  CvStructuredValues,
} from './cv-review.models';

@Component({
  selector: 'app-cv-review-workflow-panel',
  standalone: true,
  imports: [DatePipe, NgTemplateOutlet],
  templateUrl: './cv-review-workflow-panel.html',
  styleUrl: './cv-review-workflow-panel.scss',
})
export class CvReviewWorkflowPanel {
  readonly workspace = input.required<CvReviewWorkspaceResponse>();
  readonly valuesTemplate = input.required<TemplateRef<{ $implicit: CvStructuredValues }>>();
  readonly confirmationUnavailable = input.required<string>();
  readonly revalidationUnavailable = input.required<string>();
  readonly operation = input<'confirm' | 'revalidate' | null>(null);
  readonly notice = input('');
  readonly error = input('');
  readonly approvedRevisions = input<readonly VacancyRevision[] | null>(null);
  readonly revisionsLoading = input(false);
  readonly revisionsError = input('');
  readonly selectedRevision = input<VacancyRevision | null>(null);
  readonly history = input<CvReviewHistoryResponse | null>(null);
  readonly historyLoading = input(false);
  readonly historyError = input('');
  readonly historyPage = input(1);
  readonly inspectedVersion = input<CvReviewVersionResponse | null>(null);

  readonly confirm = output<void>();
  readonly findRevisions = output<void>();
  readonly selectRevision = output<string>();
  readonly revalidate = output<void>();
  readonly loadHistoryPage = output<number>();
  readonly inspectVersion = output<string>();
  readonly maxPage = MAX_REVIEW_PAGE;

  select(event: Event): void {
    this.selectRevision.emit((event.target as HTMLSelectElement).value);
  }

  duplicateLabel(value: string | null): string {
    if (value === 'Acknowledged') return 'Acknowledged';
    if (value === 'NoDuplicate') return 'No duplicate';
    return 'Unresolved';
  }
}
