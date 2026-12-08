import { Component, NgModule, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { RequestsModule, RequestsListPage, RequestDetailsPage } from '../requests/requests.module';
import { BusinessSharedModule, BusinessDataService, BusinessData, BusinessHomePage, AvailabilityCalendarPage, ManagePackagesPage, OpenRfqsPage, BusinessReportsPage, BusinessProfileFormPage } from '../business/business-shared.module';
import { unsavedChangesGuard, HasUnsaved } from '../../core/guards/guards';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { CategoriesApiService, ServicesApiService } from '../../core/services/api';
import { Category, ServiceItem, ServiceType } from '../../core/models/models';
import { nowIso } from '../../core/utils/date.utils';
import { positiveValidator, timeRangeValidator } from '../../shared/validators/validators';
import { TableColumn } from '../../shared/components/data.components';

const DAYS = [0, 1, 2, 3, 4, 5, 6];

@Component({
  selector: 'app-manage-services-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="dash.services"><a mat-flat-button color="primary" routerLink="/provider/services/new"><mat-icon>add</mat-icon>{{ 'service.new' | translate }}</a></app-page-header>
      <app-data-table [columns]="columns" [rows]="rows()" [actions]="act() ?? null" />
      <ng-template #rowActions let-s><a mat-icon-button [routerLink]="['/provider/services', s.id, 'edit']"><mat-icon>edit</mat-icon></a><button mat-icon-button (click)="remove(s)"><mat-icon>delete</mat-icon></button></ng-template></div>`
})
export class ManageServicesPage {
  private api = inject(ServicesApiService); private auth = inject(AuthService); private biz = inject(BusinessDataService); private toast = inject(ToastService);
  act = viewChild<TemplateRef<{ $implicit: any }>>('rowActions'); data = signal<BusinessData | null>(null);
  rows = computed(() => (this.data()?.services ?? []).map(s => ({ ...s })));
  columns: TableColumn[] = [{ key: 'img', header: 'common.image', type: 'image', get: (s: ServiceItem) => s.images[0] }, { key: 'name', header: 'common.name' }, { key: 'type', header: 'service.type' },
    { key: 'basePrice', header: 'common.price', type: 'money' }, { key: 'capacity', header: 'service.capacity', type: 'number' }, { key: 'ratingAvg', header: 'review.rating', type: 'number' }];
  constructor() { this.load(); }
  private load() { this.biz.load(this.auth.currentUser()!).subscribe(d => this.data.set(d)); }
  remove(s: ServiceItem) {
    if (this.data()!.bookings.some(b => b.serviceId === s.id && ['Pending', 'AwaitingPayment', 'Confirmed'].includes(b.status))) { this.toast.error('service.hasActiveBookings'); return; }
    if (confirm('?')) this.api.delete(s.id).subscribe(() => this.load());
  }
}

@Component({
  selector: 'app-service-form-page', standalone: false,
  template: `
    <div class="container-narrow col"><app-page-header [title]="id ? 'service.edit' : 'service.new'" />
      <form class="card col" [formGroup]="form" (ngSubmit)="save()">
        <mat-form-field><mat-label>{{ 'common.name' | translate }}</mat-label><input matInput formControlName="name" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="3" formControlName="description"></textarea></mat-form-field>
        <div class="grid-2">
          <mat-form-field><mat-label>{{ 'service.type' | translate }}</mat-label><mat-select formControlName="type"><mat-option value="service">{{ 'service.t.service' | translate }}</mat-option><mat-option value="venue">{{ 'service.t.venue' | translate }}</mat-option><mat-option value="catering">{{ 'service.t.catering' | translate }}</mat-option></mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'common.category' | translate }}</mat-label><mat-select formControlName="categoryId">@for (c of filteredCats(); track c.id) { <mat-option [value]="c.id">{{ c | categoryName }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'service.pricingModel' | translate }}</mat-label><mat-select formControlName="pricingModel"><mat-option value="perHour">{{ 'service.pm.perHour' | translate }}</mat-option><mat-option value="perBooking">{{ 'service.pm.perBooking' | translate }}</mat-option><mat-option value="perPerson">{{ 'service.pm.perPerson' | translate }}</mat-option></mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'common.price' | translate }} (JOD)</mat-label><input matInput type="number" min="0" formControlName="basePrice" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'service.capacity' | translate }}</mat-label><input matInput type="number" min="1" formControlName="capacity" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'service.paymentHours' | translate }}</mat-label><input matInput type="number" min="1" formControlName="paymentDeadlineHours" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'service.openTime' | translate }}</mat-label><input matInput type="time" formControlName="openTime" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'service.closeTime' | translate }}</mat-label><input matInput type="time" formControlName="closeTime" /></mat-form-field></div>
        @if (form.errors?.['timeRange']) { <div class="field-error">{{ 'validation.timeRange' | translate }}</div> }
        @if (form.controls.type.value === 'venue') { <mat-form-field><mat-label>{{ 'service.maxGuests' | translate }}</mat-label><input matInput type="number" min="1" formControlName="maxGuests" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'service.amenities' | translate }}</mat-label><input matInput formControlName="amenities" /><mat-hint>{{ 'common.commaSeparated' | translate }}</mat-hint></mat-form-field> }
        @if (form.controls.type.value === 'catering') { <mat-form-field><mat-label>{{ 'service.minOrder' | translate }}</mat-label><input matInput type="number" min="1" formControlName="minOrder" /></mat-form-field>
          <h4>{{ 'service.menu' | translate }}</h4>
          @for (m of menu(); track $index) { <div class="row"><mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'common.name' | translate }}</mat-label><input matInput [value]="m.name" (input)="setMenu($index, 'name', $any($event.target).value)" /></mat-form-field>
            <mat-form-field style="width:120px" subscriptSizing="dynamic"><mat-label>{{ 'service.perPerson' | translate }}</mat-label><input matInput type="number" [value]="m.pricePerPerson" (input)="setMenu($index, 'pricePerPerson', +$any($event.target).value)" /></mat-form-field>
            <mat-form-field class="grow" subscriptSizing="dynamic"><mat-label>{{ 'service.menuItems' | translate }}</mat-label><input matInput [value]="m.items.join(', ')" (input)="setMenu($index, 'items', $any($event.target).value)" /></mat-form-field>
            <button mat-icon-button type="button" (click)="menu.update(l => l.filter((_, i) => i !== $index))"><mat-icon>close</mat-icon></button></div> }
          <button mat-button type="button" style="align-self:start" (click)="menu.update(l => [...l, { name: '', pricePerPerson: 0, items: [] }])"><mat-icon>add</mat-icon>{{ 'common.add' | translate }}</button> }
        @if (form.controls.type.value === 'service') { <h4>{{ 'service.tiers' | translate }}</h4>
          @for (t of tiers(); track $index) { <div class="row"><mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'common.name' | translate }}</mat-label><input matInput [value]="t.name" (input)="setTier($index, 'name', $any($event.target).value)" /></mat-form-field>
            <mat-form-field style="width:120px" subscriptSizing="dynamic"><mat-label>{{ 'common.price' | translate }}</mat-label><input matInput type="number" [value]="t.price" (input)="setTier($index, 'price', +$any($event.target).value)" /></mat-form-field>
            <mat-form-field class="grow" subscriptSizing="dynamic"><mat-label>{{ 'service.features' | translate }}</mat-label><input matInput [value]="t.features.join(', ')" (input)="setTier($index, 'features', $any($event.target).value)" /></mat-form-field>
            <button mat-icon-button type="button" (click)="tiers.update(l => l.filter((_, i) => i !== $index))"><mat-icon>close</mat-icon></button></div> }
          <button mat-button type="button" style="align-self:start" (click)="tiers.update(l => [...l, { name: '', price: 0, features: [] }])"><mat-icon>add</mat-icon>{{ 'common.add' | translate }}</button> }
        <div><div class="muted small">{{ 'service.workingDays' | translate }}</div><div class="row">@for (d of days; track d) { <mat-checkbox [checked]="workingDays().includes(d)" (change)="toggleDay(d)">{{ 'day.' + d | translate }}</mat-checkbox> }</div></div>
        <mat-form-field><mat-label>{{ 'business.coveredAreas' | translate }}</mat-label><input matInput formControlName="coveredAreas" /><mat-hint>{{ 'common.commaSeparated' | translate }}</mat-hint></mat-form-field>
        <mat-form-field><mat-label>{{ 'service.terms' | translate }}</mat-label><textarea matInput rows="3" formControlName="bookingTerms"></textarea></mat-form-field>
        <app-image-uploader [(urls)]="images" [max]="6" />
        <div class="row"><button mat-flat-button color="primary" [disabled]="form.invalid || !images().length || !workingDays().length">{{ 'common.save' | translate }}</button><a mat-button routerLink="/provider/services">{{ 'common.cancel' | translate }}</a></div>
      </form></div>`
})
export class ServiceFormPage implements HasUnsaved {
  private fb = inject(NonNullableFormBuilder); private api = inject(ServicesApiService); private cats = inject(CategoriesApiService); private auth = inject(AuthService);
  private route = inject(ActivatedRoute); private router = inject(Router); private toast = inject(ToastService);
  id = this.route.snapshot.paramMap.get('id'); days = DAYS;
  categories = signal<Category[]>([]); images = signal<string[]>([]); workingDays = signal<number[]>([0, 1, 2, 3, 4]);
  menu = signal<{ name: string; pricePerPerson: number; items: string[] }[]>([]); tiers = signal<{ name: string; price: number; features: string[] }[]>([]);
  private saved = false;
  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(3)]], description: ['', Validators.required], type: ['service' as ServiceType], categoryId: ['', Validators.required],
    pricingModel: ['perBooking' as ServiceItem['pricingModel']], basePrice: [0, [Validators.required, positiveValidator]], capacity: [1, [Validators.required, positiveValidator]], paymentDeadlineHours: [24, [Validators.required, positiveValidator]],
    openTime: ['09:00', Validators.required], closeTime: ['21:00', Validators.required], maxGuests: [100], amenities: [''], minOrder: [10], coveredAreas: [''], bookingTerms: ['']
  }, { validators: timeRangeValidator('openTime', 'closeTime') });
  filteredCats = computed(() => this.categories().filter(c => c.appliesTo === this.typeSig()));
  private typeSig = signal<ServiceType>('service');
  constructor() {
    this.cats.getAll().subscribe(c => this.categories.set(c));
    this.form.controls.type.valueChanges.subscribe(t => { this.typeSig.set(t); this.form.controls.categoryId.reset(''); this.form.controls.pricingModel.setValue(t === 'catering' ? 'perPerson' : t === 'venue' ? 'perHour' : 'perBooking'); });
    if (this.id) this.api.getById(this.id).subscribe(s => {
      this.typeSig.set(s.type);
      this.form.patchValue({ ...s, maxGuests: s.maxGuests ?? 100, amenities: (s.amenities ?? []).join(', '), minOrder: s.minOrder ?? 10, coveredAreas: s.coveredAreas.join(', '), bookingTerms: s.bookingTerms ?? '' }, { emitEvent: false });
      this.images.set(s.images); this.workingDays.set(s.workingDays); this.menu.set(s.menu ?? []); this.tiers.set(s.tiers); this.form.markAsPristine();
    });
  }
  hasUnsaved() { return !this.saved && this.form.dirty; }
  toggleDay(d: number) { this.workingDays.update(l => (l.includes(d) ? l.filter(x => x !== d) : [...l, d].sort())); this.form.markAsDirty(); }
  setMenu(i: number, k: string, v: any) { this.menu.update(l => l.map((m, j) => (j === i ? { ...m, [k]: k === 'items' ? String(v).split(',').map(s => s.trim()).filter(Boolean) : v } : m))); }
  setTier(i: number, k: string, v: any) { this.tiers.update(l => l.map((m, j) => (j === i ? { ...m, [k]: k === 'features' ? String(v).split(',').map(s => s.trim()).filter(Boolean) : v } : m))); }
  save() {
    const v = this.form.getRawValue(), t = v.type;
    const list = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
    const data = {
      name: v.name, description: v.description, type: t, categoryId: v.categoryId, pricingModel: v.pricingModel, basePrice: v.basePrice, capacity: v.capacity, paymentDeadlineHours: v.paymentDeadlineHours,
      openTime: v.openTime, closeTime: v.closeTime, images: this.images(), workingDays: this.workingDays(), coveredAreas: list(v.coveredAreas), tiers: t === 'service' ? this.tiers().filter(x => x.name) : [],
      ...(v.bookingTerms ? { bookingTerms: v.bookingTerms } : {}),
      ...(t === 'venue' ? { maxGuests: v.maxGuests, amenities: list(v.amenities) } : {}),
      ...(t === 'catering' ? { minOrder: v.minOrder, menu: this.menu().filter(m => m.name) } : {})
    } as Partial<ServiceItem>;
    this.saved = true;
    const obs = this.id ? this.api.update(this.id, data) : this.api.create({ ...(data as Omit<ServiceItem, 'id'>), providerId: this.auth.currentUser()!.id, ratingAvg: 0, ratingCount: 0, createdAt: nowIso() });
    obs.subscribe({ next: () => { this.toast.success('common.saved'); this.router.navigateByUrl('/provider/services'); }, error: () => (this.saved = false) });
  }
}

const own = { kind: 'booking', mode: 'owner' };
const routes: Routes = [
  { path: '', component: BusinessHomePage },
  { path: 'services', component: ManageServicesPage },
  { path: 'services/new', component: ServiceFormPage, canDeactivate: [unsavedChangesGuard] },
  { path: 'services/:id/edit', component: ServiceFormPage, canDeactivate: [unsavedChangesGuard] },
  { path: 'bookings', component: RequestsListPage, data: own },
  { path: 'bookings/:id', component: RequestDetailsPage, data: own },
  { path: 'calendar', component: AvailabilityCalendarPage },
  { path: 'packages', component: ManagePackagesPage },
  { path: 'rfqs', component: OpenRfqsPage },
  { path: 'reports', component: BusinessReportsPage },
  { path: 'profile', component: BusinessProfileFormPage }
];

@NgModule({
  declarations: [ManageServicesPage, ServiceFormPage],
  imports: [SharedModule, RequestsModule, BusinessSharedModule, RouterModule.forChild(routes)]
})
export class ProviderModule {}
