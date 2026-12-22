import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, TimeoutError, finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { AuthorizationLogRow, DEFAULT_FILTERS, LOG_COLUMNS } from './authorization-log.models';
import { AuthorizationLogFunction, AuthorizationLogFunctionsService } from './authorization-log-functions.service';
import { AuthorizationLogsService } from './authorization-logs.service';
import { BranchInfo, BranchesService } from './branches.service';

@Component({
  selector: 'app-authorization-logs-page',
  imports: [ReactiveFormsModule, DatePipe, RouterLink],
  templateUrl: './authorization-logs-page.html',
  styleUrl: './authorization-logs-page.scss',
})
export class AuthorizationLogsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly branchApi = inject(BranchesService);
  private readonly matchingBranchIds = signal<string[]>([]);
  private readonly branchDirectory = signal<Map<string, BranchInfo> | null>(null);
  readonly branches = computed(() => this.matchingBranchIds().map(branchId =>
    this.branchDirectory()?.get(branchId) ?? { branchId, branchName: branchId }));
  readonly branchNamesLoading = signal(false);
  readonly branchError = signal('');
  private readonly functionApi = inject(AuthorizationLogFunctionsService);
  readonly functions = signal<AuthorizationLogFunction[]>([]);
  readonly functionsLoading = signal(false);
  readonly functionError = signal('');
  readonly sampleFunctions = signal(false);
  private readonly api = inject(AuthorizationLogsService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private functionRequest?: Subscription;
  private activeFunctionId = '';
  private readonly collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly validators = [Validators.required, Validators.maxLength(128), Validators.pattern(/\S/)];
  readonly filters = this.fb.group({
    branchId: [{ value: DEFAULT_FILTERS.branchId ?? '', disabled: true }, Validators.maxLength(128)],
    functionId: [DEFAULT_FILTERS.functionId, this.validators],
  });
  readonly columns = LOG_COLUMNS;
  readonly gridColumns = ['branchId', 'functionNm', 'userId', 'accountNumber', 'remarks', 'makeDt', 'makeBy']
    .map(key => LOG_COLUMNS.find(column => column.key === key)!);
  readonly rows = signal<AuthorizationLogRow[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly sampleData = signal(false);
  readonly error = signal('');
  readonly gridErrorStatus = signal<number | null>(null);
  readonly authorizing = signal(false);
  readonly authorizationMessage = signal('');
  readonly authorizationDetails = signal('');
  readonly authorizationFailed = signal(false);
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly selected = signal<AuthorizationLogRow | null>(null);
  readonly selectedRows = signal<ReadonlySet<AuthorizationLogRow>>(new Set());
  readonly sort = signal<{ key: keyof AuthorizationLogRow; direction: 'asc' | 'desc' } | null>(null);
  readonly filteredRows = computed(() => {
    const term = this.search().trim().toLocaleLowerCase();
    const matches = this.rows().filter(row => !term || this.columns.some(column =>
      String(row[column.key] ?? '').toLocaleLowerCase().includes(term)));
    const sort = this.sort();
    if (sort) matches.sort((a, b) => {
      const left = a[sort.key], right = b[sort.key];
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return this.collator.compare(left, right) * (sort.direction === 'asc' ? 1 : -1);
    });
    return matches;
  });
  readonly selectionState = computed(() => {
    const matchingRows = this.filteredRows();
    const selectedRows = this.selectedRows();
    const selectedCount = matchingRows.filter(row => selectedRows.has(row)).length;
    return selectedCount === 0 ? 'none' : selectedCount === matchingRows.length ? 'all' : 'some';
  });
  readonly authorizationParameters = computed(() => {
    const rows = [...this.selectedRows()];
    if (!rows.length) return 'Select one or more grid records to inspect the authorization parameters.';
    const functionId = this.filters.controls.functionId.value;
    const authorizerId = this.auth.user()?.userId ?? '<authenticated session user>';
    return rows.map((row, index) => {
      const heading = `Record ${index + 1} · Function ${functionId}`;
      const grant = [
        'IS_SECURITY.fsp_sms_grant_roles_auto_auth_i',
        `psecu_admin_id1    = ${authorizerId}`,
        `psecu_admin_id2    = ${authorizerId}`,
        `puser_id           = ${row.userId ?? '<missing>'}`,
        'prole_name         = ALL_TRX',
        'pverification_flag = 1',
        `pqueue_id          = ${functionId === '0633011' ? '<new GUID generated by API>' : row.queueId ?? '<missing>'}`,
        'pstatus            = OUT',
      ];
      if (functionId === '0633011') return [heading,
        'is_admin.authorize_is_sms_nft_auth_dec',
        `puser_id   = ${authorizerId}`,
        `pbranch_id = ${row.branchId ?? '<missing>'}`,
        `pqueue_id  = ${row.queueId ?? '<missing>'}`,
        'pauthdecln = A',
        `puserid2   = ${authorizerId}`,
        'perrorcode = OUT',
        'perrormsg  = OUT',
        '',
        'When perrorcode is 0 or NULL',
        'IS_ADMIN.fsp_check_sms_log_authorized',
        `pbranch_id          = ${row.branchId ?? '<missing>'}`,
        `pqueue_id           = ${row.queueId ?? '<missing>'}`,
        `pfunction_id        = ${functionId}`,
        'pprimary_table_flag = 1',
        'pstatus             = OUT',
        '',
        'Only when verification pstatus = 1',
        ...grant,
      ].join('\n');
      if (functionId === '0633010') return [heading, ...grant].join('\n');
      return `${heading}\nNo authorization procedure is configured for this function.`;
    }).join('\n\n');
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredRows().length / this.pageSize())));
  readonly pageRows = computed(() => this.filteredRows().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly rangeStart = computed(() => this.filteredRows().length ? (this.page() - 1) * this.pageSize() + 1 : 0);
  readonly rangeEnd = computed(() => Math.min(this.page() * this.pageSize(), this.filteredRows().length));

  ngOnInit(): void {
    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
    this.loadFunctions();
    this.loadBranchNames();
  }

  branchDisplayName(branch: BranchInfo): string {
    const name = branch.branchName.trim();
    const suffix = name.startsWith(branch.branchId) ? name.slice(branch.branchId.length).trimStart() : '';
    const displayName = suffix.startsWith('-') ? suffix.slice(1).trimStart() : name;
    return displayName && displayName !== branch.branchId ? `${displayName} - ${branch.branchId}` : branch.branchId;
  }

  loadBranchNames(): void {
    if (this.branchDirectory() || this.branchNamesLoading()) return;
    this.branchNamesLoading.set(true);
    this.branchError.set('');
    this.branchApi.getBranches().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.branchNamesLoading.set(false)),
    ).subscribe({
      next: result => this.branchDirectory.set(new Map(result.items.map(branch => [branch.branchId, branch]))),
      error: () => this.branchError.set('Branch names are unavailable. You can still select a branch by ID.'),
    });
  }

  loadFunctions(): void {
    this.functionRequest?.unsubscribe();
    const functionId = this.filters.controls.functionId;
    const selectedId = functionId.value;
    this.functions.set([]); this.functionError.set(''); this.sampleFunctions.set(false);
    functionId.setValue('', { emitEvent: false });
    functionId.disable({ emitEvent: false });
    this.functionsLoading.set(true);
    this.functionRequest = this.functionApi.getFunctions().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.functionsLoading.set(false);
      if (this.functions().length) functionId.enable({ emitEvent: false });
    })).subscribe({
      next: result => {
        this.functions.set(result.items); this.sampleFunctions.set(result.isSampleData);
        functionId.setValue(result.items.some(item => item.functionId === selectedId) ? selectedId : '',
          { emitEvent: false });
      },
      error: () => this.functionError.set('Cannot load the function list. Try again or contact support.'),
    });
  }

  load(): void {
    this.clearResults();
    const functionId = this.filters.controls.functionId.value;
    if (functionId !== this.activeFunctionId) {
      this.activeFunctionId = functionId;
      this.filters.controls.branchId.reset('', { emitEvent: false });
      this.updateMatchingBranches([]);
    }
    const branchId = this.filters.controls.branchId.value;
    if (this.filters.invalid || this.functionsLoading()
        || !this.functions().some(item => item.functionId === functionId)
        || (branchId && !this.branches().some(branch => branch.branchId === branchId))) return;
    this.loading.set(true);
    this.request = this.api.getLogs({ branchId, functionId }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: result => {
          if (!branchId) {
            this.updateMatchingBranches(result.items);
          }
          this.rows.set(result.items); this.sampleData.set(result.isSampleData); this.loaded.set(true);
        },
        error: (error: unknown) => {
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          this.gridErrorStatus.set(status);
          switch (status) {
            case 400: this.error.set('Check the selected function and branch.'); break;
            case 401: this.error.set('Your session has expired. Sign in again to load authorization logs.'); break;
            case 403: this.error.set('You do not have permission to load authorization logs. Contact your administrator.'); break;
            case 503: this.error.set('The database could not return authorization logs. Try again or contact support.'); break;
            case 0: this.error.set(error instanceof TimeoutError
              ? 'The authorization log request timed out. Try again.'
              : 'Cannot reach the authorization logs API. Check the connection and try again.'); break;
            default: this.error.set(`Cannot load authorization logs (HTTP ${status}). Try again or contact support.`);
          }
        },
      });
  }
  private updateMatchingBranches(rows: AuthorizationLogRow[]): void {
    const ids = new Set<string>();
    for (const row of rows) {
      const id = row.branchId?.trim();
      if (id) ids.add(id);
    }
    this.matchingBranchIds.set([...ids].sort(this.collator.compare));
    const branch = this.filters.controls.branchId;
    if (ids.size) branch.enable({ emitEvent: false });
    else branch.disable({ emitEvent: false });
  }
  private clearResults(): void {
    this.request?.unsubscribe();
    this.rows.set([]); this.selected.set(null); this.loaded.set(false); this.error.set(''); this.gridErrorStatus.set(null);
    this.selectedRows.set(new Set());
    this.sampleData.set(false); this.page.set(1);
  }
  setSelectedRows(rows: readonly AuthorizationLogRow[], checked: boolean): void {
    this.selectedRows.update(previous => {
      const selection = new Set(previous);
      for (const row of rows) {
        if (checked) selection.add(row);
        else selection.delete(row);
      }
      return selection;
    });
  }
  authorize(dialog: HTMLDialogElement): void {
    if (!dialog.open || this.loading() || this.authorizing()) return;
    dialog.close();
    const rows = [...this.selectedRows()];
    const functionId = this.filters.controls.functionId.value;
    if (!rows.length || !functionId || this.authorizing()) return;
    this.authorizationMessage.set('');
    this.authorizationDetails.set('');
    this.authorizationFailed.set(false);
    this.authorizing.set(true);
    this.api.authorize(functionId, rows).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.authorizing.set(false)),
    ).subscribe({
      next: result => {
        this.authorizationFailed.set(result.failed > 0);
        this.authorizationMessage.set(result.failed
          ? `${result.succeeded} of ${result.total} records authorized. ${result.failed} failed.`
          : `${result.succeeded} record${result.succeeded === 1 ? '' : 's'} authorized successfully.`);
        this.authorizationDetails.set(result.results.filter(outcome => !outcome.success).map(outcome => {
          const diagnostics = [
            outcome.grantStage ?? null,
            outcome.grantCode ?? null,
            outcome.grantQueueId && outcome.grantQueueId !== outcome.queueId
              ? `grant queue ${outcome.grantQueueId}` : null,
            outcome.errorCode ? `error code ${outcome.errorCode}` : null,
            outcome.status ? `status ${outcome.status}` : null,
          ].filter(value => value !== null).join(', ');
          return `Queue ${outcome.queueId}: ${outcome.message}${diagnostics ? ` (${diagnostics})` : ''}`;
        }).join('\n'));
        this.load();
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        this.authorizationFailed.set(true);
        const trace = error instanceof HttpErrorResponse ? error.error?.traceId : null;
        const diagnostics = [
          error instanceof TimeoutError ? 'Request timed out'
            : status ? `HTTP ${status}` : 'No HTTP response',
          `Queue IDs: ${rows.map(row => row.queueId).join(', ')}`,
          typeof trace === 'string' && /^[a-zA-Z0-9:._-]{1,128}$/.test(trace) ? `Trace ID: ${trace}` : null,
        ];
        this.authorizationDetails.set(diagnostics.filter(Boolean).join('\n'));
        this.authorizationMessage.set(status === 400
          ? 'Check the selected records and refresh the pending grid.'
          : status === 401 ? 'Your session has expired. Sign in again before authorizing records.'
            : status === 403 ? 'You do not have permission to authorize these records.'
              : 'Authorization result unknown. Verify the queue and role status before resubmitting.');
      },
    });
  }
  cancel(): void { this.request?.unsubscribe(); this.error.set('Request cancelled. Change a filter to load records again.'); }
  setSearch(value: string): void { this.search.set(value); this.page.set(1); }
  setPageSize(value: string): void { this.pageSize.set(Number(value)); this.page.set(1); }
  sortBy(key: keyof AuthorizationLogRow): void {
    const current = this.sort();
    this.sort.set({ key, direction: current?.key === key && current.direction === 'asc' ? 'desc' : 'asc' });
    this.page.set(1);
  }
  sortDirection(key: keyof AuthorizationLogRow): 'ascending' | 'descending' | 'none' {
    const sort = this.sort();
    return sort?.key !== key ? 'none' : sort.direction === 'asc' ? 'ascending' : 'descending';
  }
  previousPage(): void { this.page.update(value => Math.max(1, value - 1)); }
  nextPage(): void { this.page.update(value => Math.min(this.pageCount(), value + 1)); }
}

