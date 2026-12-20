import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

export interface SignedInUser { userId: string; userName: string; homeBranchId: string | null; isProfilePreview?: boolean; }
interface AuthenticatedSession extends SignedInUser {
  accessToken: string;
  expiresAtUtc: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUser = signal<SignedInUser | null>(null);
  private checkedSession = false;
  private sessionRequest?: Promise<boolean>;
  private token: string | null = null;
  private expiresAt = 0;
  readonly user = this.currentUser.asReadonly();

  async ensureSession(): Promise<boolean> {
    if (this.checkedSession) return this.accessToken() !== null;
    return this.sessionRequest ??= this.restoreSession().finally(() => { this.sessionRequest = undefined; });
  }

  accessToken(): string | null {
    if (this.token && this.expiresAt <= Date.now()) this.clearSession();
    return this.token;
  }

  invalidateToken(token: string): void {
    if (token === this.token) this.clearSession();
  }

  private async restoreSession(): Promise<boolean> {
    try {
      const session = await firstValueFrom(this.http.get<AuthenticatedSession>('/api/auth/session').pipe(timeout(10_000)));
      this.acceptSession(session);
      return true;
    } catch { this.clearSession(); return false; }
    finally { this.checkedSession = true; }
  }

  async login(userId: string, password: string): Promise<void> {
    this.clearSession();
    const session = await firstValueFrom(this.http.post<AuthenticatedSession>('/api/auth/login',
      { userId: userId.trim(), password }, { headers: { 'X-ICare-Request': '1' } }).pipe(timeout(165_000)));
    this.acceptSession(session);
    this.checkedSession = true;
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/logout', {}, { headers: { 'X-ICare-Request': '1' } }).pipe(timeout(10_000)));
    this.clearSession();
    this.checkedSession = true;
  }

  private acceptSession(session: AuthenticatedSession): void {
    const { accessToken, expiresAtUtc, userId, userName, homeBranchId, isProfilePreview } = session;
    const expiresAt = Date.parse(expiresAtUtc);
    if (!accessToken || !Number.isFinite(expiresAt) || expiresAt <= Date.now())
      throw new Error('Invalid authentication response.');
    this.token = accessToken;
    this.expiresAt = expiresAt;
    this.currentUser.set({ userId, userName, homeBranchId, ...(isProfilePreview ? { isProfilePreview } : {}) });
  }

  private clearSession(): void {
    this.token = null;
    this.expiresAt = 0;
    this.currentUser.set(null);
  }
}
