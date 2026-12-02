import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-workspace-not-found',
  imports: [RouterLink],
  template: `
    <section aria-labelledby="missing-heading">
      <h1 id="missing-heading">Page not found</h1>

      <p>This workspace page does not exist or is no longer available.</p>

      <a routerLink="/workspace/overview"> Return to workspace </a>
    </section>
  `,
  styles: `
    section {
      max-width: 620px;
      padding: 32px;
      background: var(--hr-surface);
      border: 1px solid var(--hr-border);
      border-radius: var(--hr-radius);
    }

    h1 {
      margin-top: 0;
    }

    p {
      color: var(--hr-muted);
    }

    a {
      font-weight: 600;
    }
  `,
})
export class WorkspaceNotFound {}
