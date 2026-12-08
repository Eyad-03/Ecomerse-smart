import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { startWith } from 'rxjs';
import { Booking, Order, Product, Rental, ServiceItem } from '../../core/models/models';
import { AvailabilityService } from '../../core/services/availability.service';
import { PricingService, RentalCost } from '../../core/services/pricing.service';
import { addDays, minutesToTime, timeToMinutes, todayStr } from '../../core/utils/date.utils';
import { dateRangeValidator, futureDateValidator, withinRangeValidator } from '../validators/validators';

export interface RentalSelection { start: string; end: string; quantity: number; cost: RentalCost; available: number; }

/** اختيار التواريخ والكمية + عرض التوفر والتكلفة لحظيًا */
@Component({
  selector: 'app-rental-picker', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" class="col">
      <div class="grid-2">
        <mat-form-field><mat-label>{{ 'rental.startDate' | translate }}</mat-label><input matInput type="date" formControlName="start" [min]="today" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'rental.endDate' | translate }}</mat-label><input matInput type="date" formControlName="end" [min]="form.value.start || today" /></mat-form-field>
      </div>
      <mat-form-field><mat-label>{{ 'common.quantity' | translate }}</mat-label><input matInput type="number" min="1" formControlName="quantity" /></mat-form-field>
      @if (form.controls.start.errors?.['pastDate']) { <div class="field-error">{{ 'validation.pastDate' | translate }}</div> }
      @if (form.errors?.['dateRange']) { <div class="field-error">{{ 'validation.dateRange' | translate }}</div> }
      @if (form.controls.start.errors?.['beforeAvailable'] || form.controls.end.errors?.['afterAvailable'] || form.controls.start.errors?.['afterAvailable'] || form.controls.end.errors?.['beforeAvailable']) {
        <div class="field-error">{{ 'validation.outsideAvailability' | translate: { from: product().availableFrom, to: product().availableTo } }}</div>
      }
      @if (form.controls.quantity.errors?.['maxQuantity']) { <div class="field-error">{{ 'validation.maxQuantity' | translate: { max: form.controls.quantity.errors?.['maxQuantity'].max } }}</div> }
      @if (selection(); as s) {
        <div class="alert" [class.success]="s.available > 0" [class.danger]="s.available <= 0">
          {{ 'rental.available' | translate }}: <b>{{ s.available }}</b>
        </div>
        <app-cost-breakdown [lines]="lines()" [total]="s.cost.total" />
        <div class="muted small">{{ 'rental.daysCount' | translate: { n: s.cost.days } }}</div>
      }
      <button mat-flat-button color="primary" type="button" [disabled]="!valid()" (click)="add.emit(selection()!)">
        <mat-icon>add_shopping_cart</mat-icon> {{ 'cart.addRent' | translate }}</button>
    </form>`
})
export class RentalPickerComponent {
  private fb = inject(FormBuilder);
  private availability = inject(AvailabilityService);
  private pricing = inject(PricingService);
  readonly product = input.required<Product>();
  readonly rentals = input<Rental[]>([]);
  readonly orders = input<Order[]>([]);
  readonly add = output<RentalSelection>();
  readonly today = todayStr();

  form = this.fb.nonNullable.group(
    { start: ['', [Validators.required, futureDateValidator]], end: ['', Validators.required], quantity: [1, [Validators.required]] },
    { validators: dateRangeValidator('start', 'end') });
  private vals = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), { requireSync: true });

  readonly selection = computed<RentalSelection | null>(() => {
    const v = this.vals();
    if (!v.start || !v.end || v.end < v.start) return null;
    const p = this.product();
    const available = this.availability.getAvailableForPeriod(p, this.rentals(), this.orders(), v.start, v.end);
    const q = Math.max(1, Math.floor(Number(v.quantity) || 1));
    return { start: v.start, end: v.end, quantity: q, cost: this.pricing.calculateRentalCost(p, v.start, v.end, q), available };
  });
  readonly lines = computed(() => {
    const c = this.selection()?.cost;
    return c ? [{ label: 'cost.rental', amount: c.rentalCost }, { label: 'cost.deposit', amount: c.deposit }, { label: 'cost.delivery', amount: c.deliveryFee }] : [];
  });
  readonly valid = computed(() => { this.vals(); return this.form.valid && !!this.selection() && this.selection()!.available >= this.selection()!.quantity; });

  constructor() {
    effect(() => {
      const p = this.product();
      untracked(() => {
        this.form.controls.start.setValidators([Validators.required, futureDateValidator, withinRangeValidator(p.availableFrom, p.availableTo)]);
        this.form.controls.end.setValidators([Validators.required, withinRangeValidator(p.availableFrom, p.availableTo)]);
        this.form.controls.start.updateValueAndValidity({ emitEvent: false });
      });
    });
    effect(() => {
      const sel = this.selection();
      untracked(() => {
        const max = Math.max(0, sel?.available ?? this.product().totalQuantity);
        this.form.controls.quantity.setValidators([Validators.required, c => {
          const n = Number(c.value);
          if (!Number.isInteger(n) || n < 1) return { quantity: true };
          return n > max ? { maxQuantity: { max } } : null;
        }]);
        this.form.controls.quantity.updateValueAndValidity({ emitEvent: false });
      });
    });
  }
}

export interface SlotSelection { date: string; start: string; end: string; }

/** اختيار التاريخ والساعات للحجز مع إخفاء الأوقات الممتلئة */
@Component({
  selector: 'app-time-slot-picker', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="col">
      <mat-form-field><mat-label>{{ 'booking.date' | translate }}</mat-label>
        <input matInput type="date" [min]="today" [value]="date()" (input)="date.set($any($event.target).value)" /></mat-form-field>
      @if (date() && !workingDay()) { <div class="field-error">{{ 'validation.notWorkingDay' | translate }}</div> }
      @if (date() && workingDay()) {
        <div class="muted small">{{ 'booking.hours' | translate }}: {{ service().openTime }} - {{ service().closeTime }}</div>
        <div class="slots">
          @for (s of slots(); track s.time) {
            <button type="button" class="slot" [class.full]="s.full" [class.sel]="s.selected" [disabled]="s.full" (click)="toggle(s.time)">{{ s.time }}</button>
          }
        </div>
        @if (conflict()) { <div class="field-error">{{ 'validation.slotFull' | translate }}</div> }
        @if (start() && end()) { <div class="muted">{{ start() }} → {{ end() }}</div> }
        <div class="muted small">{{ 'booking.pickHint' | translate }}</div>
      }
    </div>`,
  styles: [`.slots { display: flex; flex-wrap: wrap; gap: .4rem; } .slot { border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 8px; padding: .3rem .7rem; cursor: pointer; font: inherit; }
    .slot.full { opacity: .35; text-decoration: line-through; cursor: not-allowed; } .slot.sel { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }`]
})
export class TimeSlotPickerComponent {
  private availability = inject(AvailabilityService);
  readonly service = input.required<ServiceItem>();
  readonly bookings = input<Booking[]>([]);
  readonly selection = output<SlotSelection | null>();
  readonly today = todayStr();
  readonly date = signal('');
  readonly start = signal('');
  readonly end = signal('');

  readonly workingDay = computed(() => !this.date() || this.service().workingDays.includes(new Date(this.date() + 'T00:00:00').getDay()));
  private full = computed(() => this.date() ? this.availability.fullSlots(this.service(), this.bookings(), this.date()) : new Set<string>());
  readonly slots = computed(() => {
    const s = this.service(), out: { time: string; full: boolean; selected: boolean }[] = [];
    const a = this.start(), b = this.end();
    for (let m = timeToMinutes(s.openTime); m < timeToMinutes(s.closeTime); m += 60) {
      const t = minutesToTime(m);
      out.push({ time: t, full: this.full().has(t), selected: !!a && !!b ? t >= a && t < b : t === a });
    }
    return out;
  });
  readonly conflict = computed(() => {
    if (!this.date() || !this.start() || !this.end()) return false;
    return !this.availability.isSlotAvailable(this.service(), this.bookings(), this.date(), this.start(), this.end());
  });

  constructor() {
    effect(() => {
      const ok = this.date() && this.workingDay() && this.start() && this.end() && !this.conflict()
        && this.availability.isWithinWorkingHours(this.service(), this.date(), this.start(), this.end());
      this.selection.emit(ok ? { date: this.date(), start: this.start(), end: this.end() } : null);
    });
    effect(() => { this.date(); untracked(() => { this.start.set(''); this.end.set(''); }); });
  }

  /** أول نقرة تحدد البداية، والثانية تحدد النهاية (نهاية الساعة المنقورة) */
  toggle(t: string) {
    const endOf = (x: string) => minutesToTime(timeToMinutes(x) + 60);
    if (!this.start() || this.end()) { this.start.set(t); this.end.set(endOf(t)); return; }
    if (t < this.start()) { this.start.set(t); this.end.set(endOf(t)); return; }
    this.end.set(endOf(t));
  }
}

export interface FilterField {
  key: string; label: string; type: 'text' | 'range' | 'select' | 'rating' | 'date' | 'check';
  options?: { value: string; label: string }[]; step?: number;
}

/** فلاتر تُبنى من إعدادات وتُخرج كائن الفلترة */
@Component({
  selector: 'app-filter-panel', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card col">
      <div class="row-between"><h3>{{ 'common.filters' | translate }}</h3><button mat-button (click)="reset()">{{ 'common.reset' | translate }}</button></div>
      @for (f of fields(); track f.key) {
        @switch (f.type) {
          @case ('text') { <mat-form-field><mat-label>{{ f.label | translate }}</mat-label><input matInput [value]="val(f.key)" (input)="set(f.key, $any($event.target).value)" /></mat-form-field> }
          @case ('select') {
            <mat-form-field><mat-label>{{ f.label | translate }}</mat-label>
              <mat-select [value]="val(f.key)" (selectionChange)="set(f.key, $event.value)">
                <mat-option value="">{{ 'common.all' | translate }}</mat-option>
                @for (o of f.options; track o.value) { <mat-option [value]="o.value">{{ o.label | translate }}</mat-option> }
              </mat-select></mat-form-field>
          }
          @case ('range') {
            <div class="small muted">{{ f.label | translate }}</div>
            <div class="row"><mat-form-field style="flex:1"><mat-label>{{ 'common.min' | translate }}</mat-label><input matInput type="number" [value]="val(f.key + 'Min')" (input)="set(f.key + 'Min', $any($event.target).value)" /></mat-form-field>
              <mat-form-field style="flex:1"><mat-label>{{ 'common.max' | translate }}</mat-label><input matInput type="number" [value]="val(f.key + 'Max')" (input)="set(f.key + 'Max', $any($event.target).value)" /></mat-form-field></div>
          }
          @case ('rating') {
            <mat-form-field><mat-label>{{ f.label | translate }}</mat-label>
              <mat-select [value]="val(f.key)" (selectionChange)="set(f.key, $event.value)"><mat-option value="">{{ 'common.all' | translate }}</mat-option>
                @for (n of [4,3,2,1]; track n) { <mat-option [value]="'' + n">{{ n }}+ ★</mat-option> }</mat-select></mat-form-field>
          }
          @case ('date') { <mat-form-field><mat-label>{{ f.label | translate }}</mat-label><input matInput type="date" [value]="val(f.key)" (input)="set(f.key, $any($event.target).value)" /></mat-form-field> }
          @case ('check') { <mat-checkbox [checked]="!!val(f.key)" (change)="set(f.key, $event.checked ? '1' : '')">{{ f.label | translate }}</mat-checkbox> }
        }
      }
    </div>`
})
export class FilterPanelComponent {
  readonly fields = input.required<FilterField[]>();
  readonly changed = output<Record<string, string>>();
  private state = signal<Record<string, string>>({});
  val(k: string) { return this.state()[k] ?? ''; }
  set(k: string, v: string) {
    this.state.update(s => ({ ...s, [k]: v }));
    this.changed.emit(this.state());
  }
  reset() { this.state.set({}); this.changed.emit({}); }
}
