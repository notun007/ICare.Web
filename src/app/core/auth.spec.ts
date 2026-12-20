import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { AuthService, SignedInUser } from './auth.service';
import { safeReturnUrl } from './auth.guard';
import { routes } from '../app.routes';
import { LoginPage } from '../features/login/login-page';
import { WorkspaceShell } from '../layout/workspace-shell';
import { authInterceptor } from './auth.interceptor';

const user: SignedInUser = { userId: 'Case.User', userName: 'Test User', homeBranchId: '0001' };
const sessionResponse = () => ({ ...user, accessToken: 'test-token', expiresAtUtc: new Date(Date.now() + 60_000).toISOString() });
describe('API login and session navigation', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService);
    const session = auth.ensureSession();
    http.expectOne('/api/auth/session').flush({}, { status: 401, statusText: 'Unauthorized' });
    await session;
  });
  afterEach(() => http.verify());

  it('redirects unauthenticated workspace visits to login', async () => {
    const harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/health');
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fhealth');
    http.expectNone('/api/health');
  });

  it('sends credentials only to login and navigates only after server success', async () => {
    const harness = await RouterTestingHarness.create(); const page = await harness.navigateByUrl('/login', LoginPage);
    await page.login(); http.expectNone('/api/auth/login');
    page.form.setValue({ userId: ' Case.User ', password: ' supplied password ' });
    const submit = page.login();
    const request = http.expectOne('/api/auth/login');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('X-ICare-Request')).toBe('1');
    expect(request.request.body).toEqual({ userId: 'Case.User', password: ' supplied password ' });
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(page.form.controls.password.value).toBe('');
    request.flush(sessionResponse()); await submit; harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/home');
    expect(auth.user()).toEqual(user);
    expect(harness.routeNativeElement?.textContent).toContain('Welcome to iCare.');
  });

  it('keeps the user on login when database or password verification is unavailable', async () => {
    const harness = await RouterTestingHarness.create(); const page = await harness.navigateByUrl('/login', LoginPage);
    page.form.setValue({ userId: 'Case.User', password: 'password' }); const submit = page.login();
    http.expectOne('/api/auth/login').flush({ detail: 'PRIVATE ERROR' }, { status: 503, statusText: 'Unavailable' });
    await submit;
    expect(page.error()).toContain('Login is unavailable'); expect(page.error()).not.toContain('PRIVATE ERROR');
    expect(auth.user()).toBeNull(); expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('handles invalid credentials without granting a session', async () => {
    const harness = await RouterTestingHarness.create(); const page = await harness.navigateByUrl('/login', LoginPage);
    page.form.setValue({ userId: 'Case.User', password: 'wrong' }); const submit = page.login();
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' }); await submit;
    expect(page.error()).toBe('User Id or password is incorrect.'); expect(auth.user()).toBeNull();
  });

  it('signs out through the server and prevents subsequent protected navigation', async () => {
    const signingIn = auth.login('Case.User', 'password'); http.expectOne('/api/auth/login').flush(sessionResponse()); await signingIn;
    const harness = await RouterTestingHarness.create(); const shell = await harness.navigateByUrl('/home', WorkspaceShell);
    const signingOut = shell.logout();
    const request = http.expectOne('/api/auth/logout');
    expect(request.request.method).toBe('POST'); request.flush(null); await signingOut;
    expect(auth.user()).toBeNull(); expect(auth.accessToken()).toBeNull(); expect(TestBed.inject(Router).url).toBe('/login');
    await harness.navigateByUrl('/home'); expect(TestBed.inject(Router).url).toContain('/login');
  });

  it('restores the user from the server session rather than browser storage', async () => {
    const freshAuth = TestBed.runInInjectionContext(() => new AuthService());
    const restoring = freshAuth.ensureSession(); http.expectOne('/api/auth/session').flush(sessionResponse());
    expect(await restoring).toBe(true); expect(freshAuth.user()).toEqual(user);
  });

  it('opens Home and labels a server-issued profile preview session', async () => {
    const harness = await RouterTestingHarness.create(); const page = await harness.navigateByUrl('/login', LoginPage);
    page.form.setValue({ userId: 'Case.User', password: 'not-verified' }); const submit = page.login();
    http.expectOne('/api/auth/login').flush({ ...sessionResponse(), isProfilePreview: true }); await submit; harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/home');
    expect(harness.routeNativeElement?.textContent).toContain('Profile preview');
    expect(harness.routeNativeElement?.textContent).toContain('Welcome to iCare.');
  });
  it('adds the bearer header to ICare requests only and clears a rejected token', async () => {
    const signingIn = auth.login('Case.User', 'password');
    http.expectOne('/api/auth/login').flush(sessionResponse());
    await signingIn;
    const client = TestBed.inject(HttpClient);
    for (const url of ['/api/health', 'https://example.test/api/branches', '/api/../other']) {
      client.get(url).subscribe();
      const request = http.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush({});
    }
    client.get('/api/branches').subscribe({ error: () => {} });
    const request = http.expectOne('/api/branches');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.accessToken()).toBeNull();
  });
  it('keeps return navigation inside known workspace routes', () => {
    for (const destination of ['https://example.com', '//example.com', '/login', '/unknown', null]) expect(safeReturnUrl(destination)).toBe('/home');
    expect(safeReturnUrl('/authorization-logs?branchId=0001')).toBe('/authorization-logs?branchId=0001');
  });
});
