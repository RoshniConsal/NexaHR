import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-access-denied',
  imports: [RouterLink],
  template: `
    <section class="feedback-page hr-card" aria-labelledby="denied-heading">
      <h1 id="denied-heading" class="hr-page-heading">Access denied</h1>

      <p>Your current account does not have permission to access this page.</p>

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
export class AccessDenied {}
