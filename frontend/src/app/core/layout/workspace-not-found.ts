import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-workspace-not-found',
  imports: [RouterLink],
  template: `
    <section class="feedback-page hr-card" aria-labelledby="missing-heading">
      <h1 id="missing-heading" class="hr-page-heading">Page not found</h1>

      <p>This workspace page does not exist or is no longer available.</p>

      <a class="hr-button" routerLink="/workspace/overview">Return to workspace</a>
    </section>
  `,
  styles: `
    .feedback-page {
      display: grid;
      justify-items: start;
      gap: var(--hr-space-4);
      max-inline-size: 38rem;
      padding: clamp(1.2rem, 4vw, 2rem);
    }

    p {
      margin: 0;
      color: var(--hr-muted);
    }
  `,
})
export class WorkspaceNotFound {}
