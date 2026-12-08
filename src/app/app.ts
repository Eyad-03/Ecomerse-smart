import { Component, inject } from '@angular/core';
import { LanguageService } from './core/services/language.service';
import { LoadingService } from './core/services/loading.service';
import { ThemeService } from './core/services/theme.service';
import { CurrencyService } from './core/services/currency.service';

@Component({
  selector: 'app-root',
  standalone: false,
  template: `
    @if (loading.loading()) { <mat-progress-bar mode="indeterminate" class="topbar" /> }
    <div [dir]="lang.dir()"><router-outlet /></div>`,
  styles: [`.topbar { position: fixed; top: 0; inset-inline: 0; z-index: 4000; }`]
})
export class App {
  lang = inject(LanguageService);
  loading = inject(LoadingService);
  constructor() {
    this.lang.init();
    inject(ThemeService).init();
    inject(CurrencyService).init();
  }
}

@Component({
  selector: 'app-not-found', standalone: false,
  template: `<div class="container-narrow center"><h1>404</h1><p class="muted">{{ 'common.notFound' | translate }}</p><a mat-flat-button color="primary" routerLink="/">{{ 'nav.home' | translate }}</a></div>`
})
export class NotFoundPage {}
