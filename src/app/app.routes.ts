import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'api-connection', title: 'API connection | iCare', data: { publicView: true }, loadComponent: () => import('./features/health/health-page').then(m => m.HealthPage) },
  { path: 'login', title: 'Login | iCare', canActivate: [guestGuard], loadComponent: () => import('./features/login/login-page').then(m => m.LoginPage) },
  {
    path: '',
    loadComponent: () => import('./layout/workspace-shell').then(m => m.WorkspaceShell),
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      { path: 'home', title: 'Home | iCare', loadComponent: () => import('./features/home/home-page').then(m => m.HomePage) },
      { path: 'authorization-logs', title: 'Authorization logs | iCare', loadComponent: () => import('./features/authorization-logs/authorization-logs-page').then(m => m.AuthorizationLogsPage) },
      { path: 'health', title: 'API connection | iCare', loadComponent: () => import('./features/health/health-page').then(m => m.HealthPage) },
    ],
  },
  { path: '**', redirectTo: 'home' },
];
