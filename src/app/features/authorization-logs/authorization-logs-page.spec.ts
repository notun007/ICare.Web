import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthorizationLogsPage } from './authorization-logs-page';
import { AuthorizationLogRow, DEFAULT_FILTERS, LOG_COLUMNS } from './authorization-log.models';

function makeRow(index: number): AuthorizationLogRow {
  const row = Object.fromEntries(LOG_COLUMNS.map(column => [column.key, null])) as unknown as AuthorizationLogRow;
  return { ...row, branchId: '0001', queueId: String(index).padStart(4, '0'), functionId: '0633011',
    oldValue: null, newValue: index === 1 ? '<script>alert("test")</script>' : 'Updated value',
    makeDt: '2026-12-01T10:00:00', logStatus: 'U', remarks: index === 2 ? 'Unique remark' : 'Sample test row' };
}

describe('Authorization logs', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AuthorizationLogsPage>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AuthorizationLogsPage],
      providers: [provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuthorizationLogsPage);
    fixture.detectChanges();
    http.expectOne('/api/branches').flush({ items: [{ branchId: '0001', branchName: '0001 - Main branch' }, { branchId: '0002', branchName: 'Second branch' }], isSampleData: false });
    http.expectOne(req => req.url === '/api/authorization-log-functions' && req.params.keys().length === 0)
      .flush({ items: [{ functionId: '0633011', functionName: 'Authorization Log' },
        { functionId: '0633012', functionName: 'Other Function' }], isSampleData: false });
    await fixture.whenStable();
  });
  afterEach(() => { http.verify(); fixture.destroy(); });

  function request() {
    return http.expectOne(req => req.url === '/api/authorization-logs');
  }
  function changeFilter(name: 'branchId' | 'functionId', value: string): void {
    const select: HTMLSelectElement = fixture.nativeElement.querySelector(`select[formControlName="${name}"]`);
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }
  async function load(rows: AuthorizationLogRow[], sample = false) {
    if (!fixture.componentInstance.filters.controls.functionId.value) changeFilter('functionId', '0633011');
    else fixture.componentInstance.load();
    request().flush({ items: rows, totalCount: rows.length, isSampleData: sample });
    await fixture.whenStable();
  }

  it('shows supplied defaults and waits for the user before requesting data', () => {
    expect(fixture.componentInstance.filters.getRawValue()).toEqual(DEFAULT_FILTERS);
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Authorization logs');
    expect(fixture.nativeElement.textContent).toContain('Select a function to load records');
    http.expectNone(req => req.url.includes('authorization-logs'));
  });

  it('loads on function change, sends only the two selection filters and displays all columns as text', async () => {
    changeFilter('functionId', '0633012');
    const req = request();
    expect(req.request.params.keys().sort()).toEqual(['branchId', 'functionId']);
    expect(req.request.params.get('branchId')).toBe('0001');
    expect(req.request.params.get('functionId')).toBe('0633012');
    req.flush({ items: [makeRow(1)], totalCount: 1, isSampleData: true });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('thead th').length).toBe(24);
    expect(fixture.nativeElement.querySelectorAll('tbody td').length).toBe(24);
    expect(fixture.nativeElement.textContent).toContain('Sample data');
    expect(fixture.nativeElement.textContent).toContain('<script>alert("test")</script>');
    expect(fixture.nativeElement.querySelector('script')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('—');
  });

  it('requires a function and omits branchId when no branch is selected', async () => {
    changeFilter('functionId', '');
    changeFilter('branchId', '');
    http.expectNone(req => req.url.includes('authorization-logs'));
    changeFilter('functionId', '0633011');
    const req = request();
    expect(req.request.params.keys()).toEqual(['functionId']);
    req.flush({ items: [], totalCount: 0, isSampleData: false });
    await fixture.whenStable();
  });

  it('paginates, sorts and searches only the loaded dataset, then shows full record details', async () => {
    await load(Array.from({ length: 30 }, (_, index) => makeRow(index + 1)));
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(25);
    fixture.componentInstance.nextPage();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(5);
    expect(fixture.componentInstance.rangeStart()).toBe(26);
    fixture.componentInstance.setSearch('Unique remark');
    fixture.componentInstance.sortBy('queueId');
    await fixture.whenStable();
    expect(fixture.componentInstance.page()).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(1);
    fixture.nativeElement.querySelector('tbody button').click();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.details').textContent).toContain('0002');
    expect(fixture.nativeElement.querySelectorAll('.details dt').length).toBe(23);
    fixture.componentInstance.setSearch('');
    fixture.componentInstance.sortBy('queueId');
    expect(fixture.componentInstance.pageRows()[0].queueId).toBe('0030');
  });

  it('distinguishes an empty procedure result from no client-side search matches', async () => {
    await load([]);
    expect(fixture.nativeElement.textContent).toContain('No authorization logs found');
    await load([makeRow(1)]);
    fixture.componentInstance.setSearch('missing-result');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No search matches');
    fixture.nativeElement.querySelector('.empty button').click();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('shows a sanitized database error, clears old rows and allows retry', async () => {
    await load([makeRow(1)]);
    fixture.componentInstance.load();
    request().flush({ detail: 'PRIVATE ORACLE DETAILS' }, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('database could not return');
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE ORACLE DETAILS');
    expect(fixture.componentInstance.rows()).toEqual([]);
    expect(fixture.componentInstance.loading()).toBe(false);
    await load([makeRow(2)]);
    expect(fixture.componentInstance.rows().length).toBe(1);
  });

  it('cancels an in-flight request and resets filters without issuing another request', async () => {
    changeFilter('functionId', '0633011');
    const req = request();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Loading authorization logs');
    fixture.nativeElement.querySelector('.empty button').click();
    expect(req.cancelled).toBe(true);
    expect(fixture.componentInstance.loading()).toBe(false);
    fixture.componentInstance.filters.controls.branchId.setValue('9999');
    fixture.componentInstance.resetFilters();
    await fixture.whenStable();
    expect(fixture.componentInstance.filters.getRawValue()).toEqual(DEFAULT_FILTERS);
    http.expectNone(request => request.url.includes('authorization-logs'));
  });

  it('binds branch names to IDs, preserves the supplied default and sends the selected branch ID', async () => {
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select[formControlName="branchId"]');
    expect(select.value).toBe('0001');
    expect(select.getAttribute('aria-label')).toBe('Home Branch');
    expect(select.options[1].textContent).toBe('Main branch - 0001');
    changeFilter('functionId', '0633011');
    const previous = request();
    select.value = '0002'; select.dispatchEvent(new Event('change'));
    expect(previous.cancelled).toBe(true);
    const req = request();
    expect(req.request.params.get('branchId')).toBe('0002');
    changeFilter('branchId', '');
    expect(req.cancelled).toBe(true);
    const allBranches = request();
    expect(allBranches.request.params.has('branchId')).toBe(false);
    allBranches.flush({ items: [makeRow(2)], totalCount: 1, isSampleData: false });
    changeFilter('functionId', '');
    await fixture.whenStable();
    expect(fixture.componentInstance.rows()).toEqual([]);
    http.expectNone('/api/authorization-logs');
  });

  it('handles branch service failure, permits function-only requests and supports retry', async () => {
    fixture.componentInstance.loadBranches();
    http.expectOne('/api/branches').flush({ detail: 'PRIVATE SERVICE ERROR' }, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Cannot load the branch list');
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE SERVICE ERROR');
    changeFilter('functionId', '0633012');
    const grid = request();
    expect(grid.request.params.has('branchId')).toBe(false);
    grid.flush({ items: [], totalCount: 0, isSampleData: false });
    fixture.nativeElement.querySelector('.branch-error button').click();
    http.expectOne('/api/branches').flush({ items: [{ branchId: '0001', branchName: 'Main branch' }], isSampleData: true });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Sample branch list');
    expect(fixture.componentInstance.filters.controls.branchId.value).toBe('');
  });

  it('binds FUNCTION_ID as the Function value and FUNCTION_NM as its text', async () => {
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select[formControlName="functionId"]');
    expect(select.getAttribute('aria-label')).toBe('Function');
    expect(select.value).toBe('');
    expect(select.options[1].value).toBe('0633011');
    expect(select.options[1].textContent).toBe('Authorization Log');

    changeFilter('functionId', '0633011');
    const req = request();
    expect(req.request.params.get('functionId')).toBe('0633011');
    req.flush({ items: [], totalCount: 0, isSampleData: false });
    await fixture.whenStable();
  });

  it('handles function-list failure, prevents loading logs and supports retry', async () => {
    fixture.componentInstance.loadFunctions();
    http.expectOne(req => req.url === '/api/authorization-log-functions')
      .flush({ detail: 'PRIVATE DATABASE ERROR' }, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Cannot load the function list');
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE DATABASE ERROR');
    expect(fixture.nativeElement.querySelector('select[formControlName="functionId"]').disabled).toBe(true);
    fixture.componentInstance.load();
    http.expectNone(req => req.url === '/api/authorization-logs');

    const retry = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.branch-error button'))
      .find(button => button.textContent?.includes('Retry functions'))!;
    retry.click();
    http.expectOne(req => req.url === '/api/authorization-log-functions')
      .flush({ items: [{ functionId: '0633011', functionName: 'Authorization Log' }], isSampleData: false });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('select[formControlName="functionId"]').value).toBe('');
    expect(fixture.nativeElement.querySelector('select[formControlName="functionId"]').disabled).toBe(false);
  });

  it('does not invent a default branch when it is absent and handles an empty branch list', async () => {
    fixture.componentInstance.loadBranches();
    http.expectOne('/api/branches').flush({ items: [{ branchId: '0099', branchName: 'Other branch' }], isSampleData: false });
    await fixture.whenStable();
    expect(fixture.componentInstance.filters.controls.branchId.value).toBe('');
    fixture.componentInstance.resetFilters();
    expect(fixture.componentInstance.filters.controls.branchId.value).toBe('');
    fixture.componentInstance.loadBranches();
    http.expectOne('/api/branches').flush({ items: [], isSampleData: false });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No branches are available');
    expect(fixture.nativeElement.querySelector('select[formControlName="functionId"]').disabled).toBe(false);
  });});

