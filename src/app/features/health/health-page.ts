import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiHealthResponse, ApiHealthService } from '../../core/api-health.service';

@Component({
  selector: 'app-health-page',
  imports: [DatePipe],
  templateUrl: './health-page.html',
  styleUrl: './health-page.scss',
})
export class HealthPage {
  private readonly api = inject(ApiHealthService);
  private readonly destroyRef = inject(DestroyRef);
  readonly state = signal<'idle' | 'checking' | 'connected' | 'error'>('idle');
  readonly health = signal<ApiHealthResponse | null>(null);

  checkConnection(): void {
    if (this.state() === 'checking') return;
    this.state.set('checking');
    this.health.set(null);
    this.api.getHealth().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.health.set(response);
        this.state.set('connected');
      },
      error: () => this.state.set('error'),
    });
  }
}
