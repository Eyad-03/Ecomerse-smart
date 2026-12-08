import { Pipe, PipeTransform, inject } from '@angular/core';
import { Category } from '../../core/models/models';
import { CurrencyService } from '../../core/services/currency.service';
import { LanguageService } from '../../core/services/language.service';

/** يحوّل من الدينار للعملة المختارة وينسّقها. pure: false حتى يتغير فور تغيير العملة أو اللغة */
@Pipe({ name: 'money', pure: false, standalone: false })
export class MoneyPipe implements PipeTransform {
  private cur = inject(CurrencyService);
  transform(v: number | null | undefined): string { return this.cur.format(v ?? 0); }
}

@Pipe({ name: 'statusLabel', pure: false, standalone: false })
export class StatusLabelPipe implements PipeTransform {
  private lang = inject(LanguageService);
  transform(s: string | null | undefined): string { return s ? this.lang.t('status.' + s) : ''; }
}

@Pipe({ name: 'timeAgo', pure: false, standalone: false })
export class TimeAgoPipe implements PipeTransform {
  private lang = inject(LanguageService);
  transform(iso: string | null | undefined): string {
    if (!iso) return '';
    const diff = Math.max(0, Date.now() - Date.parse(iso)) / 1000;
    const units: [number, string][] = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [2592000, 'day'], [31536000, 'month'], [Infinity, 'year']];
    let div = 1;
    for (const [limit, unit] of units) {
      if (diff < limit) {
        const n = Math.max(1, Math.floor(diff / div));
        return new Intl.RelativeTimeFormat(this.lang.locale(), { numeric: 'auto' }).format(-n, unit as Intl.RelativeTimeFormatUnit);
      }
      div = limit;
    }
    return '';
  }
}

/** الوقت المتبقي لمهلة الدفع */
@Pipe({ name: 'countdown', pure: false, standalone: false })
export class CountdownPipe implements PipeTransform {
  transform(deadline: string | null | undefined, now: number = Date.now()): string {
    if (!deadline) return '';
    const ms = Date.parse(deadline) - now;
    if (ms <= 0) return '00:00:00';
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return [h, m, sec].map(x => String(x).padStart(2, '0')).join(':');
  }
}

@Pipe({ name: 'categoryName', pure: false, standalone: false })
export class CategoryNamePipe implements PipeTransform {
  private lang = inject(LanguageService);
  transform(c: Category | string | null | undefined, list?: Category[]): string {
    const cat = typeof c === 'string' ? list?.find(x => x.id === c) : c;
    if (!cat) return '';
    return this.lang.lang() === 'ar' ? cat.nameAr : cat.nameEn;
  }
}

@Pipe({ name: 'localDate', pure: false, standalone: false })
export class LocalDatePipe implements PipeTransform {
  private lang = inject(LanguageService);
  transform(v: string | null | undefined, withTime = false): string {
    if (!v) return '';
    const d = new Date(v.length <= 10 ? v + 'T00:00:00' : v);
    return new Intl.DateTimeFormat(this.lang.locale(), withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(d);
  }
}
