import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, model, output, signal, viewChild } from '@angular/core';
import { ConditionCheck, Rental } from '../../core/models/models';

/** نص العقد + لوحة التوقيع (signature_pad) */
@Component({
  selector: 'app-contract', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card col">
      <h3>{{ 'contract.title' | translate }}</h3>
      <div class="terms">{{ contract()?.terms || ('contract.defaultTerms' | translate) }}</div>
      <div class="grid-2">
        <div><div class="muted small">{{ 'contract.customerSignature' | translate }}</div>
          @if (contract()?.customerSignature) { <img class="sig" [src]="contract()!.customerSignature" alt="" /> } @else { <div class="sig empty muted">—</div> }</div>
        <div><div class="muted small">{{ 'contract.companySignature' | translate }}</div>
          @if (contract()?.companySignature) { <img class="sig" [src]="contract()!.companySignature" alt="" /> } @else { <div class="sig empty muted">—</div> }</div>
      </div>
      @if (contract()?.signedAt) { <div class="muted small">{{ 'contract.signedAt' | translate }}: {{ contract()!.signedAt | localDate: true }}</div> }
      @if (canSign() && !alreadySigned()) {
        <div class="muted small">{{ 'contract.signHere' | translate }}</div>
        <canvas #pad class="pad" width="520" height="160"></canvas>
        <div class="row">
          <button mat-stroked-button type="button" (click)="clear()">{{ 'common.clear' | translate }}</button>
          <button mat-flat-button color="primary" type="button" [disabled]="empty()" (click)="save()">{{ 'contract.sign' | translate }}</button>
        </div>
      }
    </div>`,
  styles: [`.terms { white-space: pre-wrap; background: var(--surface-2); padding: .75rem; border-radius: 10px; max-height: 200px; overflow: auto; }
    .pad { width: 100%; max-width: 520px; height: 160px; border: 1px dashed var(--border); border-radius: 10px; background: #fff; touch-action: none; }
    .sig { max-height: 90px; background: #fff; border-radius: 8px; border: 1px solid var(--border); } .sig.empty { height: 60px; display: flex; align-items: center; justify-content: center; }`]
})
export class ContractComponent {
  readonly contract = input<Rental['contract']>();
  /** من يوقّع الآن: العميل أو الشركة، أو null للعرض فقط */
  readonly signer = input<'customer' | 'company' | null>(null);
  readonly signed = output<{ role: 'customer' | 'company'; signature: string }>();
  private canvas = viewChild<ElementRef<HTMLCanvasElement>>('pad');
  private pad: any;
  readonly empty = signal(true);
  readonly canSign = computed(() => !!this.signer());
  readonly alreadySigned = computed(() => this.signer() === 'customer' ? !!this.contract()?.customerSignature : !!this.contract()?.companySignature);

  constructor() {
    afterNextRender(() => setTimeout(() => this.init(), 0));
  }
  private async init() {
    const el = this.canvas()?.nativeElement;
    if (!el || this.pad) return;
    const { default: SignaturePad } = await import('signature_pad');
    this.pad = new SignaturePad(el, { penColor: '#1d1f23' });
    this.pad.addEventListener('endStroke', () => this.empty.set(this.pad.isEmpty()));
  }
  clear() { this.pad?.clear(); this.empty.set(true); }
  save() {
    if (!this.pad || this.pad.isEmpty() || !this.signer()) return;
    this.signed.emit({ role: this.signer()!, signature: this.pad.toDataURL('image/png') });
    this.clear();
  }
}

/** ملاحظات وصور حالة المعدات عند التسليم والإرجاع (+ فاحص الحالة الذكي عبر الحدث inspect) */
@Component({
  selector: 'app-condition-check', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="col">
      <mat-form-field><mat-label>{{ 'condition.notes' | translate }}</mat-label>
        <textarea matInput rows="3" [readonly]="readonly()" [value]="value().notes" (input)="setNotes($any($event.target).value)"></textarea></mat-form-field>
      @if (!readonly()) {
        <app-image-uploader [urls]="images()" (urlsChange)="setImages($event)" [max]="4" />
        @if (aiEnabled()) {
          <label class="ai-btn"><button mat-stroked-button type="button" (click)="f.click()" [disabled]="aiBusy()"><mat-icon>auto_awesome</mat-icon> {{ 'ai.inspectCondition' | translate }}</button>
            <input #f type="file" accept="image/*" hidden (change)="pickForAi($event)" /></label>
        }
      } @else {
        <div class="row">@for (u of value().images; track u) { <img class="th" appImageFallback [src]="u" alt="" /> }</div>
      }
    </div>`,
  styles: [`.th { width: 90px; height: 90px; object-fit: cover; border-radius: 10px; }`]
})
export class ConditionCheckComponent {
  readonly value = model<ConditionCheck>({ notes: '', images: [] });
  readonly readonly = input(false);
  readonly aiEnabled = input(false);
  readonly aiBusy = input(false);
  readonly inspect = output<string>();     // صورة Base64 بدون البادئة
  readonly images = computed(() => this.value().images);
  setNotes(n: string) { this.value.update(v => ({ ...v, notes: n })); }
  setImages(i: string[]) { this.value.update(v => ({ ...v, images: i })); }
  pickForAi(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => this.inspect.emit(String(r.result).replace(/^data:image\/\w+;base64,/, ''));
    r.readAsDataURL(f);
    (ev.target as HTMLInputElement).value = '';
  }
}
