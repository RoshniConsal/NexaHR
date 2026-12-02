import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-access-denied',
  imports: [RouterLink],
  template: `
    <section aria-labelledby="denied-heading">
      <span class="eyebrow">ACCESS RESTRICTED</span>

      <h1 id="denied-heading">Access denied</h1>

      <p>Your current account does not have permission to access this page.</p>

      <a routerLink="/workspace/overview"> Return to workspace </a>
    </section>
  `,
  styles: `
    section {
      max-width: 620px;
      padding: 32px;
      border: 1px solid var(--hr-border);
      border-radius: var(--hr-radius);
      background: var(--hr-surface);
      box-shadow: var(--hr-shadow);
    }

    .eyebrow {
      color: var(--hr-danger);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.12em;
    }

    h1 {
      margin: 12px 0;
      font-size: clamp(24px, 4vw, 32px);
    }

    p {
      color: var(--hr-muted);
      margin-bottom: 24px;
    }

    a {
      display: inline-block;
      padding: 11px 18px;
      background: var(--hr-primary);
      color: white;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 600;
    }
  `,
})
export class AccessDenied {}
