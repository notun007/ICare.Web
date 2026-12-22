import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, isDevMode } from '@angular/core';
import { timeout } from 'rxjs';
import { AuthorizationLogAuthorizationResult, AuthorizationLogFilter, AuthorizationLogResult, AuthorizationLogRow } from './authorization-log.models';

@Injectable({ providedIn: 'root' })
export class AuthorizationLogsService {
  private readonly http = inject(HttpClient);
  getLogs(filters: AuthorizationLogFilter) {
    let params = new HttpParams().set('functionId', filters.functionId);
    if (filters.branchId) params = params.set('branchId', filters.branchId);
    return this.http.get<AuthorizationLogResult>('/api/authorization-logs', { params }).pipe(timeout(130_000));
  }
  authorize(functionId: string, rows: readonly AuthorizationLogRow[]) {
    const timeoutMs = isDevMode() && globalThis.location?.port === '4201' ? 30 * 60_000 : 130_000;
    const records = rows.map(({ branchId, queueId, userId }) => ({ branchId, queueId, userId }));
    return this.http.post<AuthorizationLogAuthorizationResult>('/api/authorization-logs/authorize',
      { functionId, records }).pipe(timeout(timeoutMs));
  }
}
