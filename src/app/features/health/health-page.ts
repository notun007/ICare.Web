import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TimeoutError } from 'rxjs';
import { ApiHealthResponse, ApiHealthService, InvalidApiHealthResponse } from '../../core/api-health.service';
import { UiIcon } from '../../shared/ui-icon';

interface ConnectionIssue { title: string; explanation: string; steps: string[]; code: string; }

@Component({ selector: 'app-health-page', imports: [DatePipe, RouterLink, UiIcon], templateUrl: './health-page.html', styleUrl: './health-page.scss' })
export class HealthPage {
  private readonly api = inject(ApiHealthService);
  private readonly destroyRef = inject(DestroyRef);
  readonly publicView = inject(ActivatedRoute).snapshot.data['publicView'] === true;
  readonly state = signal<'idle' | 'checking' | 'connected' | 'unhealthy' | 'error'>('idle');
  readonly health = signal<ApiHealthResponse | null>(null);
  readonly issue = signal<ConnectionIssue | null>(null);
  readonly lastChecked = signal<Date | null>(null);
  readonly responseMs = signal<number | null>(null);

  checkConnection(): void {
    if (this.state() === 'checking') return;
    this.state.set('checking'); this.health.set(null); this.issue.set(null); this.responseMs.set(null);
    const started = performance.now();
    const completed = () => { this.lastChecked.set(new Date()); this.responseMs.set(Math.max(0, Math.round(performance.now() - started))); };
    this.api.getHealth().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        completed(); this.health.set(response);
        this.state.set(response.status === 'Healthy' ? 'connected' : 'unhealthy');
        if (response.status !== 'Healthy') this.issue.set({ title: 'The API responded, but is not healthy.', code: 'API health warning',
          explanation: 'The connection works, but the API reported a health status other than Healthy.',
          steps: ['Check the API health and application logs on the API server.', 'Resolve the reported service problem, then check again.'] });
      },
      error: error => { completed(); this.issue.set(this.describeFailure(error)); this.state.set('error'); },
    });
  }

  private describeFailure(error: unknown): ConnectionIssue {
    if (error instanceof TimeoutError) return { title: 'The check timed out.', code: '8-second timeout',
      explanation: 'No complete response arrived within 8 seconds. This does not establish whether the API is stopped or responding slowly.',
      steps: ['Check that ICare.Api is running and responding on the API server.', 'Check network connectivity and the configured API target, then retry.'] };
    if (error instanceof InvalidApiHealthResponse || error instanceof HttpErrorResponse && error.status === 200)
      return { title: 'Unexpected API response.', code: 'Invalid health response',
        explanation: 'A response arrived, but it was not the expected ICare.Api health JSON. The request may have reached the frontend or another service.',
        steps: ['Verify that /api/health is routed to ICare.Api, rather than an HTML page.', 'Check the Angular proxy target or production /api routing.'] };
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return { title: 'No readable response received.', code: 'Network or browser error',
        explanation: 'The browser could not read an HTTP response. A network, DNS, TLS/certificate, or CORS problem can cause this; the browser does not identify the exact cause here.',
        steps: ['Confirm that ICare.Api is running and reachable from the frontend server.', 'Verify the proxy/API address, network access and certificate validity.', 'Inspect the browser Network tab and API or proxy logs for more detail.'] };
      if (error.status === 404) return { title: 'Health endpoint not found.', code: 'HTTP 404',
        explanation: 'The server could not find /api/health at the address handling this request.',
        steps: ['Confirm that the updated API is deployed and exposes /api/health.', 'Check the proxy target and any application base path.'] };
      if (error.status === 401 || error.status === 403) return { title: 'Health check access was denied.', code: `HTTP ${error.status}`,
        explanation: 'The server or gateway requires access that this public health check does not have.',
        steps: ['Confirm that /api/health is allowed anonymously in the API and hosting configuration.', 'Check IIS or reverse-proxy access rules; login is not required for this screen.'] };
      if (error.status === 429) return { title: 'Too many connection checks.', code: 'HTTP 429',
        explanation: 'The server has temporarily limited requests.', steps: ['Wait briefly before trying again.', 'If it continues, check server rate-limit settings.'] };
      if (error.status >= 500) return { title: 'The API or gateway could not complete the check.', code: `HTTP ${error.status}`,
        explanation: `A server returned HTTP ${error.status}. This response alone cannot tell whether the failure originated in ICare.Api or the proxy.`,
        steps: ['Check that ICare.Api started successfully and is listening at the configured address.', 'Inspect API and proxy logs for the failed /api/health request.', 'Confirm the proxy target, then retry after resolving the server error.'] };
      return { title: 'The health request was rejected.', code: `HTTP ${error.status}`,
        explanation: 'The server returned an unsuccessful HTTP response.', steps: ['Check the API and hosting configuration for /api/health.', 'Inspect the request in the browser Network tab, then retry.'] };
    }
    return { title: 'The connection check could not finish.', code: 'Check failed',
      explanation: 'An unexpected error interrupted the check.', steps: ['Try again. If it persists, inspect the browser console and API logs.'] };
  }
}
