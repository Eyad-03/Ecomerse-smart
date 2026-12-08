import { Injectable, effect, inject } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { LanguageService } from './language.service';

/** نصوص Material Paginator بلغة الواجهة الحالية */
@Injectable()
export class TranslatedPaginatorIntl extends MatPaginatorIntl {
  private lang = inject(LanguageService);
  constructor() {
    super();
    effect(() => {
      this.lang.version();   // يعيد التنفيذ عند تغيير اللغة أو تحميل الترجمة
      const t = (k: string) => this.lang.t(k);
      this.itemsPerPageLabel = t('paginator.itemsPerPage');
      this.nextPageLabel = t('paginator.next');
      this.previousPageLabel = t('paginator.previous');
      this.firstPageLabel = t('paginator.first');
      this.lastPageLabel = t('paginator.last');
      this.getRangeLabel = (page, size, length) => {
        if (!length) return `0 ${t('paginator.of')} 0`;
        const start = page * size, end = Math.min(start + size, length);
        return `${start + 1} – ${end} ${t('paginator.of')} ${length}`;
      };
      this.changes.next();
    });
  }
}
