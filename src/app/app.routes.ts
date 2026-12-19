import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'authorization-logs' },
  { path: 'authorization-logs', title: 'Authorization logs | iCare', loadComponent: () => import('./features/authorization-logs/authorization-logs-page').then(m => m.AuthorizationLogsPage) },
  { path: 'health', title: 'API connection | iCare', loadComponent: () => import('./features/health/health-page').then(m => m.HealthPage) },
  { path: '**', redirectTo: 'authorization-logs' },
];
