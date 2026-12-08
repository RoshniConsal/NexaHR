import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, finalize } from 'rxjs';
import { NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { accountInitials, groupWorkspaceNavigation, navigationForRole, roleLabel } from './workspace-navigation';
import { icons } from '../ui/icon-paths';
import { AuthService } from '../auth/auth.service';
import { BRAND } from '../config/brand';
import { NotificationApiService } from '../../features/access/services/notification-api.service';

@Component({
  selector: 'app-workspace',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './workspace.html',
  styleUrl: './workspace.scss',
})
export class Workspace {
  readonly auth = inject(AuthService);
  readonly brand = BRAND;
  readonly icons = icons;
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly router = inject(Router);

  private readonly notificationApi = inject(NotificationApiService);

  readonly unreadCount = signal<number | null>(null);

  readonly mobileOpen = signal(false);
  readonly currentUrl = signal(this.router.url);

  readonly navigation = computed(() => navigationForRole(this.auth.profile()?.role ?? null));

  readonly navigationGroups = computed(() => groupWorkspaceNavigation(this.navigation()));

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
    effect((onCleanup) => {
      const actor = this.auth.profile();
      const authenticated = this.auth.isAuthenticated();

      // Refresh after workspace navigation.
      this.currentUrl();

      this.unreadCount.set(null);

      if (!actor || !authenticated ||
          !actor.isActive || !actor.emailConfirmed) {
        return;
      }

      let cancelled = false;

      const request = this.notificationApi.getNotifications({
        unreadOnly: true,
        page: 1,
        pageSize: 1,
      }).subscribe({
        next: (response) => {
          if (cancelled ||
              this.auth.profile() !== actor ||
              !this.auth.isAuthenticated()) {
            return;
          }

          const count = response?.unreadCount;

          this.unreadCount.set(
            Number.isSafeInteger(count) && count >= 0
              ? count
              : null,
          );
        },
        error: () => {
          if (!cancelled && this.auth.profile() === actor) {
            this.unreadCount.set(null);
          }
        },
      });

      onCleanup(() => {
        cancelled = true;
        request.unsubscribe();
      });
    });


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

  dismissMobileNavigation(toggle: HTMLButtonElement): void {
    if (!this.mobileOpen()) return;
    this.closeNavigation();
    toggle.focus();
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
