import { Injectable, inject, signal } from '@angular/core';
import { RATES_FROM_JOD, CurrencyCode } from '../utils/currency';
import { LanguageService } from './language.service';

@Injectable({ providedIn: 'root' })
export class CurrencyService {
  private lang = inject(LanguageService);
  readonly code = signal<CurrencyCode>('JOD');
  readonly codes = Object.keys(RATES_FROM_JOD) as CurrencyCode[];

  init() {
    const saved = localStorage.getItem('currency') as CurrencyCode | null;
    if (saved && saved in RATES_FROM_JOD) this.code.set(saved);
  }
  set(c: CurrencyCode) { this.code.set(c); localStorage.setItem('currency', c); }
  /** كل الأسعار مخزّنة بالدينار، والتحويل للعرض فقط */
  convert(jod: number): number { return jod * RATES_FROM_JOD[this.code()]; }
  format(jod: number): string {
    const c = this.code();
    return new Intl.NumberFormat(this.lang.locale(), { style: 'currency', currency: c, minimumFractionDigits: 2 })
      .format(this.convert(jod ?? 0));
  }
}
