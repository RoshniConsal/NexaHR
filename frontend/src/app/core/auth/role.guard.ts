import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AppRole } from './auth.models';
import { AuthService } from './auth.service';

/**
 * Frontend navigation authorization.
 *
 * Backend authorization remains authoritative
 * for all protected API operations.
 */
export function roleGuard(...allowedRoles: AppRole[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const profile = auth.profile();

    if (!auth.isAuthenticated() || !profile || !profile.isActive || !profile.emailConfirmed) {
      return router.createUrlTree(['/login']);
    }

    if (!allowedRoles.includes(profile.role)) {
      return router.createUrlTree(['/workspace', 'access-denied']);
    }

    return true;
  };
}
