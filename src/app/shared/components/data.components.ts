import { ChangeDetectionStrategy, Component, ElementRef, TemplateRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { ChartConfiguration, ChartType } from 'chart.js';
import { ThemeService } from '../../core/services/theme.service';
import { ExportService } from '../../core/services/export.service';
import { LanguageService } from '../../core/services/language.service';
import { CurrencyService } from '../../core/services/currency.service';
import { FullCalendarComponent, CalendarOptions } from '@fullcalendar/angular';
import dayGridPlugin from '@fullcalendar/angular/daygrid';
import listPlugin from '@fullcalendar/angular/list';
import classicTheme from '@fullcalendar/angular/themes/classic';

function palette(): string[] {
  const s = getComputedStyle(document.documentElement);
  return ['--primary', '--success', '--warning', '--danger', '--info'].map(v => s.getPropertyValue(v).trim() || '#5b3cc4');
}

/** غلاف لـ ng2-charts: الألوان من متغيرات الثيم وتُعاد عند تغيير الثيم */
@Component({
  selector: 'app-chart-card', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card">
      @if (title()) { <h3>{{ title()! | translate }}</h3> }
      @if (hasData()) { <div class="box"><canvas baseChart [type]="type()" [data]="data()" [options]="options()"></canvas></div> }
      @else { <app-empty-state message="common.noData" icon="insert_chart" /> }
    </div>`,
  styles: [`.box { position: relative; height: 260px; }`]
})
export class ChartCardComponent {
  private theme = inject(ThemeService);
  readonly title = input<string>();
  readonly type = input<ChartType>('bar');
  readonly labels = input.required<string[]>();
  readonly datasets = input.required<{ label: string; data: number[] }[]>();
  readonly hasData = computed(() => this.datasets().some(d => d.data.some(x => x > 0)));
  readonly data = computed<ChartConfiguration['data']>(() => {
    this.theme.dark();
    const colors = palette(), t = this.type(), multi = t === 'pie' || t === 'doughnut';
    return {
      labels: this.labels(),
      datasets: this.datasets().map((d, i) => ({
        label: d.label, data: d.data,
        backgroundColor: multi ? this.labels().map((_, j) => colors[j % colors.length]) : (t === 'line' ? colors[i % colors.length] + '33' : colors[i % colors.length]),
        borderColor: multi ? 'transparent' : colors[i % colors.length], fill: t === 'line', tension: .3
      }))
    } as ChartConfiguration['data'];
  });
  readonly options = computed<ChartConfiguration['options']>(() => {
    this.theme.dark();
    const text = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#222';
    const muted = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#ddd';
    const multi = this.type() === 'pie' || this.type() === 'doughnut';
    return {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: text } } },
      ...(multi ? {} : { scales: { x: { ticks: { color: text }, grid: { color: muted } }, y: { ticks: { color: text }, grid: { color: muted }, beginAtZero: true } } })
    } as ChartConfiguration['options'];
  });
}

export interface TableColumn {
  key: string; header: string;
  type?: 'text' | 'money' | 'date' | 'datetime' | 'status' | 'number' | 'image';
  get?: (row: any) => unknown; sortable?: boolean;
}

/** جدول عام: أعمدة من إعدادات، بحث، ترتيب، صفحات، أزرار لكل صف */
@Component({
  selector: 'app-data-table', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (searchable()) {
      <mat-form-field class="s"><mat-label>{{ 'common.search' | translate }}</mat-label><mat-icon matPrefix>search</mat-icon>
        <input matInput [value]="query()" (input)="query.set($any($event.target).value); page.set(0)" /></mat-form-field>
    }
    <div class="wrap">
      <table class="simple">
        <thead><tr>
          @for (c of columns(); track c.key) {
            <th [style.cursor]="c.sortable === false ? '' : 'pointer'" (click)="sort(c)">{{ c.header | translate }}
              @if (sortKey() === c.key) { {{ dir() === 'asc' ? '▲' : '▼' }} }</th>
          }
          @if (actions()) { <th></th> }
        </tr></thead>
        <tbody>
          @for (r of pageRows(); track $index) {
            <tr [class.clk]="clickable()" (click)="rowClick.emit(r)">
              @for (c of columns(); track c.key) {
                <td>
                  @switch (c.type) {
                    @case ('money') { {{ val(r, c) | money }} }
                    @case ('date') { {{ val(r, c) | localDate }} }
                    @case ('datetime') { {{ val(r, c) | localDate: true }} }
                    @case ('status') { <app-status-badge [status]="'' + val(r, c)" /> }
                    @case ('image') { <img class="avatar" appImageFallback [src]="'' + val(r, c)" alt="" /> }
                    @default { {{ val(r, c) }} }
                  }
                </td>
              }
              @if (actions(); as a) { <td class="nowrap" (click)="$event.stopPropagation()"><ng-container *ngTemplateOutlet="a; context: { $implicit: r }" /></td> }
            </tr>
          } @empty { <tr><td [attr.colspan]="columns().length + 1"><app-empty-state /></td></tr> }
        </tbody>
      </table>
    </div>
    <app-paginator [total]="filtered().length" [page]="page()" [pageSize]="size()" (pageChange)="page.set($event.page); size.set($event.size)" />`,
  styles: [`.wrap { overflow-x: auto; } .s { max-width: 320px; } tr.clk { cursor: pointer; } tr.clk:hover { background: var(--surface-2); } th { white-space: nowrap; user-select: none; }`]
})
export class DataTableComponent {
  readonly columns = input.required<TableColumn[]>();
  readonly rows = input.required<any[]>();
  readonly searchable = input(true);
  readonly clickable = input(false);
  readonly actions = input<TemplateRef<{ $implicit: any }> | null>(null);
  readonly rowClick = output<any>();
  readonly query = signal('');
  readonly page = signal(0);
  readonly size = signal(12);
  readonly sortKey = signal('');
  readonly dir = signal<'asc' | 'desc'>('asc');

  val(r: any, c: TableColumn): any { return c.get ? c.get(r) : r[c.key]; }
  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const cols = this.columns();
    let list = this.rows();
    if (q) list = list.filter(r => cols.some(c => String(this.val(r, c) ?? '').toLowerCase().includes(q)));
    const k = this.sortKey();
    if (k) {
      const col = cols.find(c => c.key === k)!;
      const d = this.dir() === 'asc' ? 1 : -1;
      list = [...list].sort((a, b) => {
        const x = this.val(a, col) as any, y = this.val(b, col) as any;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''))) * d;
      });
    }
    return list;
  });
  readonly pageRows = computed(() => this.filtered().slice(this.page() * this.size(), (this.page() + 1) * this.size()));
  sort(c: TableColumn) {
    if (c.sortable === false) return;
    if (this.sortKey() === c.key) this.dir.update(d => (d === 'asc' ? 'desc' : 'asc')); else { this.sortKey.set(c.key); this.dir.set('asc'); }
  }
}

/** مكوّن التقرير الموحّد: فلتر تاريخ + رسم بياني + جدول + تصدير PDF و Excel */
@Component({
  selector: 'app-report-view', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card col">
      <div class="row-between">
        <h2>{{ title() | translate }}</h2>
        <div class="row">
          <mat-form-field><mat-label>{{ 'report.from' | translate }}</mat-label><input matInput type="date" [value]="from()" (input)="from.set($any($event.target).value)" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'report.to' | translate }}</mat-label><input matInput type="date" [value]="to()" (input)="to.set($any($event.target).value)" /></mat-form-field>
          <button mat-stroked-button (click)="exportPdf()"><mat-icon>picture_as_pdf</mat-icon> PDF</button>
          <button mat-stroked-button (click)="exportExcel()"><mat-icon>table_view</mat-icon> Excel</button>
        </div>
      </div>
      @if (summary().length) { <div class="grid-3">@for (s of summary(); track s.label) { <app-stat-card [title]="s.label" [value]="s.value" [icon]="s.icon ?? 'insights'" /> }</div> }
      @if (chart(); as c) { <app-chart-card [type]="c.type" [labels]="c.labels" [datasets]="c.datasets" /> }
      <app-data-table [columns]="columns()" [rows]="filteredRows()" />
    </div>`
})
export class ReportViewComponent {
  private exporter = inject(ExportService);
  private lang = inject(LanguageService);
  private cur = inject(CurrencyService);
  readonly title = input.required<string>();
  readonly columns = input.required<TableColumn[]>();
  readonly rows = input.required<any[]>();
  readonly dateKey = input('createdAt');
  readonly fileName = input('report');
  /** يبني الرسم من الصفوف بعد الفلترة */
  readonly chartFn = input<((rows: any[]) => { type: ChartType; labels: string[]; datasets: { label: string; data: number[] }[] }) | null>(null);
  readonly summaryFn = input<((rows: any[]) => { label: string; value: string | number; icon?: string }[]) | null>(null);
  readonly from = signal('');
  readonly to = signal('');
  readonly filteredRows = computed(() => this.rows().filter(r => {
    const d = String(r[this.dateKey()] ?? '').slice(0, 10);
    return (!this.from() || d >= this.from()) && (!this.to() || d <= this.to());
  }));
  readonly chart = computed(() => this.chartFn()?.(this.filteredRows()) ?? null);
  readonly summary = computed(() => this.summaryFn()?.(this.filteredRows()) ?? []);

  private flat() {
    const cols = this.columns().map(c => ({ key: c.key, header: this.lang.t(c.header) }));
    const rows = this.filteredRows().map(r => Object.fromEntries(this.columns().map(c => {
      let v: any = c.get ? c.get(r) : r[c.key];
      if (c.type === 'money') v = Number(v ?? 0).toFixed(2);
      if (c.type === 'status') v = this.lang.t('status.' + v);
      return [c.key, v];
    })));
    return { cols, rows };
  }
  exportExcel() { const { cols, rows } = this.flat(); void this.exporter.excel(this.fileName(), cols, rows); }
  exportPdf() { const { cols, rows } = this.flat(); void this.exporter.pdf(this.fileName(), this.lang.t(this.title()), cols, rows, this.lang.lang() === 'ar'); }
}

export interface CalEvent { id?: string; title: string; start: string; end?: string; color?: string; url?: string; extendedProps?: Record<string, unknown>; }

/** غلاف لـ FullCalendar */
@Component({
  selector: 'app-calendar-view', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="card"><full-calendar [options]="options()" /></div>`
})
export class CalendarViewComponent {
  private lang = inject(LanguageService);
  readonly events = input.required<CalEvent[]>();
  readonly eventClick = output<CalEvent>();
  readonly options = computed<CalendarOptions>(() => ({
    plugins: [classicTheme, dayGridPlugin, listPlugin],
    initialView: 'dayGridMonth',
    locale: this.lang.lang(),
    direction: this.lang.dir(),
    height: 'auto',
    headerToolbar: { start: 'prev,next today', center: 'title', end: 'dayGridMonth,listMonth' },
    events: this.events().map(e => ({ ...e, backgroundColor: e.color })),
    eventClick: (arg: any) => this.eventClick.emit({ id: arg.event.id, title: arg.event.title, start: arg.event.startStr, extendedProps: arg.event.extendedProps })
  } as CalendarOptions));
}
