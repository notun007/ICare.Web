import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthorizationLogsService } from './authorization-logs.service';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([['4201', 1_800_000], ['4200', 130_000]] as const)(
  'times out authorization on port %s after %i ms', (port, duration) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(AuthorizationLogsService);
    const http = TestBed.inject(HttpTestingController);
    vi.useFakeTimers();
    vi.stubGlobal('location', { port });
    const error = vi.fn();
    service.authorize('0633011', []).subscribe({ error });
    const request = http.expectOne('/api/authorization-logs/authorize');
    vi.advanceTimersByTime(duration - 1);
    expect(request.cancelled).toBe(false);
    vi.advanceTimersByTime(1);
    expect(request.cancelled).toBe(true);
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ name: 'TimeoutError' }));
    http.verify();
  },
);
