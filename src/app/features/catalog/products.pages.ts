import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { AvailabilityService } from '../../core/services/availability.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { CartService } from '../../core/services/cart.service';
import { CatalogStateService } from '../../core/services/catalog-state.service';
import { DirectoryService } from '../../core/services/directory.service';
import { LanguageService } from '../../core/services/language.service';
import { ReviewService, ReviewSource } from '../../core/services/review.service';
import { ToastService } from '../../core/services/toast.service';
import {
  CategoriesApiService, CommentsApiService, OrdersApiService, PackagesApiService, ProductsApiService,
  RentalsApiService, ReviewsApiService, ServicesApiService
} from '../../core/services/api';
import { Category, Comment, Order, Package, Product, Rental, Review, ServiceItem, User } from '../../core/models/models';
import { FilterField } from '../../shared/components/pickers.components';
import { RentalSelection } from '../../shared/components/pickers.components';
import { nowIso } from '../../core/utils/date.utils';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-product-list-page', standalone: false,
  template: `
    <div class="container">
      <app-page-header title="products.title" />
      <div class="split2">
        <aside><app-filter-panel [fields]="fields()" (changed)="filters.set($event); page.set(0)" /></aside>
        <section>
          <div class="row-between mb"><span class="muted">{{ filtered().length }} {{ 'common.results' | translate }}</span>
            <mat-form-field style="max-width:220px" subscriptSizing="dynamic"><mat-label>{{ 'common.sort' | translate }}</mat-label>
              <mat-select [value]="sort()" (selectionChange)="sort.set($event.value)">
                <mat-option value="rating">{{ 'sort.rating' | translate }}</mat-option><mat-option value="priceAsc">{{ 'sort.priceAsc' | translate }}</mat-option>
                <mat-option value="priceDesc">{{ 'sort.priceDesc' | translate }}</mat-option><mat-option value="newest">{{ 'sort.newest' | translate }}</mat-option></mat-select></mat-form-field></div>
          @if (loading()) { <app-skeleton /> } @else {
            <div class="grid">@for (p of paged(); track p.id) {
              <app-product-card [product]="p" [businessName]="biz(p.companyId)" [inWishlist]="state.isWished('product', p.id)" [inCompare]="state.inCompare(p.id)"
                (wish)="state.toggleWish('product', p.id)" (compare)="state.toggleCompare(p.id)" /> } @empty { <app-empty-state message="common.noResults" /> }</div>
            <app-paginator [total]="filtered().length" [page]="page()" [pageSize]="size()" (pageChange)="page.set($event.page); size.set($event.size)" />
          }
        </section>
      </div>
      @if (state.compareIds().length) { <div class="cmpbar card row-between"><span>{{ state.compareIds().length }} {{ 'compare.selected' | translate }}</span>
        <span class="row"><button mat-button (click)="state.compareIds.set([])">{{ 'common.clear' | translate }}</button><a mat-flat-button color="primary" routerLink="/compare">{{ 'compare.open' | translate }}</a></span></div> }
    </div>`,
  styles: [`.split2 { display: grid; gap: 1.5rem; grid-template-columns: 280px 1fr; align-items: start; } @media (max-width: 900px) { .split2 { grid-template-columns: 1fr; } }
    .cmpbar { position: sticky; bottom: 1rem; margin-top: 1rem; z-index: 50; }`]
})
export class ProductListPage {
  private prods = inject(ProductsApiService); private cats = inject(CategoriesApiService); private dir = inject(DirectoryService);
  private route = inject(ActivatedRoute); private lang = inject(LanguageService);
  state = inject(CatalogStateService);
  products = signal<Product[]>([]); categories = signal<Category[]>([]); names = signal(new Map<string, User>());
  loading = signal(true); filters = signal<Record<string, string>>({}); sort = signal('rating'); page = signal(0); size = signal(12);
  biz(id: string) { return this.dir.nameOf(this.names(), id); }
  fields = computed<FilterField[]>(() => [
    { key: 'q', label: 'filter.search', type: 'text' },
    { key: 'category', label: 'filter.category', type: 'select', options: this.categories().filter(c => c.appliesTo === 'product').map(c => ({ value: c.id, label: this.lang.lang() === 'ar' ? c.nameAr : c.nameEn })) },
    { key: 'offer', label: 'filter.offer', type: 'select', options: [{ value: 'sale', label: 'offer.sale' }, { value: 'rent', label: 'offer.rent' }] },
    { key: 'condition', label: 'filter.condition', type: 'select', options: ['New', 'Excellent', 'Good', 'Fair'].map(c => ({ value: c, label: 'condition.' + c })) },
    { key: 'company', label: 'filter.company', type: 'select', options: [...this.names().values()].filter(u => u.role === 'Company').map(u => ({ value: u.id, label: u.business?.name ?? u.fullName })) },
    { key: 'price', label: 'filter.price', type: 'range' },
    { key: 'rating', label: 'filter.rating', type: 'rating' }
  ]);
  private unit = (p: Product) => p.salePrice ?? p.dailyPrice ?? 0;
  filtered = computed(() => {
    const f = this.filters(), q = (f['q'] ?? '').toLowerCase().trim();
    let list = this.products().filter(p => {
      if (q && !(p.name + ' ' + p.description + ' ' + p.keywords.join(' ')).toLowerCase().includes(q)) return false;
      if (f['category'] && p.categoryId !== f['category']) return false;
      if (f['offer'] && !(p.offerType === 'both' || p.offerType === f['offer'])) return false;
      if (f['condition'] && p.condition !== f['condition']) return false;
      if (f['company'] && p.companyId !== f['company']) return false;
      if (f['priceMin'] && this.unit(p) < +f['priceMin']) return false;
      if (f['priceMax'] && this.unit(p) > +f['priceMax']) return false;
      if (f['rating'] && p.ratingAvg < +f['rating']) return false;
      return true;
    });
    const s = this.sort();
    list = [...list].sort((a, b) => s === 'priceAsc' ? this.unit(a) - this.unit(b) : s === 'priceDesc' ? this.unit(b) - this.unit(a)
      : s === 'newest' ? b.createdAt.localeCompare(a.createdAt) : b.ratingAvg - a.ratingAvg);
    return list;
  });
  paged = computed(() => this.filtered().slice(this.page() * this.size(), (this.page() + 1) * this.size()));
  constructor() {
    forkJoin({ p: this.prods.getAll(), c: this.cats.getAll(), d: this.dir.businesses() }).subscribe(r => {
      this.products.set(r.p); this.categories.set(r.c); this.names.set(r.d); this.loading.set(false);
      const cat = this.route.snapshot.queryParamMap.get('category');
      if (cat) this.filters.set({ category: cat });
    });
  }
}

@Component({
  selector: 'app-product-details-page', standalone: false,
  template: `
    @if (product(); as p) {
      <div class="container col gap-l">
        <app-page-header [title]="p.name" [crumbs]="[{ label: 'nav.products', link: '/products' }, { label: p.name }]">
          <button mat-stroked-button (click)="state.toggleWish('product', p.id)"><mat-icon>{{ state.isWished('product', p.id) ? 'favorite' : 'favorite_border' }}</mat-icon></button>
          <button mat-stroked-button (click)="state.toggleCompare(p.id)"><mat-icon>compare_arrows</mat-icon> {{ 'common.compare' | translate }}</button>
        </app-page-header>
        <div class="split">
          <div class="col">
            <app-image-gallery [images]="p.images" />
            <mat-tab-group>
              <mat-tab [label]="'product.details' | translate"><div class="col" style="padding-top:1rem"><p>{{ p.description }}</p>
                @if (p.specifications.length) { <table class="simple">@for (s of p.specifications; track s.key) { <tr><td class="muted">{{ s.key }}</td><td>{{ s.value }}</td></tr> }</table> }
                @if (p.rentalTerms) { <div class="alert"><b>{{ 'product.rentalTerms' | translate }}:</b> {{ p.rentalTerms }}</div> }</div></mat-tab>
              <mat-tab [label]="('review.title' | translate) + ' (' + reviews().length + ')'"><div class="col" style="padding-top:1rem">
                <app-review-form [eligible]="!!source()" [reason]="reviewReason()" (submitted)="submitReview($event)" /><app-review-list [reviews]="reviews()" /></div></mat-tab>
              <mat-tab [label]="('comment.title' | translate) + ' (' + comments().length + ')'"><div style="padding-top:1rem">
                <app-comment-thread [comments]="comments()" [userId]="auth.currentUser()?.id ?? ''" (add)="addComment($event)" (like)="likeComment($event)" /></div></mat-tab>
            </mat-tab-group>
          </div>
          <aside class="col">
            <div class="card col">
              <div class="muted small">{{ biz() }} · <a [routerLink]="['/businesses', p.companyId]">{{ 'business.profile' | translate }}</a></div>
              <app-rating-stars [value]="p.ratingAvg" [count]="p.ratingCount" />
              <div><span class="badge neutral">{{ 'condition.' + p.condition | translate }}</span></div>
              @if (canShop()) {
                @if (p.offerType !== 'rent') {
                  <h3>{{ 'product.buy' | translate }}: <span class="price">{{ p.salePrice | money }}</span></h3>
                  <div class="muted small">{{ 'rental.available' | translate }}: {{ availSale() }}</div>
                  <div class="row"><mat-form-field style="width:110px" subscriptSizing="dynamic"><mat-label>{{ 'common.quantity' | translate }}</mat-label>
                    <input matInput type="number" min="1" [value]="qty()" (input)="qty.set(+$any($event.target).value)" /></mat-form-field>
                    <button mat-flat-button color="primary" [disabled]="qty() < 1 || !isInt(qty()) || qty() > availSale()" (click)="addBuy()"><mat-icon>add_shopping_cart</mat-icon> {{ 'cart.addBuy' | translate }}</button></div>
                  @if (qty() > availSale()) { <div class="field-error">{{ 'validation.maxQuantity' | translate: { max: availSale() } }}</div> }
                }
                @if (p.offerType !== 'sale') {
                  <mat-divider />
                  <h3>{{ 'product.rent' | translate }}: <span class="price">{{ p.dailyPrice | money }}</span> / {{ 'product.day' | translate }}
                    @if (p.weeklyPrice) { · <span class="price">{{ p.weeklyPrice | money }}</span> / {{ 'product.week' | translate }} }</h3>
                  <app-rental-picker [product]="p" [rentals]="rentals()" [orders]="orders()" (add)="addRent($event)" />
                }
              } @else if (!auth.currentUser()) { <a mat-flat-button color="primary" routerLink="/login" [queryParams]="{ returnUrl: '/products/' + p.id }">{{ 'auth.loginToShop' | translate }}</a> }
            </div>
            @if (p.offerType === 'both') {
              <div class="card col"><h3><mat-icon style="vertical-align:middle">auto_awesome</mat-icon> {{ 'ai.rentOrBuy' | translate }}</h3>
                <div class="row"><mat-form-field style="width:100px" subscriptSizing="dynamic"><mat-label>{{ 'ai.days' | translate }}</mat-label><input matInput type="number" min="1" [value]="rbDays()" (input)="rbDays.set(+$any($event.target).value)" /></mat-form-field>
                  <mat-form-field style="width:100px" subscriptSizing="dynamic"><mat-label>{{ 'ai.times' | translate }}</mat-label><input matInput type="number" min="1" [value]="rbTimes()" (input)="rbTimes.set(+$any($event.target).value)" /></mat-form-field></div>
                <button mat-stroked-button [disabled]="aiBusy()" (click)="rentOrBuy()">{{ 'ai.analyze' | translate }}</button>
                @if (rb(); as r) { <div class="alert"><div>{{ 'ai.rentTotal' | translate }}: {{ r.rentTotal | money }} · {{ 'ai.buyTotal' | translate }}: {{ r.buyTotal | money }}</div>
                  <b>{{ 'ai.verdict.' + r.verdict | translate }}</b> — {{ r.explanation }}</div> }
              </div>
            }
            @if (p.offerType !== 'sale' && canShop()) {
              <div class="card col"><h3><mat-icon style="vertical-align:middle">auto_awesome</mat-icon> {{ 'ai.availability' | translate }}</h3>
                <p class="muted small">{{ 'ai.availabilityHint' | translate }}</p>
                <div class="row"><mat-form-field style="width:90px" subscriptSizing="dynamic"><mat-label>{{ 'common.quantity' | translate }}</mat-label><input matInput type="number" min="1" [value]="avQty()" (input)="avQty.set(+$any($event.target).value)" /></mat-form-field>
                  <mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'rental.startDate' | translate }}</mat-label><input matInput type="date" [value]="avStart()" (input)="avStart.set($any($event.target).value)" /></mat-form-field>
                  <mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'rental.endDate' | translate }}</mat-label><input matInput type="date" [value]="avEnd()" (input)="avEnd.set($any($event.target).value)" /></mat-form-field></div>
                <button mat-stroked-button [disabled]="aiBusy() || !avStart() || !avEnd() || avEnd() < avStart()" (click)="split()">{{ 'ai.suggestSplit' | translate }}</button>
                @if (sp(); as s) {
                  <div class="alert">{{ s.explanation }}</div>
                  @for (x of s.parts; track x.product.id) { <div class="row-between"><span>{{ x.quantity }} × {{ x.product.name }}</span><a [routerLink]="['/products', x.product.id]">{{ 'common.details' | translate }}</a></div> }
                  @if (s.missing > 0) { <div class="field-error">{{ 'ai.missing' | translate: { n: s.missing } }}</div> }
                  @if (s.parts.length) { <button mat-flat-button color="primary" (click)="addSplit()">{{ 'ai.addSplit' | translate }}</button> }
                }
              </div>
            }
            @if (aiError()) { <div class="alert danger">{{ 'ai.error' | translate }}</div> }
          </aside>
        </div>
      </div>
    }`
})
export class ProductDetailsPage {
  private route = inject(ActivatedRoute); private router = inject(Router);
  private prods = inject(ProductsApiService); private rentalsApi = inject(RentalsApiService); private ordersApi = inject(OrdersApiService);
  private commentsApi = inject(CommentsApiService); private reviewsApi = inject(ReviewsApiService); private reviewSvc = inject(ReviewService);
  private dir = inject(DirectoryService); private availability = inject(AvailabilityService); private ai = inject(AiFeaturesService);
  private cart = inject(CartService); private toast = inject(ToastService);
  auth = inject(AuthService); state = inject(CatalogStateService);
  product = signal<Product | null>(null); rentals = signal<Rental[]>([]); orders = signal<Order[]>([]);
  comments = signal<Comment[]>([]); reviews = signal<Review[]>([]); source = signal<ReviewSource | null>(null);
  biz = signal(''); qty = signal(1);
  rbDays = signal(3); rbTimes = signal(4); rb = signal<any>(null);
  avQty = signal(10); avStart = signal(''); avEnd = signal(''); sp = signal<any>(null);
  aiBusy = signal(false); aiError = signal(false);
  private sub?: Subscription;
  canShop = computed(() => this.auth.currentUser()?.role === 'Customer');
  availSale = computed(() => (this.product() ? Math.max(0, this.availability.getAvailableForSale(this.product()!, this.rentals(), this.orders())) : 0));
  reviewReason = computed(() => (this.auth.currentUser() ? 'review.needCompleted' : 'review.loginFirst'));
  isInt = Number.isInteger;

  constructor() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.availability.loadProductContext(id).subscribe(ctx => {
      this.product.set(ctx.product); this.rentals.set(ctx.rentals); this.orders.set(ctx.orders);
      this.dir.businesses().subscribe(m => this.biz.set(this.dir.nameOf(m, ctx.product.companyId)));
      this.loadSocial(id);
    });
  }
  private loadSocial(id: string) {
    forkJoin({ c: this.commentsApi.getAll({ targetId: id }), r: this.reviewsApi.getAll({ targetId: id }) }).subscribe(({ c, r }) => {
      this.comments.set(c.filter(x => x.targetType === 'product'));
      this.reviews.set(r.filter(x => x.targetType === 'product').sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    });
    const u = this.auth.currentUser();
    if (u?.role === 'Customer') this.reviewSvc.eligibleSource(u.id, 'product', id).subscribe(s => this.source.set(s));
  }
  addBuy() {
    const p = this.product()!;
    this.cart.add({ productId: p.id, companyId: p.companyId, name: p.name, image: p.images[0], mode: 'buy', quantity: this.qty(), unitPrice: p.salePrice ?? 0, deliveryFee: p.deliveryFee });
    this.toast.success('cart.added');
  }
  addRent(s: RentalSelection) {
    const p = this.product()!;
    this.cart.add({ productId: p.id, companyId: p.companyId, name: p.name, image: p.images[0], mode: 'rent', quantity: s.quantity, unitPrice: p.dailyPrice ?? 0,
      startDate: s.start, endDate: s.end, rentalCost: s.cost.rentalCost, deposit: s.cost.deposit, deliveryFee: s.cost.deliveryFee });
    this.toast.success('cart.added');
  }
  submitReview(e: { rating: number; comment: string }) {
    const u = this.auth.currentUser()!, s = this.source();
    if (!s) return;
    this.reviewSvc.submit(u, 'product', this.product()!.id, s, e.rating, e.comment).subscribe(r => {
      this.reviews.update(l => [r, ...l]); this.source.set(null); this.toast.success('review.thanks');
      this.prods.getById(r.targetId).subscribe(p => this.product.set(p));
    });
  }
  addComment(e: { text: string; parentId?: string }) {
    const u = this.auth.currentUser()!;
    const c: Omit<Comment, 'id'> = { userId: u.id, userName: u.fullName, targetType: 'product', targetId: this.product()!.id, text: e.text, likes: [], createdAt: nowIso(), ...(e.parentId ? { parentId: e.parentId } : {}) };
    this.commentsApi.create(c).subscribe(x => this.comments.update(l => [...l, x]));
  }
  likeComment(c: Comment) {
    const uid = this.auth.currentUser()?.id;
    if (!uid) return;
    const likes = c.likes.includes(uid) ? c.likes.filter(x => x !== uid) : [...c.likes, uid];
    this.commentsApi.update(c.id, { likes }).subscribe(x => this.comments.update(l => l.map(y => (y.id === x.id ? x : y))));
  }

  private run<T>(obs: import('rxjs').Observable<T>, done: (r: T) => void) {
    this.aiBusy.set(true); this.aiError.set(false);
    this.sub = obs.subscribe({ next: r => { done(r); this.aiBusy.set(false); }, error: () => { this.aiError.set(true); this.aiBusy.set(false); } });
  }
  rentOrBuy() { this.run(this.ai.rentOrBuy(this.product()!, Math.max(1, this.rbDays()), Math.max(1, this.rbTimes())), r => this.rb.set(r)); }
  split() { this.run(this.ai.availabilityAssistant(this.product()!, Math.max(1, this.avQty()), this.avStart(), this.avEnd()), r => this.sp.set(r)); }
  addSplit() {
    const s = this.sp(); if (!s) return;
    for (const part of s.parts) {
      const p = part.product as Product;
      const cost = { rentalCost: 0, deposit: 0, deliveryFee: p.deliveryFee };
      const days = Math.max(1, Math.round((Date.parse(this.avEnd()) - Date.parse(this.avStart())) / 86400000) + 1);
      const weeks = Math.floor(days / 7), rest = days % 7, daily = p.dailyPrice ?? 0, weekly = p.weeklyPrice ?? daily * 7;
      cost.rentalCost = (weeks * weekly + rest * daily) * part.quantity; cost.deposit = (p.deposit ?? 0) * part.quantity;
      this.cart.add({ productId: p.id, companyId: p.companyId, name: p.name, image: p.images[0], mode: 'rent', quantity: part.quantity, unitPrice: daily,
        startDate: this.avStart(), endDate: this.avEnd(), ...cost });
    }
    this.toast.success('cart.added'); this.router.navigateByUrl('/cart');
  }
}

@Component({
  selector: 'app-compare-page', standalone: false,
  template: `
    <div class="container col">
      <app-page-header title="compare.title"><button mat-button (click)="state.compareIds.set([])">{{ 'common.clear' | translate }}</button>
        <button mat-flat-button color="primary" [disabled]="products().length < 2 || busy()" (click)="smart()"><mat-icon>auto_awesome</mat-icon> {{ 'ai.smartCompare' | translate }}</button></app-page-header>
      @if (products().length < 2) { <app-empty-state message="compare.pickTwo" icon="compare_arrows"><a mat-flat-button routerLink="/products">{{ 'nav.products' | translate }}</a></app-empty-state> }
      @else {
        @if (busy()) { <mat-spinner diameter="24" /> }
        @if (result(); as r) { <div class="alert success"><b>{{ 'ai.best' | translate }}:</b> {{ bestName() }} — {{ r.summary }}
          <a mat-stroked-button [routerLink]="['/products', r.bestId]" style="margin-inline-start:1rem">{{ 'common.details' | translate }}</a></div> }
        @if (error()) { <div class="alert danger">{{ 'ai.error' | translate }}</div> }
        <div style="overflow:auto"><table class="simple cmp">
          <tr><th></th>@for (p of products(); track p.id) { <th><img class="thumb" appImageFallback [src]="p.images[0]" alt="" /><div>{{ p.name }}</div>
            <button mat-button (click)="state.toggleCompare(p.id)">{{ 'common.remove' | translate }}</button></th> }</tr>
          <tr><td>{{ 'product.sale' | translate }}</td>@for (p of products(); track p.id) { <td>{{ p.salePrice ? (p.salePrice | money) : '—' }}</td> }</tr>
          <tr><td>{{ 'product.perDay' | translate }}</td>@for (p of products(); track p.id) { <td>{{ p.dailyPrice ? (p.dailyPrice | money) : '—' }}</td> }</tr>
          <tr><td>{{ 'cost.deposit' | translate }}</td>@for (p of products(); track p.id) { <td>{{ p.deposit | money }}</td> }</tr>
          <tr><td>{{ 'filter.condition' | translate }}</td>@for (p of products(); track p.id) { <td>{{ 'condition.' + p.condition | translate }}</td> }</tr>
          <tr><td>{{ 'filter.rating' | translate }}</td>@for (p of products(); track p.id) { <td><app-rating-stars [value]="p.ratingAvg" [count]="p.ratingCount" /></td> }</tr>
          <tr><td>{{ 'inventory.available' | translate }}</td>@for (p of products(); track p.id) { <td>{{ p.totalQuantity - p.soldQuantity }}</td> }</tr>
          @for (k of specKeys(); track k) { <tr><td>{{ k }}</td>@for (p of products(); track p.id) { <td>{{ specOf(p, k) }}</td> }</tr> }
        </table></div>
        @if (result()) { <div class="muted small">{{ 'ai.rankingNote' | translate }}</div> }
      }
    </div>`,
  styles: [`.cmp th, .cmp td { min-width: 160px; vertical-align: top; } .cmp img { max-height: 120px; }`]
})
export class ComparePage {
  state = inject(CatalogStateService); private prods = inject(ProductsApiService); private ai = inject(AiFeaturesService);
  all = signal<Product[]>([]); busy = signal(false); error = signal(false); result = signal<{ summary: string; bestId: string } | null>(null);
  products = computed(() => this.state.compareIds().map(id => this.all().find(p => p.id === id)).filter((p): p is Product => !!p));
  specKeys = computed(() => [...new Set(this.products().flatMap(p => p.specifications.map(s => s.key)))]);
  bestName = computed(() => this.products().find(p => p.id === this.result()?.bestId)?.name ?? '');
  specOf(p: Product, k: string) { return p.specifications.find(s => s.key === k)?.value ?? '—'; }
  constructor() { this.prods.getAll().subscribe(l => this.all.set(l)); }
  smart() {
    this.busy.set(true); this.error.set(false);
    this.ai.smartCompare(this.products()).subscribe({
      next: r => { this.result.set({ summary: r.summary, bestId: r.bestId }); this.busy.set(false); },
      error: () => { this.error.set(true); this.busy.set(false); }
    });
  }
}

@Component({
  selector: 'app-search-page', standalone: false,
  template: `
    <div class="container col">
      <app-page-header title="search.title" />
      <div class="card row">
        <mat-form-field style="flex:1;min-width:220px" subscriptSizing="dynamic"><mat-label>{{ 'filter.search' | translate }}</mat-label><input matInput [value]="q()" (input)="q.set($any($event.target).value)" /></mat-form-field>
        <mat-button-toggle-group [value]="type()" (change)="type.set($event.value)">
          <mat-button-toggle value="">{{ 'common.all' | translate }}</mat-button-toggle><mat-button-toggle value="product">{{ 'nav.products' | translate }}</mat-button-toggle>
          <mat-button-toggle value="service">{{ 'nav.services' | translate }}</mat-button-toggle><mat-button-toggle value="venue">{{ 'nav.venues' | translate }}</mat-button-toggle>
          <mat-button-toggle value="catering">{{ 'nav.catering' | translate }}</mat-button-toggle><mat-button-toggle value="package">{{ 'nav.packages' | translate }}</mat-button-toggle></mat-button-toggle-group>
        <mat-form-field style="width:130px" subscriptSizing="dynamic"><mat-label>{{ 'filter.priceMax' | translate }}</mat-label><input matInput type="number" [value]="max()" (input)="max.set($any($event.target).value)" /></mat-form-field>
      </div>
      @if (!q().trim()) { <app-empty-state message="search.hint" icon="search" /> }
      @else {
        <div class="grid">
          @for (p of prodResults(); track p.id) { <app-product-card [product]="p" (wish)="state.toggleWish('product', p.id)" (compare)="state.toggleCompare(p.id)" [inWishlist]="state.isWished('product', p.id)" [inCompare]="state.inCompare(p.id)" /> }
          @for (s of servResults(); track s.id) { <app-service-card [service]="s" /> }
          @for (k of pkgResults(); track k.id) { <app-package-card [pkg]="k" /> }
        </div>
        @if (!prodResults().length && !servResults().length && !pkgResults().length) { <app-empty-state message="common.noResults" /> }
      }
    </div>`
})
export class SearchPage {
  state = inject(CatalogStateService); private route = inject(ActivatedRoute);
  products = signal<Product[]>([]); services = signal<ServiceItem[]>([]); packages = signal<Package[]>([]);
  q = signal(this.route.snapshot.queryParamMap.get('q') ?? ''); type = signal(''); max = signal('');
  private ok = (text: string, price: number) => text.toLowerCase().includes(this.q().trim().toLowerCase()) && (!this.max() || price <= +this.max());
  prodResults = computed(() => (this.type() && this.type() !== 'product' ? [] : this.products().filter(p => this.ok(p.name + ' ' + p.description + ' ' + p.keywords.join(' '), p.salePrice ?? p.dailyPrice ?? 0))));
  servResults = computed(() => this.services().filter(s => (!this.type() || s.type === this.type()) && !(this.type() === 'product' || this.type() === 'package') && this.ok(s.name + ' ' + s.description, s.basePrice)));
  pkgResults = computed(() => (this.type() && this.type() !== 'package' ? [] : this.packages().filter(k => k.active && this.ok(k.name + ' ' + k.description, k.price))));
  constructor() {
    const r = inject(ProductsApiService), s = inject(ServicesApiService), k = inject(PackagesApiService);
    forkJoin({ p: r.getAll(), s: s.getAll(), k: k.getAll() }).subscribe(d => { this.products.set(d.p); this.services.set(d.s); this.packages.set(d.k); });
    this.route.queryParamMap.subscribe(m => this.q.set(m.get('q') ?? ''));
  }
}
