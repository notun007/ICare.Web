import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
  let initialBranchLookup: TestRequest | undefined;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AuthorizationLogsPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuthorizationLogsPage);
    fixture.detectChanges();
    // jsdom lacks the browser's modal dialog methods.
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    initialBranchLookup = http.expectOne('/api/branches');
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
  function flushBranchNames(): void {
    const lookups = initialBranchLookup ? [initialBranchLookup] : http.match('/api/branches');
    initialBranchLookup = undefined;
    for (const lookup of lookups) {
      lookup.flush({ items: [
        { branchId: '0001', branchName: '0001 - Main branch' },
        { branchId: '0002', branchName: 'Second branch' },
        { branchId: '9999', branchName: 'Unrelated branch' },
      ], isSampleData: false });
    }
  }
  async function load(rows: AuthorizationLogRow[], sample = false) {
    if (!fixture.componentInstance.filters.controls.functionId.value) changeFilter('functionId', '0633011');
    else fixture.componentInstance.load();
    request().flush({ items: rows, totalCount: rows.length, isSampleData: sample });
    flushBranchNames();
    await fixture.whenStable();
  }

  it('shows supplied defaults and waits for the user before requesting data', () => {
    expect(fixture.componentInstance.filters.getRawValue()).toEqual(DEFAULT_FILTERS);
    expect(fixture.nativeElement.querySelector('[aria-label="Authorization log filters"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Select a function to load records');
    expect(fixture.nativeElement.querySelector('select[formControlName="branchId"]').disabled).toBe(true);
    expect(initialBranchLookup?.request.method).toBe('GET');
    http.expectNone('/api/branches');
    http.expectNone(req => req.url.includes('authorization-logs'));
  });

  it('loads without a branch on function change and displays the selection column followed by the seven data columns', async () => {
    changeFilter('functionId', '0633012');
    const req = request();
    expect(req.request.params.keys()).toEqual(['functionId']);
    expect(req.request.params.get('functionId')).toBe('0633012');
    req.flush({ items: [{ ...makeRow(1), functionNm: 'Other Function', userId: 'sample.user', accountNumber: '00001234', remarks: '<script>alert("test")</script>' }], totalCount: 1, isSampleData: true });
    flushBranchNames();
    await fixture.whenStable();
    const headers = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('thead th button'));
    expect(headers.map(header => header.firstChild?.textContent?.trim())).toEqual([
      'Branch ID', 'Function name', 'User ID', 'Account No', 'Remarks', 'Made at', 'Made by',
    ]);
    const cells = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody td'));
    expect(cells.map(cell => cell.textContent?.trim())).toEqual([
      '', '0001', 'Other Function', 'sample.user', '00001234', '<script>alert("test")</script>', '01 Dec 2026, 10:00:00', '—',
    ]);
    expect(fixture.nativeElement.querySelector('thead th:first-child input[type="checkbox"]')).not.toBeNull();
    expect(cells[0].querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('thead th.user-id-column').textContent).toContain('User ID');
    expect(cells[3].classList.contains('user-id-column')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Sample data');
    expect(fixture.nativeElement.textContent).toContain('<script>alert("test")</script>');
    expect(fixture.nativeElement.querySelector('script')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('—');
    fixture.componentInstance.setSearch('00001234');
    expect(fixture.componentInstance.filteredRows().length).toBe(1);
    fixture.componentInstance.setSearch('sample.user');
    expect(fixture.componentInstance.filteredRows().length).toBe(1);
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
    expect(fixture.nativeElement.querySelectorAll('.details dt').length).toBe(25);
    expect(fixture.nativeElement.querySelector('main.workspace').classList.contains('has-details')).toBe(true);
    fixture.componentInstance.setSearch('');
    fixture.componentInstance.sortBy('queueId');
    expect(fixture.componentInstance.pageRows()[0].queueId).toBe('0030');
  });

  it('selects individual rows and all matching records across pages, and clears selection on reload', async () => {
    const rows = Array.from({ length: 30 }, (_, index) => makeRow(index + 1));
    await load(rows);
    const header = (): HTMLInputElement => fixture.nativeElement.querySelector('thead input[type="checkbox"]');
    const rowChecks = (): HTMLInputElement[] => Array.from(fixture.nativeElement.querySelectorAll('tbody input[type="checkbox"]'));

    rowChecks()[0].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.selectedRows().size).toBe(1);
    expect(header().indeterminate).toBe(true);
    expect(fixture.nativeElement.querySelector('.selection-count').textContent).toContain('1 selected');

    header().click();
    await fixture.whenStable();
    expect(header().checked).toBe(true);
    expect(fixture.componentInstance.selectedRows().size).toBe(30);
    fixture.componentInstance.nextPage();
    await fixture.whenStable();
    expect(rowChecks().every(checkbox => checkbox.checked)).toBe(true);

    fixture.componentInstance.setSearch('Unique remark');
    await fixture.whenStable();
    expect(header().checked).toBe(true);
    header().click();
    await fixture.whenStable();
    expect(fixture.componentInstance.selectedRows().size).toBe(29);
    expect(rowChecks()[0].checked).toBe(false);

    fixture.componentInstance.setSearch('');
    fixture.componentInstance.sortBy('queueId');
    await fixture.whenStable();
    expect(header().indeterminate).toBe(true);
    expect(rowChecks()[1].checked).toBe(false);
    header().click();
    await fixture.whenStable();
    header().click();
    await fixture.whenStable();
    expect(fixture.componentInstance.selectedRows().size).toBe(0);
    expect(rowChecks().every(checkbox => !checkbox.checked)).toBe(true);

    rowChecks()[0].click();
    await fixture.whenStable();
    await load([makeRow(1)]);
    expect(fixture.componentInstance.selectedRows().size).toBe(0);
    expect(rowChecks()[0].checked).toBe(false);
  });

  it('authorizes selected records as one batch and reloads the pending grid', async () => {
    const row = { ...makeRow(1), userId: 'target.user' };
    await load([row]);
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.authorize-button');
    expect(button.disabled).toBe(true);
    fixture.nativeElement.querySelector('tbody input[type="checkbox"]').click();
    await fixture.whenStable();
    expect(button.disabled).toBe(false);
    const parameters: HTMLTextAreaElement = fixture.nativeElement.querySelector('[aria-label="Authorization procedure parameters"]');
    expect(parameters.value).toContain('puser_id   = <authenticated session user>');
    expect(parameters.value).toContain('When perrorcode is 0 or NULL');
    expect(parameters.value).toContain('IS_ADMIN.fsp_check_sms_log_authorized');
    expect(parameters.value).toContain('pqueue_id           = 0001');
    expect(parameters.value).toContain('pprimary_table_flag = 1');
    expect(parameters.value).toContain('Only when verification pstatus = 1');
    const grant = parameters.value.split('IS_SECURITY.fsp_sms_grant_roles_auto_auth_i')[1];
    expect(grant).toContain('puser_id           = target.user');
    expect(grant).toContain('pqueue_id          = <new GUID generated by API>');
    expect(grant).not.toContain('0001');
    expect(parameters.value).toContain('pbranch_id = 0001');
    expect(parameters.value).toContain('pqueue_id  = 0001');
    expect(parameters.value).toContain('pauthdecln = A');

    button.click();
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain('target.user');
    http.expectNone('/api/authorization-logs/authorize');
    dialog.querySelector<HTMLButtonElement>('.secondary')!.click();
    expect(dialog.open).toBe(false);
    http.expectNone('/api/authorization-logs/authorize');
    button.click();
    dialog.querySelector<HTMLButtonElement>('.confirm-action')!.click();
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
    expect(button.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('progress[aria-label="Authorizing records"]')).toBeTruthy();
    const authorization = http.expectOne('/api/authorization-logs/authorize');
    expect(authorization.request.method).toBe('POST');
    expect(authorization.request.body).toEqual({ functionId: '0633011', records: [
      { branchId: '0001', queueId: '0001', userId: 'target.user' },
    ] });
    authorization.flush({ results: [
      { queueId: '0001', success: true, message: 'Authorized', errorCode: 0, status: null },
    ], total: 1, succeeded: 1, failed: 0 });
    request().flush({ items: [], totalCount: 0, isSampleData: false });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.authorization-message').textContent)
      .toContain('1 record authorized successfully');
    expect(fixture.nativeElement.querySelector('progress')).toBeNull();
    expect(fixture.componentInstance.selectedRows().size).toBe(0);
    expect(button.disabled).toBe(true);
  });

  it('shows the procedure message and output values for each failed authorization', async () => {
    const row = { ...makeRow(1), userId: 'test101072026' };
    await load([row]);
    fixture.nativeElement.querySelector('tbody input[type="checkbox"]').click();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('.authorize-button').click();
    fixture.nativeElement.querySelector('.confirm-action').click();
    http.expectOne('/api/authorization-logs/authorize').flush({ results: [
      { queueId: '0001', success: false, message: 'Procedure rejected the record', errorCode: 17, status: null },
    ], total: 1, succeeded: 0, failed: 1 });
    request().flush({ items: [row], totalCount: 1, isSampleData: false });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.authorization-message').textContent).toContain('0 of 1 records authorized');
    expect(fixture.nativeElement.querySelector('[aria-label="Authorization failure details"]').value)
      .toBe('Queue 0001: Procedure rejected the record (error code 17)');
  });

  it('distinguishes a failed role grant from its successful profile decision', async () => {
    await load([{ ...makeRow(1), userId: 'target.user' }]);
    fixture.nativeElement.querySelector('tbody input[type="checkbox"]').click();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('.authorize-button').click();
    fixture.nativeElement.querySelector('.confirm-action').click();
    http.expectOne('/api/authorization-logs/authorize').flush({ results: [
      { queueId: '0001', success: false, message: 'Profile authorized. Duplicate key.', errorCode: 0,
        status: null, grantStage: 'Insert role', grantCode: 'ORA-00001', grantQueueId: 'new-guid' },
    ], total: 1, succeeded: 0, failed: 1 });
    request().flush({ items: [], totalCount: 0, isSampleData: false });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[aria-label="Authorization failure details"]').value)
      .toBe('Queue 0001: Profile authorized. Duplicate key. (Insert role, ORA-00001, grant queue new-guid)');
  });

  it('shows the queue and trace for an ambiguous HTTP failure without exposing server details', async () => {
    await load([{ ...makeRow(1), userId: 'target.user' }]);
    fixture.nativeElement.querySelector('tbody input[type="checkbox"]').click();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('.authorize-button').click();
    fixture.nativeElement.querySelector('.confirm-action').click();
    http.expectOne('/api/authorization-logs/authorize').flush(
      { traceId: 'request:12', detail: 'PRIVATE' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.authorization-message').textContent).toContain('result unknown');
    expect(fixture.nativeElement.querySelector('[aria-label="Authorization failure details"]').value)
      .toBe('HTTP 500\nQueue IDs: 0001\nTrace ID: request:12');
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
    fixture.nativeElement.querySelector('.grid-error button').click();
    const retry = request();
    expect(retry.request.params.get('functionId')).toBe('0633011');
    retry.flush({ items: [makeRow(2)], totalCount: 1, isSampleData: false });
    await fixture.whenStable();
    expect(fixture.componentInstance.rows().length).toBe(1);
    expect(fixture.nativeElement.querySelector('.grid-error')).toBeNull();
  });

  it('provides a sign-in action when an expired session prevents a grid request', async () => {
    changeFilter('functionId', '0633011');
    request().flush({}, { status: 401, statusText: 'Unauthorized' });
    flushBranchNames();
    await fixture.whenStable();
    const alert: HTMLElement = fixture.nativeElement.querySelector('.grid-error');
    expect(alert.textContent).toContain('Your session has expired');
    expect(alert.querySelector('a')?.getAttribute('href')).toBe('/login?returnUrl=%2Fauthorization-logs');
    expect(alert.querySelector('button')).toBeNull();
  });

  it('cancels an in-flight request without issuing another request', async () => {
    changeFilter('functionId', '0633011');
    const req = request();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('progress[aria-label="Loading authorization logs"]')).toBeTruthy();
    fixture.nativeElement.querySelector('.empty button').click();
    expect(req.cancelled).toBe(true);
    expect(fixture.componentInstance.loading()).toBe(false);
    http.expectNone(request => request.url.includes('authorization-logs'));
  });

  it('lists only distinct branches from the function results and keeps the options when filtering by branch', async () => {
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select[formControlName="branchId"]');
    expect(select.value).toBe('');
    expect(select.getAttribute('aria-label')).toBe('Home Branch');
    await load([makeRow(1), makeRow(2), { ...makeRow(3), branchId: '0002' }]);
    expect(Array.from(select.options, option => option.value)).toEqual(['', '0001', '0002']);
    expect(select.options[1].textContent).toBe('Main branch - 0001');
    changeFilter('branchId', '0002');
    const req = request();
    expect(req.request.params.get('branchId')).toBe('0002');
    req.flush({ items: [{ ...makeRow(3), branchId: '0002' }], totalCount: 1, isSampleData: false });
    await fixture.whenStable();
    expect(Array.from(select.options, option => option.value)).toEqual(['', '0001', '0002']);
    changeFilter('branchId', '0001');
    const previous = request();
    changeFilter('branchId', '');
    expect(previous.cancelled).toBe(true);
    const allBranches = request();
    expect(allBranches.request.params.has('branchId')).toBe(false);
    changeFilter('functionId', '0633012');
    expect(allBranches.cancelled).toBe(true);
    const newFunction = request();
    expect(newFunction.request.params.get('functionId')).toBe('0633012');
    expect(newFunction.request.params.has('branchId')).toBe(false);
    await fixture.whenStable();
    expect(select.disabled).toBe(true);
    expect(Array.from(select.options, option => option.value)).toEqual(['']);
    newFunction.flush({ items: [{ ...makeRow(4), branchId: '0002' }], totalCount: 1, isSampleData: false });
    await fixture.whenStable();
    expect(Array.from(select.options, option => option.value)).toEqual(['', '0002']);
  });

  it('keeps matching branch IDs usable when the name lookup fails and retries names independently', async () => {
    changeFilter('functionId', '0633012');
    request().flush({ items: [makeRow(1)], totalCount: 1, isSampleData: false });
    initialBranchLookup!.flush({ detail: 'PRIVATE SERVICE ERROR' }, { status: 503, statusText: 'Unavailable' });
    initialBranchLookup = undefined;
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Branch names are unavailable');
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE SERVICE ERROR');
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select[formControlName="branchId"]');
    expect(select.options[1].textContent).toBe('0001');
    changeFilter('branchId', '0001');
    const grid = request();
    expect(grid.request.params.get('branchId')).toBe('0001');
    grid.flush({ items: [], totalCount: 0, isSampleData: false });
    fixture.nativeElement.querySelector('.branch-error button').click();
    flushBranchNames();
    await fixture.whenStable();
    expect(select.options[1].textContent).toBe('Main branch - 0001');
    expect(select.value).toBe('0001');
    http.expectNone(req => req.url === '/api/authorization-logs');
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

  it('disables the branch dropdown if the function has no matching branches', async () => {
    await load([]);
    expect(fixture.nativeElement.textContent).toContain('No branches have matching records');
    expect(fixture.nativeElement.querySelector('select[formControlName="branchId"]').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('select[formControlName="functionId"]').disabled).toBe(false);
  });});

