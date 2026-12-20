import { Component, input } from '@angular/core';

type IconName = 'home' | 'logs' | 'link' | 'logout' | 'eye' | 'hidden' | 'arrow' | 'menu' | 'user' | 'lock';
@Component({
  selector: 'app-ui-icon',
  template: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="paths[name()]" /></svg>',
  styles: ':host { display:inline-flex; width:22px; height:22px; flex-shrink:0; } svg { width:100%; height:100%; }',
})
export class UiIcon {
  readonly name = input.required<IconName>();
  readonly paths: Record<IconName, string> = {
    home: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9',
    logs: 'M9 5h12M9 12h12M9 19h12M3 5h.01M3 12h.01M3 19h.01',
    link: 'm10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 7l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
    logout: 'M9 4H4v16h5M10 12h11m-4-4 4 4-4 4',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    hidden: 'm3 3 18 18M10 5a12 12 0 0 1 2 0c6 0 10 7 10 7a21 21 0 0 1-3 4M6 6a22 22 0 0 0-4 6s4 7 10 7a13 13 0 0 0 5-1M10 10a3 3 0 0 0 4 4',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    menu: 'M4 6h16M4 12h16M4 18h16',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1',
    lock: 'M6 10h12a1 1 0 0 1 1 1v9H5v-9a1 1 0 0 1 1-1ZM8 10V7a4 4 0 0 1 8 0v3M12 14v2',
  };
}
