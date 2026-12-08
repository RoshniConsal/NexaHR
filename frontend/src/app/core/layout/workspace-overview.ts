import { Component, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-workspace-overview',
  templateUrl: './workspace-overview.html',
  styleUrl: './workspace-overview.scss',
})
export class WorkspaceOverview {
  readonly auth = inject(AuthService);
}
