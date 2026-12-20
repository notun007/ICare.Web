import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Only canonical, same-origin ICare API paths receive the bearer token.
  const path = request.url.split(/[?#]/, 1)[0];
  if (!/^\/api\/[\w/-]+$/.test(path) || ['/api/auth/login', '/api/auth/session', '/api/health'].includes(path)
      || request.headers.has('Authorization')) return next(request);

  const auth = inject(AuthService);
  const token = auth.accessToken();
  if (!token) return next(request);

  return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    tap({ error: error => {
      if (error instanceof HttpErrorResponse && error.status === 401) auth.invalidateToken(token);
    } }),
  );
};
