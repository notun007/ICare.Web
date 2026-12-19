import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, timeout } from 'rxjs';

export interface ApiHealthResponse { status: string; service: string; timestamp: string; }
export class InvalidApiHealthResponse extends Error {}

function isHealthResponse(value: unknown): value is ApiHealthResponse {
  return typeof value === 'object' && value !== null
    && 'service' in value && value.service === 'ICare.Api'
    && 'status' in value && typeof value.status === 'string' && value.status.trim().length > 0 && value.status.length <= 64
    && 'timestamp' in value && typeof value.timestamp === 'string' && Number.isFinite(Date.parse(value.timestamp));
}

@Injectable({ providedIn: 'root' })
export class ApiHealthService {
  private readonly http = inject(HttpClient);
  getHealth() {
    return this.http.get<unknown>('/api/health').pipe(timeout(8_000), map(response => {
      if (!isHealthResponse(response)) throw new InvalidApiHealthResponse();
      return response;
    }));
  }
}
