import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { safeReturnUrl } from '../../core/auth.guard';
import { UiIcon } from '../../shared/ui-icon';

@Component({ selector: 'app-login-page', imports: [ReactiveFormsModule, UiIcon, RouterLink], templateUrl: './login-page.html', styleUrl: './login-page.scss' })
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly showPassword = signal(false);
  readonly error = signal('');
  readonly submitting = signal(false);
  readonly form = this.fb.group({
    userId: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/\S/)]],
    password: ['', [Validators.required, Validators.maxLength(256)]],
  });

  async login(): Promise<void> {
    if (this.submitting()) return;
    this.error.set('');
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.submitting.set(true);
    const { userId, password } = this.form.getRawValue();
    this.form.controls.password.reset();
    try {
      await this.auth.login(userId, password);
      await this.router.navigateByUrl(safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')));
    } catch (error: unknown) {
      this.error.set(error instanceof HttpErrorResponse && error.status === 401
        ? 'User Id or password is incorrect.'
        : error instanceof HttpErrorResponse && error.status === 503
          ? 'Login is unavailable. Contact your administrator to check the database and password verification setup.'
          : 'Unable to sign in. Check the API connection and try again.');
    } finally { this.submitting.set(false); }
  }
}
