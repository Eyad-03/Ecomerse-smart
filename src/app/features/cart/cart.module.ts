import { Component, NgModule, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { authGuard, roleGuard } from '../../core/guards/guards';
import { AuthService } from '../../core/services/auth.service';
import { CartService } from '../../core/services/cart.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { RequestFlowService, Created } from '../../core/services/request-flow.service';
import { ToastService } from '../../core/services/toast.service';
import { AnyRequest, EventPlan, PaymentMethod, RequestKind } from '../../core/models/models';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AvailabilityService } from '../../core/services/availability.service';
import { isExpiredAwaiting } from '../../core/utils/status.utils';

@Component({
  selector: 'app-cart-page', standalone: false,
  template: `
    <div class="container col">
      <app-page-header title="cart.title"><button mat-button [disabled]="!cart.count()" (click)="cart.clear()">{{ 'cart.empty' | translate }}</button></app-page-header>
      @if (!cart.count()) { <app-empty-state message="cart.emptyMsg" icon="shopping_cart"><a mat-flat-button color="primary" routerLink="/products">{{ 'nav.products' | translate }}</a></app-empty-state> }
      @else {
        <div class="split">
          <div class="col">
            @for (l of cart.lines(); track l.id) {
              <div class="card row">
                <img class="avatar" style="width:72px;height:72px;border-radius:10px" appImageFallback [src]="l.image" alt="" />
                <div class="grow col" style="gap:.15rem"><a [routerLink]="['/products', l.productId]"><b>{{ l.name }}</b></a>
                  <span class="badge" [class.info]="l.mode === 'rent'" [class.neutral]="l.mode === 'buy'">{{ 'cart.mode.' + l.mode | translate }}</span>
                  @if (l.mode === 'rent') { <span class="muted small">{{ l.startDate | localDate }} → {{ l.endDate | localDate }}</span> }</div>
                <mat-form-field style="width:90px" subscriptSizing="dynamic"><mat-label>{{ 'common.quantity' | translate }}</mat-label>
                  <input matInput type="number" min="1" [value]="l.quantity" [disabled]="l.mode === 'rent'" (change)="cart.setQuantity(l.id, +$any($event.target).value)" /></mat-form-field>
                <span class="price nowrap">{{ lineTotal(l) | money }}</span>
                <button mat-icon-button (click)="cart.remove(l.id)"><mat-icon>delete</mat-icon></button>
              </div>
            }
          </div>
          <aside class="card col"><h3>{{ 'cost.summary' | translate }}</h3>
            <app-cost-breakdown [lines]="[{ label: 'cart.buyTotal', amount: cart.buyTotal() }, { label: 'cart.rentTotal', amount: cart.rentTotal() }]" [total]="cart.total()" />
            <p class="muted small">{{ 'cart.splitNote' | translate }}</p>
            <a mat-flat-button color="primary" routerLink="/checkout">{{ 'cart.checkout' | translate }}</a>
          </aside>
        </div>
      }
    </div>`
})
export class CartPage {
  cart = inject(CartService);
  lineTotal(l: any) { return l.mode === 'buy' ? l.unitPrice * l.quantity : (l.rentalCost ?? 0) + (l.deposit ?? 0) + l.deliveryFee; }
}

@Component({
  selector: 'app-checkout-page', standalone: false,
  template: `
    <div class="container col">
      <app-page-header title="checkout.title" />
      @if (!cart.count()) { <app-empty-state message="cart.emptyMsg" icon="shopping_cart" /> }
      @else {
        <div class="split">
          <div class="col">
            <div class="card col"><h3>{{ 'checkout.address' | translate }}</h3>
              @if (!addresses().length) { <div class="alert warning">{{ 'checkout.noAddress' | translate }} <a routerLink="/me/addresses">{{ 'address.add' | translate }}</a></div> }
              <mat-radio-group class="col" [value]="addressId()" (change)="addressId.set($event.value)">
                @for (a of addresses(); track a.id) { <mat-radio-button [value]="a.id"><b>{{ a.label }}</b> — {{ a.city }}, {{ a.street }} {{ a.details }}</mat-radio-button> }</mat-radio-group></div>
            <div class="card col"><h3>{{ 'checkout.event' | translate }}</h3>
              <mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'booking.event' | translate }}</mat-label><mat-select [value]="eventId()" (selectionChange)="eventId.set($event.value)">
                <mat-option value="">{{ 'common.none' | translate }}</mat-option>@for (e of events(); track e.id) { <mat-option [value]="e.id">{{ e.name }} ({{ e.date }})</mat-option> }</mat-select></mat-form-field></div>
            <div class="card col"><h3>{{ 'checkout.review' | translate }}</h3>
              @for (d of preview(); track $index) { <div class="row-between"><span>{{ 'checkout.will.' + d.kind | translate }} — {{ d.label }}</span><b>{{ d.total | money }}</b></div> }</div>
          </div>
          <aside class="card col"><h3>{{ 'cost.summary' | translate }}</h3>
            <app-cost-breakdown [lines]="[{ label: 'cart.buyTotal', amount: cart.buyTotal() }, { label: 'cart.rentTotal', amount: cart.rentTotal() }]" [total]="cart.total()" />
            <div class="alert small">{{ 'checkout.noPayment' | translate }}</div>
            @if (problem()) { <div class="field-error">{{ problem()! | translate }}</div> }
            <button mat-flat-button color="primary" [disabled]="!addressId() || busy()" (click)="submit()">{{ 'checkout.submit' | translate }}</button>
          </aside>
        </div>
      }
    </div>`
})
export class CheckoutPage {
  cart = inject(CartService); private auth = inject(AuthService); private flow = inject(RequestFlowService);
  private eventsSvc = inject(EventPlanningService); private router = inject(Router); private toast = inject(ToastService);
  private availability = inject(AvailabilityService);
  addresses = computed(() => this.auth.currentUser()?.addresses ?? []);
  events = signal<EventPlan[]>([]); eventId = signal(''); addressId = signal(this.auth.currentUser()?.addresses[0]?.id ?? ''); busy = signal(false); problem = signal('');
  preview = computed(() => {
    const u = this.auth.currentUser(); if (!u) return [];
    return this.cart.split(u.id, this.addressId()).map(d => ({
      kind: d.kind, total: (d.data as any).totalCost as number,
      label: d.kind === 'order' ? (d.data as any).items.map((i: any) => i.name).join('، ') : (d.data as any).productName
    }));
  });
  constructor() {
    const u = this.auth.currentUser();
    if (u) this.eventsSvc.eventsForUser(u).subscribe(e => this.events.set(e.filter(x => x.customerId === u.id)));
  }
  async submit() {
    const u = this.auth.currentUser()!;
    this.busy.set(true); this.problem.set('');
    // فحص التوفر مرة أخرى قبل الإرسال (التوفر يُفحص عند الاختيار وعند موافقة المالك أيضًا)
    const drafts = this.cart.split(u.id, this.addressId(), this.eventId() || undefined);
    try {
      for (const l of this.cart.lines()) {
        const ctx = await firstValueFrom(this.availability.loadProductContext(l.productId));
        const avail = l.mode === 'buy' ? this.availability.getAvailableForSale(ctx.product, ctx.rentals, ctx.orders)
          : this.availability.getAvailableForPeriod(ctx.product, ctx.rentals, ctx.orders, l.startDate!, l.endDate!);
        if (avail < l.quantity) { this.problem.set('checkout.unavailable'); this.busy.set(false); return; }
      }
      const created = await firstValueFrom(this.flow.submit(drafts));
      sessionStorage.setItem('submitted', JSON.stringify(created.map(c => ({ kind: c.kind, id: c.req.id }))));
      this.cart.clear();
      this.router.navigateByUrl('/checkout/submitted');
    } catch { this.toast.error('request.failed'); }
    this.busy.set(false);
  }
}

@Component({
  selector: 'app-submitted-page', standalone: false,
  template: `
    <div class="container-narrow col"><div class="center"><mat-icon style="font-size:64px;width:64px;height:64px;color:var(--success)">check_circle</mat-icon>
      <h1>{{ 'submitted.title' | translate }}</h1><p class="muted">{{ 'submitted.text' | translate }}</p></div>
      @for (c of created(); track c.id) { <a class="card row-between" [routerLink]="path(c)"><span>{{ 'submitted.kind.' + c.kind | translate }} #{{ c.id.slice(0, 6) }}</span><mat-icon class="flip">chevron_right</mat-icon></a> }
      <div class="row" style="justify-content:center"><a mat-stroked-button routerLink="/products">{{ 'submitted.continue' | translate }}</a></div></div>`
})
export class SubmittedPage {
  created = signal<{ kind: RequestKind; id: string }[]>(JSON.parse(sessionStorage.getItem('submitted') ?? '[]'));
  path(c: { kind: RequestKind; id: string }) { return ['/me', c.kind === 'order' ? 'orders' : c.kind === 'rental' ? 'rentals' : 'bookings', c.id]; }
}

/** الدفع الوهمي بعد موافقة المالك، خلال المهلة */
@Component({
  selector: 'app-payment-page', standalone: false,
  template: `
    @if (req(); as r) {
      <div class="container-narrow col">
        <app-page-header title="payment.title" />
        <div class="alert warning small">{{ 'payment.mock' | translate }}</div>
        <app-payment-countdown [deadline]="$any(r).paymentDeadline" [status]="r.status" [showPay]="false" />
        @if (r.status !== 'AwaitingPayment') { <div class="alert danger">{{ 'payment.notPayable' | translate }}: {{ r.status | statusLabel }}</div> }
        <div class="card col"><h3>{{ 'cost.summary' | translate }}</h3>
          <div class="row-between"><span>{{ title() }}</span><b>{{ $any(r).totalCost | money }}</b></div>
          <div class="muted small">{{ 'payment.savedJod' | translate }}</div></div>
        <div class="card col">
          <mat-radio-group class="col" [value]="method()" (change)="method.set($event.value)">
            <mat-radio-button value="Card">{{ 'payment.card' | translate }}</mat-radio-button><mat-radio-button value="Wallet">{{ 'payment.wallet' | translate }}</mat-radio-button></mat-radio-group>
          @if (method() === 'Card') {
            <form class="col" [formGroup]="card">
              <mat-form-field><mat-label>{{ 'payment.cardNumber' | translate }}</mat-label><input matInput formControlName="number" maxlength="19" placeholder="4242 4242 4242 4242" /></mat-form-field>
              <div class="grid-2"><mat-form-field><mat-label>MM/YY</mat-label><input matInput formControlName="exp" placeholder="12/30" /></mat-form-field>
                <mat-form-field><mat-label>CVC</mat-label><input matInput formControlName="cvc" maxlength="4" /></mat-form-field></div></form> }
          <button mat-flat-button color="primary" [disabled]="busy() || r.status !== 'AwaitingPayment' || (method() === 'Card' && card.invalid)" (click)="pay()">
            @if (busy()) { <mat-spinner diameter="20" /> } @else { {{ 'payment.pay' | translate }} {{ $any(r).totalCost | money }} }</button>
        </div>
      </div>
    }`
})
export class PaymentPage {
  private route = inject(ActivatedRoute); private router = inject(Router); private flow = inject(RequestFlowService); private fb = inject(NonNullableFormBuilder);
  private toast = inject(ToastService);
  kind = this.route.snapshot.paramMap.get('type') as RequestKind;
  req = signal<AnyRequest | null>(null); method = signal<PaymentMethod>('Card'); busy = signal(false);
  card = this.fb.group({ number: ['', [Validators.required, Validators.pattern(/^(\d{4}\s?){3}\d{4}$/)]], exp: ['', [Validators.required, Validators.pattern(/^(0[1-9]|1[0-2])\/\d{2}$/)]], cvc: ['', [Validators.required, Validators.pattern(/^\d{3,4}$/)]] });
  title = computed(() => { const r = this.req() as any; return !r ? '' : this.kind === 'order' ? r.items.map((i: any) => i.name).join('، ') : this.kind === 'rental' ? r.productName : r.serviceName; });
  constructor() {
    this.flow.apiOf(this.kind).getById(this.route.snapshot.paramMap.get('id')!).subscribe((r: AnyRequest) =>
      this.flow.expireStale(this.kind, [r]).subscribe(([x]) => this.req.set(x)));
  }
  pay() {
    const r = this.req()!;
    if (isExpiredAwaiting(r)) { this.toast.error('payment.expired'); return; }
    this.busy.set(true);
    this.flow.pay(this.kind, r, this.method()).subscribe({
      next: u => { sessionStorage.setItem('paid', JSON.stringify({ kind: this.kind, id: u.id, total: (u as any).totalCost })); this.router.navigateByUrl('/pay/success'); },
      error: e => { this.busy.set(false); this.toast.error(e?.message === 'PAYMENT_EXPIRED' ? 'payment.expired' : 'request.failed'); }
    });
  }
}

@Component({
  selector: 'app-payment-success-page', standalone: false,
  template: `<div class="container-narrow center col"><mat-icon style="font-size:72px;width:72px;height:72px;color:var(--success);margin:auto">verified</mat-icon>
    <h1>{{ 'payment.successTitle' | translate }}</h1>@if (info(); as i) { <p class="muted">{{ i.total | money }}</p> }
    <p class="muted">{{ 'payment.successText' | translate }}</p>
    <div class="row" style="justify-content:center">@if (info(); as i) { <a mat-flat-button color="primary" [routerLink]="['/me', i.kind === 'order' ? 'orders' : i.kind === 'rental' ? 'rentals' : 'bookings', i.id]">{{ 'payment.viewRequest' | translate }}</a> }
      <a mat-stroked-button routerLink="/">{{ 'nav.home' | translate }}</a></div></div>`
})
export class PaymentSuccessPage { info = signal<{ kind: RequestKind; id: string; total: number } | null>(JSON.parse(sessionStorage.getItem('paid') ?? 'null')); }

const customer = { canActivate: [authGuard, roleGuard], data: { roles: ['Customer'] } };
const routes: Routes = [
  { path: 'cart', component: CartPage },
  { path: 'checkout', component: CheckoutPage, ...customer },
  { path: 'checkout/submitted', component: SubmittedPage, canActivate: [authGuard] },
  { path: 'pay/success', component: PaymentSuccessPage, canActivate: [authGuard] },
  { path: 'pay/:type/:id', component: PaymentPage, ...customer }
];

@NgModule({
  declarations: [CartPage, CheckoutPage, SubmittedPage, PaymentPage, PaymentSuccessPage],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class CartModule {}
