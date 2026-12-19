import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { timeout } from 'rxjs';
import { AuthorizationLogFilter, AuthorizationLogResult } from './authorization-log.models';

@Injectable({ providedIn: 'root' })
export class AuthorizationLogsService {
  private readonly http = inject(HttpClient);
  getLogs(filters: AuthorizationLogFilter) {
    const params = new HttpParams({ fromObject: { ...filters } });
    return this.http.get<AuthorizationLogResult>('/api/authorization-logs', { params }).pipe(timeout(130_000));
  }
}
