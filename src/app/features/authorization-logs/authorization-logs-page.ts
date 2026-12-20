import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, finalize, merge } from 'rxjs';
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
    branchId: [DEFAULT_FILTERS.branchId ?? '', Validators.maxLength(128)],
    functionId: [DEFAULT_FILTERS.functionId, this.validators],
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

  ngOnInit(): void {
    const { branchId, functionId } = this.filters.controls;
    merge(branchId.valueChanges, functionId.valueChanges).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
    this.loadBranches();
    this.loadFunctions();
  }

  branchDisplayName(branch: BranchInfo): string {
    const name = branch.branchName.trim();
    if (!name.startsWith(branch.branchId)) return name;
    const remainder = name.slice(branch.branchId.length).trimStart();
    return remainder.startsWith('-') ? remainder.slice(1).trimStart() : name;
  }

  loadBranches(): void {
    if (this.branchesLoading()) return;
    const branchId = this.filters.controls.branchId;
    const selectedId = branchId.value;
    this.branchesLoading.set(true); this.branchError.set(''); this.branches.set([]); this.sampleBranches.set(false);
    branchId.disable({ emitEvent: false });
    this.branchApi.getBranches().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.branchesLoading.set(false);
      branchId.enable({ emitEvent: false });
      if (!this.functionsLoading() && this.functions().length)
        this.filters.controls.functionId.enable({ emitEvent: false });
    })).subscribe({
      next: result => {
        this.branches.set(result.items); this.sampleBranches.set(result.isSampleData);
        if (selectedId && !result.items.some(branch => branch.branchId === selectedId)) {
          branchId.setValue('', { emitEvent: false });
          this.clearResults();
        }
      },
      error: () => {
        branchId.setValue('', { emitEvent: false });
        this.clearResults();
        this.branchError.set('Cannot load the branch list. You can still select a function.');
      },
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
      if (!this.branchesLoading() && this.functions().length) functionId.enable({ emitEvent: false });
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
    const { branchId, functionId } = this.filters.getRawValue();
    if (this.filters.invalid || this.functionsLoading() || this.branchesLoading()
        || !this.functions().some(item => item.functionId === functionId)
        || (branchId && !this.branches().some(branch => branch.branchId === branchId))) return;
    this.loading.set(true);
    this.request = this.api.getLogs({ branchId, functionId }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: result => { this.rows.set(result.items); this.sampleData.set(result.isSampleData); this.loaded.set(true); },
        error: (error: unknown) => {
          this.error.set(error instanceof HttpErrorResponse && error.status === 400
            ? 'Check the selected function and branch.'
            : error instanceof HttpErrorResponse && error.status === 503
              ? 'The database could not return authorization logs. Try again or contact support.'
              : 'Cannot load authorization logs. Check the API connection and try again.');
        },
      });
  }
  private clearResults(): void {
    this.request?.unsubscribe();
    this.rows.set([]); this.selected.set(null); this.loaded.set(false); this.error.set('');
    this.sampleData.set(false); this.page.set(1);
  }
  cancel(): void { this.request?.unsubscribe(); this.error.set('Request cancelled. Change a filter to load records again.'); }
  resetFilters(): void {
    const branchId = this.branches().some(branch => branch.branchId === DEFAULT_FILTERS.branchId) ? DEFAULT_FILTERS.branchId : '';
    this.filters.reset({ branchId, functionId: DEFAULT_FILTERS.functionId }, { emitEvent: false });
    this.clearResults();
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

