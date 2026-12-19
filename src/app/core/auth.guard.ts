import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateChildFn = async (_, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return await auth.ensureSession() || router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return !await auth.ensureSession() || router.createUrlTree(['/home']);
};

export function safeReturnUrl(value: string | null): string {
  return value && /^\/(home|authorization-logs|health)(?:[?#].*)?$/.test(value) ? value : '/home';
}
