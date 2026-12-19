import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { UiIcon } from '../shared/ui-icon';

@Component({ selector: 'app-workspace-shell', imports: [RouterLink, RouterLinkActive, RouterOutlet, UiIcon], templateUrl: './workspace-shell.html', styleUrl: './workspace-shell.scss' })
export class WorkspaceShell {
  readonly auth = inject(AuthService);
  readonly router = inject(Router);
  readonly menuOpen = signal(false);
  readonly signingOut = signal(false);
  readonly logoutError = signal('');
  get pageTitle(): string {
    return this.router.url.startsWith('/authorization-logs') ? 'Authorization logs'
      : this.router.url.startsWith('/health') ? 'API connection' : 'Home';
  }
  get initials(): string {
    return (this.auth.user()?.userName || this.auth.user()?.userId || '').split(/\s+/).slice(0, 2).map(word => word[0] || '').join('').toUpperCase();
  }
  async logout(): Promise<void> {
    if (this.signingOut()) return;
    this.signingOut.set(true); this.logoutError.set('');
    try {
      await this.auth.logout();
      this.menuOpen.set(false);
      await this.router.navigateByUrl('/login');
    } catch { this.logoutError.set('Unable to sign out. Check the API connection and retry.'); }
    finally { this.signingOut.set(false); }
  }
}
