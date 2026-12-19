import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { timeout } from 'rxjs';

export interface BranchInfo { branchId: string; branchName: string; }
export interface BranchListResult { items: BranchInfo[]; isSampleData: boolean; }

@Injectable({ providedIn: 'root' })
export class BranchesService {
  private readonly http = inject(HttpClient);
  getBranches() { return this.http.get<BranchListResult>('/api/branches').pipe(timeout(125_000)); }
}
