import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiIcon } from '../../shared/ui-icon';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, UiIcon],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {}
