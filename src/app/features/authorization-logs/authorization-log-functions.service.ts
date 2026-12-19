import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { timeout } from 'rxjs';

export interface AuthorizationLogFunction {
  functionId: string;
  functionName: string;
}

export interface AuthorizationLogFunctionResult {
  items: AuthorizationLogFunction[];
  isSampleData: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthorizationLogFunctionsService {
  private readonly http = inject(HttpClient);

  getFunctions() {
    return this.http.get<AuthorizationLogFunctionResult>('/api/authorization-log-functions')
      .pipe(timeout(130_000));
  }
}
