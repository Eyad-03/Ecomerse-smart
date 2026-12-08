import { Component, NgModule, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { RequestsModule, RequestsListPage, RequestDetailsPage } from '../requests/requests.module';
import { BusinessSharedModule, BusinessDataService, BusinessData, BusinessHomePage, AvailabilityCalendarPage, ManagePackagesPage, OpenRfqsPage, BusinessReportsPage, BusinessProfileFormPage } from '../business/business-shared.module';
import { unsavedChangesGuard, HasUnsaved } from '../../core/guards/guards';
import { AuthService } from '../../core/services/auth.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { AvailabilityService } from '../../core/services/availability.service';
import { ToastService } from '../../core/services/toast.service';
import { UploadService } from '../../core/services/upload.service';
import { CategoriesApiService, ProductsApiService } from '../../core/services/api';
import { Category, Product } from '../../core/models/models';
import { nowIso, todayStr } from '../../core/utils/date.utils';
import { positiveValidator, weeklyPriceValidator } from '../../shared/validators/validators';
import { TableColumn } from '../../shared/components/data.components';
import { firstValueFrom } from 'rxjs';

const strip = (d: string) => d.replace(/^data:image\/\w+;base64,/, '');
const readFile = (f: Blob) => new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });

@Component({
  selector: 'app-manage-products-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="dash.products"><a mat-flat-button color="primary" routerLink="/company/products/new"><mat-icon>add</mat-icon>{{ 'product.new' | translate }}</a></app-page-header>
      <app-data-table [columns]="columns" [rows]="rows()" [actions]="actions()" />
      <ng-template #rowActions let-p><a mat-icon-button [routerLink]="['/company/products', p.id, 'edit']"><mat-icon>edit</mat-icon></a><button mat-icon-button (click)="remove(p)"><mat-icon>delete</mat-icon></button></ng-template>
    </div>`
})
export class ManageProductsPage {
  private api = inject(ProductsApiService); private auth = inject(AuthService); private biz = inject(BusinessDataService); private toast = inject(ToastService);
  act = viewChild<TemplateRef<{ $implicit: any }>>('rowActions'); actions = computed(() => this.act() ?? null);
  data = signal<BusinessData | null>(null);
  rows = computed(() => (this.data()?.products ?? []).map(p => ({ ...p, price: p.salePrice ?? p.dailyPrice ?? 0, mode: p.offerType })));
  columns: TableColumn[] = [{ key: 'images', header: 'common.image', type: 'image', get: (p: Product) => p.images[0] }, { key: 'name', header: 'common.name' }, { key: 'mode', header: 'product.offerType' },
    { key: 'price', header: 'common.price', type: 'money' }, { key: 'totalQuantity', header: 'product.totalQuantity', type: 'number' }, { key: 'ratingAvg', header: 'review.rating', type: 'number' }];
  constructor() { this.load(); }
  private load() { this.biz.load(this.auth.currentUser()!).subscribe(d => this.data.set(d)); }
  remove(p: Product) {
    const d = this.data()!;
    const busy = [...d.orders.filter(o => o.items.some(i => i.productId === p.id)), ...d.rentals.filter(r => r.productId === p.id)].some(r => ['Pending', 'AwaitingPayment', 'Confirmed', 'Delivered', 'EarlyReturnRequested'].includes(r.status));
    if (busy) { this.toast.error('product.hasActiveRequests'); return; }
    if (confirm('?')) this.api.delete(p.id).subscribe(() => this.load());
  }
}

@Component({
  selector: 'app-product-form-page', standalone: false,
  template: `
    <div class="container-narrow col"><app-page-header [title]="id ? 'product.edit' : 'product.new'" />
      <div class="card col"><h3><mat-icon>auto_awesome</mat-icon> {{ 'product.aiTools' | translate }}</h3>
        <p class="muted small">{{ 'product.aiHint' | translate }}</p>
        <div class="row">
          <label mat-stroked-button style="cursor:pointer">{{ 'product.fillFromPhoto' | translate }}<input type="file" accept="image/*" hidden (change)="fill($event)" /></label>
          <label mat-stroked-button style="cursor:pointer">{{ 'product.inspect' | translate }}<input type="file" accept="image/*" hidden (change)="inspect($event)" /></label>
          <label mat-stroked-button style="cursor:pointer">{{ 'product.enhance' | translate }}<input type="file" accept="image/*" hidden (change)="enhance($event)" /></label>
          @if (busy()) { <mat-spinner diameter="22" /> }</div>
        @if (defects().length) { <div class="alert warning small"><b>{{ 'product.defects' | translate }}:</b> {{ defects().join('، ') }}</div> }
        @if (aiError()) { <div class="alert warning">{{ 'ai.failed' | translate }}</div> }</div>
      <form class="card col" [formGroup]="form" (ngSubmit)="save()">
        <mat-form-field><mat-label>{{ 'common.name' | translate }}</mat-label><input matInput formControlName="name" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="3" formControlName="description"></textarea></mat-form-field>
        <div class="grid-2"><mat-form-field><mat-label>{{ 'common.category' | translate }}</mat-label><mat-select formControlName="categoryId">@for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ c | categoryName }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.offerType' | translate }}</mat-label><mat-select formControlName="offerType"><mat-option value="sale">{{ 'offer.sale' | translate }}</mat-option><mat-option value="rent">{{ 'offer.rent' | translate }}</mat-option><mat-option value="both">{{ 'offer.both' | translate }}</mat-option></mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.totalQuantity' | translate }}</mat-label><input matInput type="number" min="1" formControlName="totalQuantity" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.condition' | translate }}</mat-label><mat-select formControlName="condition">@for (c of conditions; track c) { <mat-option [value]="c">{{ 'condition.' + c | translate }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.deliveryFee' | translate }} (JOD)</mat-label><input matInput type="number" min="0" formControlName="deliveryFee" /></mat-form-field></div>
        @if (sale()) { <mat-form-field><mat-label>{{ 'product.salePrice' | translate }} (JOD)</mat-label><input matInput type="number" min="0" formControlName="salePrice" />
          <button mat-button matSuffix type="button" (click)="advise('sale')">{{ 'product.priceAdvice' | translate }}</button></mat-form-field> }
        @if (rent()) { <div class="grid-3"><mat-form-field><mat-label>{{ 'product.dailyPrice' | translate }}</mat-label><input matInput type="number" min="0" formControlName="dailyPrice" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.weeklyPrice' | translate }}</mat-label><input matInput type="number" min="0" formControlName="weeklyPrice" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.deposit' | translate }}</mat-label><input matInput type="number" min="0" formControlName="deposit" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.earlyReturnFee' | translate }} %</mat-label><input matInput type="number" min="0" max="100" formControlName="earlyReturnFeePercent" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.availableFrom' | translate }}</mat-label><input matInput type="date" formControlName="availableFrom" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'product.availableTo' | translate }}</mat-label><input matInput type="date" formControlName="availableTo" /></mat-form-field></div>
          @if (form.errors?.['weeklyPrice']) { <div class="field-error">{{ 'validation.weeklyPrice' | translate }}</div> }
          <button mat-button type="button" style="align-self:start" (click)="advise('rent')">{{ 'product.priceAdvice' | translate }}</button>
          <mat-form-field><mat-label>{{ 'product.rentalTerms' | translate }}</mat-label><textarea matInput rows="3" formControlName="rentalTerms"></textarea></mat-form-field> }
        @if (advice(); as a) { <div class="alert small">{{ 'product.market' | translate }}: {{ a.market | money }} ({{ a.min | money }} – {{ a.max | money }}) · {{ 'product.suggested' | translate }}: <b>{{ a.suggested | money }}</b><br />{{ a.explanation }}</div> }
        <mat-form-field><mat-label>{{ 'product.keywords' | translate }}</mat-label><input matInput formControlName="keywords" /><mat-hint>{{ 'common.commaSeparated' | translate }}</mat-hint></mat-form-field>
        <div><div class="muted small">{{ 'product.specs' | translate }}</div>
          @for (s of specs(); track $index) { <div class="row"><mat-form-field subscriptSizing="dynamic"><input matInput [value]="s.key" (input)="setSpec($index, 'key', $any($event.target).value)" /></mat-form-field><mat-form-field subscriptSizing="dynamic"><input matInput [value]="s.value" (input)="setSpec($index, 'value', $any($event.target).value)" /></mat-form-field>
            <button mat-icon-button type="button" (click)="specs.update(l => l.filter((_, i) => i !== $index))"><mat-icon>close</mat-icon></button></div> }
          <button mat-button type="button" (click)="specs.update(l => [...l, { key: '', value: '' }])"><mat-icon>add</mat-icon>{{ 'common.add' | translate }}</button></div>
        <app-image-uploader [(urls)]="images" [max]="6" />
        <div class="row"><button mat-flat-button color="primary" [disabled]="form.invalid || !images().length">{{ 'common.save' | translate }}</button><a mat-button routerLink="/company/products">{{ 'common.cancel' | translate }}</a></div>
      </form></div>`
})
export class ProductFormPage implements HasUnsaved {
  private fb = inject(NonNullableFormBuilder); private api = inject(ProductsApiService); private cats = inject(CategoriesApiService); private auth = inject(AuthService);
  private route = inject(ActivatedRoute); private router = inject(Router); private ai = inject(AiFeaturesService); private toast = inject(ToastService); private upload = inject(UploadService);
  id = this.route.snapshot.paramMap.get('id'); conditions = ['New', 'Excellent', 'Good', 'Fair'];
  categories = signal<Category[]>([]); images = signal<string[]>([]); specs = signal<{ key: string; value: string }[]>([]);
  busy = signal(false); aiError = signal(false); defects = signal<string[]>([]); advice = signal<{ market: number; min: number; max: number; suggested: number; explanation: string } | null>(null);
  private saved = false;
  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(3)]], description: ['', Validators.required], categoryId: ['', Validators.required], offerType: ['sale' as Product['offerType']],
    totalQuantity: [1, [Validators.required, positiveValidator]], condition: ['New' as Product['condition']], deliveryFee: [0, Validators.min(0)],
    salePrice: [0], dailyPrice: [0], weeklyPrice: [0], deposit: [0], earlyReturnFeePercent: [10], availableFrom: [''], availableTo: [''], rentalTerms: [''], keywords: ['']
  }, { validators: weeklyPriceValidator });
  sale = computed(() => this.form.controls.offerType.value !== 'rent'); rent = computed(() => this.form.controls.offerType.value !== 'sale');
  constructor() {
    this.cats.getAll().subscribe(c => this.categories.set(c.filter(x => x.appliesTo === 'product')));
    this.form.controls.offerType.valueChanges.subscribe(() => this.updateValidators());
    this.updateValidators();
    if (this.id) this.api.getById(this.id).subscribe(p => {
      this.form.patchValue({ ...p, salePrice: p.salePrice ?? 0, dailyPrice: p.dailyPrice ?? 0, weeklyPrice: p.weeklyPrice ?? 0, availableFrom: p.availableFrom ?? '', availableTo: p.availableTo ?? '', rentalTerms: p.rentalTerms ?? '', keywords: p.keywords.join(', ') });
      this.images.set(p.images); this.specs.set(p.specifications); this.form.markAsPristine();
    });
  }
  private updateValidators() {
    const t = this.form.controls.offerType.value, c = this.form.controls;
    c.salePrice.setValidators(t === 'rent' ? [] : [positiveValidator]); c.dailyPrice.setValidators(t === 'sale' ? [] : [positiveValidator]);
    c.deposit.setValidators(t === 'sale' ? [] : [Validators.min(0)]);
    c.salePrice.updateValueAndValidity({ emitEvent: false }); c.dailyPrice.updateValueAndValidity({ emitEvent: false });
  }
  hasUnsaved() { return !this.saved && this.form.dirty; }
  setSpec(i: number, k: 'key' | 'value', v: string) { this.specs.update(l => l.map((s, j) => (j === i ? { ...s, [k]: v } : s))); }
  private async imageFrom(ev: Event) { const f = (ev.target as HTMLInputElement).files?.[0]; return f ?? null; }
  async fill(ev: Event) {
    const f = await this.imageFrom(ev); if (!f) return;
    this.busy.set(true); this.aiError.set(false);
    try {
      const r = await firstValueFrom(this.ai.sellerAssistant(strip(await readFile(f))));
      this.form.patchValue({ name: r.name, description: r.description, ...(r.categoryId ? { categoryId: r.categoryId } : {}), keywords: r.keywords.join(', '), ...(r.suggestedPrice ? { salePrice: r.suggestedPrice } : {}) });
      this.specs.set(r.specifications); this.form.markAsDirty();
    } catch { this.aiError.set(true); }
    this.busy.set(false);
  }
  async inspect(ev: Event) {
    const f = await this.imageFrom(ev); if (!f) return;
    this.busy.set(true); this.aiError.set(false);
    try { const r = await firstValueFrom(this.ai.inspectCondition(strip(await readFile(f)))); this.form.patchValue({ condition: r.condition }); this.defects.set(r.defects); }
    catch { this.aiError.set(true); }
    this.busy.set(false);
  }
  async enhance(ev: Event) {
    const f = await this.imageFrom(ev); if (!f) return;
    this.busy.set(true); this.aiError.set(false);
    try { const blob = await this.ai.enhanceImage(f); const url = await firstValueFrom(this.upload.upload(blob)); this.images.update(l => [...l, url]); }
    catch { this.aiError.set(true); }
    this.busy.set(false);
  }
  advise(kind: 'sale' | 'rent') {
    const v = this.form.getRawValue(); if (!v.categoryId) { this.toast.error('product.pickCategory'); return; }
    this.busy.set(true);
    this.ai.pricingAdvisor({ categoryId: v.categoryId, kind, current: kind === 'sale' ? v.salePrice : v.dailyPrice }).subscribe({ next: a => { this.busy.set(false); this.advice.set(a); }, error: () => { this.busy.set(false); this.aiError.set(true); } });
  }
  save() {
    const v = this.form.getRawValue(), t = v.offerType;
    const data: Partial<Product> = {
      name: v.name, description: v.description, categoryId: v.categoryId, offerType: t, images: this.images(), totalQuantity: v.totalQuantity, condition: v.condition, deliveryFee: v.deliveryFee,
      deposit: t === 'sale' ? 0 : v.deposit, earlyReturnFeePercent: t === 'sale' ? 0 : v.earlyReturnFeePercent, specifications: this.specs().filter(s => s.key.trim()),
      keywords: v.keywords.split(',').map(s => s.trim()).filter(Boolean),
      ...(t !== 'rent' ? { salePrice: v.salePrice } : {}), ...(t !== 'sale' ? { dailyPrice: v.dailyPrice, ...(v.weeklyPrice > 0 ? { weeklyPrice: v.weeklyPrice } : {}), rentalTerms: v.rentalTerms, ...(v.availableFrom ? { availableFrom: v.availableFrom } : {}), ...(v.availableTo ? { availableTo: v.availableTo } : {}) } : {})
    };
    this.saved = true;
    const obs = this.id ? this.api.update(this.id, data) : this.api.create({ ...(data as Omit<Product, 'id'>), companyId: this.auth.currentUser()!.id, soldQuantity: 0, ratingAvg: 0, ratingCount: 0, createdAt: nowIso() });
    obs.subscribe({ next: () => { this.toast.success('common.saved'); this.router.navigateByUrl('/company/products'); }, error: () => (this.saved = false) });
  }
}

@Component({
  selector: 'app-inventory-page', standalone: false,
  template: `<div class="col"><app-page-header title="dash.inventory" /><p class="muted small">{{ 'inventory.note' | translate }}</p><app-data-table [columns]="columns" [rows]="rows()" /></div>`
})
export class InventoryPage {
  private biz = inject(BusinessDataService); private auth = inject(AuthService); private av = inject(AvailabilityService);
  rows = signal<any[]>([]);
  columns: TableColumn[] = [{ key: 'name', header: 'common.name' }, { key: 'total', header: 'product.totalQuantity', type: 'number' }, { key: 'sold', header: 'inventory.sold', type: 'number' },
    { key: 'rentedNow', header: 'inventory.rentedNow', type: 'number' }, { key: 'availableSale', header: 'inventory.availableSale', type: 'number' }, { key: 'availableToday', header: 'inventory.availableToday', type: 'number' }];
  constructor() {
    const today = todayStr();
    this.biz.load(this.auth.currentUser()!).subscribe(d => this.rows.set(d.products.map(p => {
      const availableToday = p.offerType === 'sale' ? 0 : this.av.getAvailableForPeriod(p, d.rentals.filter(r => r.productId === p.id), d.orders, today, today);
      return { id: p.id, name: p.name, total: p.totalQuantity, sold: p.soldQuantity,
        rentedNow: p.offerType === 'sale' ? 0 : Math.max(0, p.totalQuantity - p.soldQuantity - availableToday),
        availableSale: p.offerType === 'rent' ? 0 : this.av.getAvailableForSale(p, d.rentals.filter(r => r.productId === p.id), d.orders), availableToday };
    })));
  }
}

const own = (kind: string) => ({ kind, mode: 'owner' });
const routes: Routes = [
  { path: '', component: BusinessHomePage },
  { path: 'products', component: ManageProductsPage },
  { path: 'products/new', component: ProductFormPage, canDeactivate: [unsavedChangesGuard] },
  { path: 'products/:id/edit', component: ProductFormPage, canDeactivate: [unsavedChangesGuard] },
  { path: 'orders', component: RequestsListPage, data: own('order') },
  { path: 'orders/:id', component: RequestDetailsPage, data: own('order') },
  { path: 'rentals', component: RequestsListPage, data: own('rental') },
  { path: 'rentals/:id', component: RequestDetailsPage, data: own('rental') },
  { path: 'inventory', component: InventoryPage },
  { path: 'calendar', component: AvailabilityCalendarPage },
  { path: 'packages', component: ManagePackagesPage },
  { path: 'rfqs', component: OpenRfqsPage },
  { path: 'reports', component: BusinessReportsPage },
  { path: 'profile', component: BusinessProfileFormPage }
];

@NgModule({
  declarations: [ManageProductsPage, ProductFormPage, InventoryPage],
  imports: [SharedModule, RequestsModule, BusinessSharedModule, RouterModule.forChild(routes)]
})
export class CompanyModule {}
