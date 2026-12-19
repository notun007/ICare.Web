import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HealthPage as App } from './features/health/health-page';

describe('iCare.Web API connection', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows the workspace without making a database or API request on load', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Welcome to iCare.');
    expect(fixture.componentInstance.state()).toBe('idle');
    http.expectNone('/api/health');
  });

  it('renders the real API health contract after the user checks the connection', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.nativeElement.querySelector('button').click();
    http.expectOne('/api/health').flush({ status: 'Healthy', service: 'ICare.Api', timestamp: '2026-12-18T00:00:00Z' });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Connected');
    expect(fixture.nativeElement.textContent).toContain('ICare.Api');
    expect(fixture.nativeElement.textContent).toContain('Healthy');
  });

  it('shows a recoverable error without displaying server error details', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.componentInstance.checkConnection();
    http.expectOne('/api/health').flush({ detail: 'private server detail' }, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Start ICare.Api');
    expect(fixture.nativeElement.textContent).not.toContain('private server detail');
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(false);
  });
});
