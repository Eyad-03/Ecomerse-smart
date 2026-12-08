import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { AvailabilityService } from '../../core/services/availability.service';
import { CatalogStateService } from '../../core/services/catalog-state.service';
import { CartService } from '../../core/services/cart.service';
import { DirectoryService } from '../../core/services/directory.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { LanguageService } from '../../core/services/language.service';
import { PricingService } from '../../core/services/pricing.service';
import { RequestFlowService } from '../../core/services/request-flow.service';
import { ReviewService, ReviewSource } from '../../core/services/review.service';
import { ToastService } from '../../core/services/toast.service';
import { BookingsApiService, CategoriesApiService, CommentsApiService, EventsApiService, PackagesApiService, ProductsApiService, ReviewsApiService, ServicesApiService } from '../../core/services/api';
import { Booking, Category, Comment, EventPlan, EventRequirement, Package, Product, Review, ServiceItem, ServiceType, User } from '../../core/models/models';
import { FilterField, SlotSelection } from '../../shared/components/pickers.components';
import { nowIso } from '../../core/utils/date.utils';

const BASE: Record<ServiceType, string> = { service: '/services', venue: '/venues', catering: '/catering' };

@Component({
  selector: 'app-service-list-page', standalone: false,
  template: `
    <div class="container">
      <app-page-header [title]="'services.title.' + type()" />
      <div class="split2">
        <aside><app-filter-panel [fields]="fields()" (changed)="filters.set($event); page.set(0)" /></aside>
        <section>
          <div class="muted mb">{{ filtered().length }} {{ 'common.results' | translate }}</div>
          @if (loading()) { <app-skeleton /> } @else {
            <div class="grid">@for (s of paged(); track s.id) { <app-service-card [service]="s" [businessName]="biz(s.providerId)" [inWishlist]="state.isWished('service', s.id)" (wish)="state.toggleWish('service', s.id)" /> }
              @empty { <app-empty-state message="common.noResults" /> }</div>
            <app-paginator [total]="filtered().length" [page]="page()" [pageSize]="size()" (pageChange)="page.set($event.page); size.set($event.size)" />
          }
        </section>
      </div>
    </div>`,
  styles: [`.split2 { display: grid; gap: 1.5rem; grid-template-columns: 280px 1fr; align-items: start; } @media (max-width: 900px) { .split2 { grid-template-columns: 1fr; } }`]
})
export class ServiceListPage {
  private servs = inject(ServicesApiService); private cats = inject(CategoriesApiService); private dir = inject(DirectoryService);
  private route = inject(ActivatedRoute); private lang = inject(LanguageService);
  state = inject(CatalogStateService);
  type = signal<ServiceType>(this.route.snapshot.data['type']);
  items = signal<ServiceItem[]>([]); categories = signal<Category[]>([]); names = signal(new Map<string, User>());
  loading = signal(true); filters = signal<Record<string, string>>({}); page = signal(0); size = signal(12);
  biz(id: string) { return this.dir.nameOf(this.names(), id); }
  fields = computed<FilterField[]>(() => [
    { key: 'q', label: 'filter.search', type: 'text' },
    { key: 'category', label: 'filter.category', type: 'select', options: this.categories().filter(c => c.appliesTo === this.type()).map(c => ({ value: c.id, label: this.lang.lang() === 'ar' ? c.nameAr : c.nameEn })) },
    { key: 'provider', label: 'filter.provider', type: 'select', options: [...this.names().values()].filter(u => u.role === 'ServiceProvider').map(u => ({ value: u.id, label: u.business?.name ?? u.fullName })) },
    { key: 'price', label: 'filter.price', type: 'range' },
    ...(this.type() === 'venue' ? [{ key: 'guests', label: 'filter.minGuests', type: 'text' } as FilterField] : []),
    { key: 'area', label: 'filter.area', type: 'text' },
    { key: 'rating', label: 'filter.rating', type: 'rating' }
  ]);
  filtered = computed(() => {
    const f = this.filters(), q = (f['q'] ?? '').toLowerCase().trim(), area = (f['area'] ?? '').toLowerCase().trim();
    return this.items().filter(s => s.type === this.type()
      && (!q || (s.name + ' ' + s.description).toLowerCase().includes(q))
      && (!f['category'] || s.categoryId === f['category']) && (!f['provider'] || s.providerId === f['provider'])
      && (!f['priceMin'] || s.basePrice >= +f['priceMin']) && (!f['priceMax'] || s.basePrice <= +f['priceMax'])
      && (!f['guests'] || (s.maxGuests ?? 0) >= +f['guests']) && (!f['rating'] || s.ratingAvg >= +f['rating'])
      && (!area || s.coveredAreas.some(a => a.toLowerCase().includes(area)))).sort((a, b) => b.ratingAvg - a.ratingAvg);
  });
  paged = computed(() => this.filtered().slice(this.page() * this.size(), (this.page() + 1) * this.size()));
  constructor() {
    forkJoin({ s: this.servs.getAll({ type: this.type() }), c: this.cats.getAll(), d: this.dir.businesses() }).subscribe(r => {
      this.items.set(r.s); this.categories.set(r.c); this.names.set(r.d); this.loading.set(false);
      const cat = this.route.snapshot.queryParamMap.get('category');
      if (cat) this.filters.set({ category: cat });
    });
  }
}

@Component({
  selector: 'app-service-details-page', standalone: false,
  template: `
    @if (s(); as sv) {
      <div class="container col gap-l">
        <app-page-header [title]="sv.name" [crumbs]="[{ label: 'services.title.' + sv.type, link: base(sv) }, { label: sv.name }]">
          <button mat-stroked-button (click)="state.toggleWish('service', sv.id)"><mat-icon>{{ state.isWished('service', sv.id) ? 'favorite' : 'favorite_border' }}</mat-icon></button></app-page-header>
        <div class="split">
          <div class="col">
            <app-image-gallery [images]="sv.images" />
            <mat-tab-group>
              <mat-tab [label]="'product.details' | translate"><div class="col" style="padding-top:1rem">
                <p>{{ sv.description }}</p>
                <dl class="kv">
                  <dt>{{ 'booking.hours' | translate }}</dt><dd>{{ sv.openTime }} - {{ sv.closeTime }}</dd>
                  <dt>{{ 'booking.workingDays' | translate }}</dt><dd>{{ days(sv) }}</dd>
                  <dt>{{ 'filter.area' | translate }}</dt><dd>{{ sv.coveredAreas.join('، ') }}</dd>
                  <dt>{{ 'service.capacity' | translate }}</dt><dd>{{ sv.capacity }}</dd>
                  @if (sv.maxGuests) { <dt>{{ 'service.maxGuests' | translate }}</dt><dd>{{ sv.maxGuests }}</dd> }
                  @if (sv.minOrder) { <dt>{{ 'service.minOrder' | translate }}</dt><dd>{{ sv.minOrder }}</dd> }
                </dl>
                @if (sv.amenities?.length) { <div class="chip-list">@for (a of sv.amenities; track a) { <span class="badge info">{{ a }}</span> }</div> }
                @if (sv.tiers.length) { <h3>{{ 'service.tiers' | translate }}</h3><div class="grid-3">@for (t of sv.tiers; track t.name) { <div class="card"><b>{{ t.name }}</b> <span class="price">{{ t.price | money }}</span><ul class="small">@for (f of t.features; track f) { <li>{{ f }}</li> }</ul></div> }</div> }
                @if (sv.menu?.length) { <h3>{{ 'service.menu' | translate }}</h3><div class="grid-3">@for (m of sv.menu; track m.name) { <div class="card"><b>{{ m.name }}</b> <span class="price">{{ m.pricePerPerson | money }}</span> <span class="muted small">/ {{ 'pricing.perPerson' | translate }}</span><ul class="small">@for (f of m.items; track f) { <li>{{ f }}</li> }</ul></div> }</div> }
                @if (sv.bookingTerms) { <div class="alert"><b>{{ 'service.terms' | translate }}:</b> {{ sv.bookingTerms }}</div> }</div></mat-tab>
              <mat-tab [label]="('review.title' | translate) + ' (' + reviews().length + ')'"><div class="col" style="padding-top:1rem">
                <app-review-form [eligible]="!!source()" [reason]="auth.currentUser() ? 'review.needCompleted' : 'review.loginFirst'" (submitted)="submitReview($event)" /><app-review-list [reviews]="reviews()" /></div></mat-tab>
              <mat-tab [label]="('comment.title' | translate) + ' (' + comments().length + ')'"><div style="padding-top:1rem">
                <app-comment-thread [comments]="comments()" [userId]="auth.currentUser()?.id ?? ''" (add)="addComment($event)" (like)="likeComment($event)" /></div></mat-tab>
            </mat-tab-group>
          </div>
          <aside class="card col">
            <div class="muted small">{{ biz() }} · <a [routerLink]="['/businesses', sv.providerId]">{{ 'business.profile' | translate }}</a></div>
            <app-rating-stars [value]="sv.ratingAvg" [count]="sv.ratingCount" />
            <h3 class="price">{{ sv.basePrice | money }} <span class="muted small">/ {{ 'pricing.' + sv.pricingModel | translate }}</span></h3>
            @if (auth.currentUser()?.role === 'Customer') { <a mat-flat-button color="primary" [routerLink]="[base(sv), sv.id, 'book']"><mat-icon>event_available</mat-icon> {{ 'booking.bookNow.' + sv.type | translate }}</a> }
            @else if (!auth.currentUser()) { <a mat-flat-button color="primary" routerLink="/login" [queryParams]="{ returnUrl: base(sv) + '/' + sv.id }">{{ 'auth.loginToShop' | translate }}</a> }
          </aside>
        </div>
      </div>
    }`
})
export class ServiceDetailsPage {
  private route = inject(ActivatedRoute); private servs = inject(ServicesApiService); private dir = inject(DirectoryService);
  private commentsApi = inject(CommentsApiService); private reviewsApi = inject(ReviewsApiService); private reviewSvc = inject(ReviewService);
  private toast = inject(ToastService); private lang = inject(LanguageService);
  auth = inject(AuthService); state = inject(CatalogStateService);
  s = signal<ServiceItem | null>(null); biz = signal(''); comments = signal<Comment[]>([]); reviews = signal<Review[]>([]); source = signal<ReviewSource | null>(null);
  base(sv: ServiceItem) { return BASE[sv.type]; }
  days(sv: ServiceItem) { const ar = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']; return sv.workingDays.map(d => (this.lang.lang() === 'ar' ? ar : en)[d]).join('، '); }
  constructor() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.servs.getById(id).subscribe(sv => {
      this.s.set(sv);
      this.dir.businesses().subscribe(m => this.biz.set(this.dir.nameOf(m, sv.providerId)));
      forkJoin({ c: this.commentsApi.getAll({ targetId: id }), r: this.reviewsApi.getAll({ targetId: id }) }).subscribe(({ c, r }) => {
        this.comments.set(c.filter(x => x.targetType === 'service'));
        this.reviews.set(r.filter(x => x.targetType === 'service').sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      });
      const u = this.auth.currentUser();
      if (u?.role === 'Customer') this.reviewSvc.eligibleSource(u.id, 'service', id).subscribe(x => this.source.set(x));
    });
  }
  submitReview(e: { rating: number; comment: string }) {
    const s = this.source(); if (!s) return;
    this.reviewSvc.submit(this.auth.currentUser()!, 'service', this.s()!.id, s, e.rating, e.comment).subscribe(r => {
      this.reviews.update(l => [r, ...l]); this.source.set(null); this.toast.success('review.thanks');
      this.servs.getById(r.targetId).subscribe(sv => this.s.set(sv));
    });
  }
  addComment(e: { text: string; parentId?: string }) {
    const u = this.auth.currentUser()!;
    this.commentsApi.create({ userId: u.id, userName: u.fullName, targetType: 'service', targetId: this.s()!.id, text: e.text, likes: [], createdAt: nowIso(), ...(e.parentId ? { parentId: e.parentId } : {}) })
      .subscribe(x => this.comments.update(l => [...l, x]));
  }
  likeComment(c: Comment) {
    const uid = this.auth.currentUser()?.id; if (!uid) return;
    const likes = c.likes.includes(uid) ? c.likes.filter(x => x !== uid) : [...c.likes, uid];
    this.commentsApi.update(c.id, { likes }).subscribe(x => this.comments.update(l => l.map(y => (y.id === x.id ? x : y))));
  }
}

/** نموذج حجز مباشر (خدمة/قاعة/تموين): يدخل مباشرة لدورة الطلب بدون سلة */
@Component({
  selector: 'app-booking-form-page', standalone: false,
  template: `
    @if (s(); as sv) {
      <div class="container col">
        <app-page-header [title]="'booking.bookNow.' + sv.type" [crumbs]="[{ label: sv.name, link: base(sv) + '/' + sv.id }, { label: 'booking.form' }]" />
        <div class="split">
          <form class="card col" [formGroup]="form" (ngSubmit)="submit()">
            <app-time-slot-picker [service]="sv" [bookings]="bookings()" (selection)="slot.set($event)" />
            @if (sv.pricingModel !== 'perHour' || sv.type === 'catering' || sv.type === 'venue') {
              <mat-form-field><mat-label>{{ 'booking.guests' | translate }}</mat-label><input matInput type="number" min="1" formControlName="guests" />
                @if (form.controls.guests.errors?.['max']) { <mat-error>{{ 'validation.maxGuests' | translate: { max: sv.maxGuests } }}</mat-error> }
                @if (form.controls.guests.errors?.['min']) { <mat-error>{{ 'validation.minOrder' | translate: { min: sv.minOrder } }}</mat-error> }</mat-form-field>
            }
            @if (sv.pricingModel === 'perBooking' && sv.tiers.length) {
              <mat-form-field><mat-label>{{ 'service.tiers' | translate }}</mat-label><mat-select formControlName="tier"><mat-option value="">{{ 'service.basePrice' | translate }}</mat-option>
                @for (t of sv.tiers; track t.name) { <mat-option [value]="t.name">{{ t.name }} — {{ t.price | money }}</mat-option> }</mat-select></mat-form-field>
            }
            @if (sv.pricingModel === 'perPerson' && sv.menu?.length) {
              <mat-form-field><mat-label>{{ 'service.menu' | translate }}</mat-label><mat-select formControlName="tier"><mat-option value="">{{ 'service.basePrice' | translate }}</mat-option>
                @for (m of sv.menu; track m.name) { <mat-option [value]="m.name">{{ m.name }} — {{ m.pricePerPerson | money }}</mat-option> }</mat-select></mat-form-field>
            }
            <mat-form-field><mat-label>{{ 'booking.location' | translate }}</mat-label><input matInput formControlName="location" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'booking.notes' | translate }}</mat-label><textarea matInput rows="2" formControlName="notes"></textarea></mat-form-field>
            <mat-form-field><mat-label>{{ 'booking.event' | translate }}</mat-label><mat-select formControlName="eventId"><mat-option value="">{{ 'common.none' | translate }}</mat-option>
              @for (e of events(); track e.id) { <mat-option [value]="e.id">{{ e.name }} ({{ e.date }})</mat-option> }</mat-select></mat-form-field>
            @if (conflict()) { <div class="alert danger">{{ 'validation.slotFull' | translate }}</div> }
            <div><button mat-flat-button color="primary" [disabled]="!ready() || busy()">{{ 'booking.send' | translate }}</button></div>
            <p class="muted small">{{ 'booking.noPaymentNow' | translate }}</p>
          </form>
          <aside class="card col"><h3>{{ 'cost.summary' | translate }}</h3>
            @if (cost(); as c) { <app-cost-breakdown [lines]="[{ label: 'booking.' + c.label, amount: c.total }]" [total]="c.total" /><div class="muted small">{{ c.units }} × {{ c.unit | money }}</div> }
            @else { <div class="muted">{{ 'booking.pickSlot' | translate }}</div> }
          </aside>
        </div>
      </div>
    }`
})
export class BookingFormPage {
  private route = inject(ActivatedRoute); private router = inject(Router); private fb = inject(NonNullableFormBuilder);
  private servs = inject(ServicesApiService); private bookingsApi = inject(BookingsApiService); private pricing = inject(PricingService);
  private availability = inject(AvailabilityService); private flow = inject(RequestFlowService); private eventsSvc = inject(EventPlanningService);
  private auth = inject(AuthService); private toast = inject(ToastService);
  s = signal<ServiceItem | null>(null); bookings = signal<Booking[]>([]); events = signal<EventPlan[]>([]);
  slot = signal<SlotSelection | null>(null); busy = signal(false);
  form = this.fb.group({ guests: [1], tier: [''], location: [''], notes: [''], eventId: [''] });
  private vals = signal(this.form.getRawValue());
  base(sv: ServiceItem) { return BASE[sv.type]; }
  cost = computed(() => {
    const sv = this.s(), sl = this.slot(), v = this.vals();
    return sv && sl ? this.pricing.calculateBooking(sv, { start: sl.start, end: sl.end, guests: Number(v.guests) || 1, tierName: v.tier || undefined }) : null;
  });
  conflict = computed(() => { const sv = this.s(), sl = this.slot(); return !!(sv && sl) && !this.availability.isSlotAvailable(sv, this.bookings(), sl.date, sl.start, sl.end); });
  ready = computed(() => { this.vals(); return this.form.valid && !!this.slot() && !this.conflict(); });
  constructor() {
    this.form.valueChanges.subscribe(() => this.vals.set(this.form.getRawValue()));
    const id = this.route.snapshot.paramMap.get('id')!;
    forkJoin({ s: this.servs.getById(id), b: this.bookingsApi.getAll({ serviceId: id }) }).subscribe(({ s, b }) => {
      this.s.set(s); this.bookings.set(b);
      const g = this.form.controls.guests;
      const v = [Validators.required, Validators.min(Math.max(1, s.minOrder ?? 1)), Validators.pattern(/^\d+$/)];
      if (s.maxGuests) v.push(Validators.max(s.maxGuests));
      g.setValidators(v); g.setValue(Math.max(1, s.minOrder ?? 1));
      if (s.type === 'service' && s.pricingModel === 'perHour') g.clearValidators();
      g.updateValueAndValidity();
    });
    const u = this.auth.currentUser();
    if (u) this.eventsSvc.eventsForUser(u).subscribe(e => this.events.set(e.filter(x => x.customerId === u.id)));
    this.route.queryParamMap.subscribe(q => { const e = q.get('event'); if (e) this.form.controls.eventId.setValue(e); });
  }
  submit() {
    const sv = this.s(), sl = this.slot(), u = this.auth.currentUser();
    if (!sv || !sl || !u || !this.cost()) return;
    this.busy.set(true);
    // فحص توفر نهائي بقراءة حديثة قبل الإنشاء
    this.bookingsApi.getAll({ serviceId: sv.id }).subscribe(fresh => {
      if (!this.availability.isSlotAvailable(sv, fresh, sl.date, sl.start, sl.end)) { this.bookings.set(fresh); this.toast.error('validation.slotFull'); this.busy.set(false); return; }
      const v = this.form.getRawValue();
      const data: Omit<Booking, 'id'> = {
        customerId: u.id, providerId: sv.providerId, serviceId: sv.id, serviceType: sv.type, serviceName: sv.name,
        date: sl.date, startTime: sl.start, endTime: sl.end, guests: Number(v.guests) || 1, totalCost: this.cost()!.total, status: 'Pending', createdAt: nowIso(),
        ...(v.tier ? { tierName: v.tier } : {}), ...(v.location ? { location: v.location } : {}), ...(v.notes ? { notes: v.notes } : {}), ...(v.eventId ? { eventId: v.eventId } : {})
      };
      this.flow.submit([{ kind: 'booking', data }]).subscribe({
        next: ([c]) => { this.toast.success('booking.sent'); this.router.navigate(['/me/bookings', c.req.id]); },
        error: () => this.busy.set(false)
      });
    });
  }
}

@Component({
  selector: 'app-package-list-page', standalone: false,
  template: `<div class="container"><app-page-header title="packages.title" />
    <div class="row mb"><mat-button-toggle-group [value]="owner()" (change)="owner.set($event.value)"><mat-button-toggle value="">{{ 'common.all' | translate }}</mat-button-toggle>
      <mat-button-toggle value="Company">{{ 'role.Company' | translate }}</mat-button-toggle><mat-button-toggle value="ServiceProvider">{{ 'role.ServiceProvider' | translate }}</mat-button-toggle></mat-button-toggle-group></div>
    <div class="grid">@for (p of shown(); track p.id) { <app-package-card [pkg]="p" /> } @empty { <app-empty-state message="packages.none" icon="redeem" /> }</div></div>`
})
export class PackageListPage {
  items = signal<Package[]>([]); owner = signal('');
  shown = computed(() => this.items().filter(p => p.active && (!this.owner() || p.ownerRole === this.owner())));
  constructor() { inject(PackagesApiService).getAll().subscribe(l => this.items.set(l)); }
}

/**
 * تفاصيل الباقة. آلية "طلب الباقة" غير محسومة في الدليل (لا مجموعة ولا حقل packageId)،
 * لذلك نوفّر مؤقتًا اختصارات تعمل على النماذج المعتمدة: فتح عناصرها، إضافتها للسلة، أو لاحتياجات فعالية.
 */
@Component({
  selector: 'app-package-details-page', standalone: false,
  template: `
    @if (pkg(); as p) {
      <div class="container col">
        <app-page-header [title]="p.name" [crumbs]="[{ label: 'nav.packages', link: '/packages' }, { label: p.name }]" />
        <div class="split">
          <div class="col">
            @if (p.images.length) { <app-image-gallery [images]="p.images" /> }
            <p>{{ p.description }}</p>
            <div class="muted">{{ p.eventType }} · {{ p.attendees }} {{ 'common.persons' | translate }} · <a [routerLink]="['/businesses', p.ownerId]">{{ owner() }}</a></div>
            <h3>{{ 'packages.items' | translate }}</h3>
            <table class="simple">@for (i of p.items; track i.itemId) { <tr><td>{{ i.quantity }} ×</td><td>{{ i.name }}</td><td><a [routerLink]="[i.itemType === 'product' ? '/products' : '/services', i.itemId]">{{ 'common.details' | translate }}</a></td></tr> }</table>
          </div>
          <aside class="card col">
            <h2 class="price">{{ p.price | money }}</h2>
            <div class="alert warning small">{{ 'packages.requestNote' | translate }}</div>
            @if (auth.currentUser()?.role === 'Customer') {
              @if (p.ownerRole === 'Company') { <button mat-flat-button color="primary" (click)="addAll()"><mat-icon>add_shopping_cart</mat-icon> {{ 'packages.addToCart' | translate }}</button> }
              <mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'booking.event' | translate }}</mat-label><mat-select [value]="eventId()" (selectionChange)="eventId.set($event.value)">
                @for (e of events(); track e.id) { <mat-option [value]="e.id">{{ e.name }}</mat-option> }</mat-select></mat-form-field>
              <button mat-stroked-button [disabled]="!eventId()" (click)="toEvent()"><mat-icon>event_note</mat-icon> {{ 'packages.addToEvent' | translate }}</button>
              <button mat-icon-button (click)="state.toggleWish('package', p.id)"><mat-icon>{{ state.isWished('package', p.id) ? 'favorite' : 'favorite_border' }}</mat-icon></button>
            } @else if (!auth.currentUser()) { <a mat-flat-button color="primary" routerLink="/login">{{ 'auth.loginToShop' | translate }}</a> }
          </aside>
        </div>
      </div>
    }`
})
export class PackageDetailsPage {
  private route = inject(ActivatedRoute); private pkgs = inject(PackagesApiService); private prods = inject(ProductsApiService);
  private dir = inject(DirectoryService); private cart = inject(CartService); private toast = inject(ToastService);
  private eventsSvc = inject(EventPlanningService);
  private catsApi = inject(CategoriesApiService);
  auth = inject(AuthService); state = inject(CatalogStateService); private router = inject(Router);
  pkg = signal<Package | null>(null); owner = signal(''); events = signal<EventPlan[]>([]); eventId = signal('');
  constructor() {
    this.pkgs.getById(this.route.snapshot.paramMap.get('id')!).subscribe(p => {
      this.pkg.set(p); this.dir.businesses().subscribe(m => this.owner.set(this.dir.nameOf(m, p.ownerId)));
    });
    const u = this.auth.currentUser();
    if (u?.role === 'Customer') this.eventsSvc.eventsForUser(u).subscribe(e => this.events.set(e.filter(x => this.eventsSvc.canEdit(x, u))));
  }
  addAll() {
    const p = this.pkg()!;
    forkJoin(p.items.filter(i => i.itemType === 'product').map(i => this.prods.getById(i.itemId))).subscribe(list => {
      let n = 0;
      list.forEach((prod, idx) => {
        if (prod.offerType === 'rent') return;
        const qty = p.items.filter(i => i.itemType === 'product')[idx].quantity;
        this.cart.add({ productId: prod.id, companyId: prod.companyId, name: prod.name, image: prod.images[0], mode: 'buy', quantity: qty, unitPrice: prod.salePrice ?? 0, deliveryFee: prod.deliveryFee });
        n++;
      });
      this.toast.success(n ? 'cart.added' : 'packages.rentOnly');
      if (n) this.router.navigateByUrl('/cart');
    });
  }
  toEvent() {
    const e = this.events().find(x => x.id === this.eventId()), p = this.pkg();
    if (!e || !p) return;
    this.catsApi.getAll().subscribe(cats => {
      const reqs: EventRequirement[] = p.items.map(i => ({ id: Math.random().toString(36).slice(2, 10), title: i.name, categoryId: cats[0]?.id ?? '', quantity: i.quantity, status: 'Needed' as const }));
      this.eventsApi.update(e.id, { requirements: [...e.requirements, ...reqs] }).subscribe(() => { this.toast.success('packages.addedToEvent'); this.router.navigate(['/events', e.id, 'requirements']); });
    });
  }
  private eventsApi = inject(EventsApiService);
}
