import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { BRAND } from '../config/brand';

@Component({
  selector: 'app-workspace',
  templateUrl: './workspace.html',
  styleUrl: './workspace.scss'
})
export class Workspace {
  readonly auth = inject(AuthService);
  readonly brand = BRAND;
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly router = inject(Router);

  logout(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');

    this.auth.logout().pipe(
      finalize(() => this.busy.set(false))
    ).subscribe({
      next: () => { void this.router.navigateByUrl('/login'); },
      error: () => {
        this.error.set(
          'You are signed out here, but server sign-out could not be confirmed.'
        );
      }
    });
  }

  returnToLogin(): void {
    void this.router.navigateByUrl('/login');
  }
}
