import { provideHttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HealthPage } from './features/health/health-page';
import { routes } from './app.routes';

const healthy = { status: 'Healthy', service: 'ICare.Api', timestamp: '2026-12-20T00:00:00Z' };
describe('API connection diagnostics', () => {
  let http: HttpTestingController;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HealthPage], providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { vi.useRealTimers(); http.verify(); });

  it('opens publicly without login, a session lookup, or an automatic health request', async () => {
    const harness = await RouterTestingHarness.create('/api-connection');
    expect(TestBed.inject(Router).url).toBe('/api-connection');
    expect(harness.routeNativeElement?.textContent).toContain('Not checked yet');
    expect(harness.routeNativeElement?.querySelector('a[href="/login"]')).not.toBeNull();
    http.expectNone('/api/auth/session'); http.expectNone('/api/health');
  });

  it('shows loading, prevents duplicate checks, and displays successful health details', async () => {
    const fixture = TestBed.createComponent(HealthPage); fixture.detectChanges();
    fixture.componentInstance.checkConnection(); fixture.componentInstance.checkConnection(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(true);
    http.expectOne('/api/health').flush(healthy); fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('connected');
    expect(fixture.nativeElement.textContent).toContain('ICare.Api'); expect(fixture.nativeElement.textContent).toContain('Healthy');
    expect(fixture.componentInstance.lastChecked()).not.toBeNull(); expect(fixture.componentInstance.responseMs()).not.toBeNull();
  });

  it.each([401, 403, 404, 429, 500, 502, 503, 504])('explains HTTP %s without exposing private server details and allows retry', status => {
    const fixture = TestBed.createComponent(HealthPage); fixture.componentInstance.checkConnection();
    http.expectOne('/api/health').flush({ detail: 'PRIVATE SERVER ERROR' }, { status, statusText: 'Failure' }); fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('error');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(`HTTP ${status}`);
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE SERVER ERROR');
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(false);
    fixture.componentInstance.checkConnection(); http.expectOne('/api/health').flush(healthy); fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('connected'); expect(fixture.componentInstance.issue()).toBeNull();
  });

  it('does not claim a specific cause when the browser reports status zero', () => {
    const fixture = TestBed.createComponent(HealthPage); fixture.componentInstance.checkConnection();
    http.expectOne('/api/health').error(new ProgressEvent('error')); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('does not identify the exact cause');
    expect(fixture.componentInstance.issue()?.code).toBe('Network or browser error');
  });

  it.each([{}, { ...healthy, service: 'Other.Service' }, { ...healthy, timestamp: 'not-a-date' }])('rejects an invalid health response instead of claiming connection success', response => {
    const fixture = TestBed.createComponent(HealthPage); fixture.componentInstance.checkConnection();
    http.expectOne('/api/health').flush(response); fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('error'); expect(fixture.componentInstance.issue()?.title).toBe('Unexpected API response.');
  });

  it('distinguishes a reachable API reporting unhealthy from a failed connection', () => {
    const fixture = TestBed.createComponent(HealthPage); fixture.componentInstance.checkConnection();
    http.expectOne('/api/health').flush({ ...healthy, status: 'Unhealthy' }); fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('unhealthy'); expect(fixture.nativeElement.textContent).toContain('Connected with a warning');
  });

  it('times out after eight seconds and makes retry available', () => {
    vi.useFakeTimers(); const fixture = TestBed.createComponent(HealthPage); fixture.componentInstance.checkConnection();
    const request = http.expectOne('/api/health'); vi.advanceTimersByTime(8001); fixture.detectChanges();
    expect(request.cancelled).toBe(true); expect(fixture.componentInstance.issue()?.code).toBe('8-second timeout');
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(false);
  });
});
