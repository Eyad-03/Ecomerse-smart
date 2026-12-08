import { Injectable, computed, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

export type Lang = 'ar' | 'en';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private translate = inject(TranslateService);
  readonly lang = signal<Lang>('ar');
  readonly dir = computed<'rtl' | 'ltr'>(() => (this.lang() === 'ar' ? 'rtl' : 'ltr'));
  readonly locale = computed(() => (this.lang() === 'ar' ? 'ar-JO-u-nu-latn' : 'en-US'));

  /** يزيد عند تحميل/تغيير الترجمات، فتعيد الـ Pipes غير النقية (pure: false) حسابها */
  readonly version = signal(0);

  constructor() {
    this.translate.onTranslationChange.subscribe(() => this.version.update(v => v + 1));
    this.translate.onLangChange.subscribe(() => this.version.update(v => v + 1));
  }

  /** ترجمة فورية داخل الكود، مع تتبّع إشارة اللغة */
  t(key: string, params?: object): string {
    this.version();
    return this.translate.instant(key, params);
  }

  init() {
    const saved = (localStorage.getItem('lang') as Lang | null) ?? 'ar';
    this.use(saved === 'en' ? 'en' : 'ar');
  }

  use(lang: Lang) {
    this.lang.set(lang);
    this.translate.use(lang);
    localStorage.setItem('lang', lang);
    const html = document.documentElement;
    html.lang = lang;
    html.dir = this.dir();
  }
  toggle() { this.use(this.lang() === 'ar' ? 'en' : 'ar'); }
}
