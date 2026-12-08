import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, output, signal } from '@angular/core';
import { RequestKind, RequestStatus } from '../../core/models/models';
import { FLOW_BY_KIND } from '../../core/utils/status.utils';
import { ThemeService } from '../../core/services/theme.service';
import { LanguageService } from '../../core/services/language.service';
import { CurrencyService } from '../../core/services/currency.service';
import { CurrencyCode } from '../../core/utils/currency';

@Component({
  selector: 'app-status-badge', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span [appStatusColor]="status()">{{ status() | statusLabel }}</span>`
})
export class StatusBadgeComponent { readonly status = input.required<string>(); }

/** مراحل الطلب الأفقية وأين وصل */
@Component({
  selector: 'app-status-timeline', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (terminal()) {
      <div class="row gap-s"><app-status-badge [status]="status()" />
        @if (reason()) { <span class="muted small">{{ reason() }}</span> }</div>
    } @else {
      <ol class="tl">
        @for (s of steps(); track s; let i = $index) {
          <li [class.done]="i < index()" [class.current]="i === index()">
            <span class="dot">@if (i < index()) { ✓ } @else { {{ i + 1 }} }</span>
            <span class="lbl">{{ s | statusLabel }}</span>
          </li>
        }
      </ol>
    }`,
  styles: [`
    .tl { display: flex; list-style: none; margin: 0; padding: 0; gap: .25rem; overflow-x: auto; }
    .tl li { flex: 1; min-width: 80px; text-align: center; position: relative; font-size: .8rem; color: var(--muted); }
    .tl li::before { content: ''; position: absolute; top: 14px; inset-inline-start: -50%; width: 100%; height: 2px; background: var(--border); z-index: 0; }
    .tl li:first-child::before { display: none; }
    .dot { position: relative; z-index: 1; display: inline-flex; width: 28px; height: 28px; border-radius: 50%; align-items: center; justify-content: center; background: var(--surface-2); font-weight: 700; }
    .tl li.done .dot { background: var(--success); color: #fff; } .tl li.done::before { background: var(--success); }
    .tl li.current .dot { background: var(--primary); color: var(--on-primary); } .tl li.current { color: var(--text); font-weight: 600; }
    .lbl { display: block; margin-top: .2rem; }`]
})
export class StatusTimelineComponent {
  readonly kind = input.required<RequestKind>();
  readonly status = input.required<RequestStatus>();
  readonly reason = input<string | undefined>();
  readonly terminal = computed(() => ['Rejected', 'Expired', 'Cancelled'].includes(this.status()));
  readonly steps = computed(() => FLOW_BY_KIND[this.kind()]);
  readonly index = computed(() => {
    const s = this.status() === 'EarlyReturnRequested' ? 'Delivered' : this.status();
    return Math.max(0, this.steps().indexOf(s));
  });
}

@Component({
  selector: 'app-empty-state', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="empty"><mat-icon>{{ icon() }}</mat-icon><p>{{ message() | translate }}</p><ng-content /></div>`,
  styles: [`.empty { text-align: center; padding: 2.5rem 1rem; color: var(--muted); } mat-icon { font-size: 56px; width: 56px; height: 56px; opacity: .5; }`]
})
export class EmptyStateComponent {
  readonly message = input('common.empty');
  readonly icon = input('inbox');
}

@Component({
  selector: 'app-skeleton', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="grid">@for (i of items(); track i) { <div class="sk"></div> }</div>`,
  styles: [`.sk { height: 220px; border-radius: 14px; background: linear-gradient(90deg, var(--surface) 25%, var(--surface-2) 50%, var(--surface) 75%); background-size: 200% 100%; animation: sh 1.2s infinite; }
    @keyframes sh { to { background-position: -200% 0; } }`]
})
export class SkeletonComponent {
  readonly count = input(6);
  readonly items = computed(() => Array.from({ length: this.count() }, (_, i) => i));
}

@Component({
  selector: 'app-page-header', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ph">
      @if (crumbs().length) {
        <nav class="muted small row gap-s">
          @for (c of crumbs(); track c.label; let last = $last) {
            @if (c.link && !last) { <a [routerLink]="c.link">{{ c.label | translate }}</a> <span class="flip">›</span> } @else { <span>{{ c.label | translate }}</span> }
          }
        </nav>
      }
      <div class="row-between"><h1>{{ title() | translate: titleParams() }}</h1><div class="row"><ng-content /></div></div>
    </div>`,
  styles: [`.ph { margin-bottom: 1rem; } h1 { font-size: 1.6rem; margin: 0; }`]
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly titleParams = input<object>({});
  readonly crumbs = input<{ label: string; link?: string }[]>([]);
}

@Component({
  selector: 'app-stat-card', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card stat">
      <div class="ic"><mat-icon>{{ icon() }}</mat-icon></div>
      <div><div class="muted small">{{ title() | translate }}</div><div class="val">{{ value() }}</div>
        @if (change() !== null) { <div class="small" [style.color]="change()! >= 0 ? 'var(--success)' : 'var(--danger)'">{{ change()! >= 0 ? '▲' : '▼' }} {{ change() }}%</div> }</div>
    </div>`,
  styles: [`.stat { display: flex; gap: 1rem; align-items: center; } .ic { background: var(--surface-2); color: var(--primary); border-radius: 12px; padding: .6rem; display: flex; } .val { font-size: 1.5rem; font-weight: 700; }`]
})
export class StatCardComponent {
  readonly title = input.required<string>();
  readonly value = input.required<string | number>();
  readonly icon = input('insights');
  readonly change = input<number | null>(null);
}

@Component({
  selector: 'app-budget-bar', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bb"><div class="fill" [style.width.%]="clamped()" [style.background]="color()"></div></div>
    <div class="row-between small muted"><span>{{ spent() | money }}</span><span>{{ planned() | money }} ({{ percent() }}%)</span></div>`,
  styles: [`.bb { height: 12px; border-radius: 99px; background: var(--surface-2); overflow: hidden; } .fill { height: 100%; transition: width .3s; }`]
})
export class BudgetBarComponent {
  readonly spent = input.required<number>();
  readonly planned = input.required<number>();
  readonly percent = computed(() => (this.planned() > 0 ? Math.round(this.spent() / this.planned() * 100) : 0));
  readonly clamped = computed(() => Math.min(100, this.percent()));
  readonly color = computed(() => (this.percent() > 100 ? 'var(--danger)' : this.percent() > 80 ? 'var(--warning)' : 'var(--success)'));
}

@Component({
  selector: 'app-rating-stars', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="stars" [attr.aria-label]="value()">
      @for (s of [1,2,3,4,5]; track s) {
        <mat-icon [class.on]="s <= Math.round(value())" [class.edit]="editable()" (click)="pick(s)">{{ s <= Math.round(value()) ? 'star' : 'star_border' }}</mat-icon>
      }
      @if (showNumber()) { <span class="small muted">{{ value() | number: '1.0-1' }}@if (count() !== null) { ({{ count() }}) }</span> }
    </span>`,
  styles: [`.stars { display: inline-flex; align-items: center; } mat-icon { color: var(--warning); font-size: 20px; width: 20px; height: 20px; } mat-icon.edit { cursor: pointer; font-size: 28px; width: 28px; height: 28px; }`]
})
export class RatingStarsComponent {
  protected readonly Math = Math;
  readonly value = model(0);
  readonly editable = input(false);
  readonly showNumber = input(true);
  readonly count = input<number | null>(null);
  pick(s: number) { if (this.editable()) this.value.set(s); }
}

@Component({
  selector: 'app-cost-breakdown', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="simple">
      @for (l of lines(); track l.label) { <tr><td>{{ l.label | translate }}</td><td class="nowrap">{{ l.amount | money }}</td></tr> }
      <tr class="total"><td>{{ 'cost.total' | translate }}</td><td class="nowrap price">{{ total() | money }}</td></tr>
    </table>`,
  styles: [`.total td { font-weight: 700; border-bottom: none; } td:last-child { text-align: end; }`]
})
export class CostBreakdownComponent {
  readonly lines = input.required<{ label: string; amount: number }[]>();
  readonly total = input.required<number>();
}

/** عدّاد تنازلي لمهلة الدفع + زر ادفع الآن */
@Component({
  selector: 'app-payment-countdown', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (status() === 'AwaitingPayment' && deadline()) {
      <div class="alert" [class.warning]="!over()" [class.danger]="over()">
        <div class="row-between">
          <span><mat-icon class="v">timer</mat-icon>
            @if (over()) { {{ 'payment.expired' | translate }} } @else { {{ 'payment.remaining' | translate }}: <b>{{ deadline() | countdown: now() }}</b> }</span>
          @if (!over() && showPay()) { <button mat-flat-button color="primary" (click)="pay.emit()">{{ 'payment.payNow' | translate }}</button> }
        </div>
      </div>
    }`,
  styles: [`.v { vertical-align: middle; margin-inline-end: .3rem; }`]
})
export class PaymentCountdownComponent {
  readonly deadline = input<string | undefined>();
  readonly status = input.required<RequestStatus>();
  readonly pay = output<void>();
  /** يُخفى زر «ادفع الآن» داخل صفحة الدفع نفسها */
  readonly showPay = input(true);
  readonly now = signal(Date.now());
  readonly over = computed(() => !!this.deadline() && Date.parse(this.deadline()!) <= this.now());
  constructor() {
    const id = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}

@Component({
  selector: 'app-paginator', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<mat-paginator [length]="total()" [pageSize]="pageSize()" [pageIndex]="page()" [pageSizeOptions]="[6, 12, 24, 48]" (page)="pageChange.emit({ page: $event.pageIndex, size: $event.pageSize })" />`
})
export class PaginatorComponent {
  readonly total = input.required<number>();
  readonly page = input(0);
  readonly pageSize = input(12);
  readonly pageChange = output<{ page: number; size: number }>();
}

@Component({
  selector: 'app-theme-toggle', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button mat-icon-button (click)="theme.toggle()" [attr.aria-label]="'nav.theme' | translate"><mat-icon>{{ theme.dark() ? 'light_mode' : 'dark_mode' }}</mat-icon></button>`
})
export class ThemeToggleComponent { readonly theme = inject(ThemeService); }

@Component({
  selector: 'app-language-switcher', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button mat-button (click)="lang.toggle()"><mat-icon>translate</mat-icon> {{ lang.lang() === 'ar' ? 'EN' : 'عربي' }}</button>`
})
export class LanguageSwitcherComponent { readonly lang = inject(LanguageService); }

@Component({
  selector: 'app-currency-switcher', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button mat-button [matMenuTriggerFor]="m">{{ cur.code() }}</button>
    <mat-menu #m="matMenu">@for (c of cur.codes; track c) { <button mat-menu-item (click)="cur.set(c)">{{ c }}</button> }</mat-menu>`
})
export class CurrencySwitcherComponent { readonly cur = inject(CurrencyService); }
