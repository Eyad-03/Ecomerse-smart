import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Product, Rental } from '../../core/models/models';
import { PricingService } from '../../core/services/pricing.service';
import { addDays, todayStr } from '../../core/utils/date.utils';

@Component({
  selector: 'app-confirm-dialog', standalone: false,
  template: `
    <h2 mat-dialog-title>{{ data.title | translate }}</h2>
    <mat-dialog-content>{{ data.message | translate }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false">{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [color]="data.danger ? 'warn' : 'primary'" [mat-dialog-close]="true">{{ (data.confirm ?? 'common.confirm') | translate }}</button>
    </mat-dialog-actions>`
})
export class ConfirmDialogComponent {
  data = inject<{ title: string; message: string; confirm?: string; danger?: boolean }>(MAT_DIALOG_DATA);
}

/** نافذة الموافقة مع مدة المهلة، أو الرفض مع السبب */
@Component({
  selector: 'app-approve-dialog', standalone: false,
  template: `
    <h2 mat-dialog-title>{{ (data.mode === 'approve' ? 'dialog.approveTitle' : 'dialog.rejectTitle') | translate }}</h2>
    <mat-dialog-content class="col">
      @if (data.mode === 'approve') {
        <p class="muted">{{ 'dialog.approveHint' | translate }}</p>
        <mat-form-field><mat-label>{{ 'dialog.deadlineHours' | translate }}</mat-label>
          <input matInput type="number" min="1" max="720" [value]="hours()" (input)="hours.set(+$any($event.target).value)" /></mat-form-field>
        @if (hours() < 1) { <div class="field-error">{{ 'validation.positive' | translate }}</div> }
      } @else {
        <mat-form-field><mat-label>{{ 'dialog.rejectReason' | translate }}</mat-label>
          <textarea matInput rows="3" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea></mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [color]="data.mode === 'approve' ? 'primary' : 'warn'" [disabled]="!valid()" (click)="ok()">{{ 'common.confirm' | translate }}</button>
    </mat-dialog-actions>`
})
export class ApproveDialogComponent {
  data = inject<{ mode: 'approve' | 'reject'; defaultHours?: number }>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<ApproveDialogComponent>);
  hours = signal(this.data.defaultHours ?? 24);
  reason = signal('');
  valid = computed(() => (this.data.mode === 'approve' ? this.hours() >= 1 : this.reason().trim().length >= 3));
  ok() { this.ref.close(this.data.mode === 'approve' ? { hours: this.hours() } : { reason: this.reason().trim() }); }
}

/** اختيار تاريخ الإرجاع وعرض الاسترداد المتوقع */
@Component({
  selector: 'app-early-return-dialog', standalone: false,
  template: `
    <h2 mat-dialog-title>{{ 'rental.earlyReturn' | translate }}</h2>
    <mat-dialog-content class="col">
      <p class="muted">{{ 'rental.earlyReturnHint' | translate }}</p>
      <mat-form-field><mat-label>{{ 'rental.returnDate' | translate }}</mat-label>
        <input matInput type="date" [min]="min" [max]="max" [value]="date()" (input)="date.set($any($event.target).value)" /></mat-form-field>
      @if (calc(); as c) {
        <table class="simple">
          <tr><td>{{ 'rental.originalCost' | translate }}</td><td>{{ c.original | money }}</td></tr>
          <tr><td>{{ 'rental.actualCost' | translate }}</td><td>{{ c.actual | money }}</td></tr>
          <tr><td>{{ 'rental.unused' | translate }}</td><td>{{ c.unused | money }}</td></tr>
          <tr><td>{{ 'rental.earlyFee' | translate }} ({{ data.product.earlyReturnFeePercent }}%)</td><td>- {{ c.fee | money }}</td></tr>
          <tr><td><b>{{ 'rental.expectedRefund' | translate }}</b></td><td class="price">{{ c.refund | money }}</td></tr>
        </table>
        <p class="muted small">{{ 'rental.depositNote' | translate }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button color="primary" [disabled]="!valid()" (click)="ref.close(date())">{{ 'rental.requestReturn' | translate }}</button>
    </mat-dialog-actions>`
})
export class EarlyReturnDialogComponent {
  data = inject<{ rental: Rental; product: Product }>(MAT_DIALOG_DATA);
  ref = inject(MatDialogRef<EarlyReturnDialogComponent>);
  private pricing = inject(PricingService);
  min = this.data.rental.startDate > todayStr() ? this.data.rental.startDate : todayStr();
  max = addDays(this.data.rental.endDate, -1);
  date = signal(this.min <= this.max ? this.min : this.data.rental.startDate);
  valid = computed(() => !!this.date() && this.date() >= this.min && this.date() <= this.max);
  calc = computed(() => this.valid() ? this.pricing.calculateEarlyReturn(this.data.product, this.data.rental, this.date()) : null);
}
