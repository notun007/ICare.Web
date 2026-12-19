import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

export interface SignedInUser { userId: string; userName: string; homeBranchId: string | null; isProfilePreview?: boolean; }

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUser = signal<SignedInUser | null>(null);
  private checkedSession = false;
  private sessionRequest?: Promise<boolean>;
  readonly user = this.currentUser.asReadonly();

  async ensureSession(): Promise<boolean> {
    if (this.checkedSession) return this.currentUser() !== null;
    return this.sessionRequest ??= this.restoreSession();
  }

  private async restoreSession(): Promise<boolean> {
    try {
      const user = await firstValueFrom(this.http.get<SignedInUser>('/api/auth/session').pipe(timeout(10_000)));
      this.currentUser.set(user);
      return true;
    } catch { this.currentUser.set(null); return false; }
    finally { this.checkedSession = true; }
  }

  async login(userId: string, password: string): Promise<void> {
    this.currentUser.set(null);
    const user = await firstValueFrom(this.http.post<SignedInUser>('/api/auth/login',
      { userId: userId.trim(), password }, { headers: { 'X-ICare-Request': '1' } }).pipe(timeout(65_000)));
    this.currentUser.set(user);
    this.checkedSession = true;
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/logout', {}, { headers: { 'X-ICare-Request': '1' } }).pipe(timeout(10_000)));
    this.currentUser.set(null);
    this.checkedSession = true;
  }
}
