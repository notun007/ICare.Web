import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, finalize } from 'rxjs';
import { AuthorizationLogRow, DEFAULT_FILTERS, LOG_COLUMNS } from './authorization-log.models';
import { AuthorizationLogFunction, AuthorizationLogFunctionsService } from './authorization-log-functions.service';
import { AuthorizationLogsService } from './authorization-logs.service';
import { BranchInfo, BranchesService } from './branches.service';

@Component({
  selector: 'app-authorization-logs-page',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './authorization-logs-page.html',
  styleUrl: './authorization-logs-page.scss',
})
export class AuthorizationLogsPage implements OnInit {
  private readonly branchApi = inject(BranchesService);
  readonly branches = signal<BranchInfo[]>([]);
  readonly branchesLoading = signal(false);
  readonly branchError = signal('');
  readonly sampleBranches = signal(false);
  private readonly functionApi = inject(AuthorizationLogFunctionsService);
  readonly functions = signal<AuthorizationLogFunction[]>([]);
  readonly functionsLoading = signal(false);
  readonly functionError = signal('');
  readonly sampleFunctions = signal(false);
  private readonly api = inject(AuthorizationLogsService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private functionRequest?: Subscription;
  private readonly collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly validators = [Validators.required, Validators.maxLength(128), Validators.pattern(/\S/)];
  readonly filters = this.fb.group({
    branchId: [DEFAULT_FILTERS.branchId, this.validators], userId: [DEFAULT_FILTERS.userId, this.validators],
    functionId: [DEFAULT_FILTERS.functionId, this.validators], logStatus: [DEFAULT_FILTERS.logStatus, this.validators],
    verificationFlag: [DEFAULT_FILTERS.verificationFlag, this.validators],
  });
  readonly columns = LOG_COLUMNS;
  readonly rows = signal<AuthorizationLogRow[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly sampleData = signal(false);
  readonly error = signal('');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly selected = signal<AuthorizationLogRow | null>(null);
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
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredRows().length / this.pageSize())));
  readonly pageRows = computed(() => this.filteredRows().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly rangeStart = computed(() => this.filteredRows().length ? (this.page() - 1) * this.pageSize() + 1 : 0);
  readonly rangeEnd = computed(() => Math.min(this.page() * this.pageSize(), this.filteredRows().length));

  ngOnInit(): void { this.loadBranches(); }

  branchDisplayName(branch: BranchInfo): string {
    const name = branch.branchName.trim();
    if (!name.startsWith(branch.branchId)) return name;
    const remainder = name.slice(branch.branchId.length).trimStart();
    return remainder.startsWith('-') ? remainder.slice(1).trimStart() : name;
  }

  loadBranches(): void {
    if (this.branchesLoading()) return;
    const selectedId = this.filters.controls.branchId.value || DEFAULT_FILTERS.branchId;
    this.branchesLoading.set(true); this.branchError.set(''); this.branches.set([]); this.sampleBranches.set(false);
    this.filters.controls.branchId.setValue('');
    this.filters.controls.branchId.disable();
    this.branchApi.getBranches().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.branchesLoading.set(false);
      if (this.branches().length) this.filters.controls.branchId.enable();
    })).subscribe({
      next: result => {
        this.branches.set(result.items); this.sampleBranches.set(result.isSampleData);
        this.filters.controls.branchId.setValue(result.items.some(branch => branch.branchId === selectedId) ? selectedId : '');
        this.loadFunctions();
      },
      error: () => this.branchError.set('Cannot load the branch list. Try again or contact support.'),
    });
  }

  loadFunctions(): void {
    this.functionRequest?.unsubscribe();
    const values = this.filters.getRawValue();
    const selectedId = values.functionId || DEFAULT_FILTERS.functionId;
    this.functions.set([]); this.functionError.set(''); this.sampleFunctions.set(false);
    this.filters.controls.functionId.setValue('');
    this.filters.controls.functionId.disable();
    if (!values.branchId.trim()) return;
    this.functionsLoading.set(true);
    this.functionRequest = this.functionApi.getFunctions().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.functionsLoading.set(false);
      if (this.functions().length) this.filters.controls.functionId.enable();
    })).subscribe({
      next: result => {
        this.functions.set(result.items); this.sampleFunctions.set(result.isSampleData);
        this.filters.controls.functionId.setValue(
          result.items.some(item => item.functionId === selectedId) ? selectedId : '');
      },
      error: () => this.functionError.set('Cannot load the function list. Try again or contact support.'),
    });
  }

  canLoadRecords(): boolean {
    return !this.loading() && !this.branchesLoading() && !this.branchError()
      && !this.functionsLoading() && !this.functionError()
      && this.branches().some(branch => branch.branchId === this.filters.controls.branchId.value)
      && this.functions().some(item => item.functionId === this.filters.controls.functionId.value);
  }

  load(): void {
    this.filters.markAllAsTouched();
    if (this.filters.invalid || !this.canLoadRecords()) return;
    this.rows.set([]); this.selected.set(null); this.loaded.set(false); this.error.set('');
    this.sampleData.set(false); this.page.set(1); this.loading.set(true);
    const values = this.filters.getRawValue();
    const filters = { ...values, branchId: values.branchId.trim(), userId: values.userId.trim(),
      functionId: values.functionId.trim(), logStatus: values.logStatus.trim(), verificationFlag: values.verificationFlag.trim() };
    this.request = this.api.getLogs(filters).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: result => { this.rows.set(result.items); this.sampleData.set(result.isSampleData); this.loaded.set(true); },
        error: (error: unknown) => {
          this.error.set(error instanceof HttpErrorResponse && error.status === 400
            ? 'Check the five filter values and try again.'
            : error instanceof HttpErrorResponse && error.status === 503
              ? 'The database could not return authorization logs. Try again or contact support.'
              : 'Cannot load authorization logs. Check the API connection and try again.');
        },
      });
  }
  cancel(): void { this.request?.unsubscribe(); this.error.set('Request cancelled. You can load records again.'); }
  resetFilters(): void {
    const branchId = this.branches().some(branch => branch.branchId === DEFAULT_FILTERS.branchId) ? DEFAULT_FILTERS.branchId : '';
    this.filters.reset({ ...DEFAULT_FILTERS, branchId });
    this.loadFunctions();
  }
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

