import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, finalize } from 'rxjs';
import { NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { accountInitials, navigationForRole, roleLabel } from './workspace-navigation';
import { AuthService } from '../auth/auth.service';
import { BRAND } from '../config/brand';

@Component({
  selector: 'app-workspace',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './workspace.html',
  styleUrl: './workspace.scss',
})
export class Workspace {
  readonly auth = inject(AuthService);
  readonly brand = BRAND;
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly router = inject(Router);

  readonly mobileOpen = signal(false);
  readonly currentUrl = signal(this.router.url);

  readonly navigation = computed(() => navigationForRole(this.auth.profile()?.role ?? null));

  readonly initials = computed(() => accountInitials(this.auth.profile()?.fullName ?? ''));

  readonly displayRole = computed(() => {
    const profile = this.auth.profile();
    return profile ? roleLabel(profile.role) : '';
  });

  readonly pageTitle = computed(() => {
    const path = this.currentUrl().split(/[?#]/)[0];

    if (path === '/workspace/access-denied') {
      return 'Access denied';
    }

    if (
      this.auth.profile()?.role === 'Candidate' &&
      path.startsWith('/workspace/recruitment/apply/')
    ) {
      return 'Apply for a job';
    }

    const item = this.navigation().find(
      (entry) => path === entry.path || (!entry.exact && path.startsWith(entry.path + '/')),
    );

    return item?.label ?? 'Workspace';
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        this.closeNavigation();
      });
  }

  toggleNavigation(): void {
    this.mobileOpen.update((open) => !open);
  }

  closeNavigation(): void {
    this.mobileOpen.set(false);
  }

  logout(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');

    this.auth
      .logout()
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          void this.router.navigateByUrl('/login');
        },
        error: () => {
          this.error.set('You are signed out here, but server sign-out could not be confirmed.');
        },
      });
  }

  returnToLogin(): void {
    void this.router.navigateByUrl('/login');
  }
}
