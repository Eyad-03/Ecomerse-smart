import { Component, NgModule, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { Router, RouterModule, Routes } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { RequestsModule, RequestsListPage, RequestDetailsPage } from '../requests/requests.module';
import { authGuard, roleGuard } from '../../core/guards/guards';
import { AuthService } from '../../core/services/auth.service';
import { CatalogStateService } from '../../core/services/catalog-state.service';
import { DirectoryService } from '../../core/services/directory.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { PackagesApiService, ProductsApiService, ReviewsApiService, ServicesApiService } from '../../core/services/api';
import { Address, AppNotification, Package, Product, Review, ServiceItem, User } from '../../core/models/models';
import { jordanPhoneValidator } from '../../shared/validators/validators';
import { uid } from '../../core/utils/date.utils';

@Component({
  selector: 'app-wishlist-page', standalone: false,
  template: `<div class="container col"><app-page-header title="wishlist.title" />
    @if (!products().length && !services().length && !packages().length) { <app-empty-state message="wishlist.empty" icon="favorite_border" /> }
    <div class="grid">
      @for (p of products(); track p.id) { <app-product-card [product]="p" [inWishlist]="true" (wish)="remove('product', p.id)" [inCompare]="state.inCompare(p.id)" (compare)="state.toggleCompare(p.id)" /> }
      @for (s of services(); track s.id) { <app-service-card [service]="s" [inWishlist]="true" (wish)="remove('service', s.id)" /> }
      @for (k of packages(); track k.id) { <app-package-card [pkg]="k" /> }
    </div></div>`
})
export class WishlistPage {
  state = inject(CatalogStateService); private auth = inject(AuthService);
  private prods = inject(ProductsApiService); private servs = inject(ServicesApiService); private pkgs = inject(PackagesApiService);
  all = signal<{ p: Product[]; s: ServiceItem[]; k: Package[] }>({ p: [], s: [], k: [] });
  products = computed(() => this.all().p.filter(p => this.state.isWished('product', p.id)));
  services = computed(() => this.all().s.filter(s => this.state.isWished('service', s.id)));
  packages = computed(() => this.all().k.filter(k => this.state.isWished('package', k.id)));
  constructor() { forkJoin({ p: this.prods.getAll(), s: this.servs.getAll(), k: this.pkgs.getAll() }).subscribe(r => this.all.set(r)); }
  remove(t: 'product' | 'service' | 'package', id: string) { void this.state.toggleWish(t, id); }
}

@Component({
  selector: 'app-profile-page', standalone: false,
  template: `
    <div class="container-narrow col"><app-page-header title="profile.title" />
      @if (user(); as u) {
        <form class="card col" [formGroup]="form" (ngSubmit)="save()">
          <div class="row"><img class="avatar" style="width:72px;height:72px" appImageFallback [src]="avatar()[0]" alt="" /><app-image-uploader [(urls)]="avatar" [max]="1" /></div>
          <div class="muted small">{{ 'role.' + u.role | translate }} · <app-status-badge [status]="u.status" /> · {{ u.email }}</div>
          <mat-form-field><mat-label>{{ 'auth.fullName' | translate }}</mat-label><input matInput formControlName="fullName" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'auth.phone' | translate }}</mat-label><input matInput formControlName="phone" />@if (form.controls.phone.errors) { <mat-error>{{ 'validation.phone' | translate }}</mat-error> }</mat-form-field>
          <div><button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'common.save' | translate }}</button></div>
        </form>
        <form class="card col" [formGroup]="pw" (ngSubmit)="changePassword()">
          <h3>{{ 'profile.changePassword' | translate }}</h3><p class="muted small">{{ 'profile.passwordNote' | translate }}</p>
          <mat-form-field><mat-label>{{ 'auth.password' | translate }}</mat-label><input matInput type="password" formControlName="password" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'auth.confirmPassword' | translate }}</mat-label><input matInput type="password" formControlName="confirm" /></mat-form-field>
          @if (pw.errors?.['mismatch'] && pw.controls.confirm.dirty) { <div class="field-error">{{ 'validation.passwordMismatch' | translate }}</div> }
          <div><button mat-stroked-button [disabled]="pw.invalid">{{ 'profile.changePassword' | translate }}</button></div>
        </form>
      }
    </div>`
})
export class ProfilePage {
  private auth = inject(AuthService); private fb = inject(NonNullableFormBuilder); private toast = inject(ToastService);
  user = this.auth.currentUser;
  avatar = signal<string[]>(this.auth.currentUser()?.avatarUrl ? [this.auth.currentUser()!.avatarUrl!] : []);
  form = this.fb.group({ fullName: [this.auth.currentUser()?.fullName ?? '', [Validators.required, Validators.minLength(3)]], phone: [this.auth.currentUser()?.phone ?? '', [Validators.required, jordanPhoneValidator]] });
  pw = this.fb.group({ password: ['', [Validators.required, Validators.minLength(6)]], confirm: ['', Validators.required] }, { validators: g => (g.get('password')?.value === g.get('confirm')?.value ? null : { mismatch: true }) });
  async save() { await this.auth.patch({ ...this.form.getRawValue(), avatarUrl: this.avatar()[0] }); this.toast.success('common.saved'); }
  async changePassword() {
    try { await this.auth.changePassword(this.pw.getRawValue().password); this.toast.success('common.saved'); this.pw.reset(); }
    catch (e: any) { this.toast.error(`firebase.${e?.code ?? 'unknown'}`); }
  }
}

@Component({
  selector: 'app-addresses-page', standalone: false,
  template: `
    <div class="container-narrow col"><app-page-header title="address.title" />
      @for (a of addresses(); track a.id) { <div class="card row-between"><div><b>{{ a.label }}</b><div class="muted">{{ a.city }}, {{ a.street }} {{ a.details }}</div></div>
        <span><button mat-icon-button (click)="edit(a)"><mat-icon>edit</mat-icon></button><button mat-icon-button (click)="remove(a)"><mat-icon>delete</mat-icon></button></span></div> } 
      @empty { <app-empty-state message="address.none" icon="location_on" /> }
      <form class="card col" [formGroup]="form" (ngSubmit)="save()"><h3>{{ (editing() ? 'address.edit' : 'address.add') | translate }}</h3>
        <mat-form-field><mat-label>{{ 'address.label' | translate }}</mat-label><input matInput formControlName="label" /></mat-form-field>
        <div class="grid-2"><mat-form-field><mat-label>{{ 'business.city' | translate }}</mat-label><input matInput formControlName="city" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'address.street' | translate }}</mat-label><input matInput formControlName="street" /></mat-form-field></div>
        <mat-form-field><mat-label>{{ 'address.details' | translate }}</mat-label><input matInput formControlName="details" /></mat-form-field>
        <div class="row"><button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'common.save' | translate }}</button>@if (editing()) { <button mat-button type="button" (click)="reset()">{{ 'common.cancel' | translate }}</button> }</div></form></div>`
})
export class AddressesPage {
  private auth = inject(AuthService); private fb = inject(NonNullableFormBuilder); private toast = inject(ToastService);
  addresses = computed(() => this.auth.currentUser()?.addresses ?? []);
  editing = signal<Address | null>(null);
  form = this.fb.group({ label: ['', Validators.required], city: ['', Validators.required], street: ['', Validators.required], details: [''] });
  edit(a: Address) { this.editing.set(a); this.form.patchValue({ details: '', ...a }); }
  reset() { this.editing.set(null); this.form.reset(); }
  async save() {
    const v = this.form.getRawValue(), e = this.editing();
    const addr: Address = { id: e?.id ?? uid('a'), label: v.label, city: v.city, street: v.street, ...(v.details ? { details: v.details } : {}) };
    const list = e ? this.addresses().map(x => (x.id === e.id ? addr : x)) : [...this.addresses(), addr];
    await this.auth.patch({ addresses: list }); this.toast.success('common.saved'); this.reset();
  }
  async remove(a: Address) { await this.auth.patch({ addresses: this.addresses().filter(x => x.id !== a.id) }); }
}

@Component({
  selector: 'app-my-reviews-page', standalone: false,
  template: `<div class="container-narrow col"><app-page-header title="review.mine" />
    @for (r of reviews(); track r.id) { <div class="card col"><div class="row-between"><b>{{ nameOf(r) }}</b><span class="muted small">{{ r.createdAt | localDate }}</span></div>
      <app-rating-stars [value]="r.rating" [showNumber]="false" /><div>{{ r.comment }}</div></div> } @empty { <app-empty-state message="review.none" icon="rate_review" /> }</div>`
})
export class MyReviewsPage {
  private api = inject(ReviewsApiService); private auth = inject(AuthService); private prods = inject(ProductsApiService); private servs = inject(ServicesApiService);
  reviews = signal<Review[]>([]); names = signal(new Map<string, string>());
  constructor() {
    forkJoin({ r: this.api.getAll({ customerId: this.auth.currentUser()!.id }), p: this.prods.getAll(), s: this.servs.getAll() }).subscribe(d => {
      this.reviews.set(d.r.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      this.names.set(new Map([...d.p.map(p => [p.id, p.name] as const), ...d.s.map(s => [s.id, s.name] as const)]));
    });
  }
  nameOf(r: Review) { return this.names().get(r.targetId) ?? r.targetType; }
}

@Component({
  selector: 'app-notifications-page', standalone: false,
  template: `<div class="container-narrow col"><app-page-header title="notifications.title"><button mat-stroked-button [disabled]="!svc.unread()" (click)="svc.markAllRead()">{{ 'notifications.markAll' | translate }}</button></app-page-header>
    @for (n of svc.list(); track n.id) { <a class="card row-between" [style.opacity]="n.read ? .65 : 1" (click)="open(n)" style="cursor:pointer">
      <div class="col" style="gap:0"><b>@if (!n.read) { <span class="dot"></span> }{{ n.title | translate: n.params }}</b><span class="muted">{{ n.body | translate: n.params }}</span></div>
      <span class="muted small nowrap">{{ n.createdAt | timeAgo }}</span></a> } @empty { <app-empty-state message="notifications.none" icon="notifications_none" /> }</div>`,
  styles: [`.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--primary); margin-inline-end: .4rem; }`]
})
export class NotificationsPage {
  svc = inject(NotificationService); private router = inject(Router);
  async open(n: AppNotification) { await this.svc.markRead(n); this.router.navigateByUrl(n.link); }
}

const cust = { canActivate: [authGuard, roleGuard], data: { roles: ['Customer'] } };
const req = (kind: string) => ({ canActivate: cust.canActivate, data: { roles: ['Customer'], kind, mode: 'customer' } });
const routes: Routes = [
  { path: 'me/orders', component: RequestsListPage, ...req('order') },
  { path: 'me/orders/:id', component: RequestDetailsPage, ...req('order') },
  { path: 'me/rentals', component: RequestsListPage, ...req('rental') },
  { path: 'me/rentals/:id', component: RequestDetailsPage, ...req('rental') },
  { path: 'me/bookings', component: RequestsListPage, ...req('booking') },
  { path: 'me/bookings/:id', component: RequestDetailsPage, ...req('booking') },
  { path: 'me/wishlist', component: WishlistPage, ...cust },
  { path: 'me/reviews', component: MyReviewsPage, ...cust },
  { path: 'me/profile', component: ProfilePage, canActivate: [authGuard] },
  { path: 'me/addresses', component: AddressesPage, canActivate: [authGuard] },
  { path: 'me/notifications', component: NotificationsPage, canActivate: [authGuard] }
];

@NgModule({
  declarations: [WishlistPage, ProfilePage, AddressesPage, MyReviewsPage, NotificationsPage],
  imports: [SharedModule, RequestsModule, RouterModule.forChild(routes)]
})
export class CustomerModule {}
