import { Component, NgModule, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { authGuard, roleGuard } from '../../core/guards/guards';
import { AuthService } from '../../core/services/auth.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { DirectoryService } from '../../core/services/directory.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { RfqsApiService } from '../../core/services/api';
import { EventPlan, Rfq, RfqQuote } from '../../core/models/models';
import { nowIso, todayStr } from '../../core/utils/date.utils';
import { futureDateValidator } from '../../shared/validators/validators';

/** يغلق المناقصة المنتهية مهلتها (Lazy، لأن بدون Cloud Functions) */
export function expireRfq(r: Rfq): Rfq { return r.status === 'Open' && r.deadline < todayStr() ? { ...r, status: 'Closed' } : r; }

@Component({
  selector: 'app-my-rfqs-page', standalone: false,
  template: `<div class="container col"><app-page-header title="rfq.title"><a mat-flat-button color="primary" routerLink="/me/rfqs/new"><mat-icon>add</mat-icon>{{ 'rfq.new' | translate }}</a></app-page-header>
    @for (r of list(); track r.id) { <a class="card row-between" [routerLink]="['/me/rfqs', r.id]"><div><b>{{ r.title }}</b><div class="muted small">{{ 'rfq.deadline' | translate }}: {{ r.deadline | localDate }} · {{ 'rfq.quotes' | translate }}: {{ r.quotes.length }}</div></div><app-status-badge [status]="'rfq.' + r.status" /></a> }
    @empty { <app-empty-state message="rfq.none" icon="request_quote" /> }</div>`
})
export class MyRfqsPage {
  list = signal<Rfq[]>([]);
  constructor() {
    const api = inject(RfqsApiService);
    api.getAll({ customerId: inject(AuthService).currentUser()!.id }).subscribe(l => {
      const fixed = l.map(expireRfq);
      fixed.forEach((r, i) => { if (r.status !== l[i].status) api.update(r.id, { status: r.status }).subscribe(); });
      this.list.set(fixed.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    });
  }
}

@Component({
  selector: 'app-rfq-form-page', standalone: false,
  template: `<div class="container-narrow col"><app-page-header title="rfq.new" />
    <form class="card col" [formGroup]="form" (ngSubmit)="save()">
      <mat-form-field><mat-label>{{ 'rfq.titleField' | translate }}</mat-label><input matInput formControlName="title" /></mat-form-field>
      <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="5" formControlName="description"></textarea></mat-form-field>
      <mat-form-field><mat-label>{{ 'booking.event' | translate }}</mat-label><mat-select formControlName="eventId" (selectionChange)="fromEvent($event.value)"><mat-option value="">{{ 'common.none' | translate }}</mat-option>@for (e of events(); track e.id) { <mat-option [value]="e.id">{{ e.name }}</mat-option> }</mat-select></mat-form-field>
      <div class="grid-2"><mat-form-field><mat-label>{{ 'events.date' | translate }}</mat-label><input matInput type="date" formControlName="eventDate" [min]="today" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'rfq.deadline' | translate }}</mat-label><input matInput type="date" formControlName="deadline" [min]="today" />@if (form.controls.deadline.errors) { <mat-error>{{ 'validation.futureDate' | translate }}</mat-error> }</mat-form-field>
        <mat-form-field><mat-label>{{ 'events.budget' | translate }} (JOD)</mat-label><input matInput type="number" formControlName="budget" /></mat-form-field></div>
      @if (form.errors?.['deadlineAfter']) { <div class="field-error">{{ 'rfq.deadlineBeforeEvent' | translate }}</div> }
      <div><button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'rfq.publish' | translate }}</button></div></form></div>`
})
export class RfqFormPage {
  private fb = inject(NonNullableFormBuilder); private api = inject(RfqsApiService); private auth = inject(AuthService); private router = inject(Router);
  private planning = inject(EventPlanningService); private toast = inject(ToastService);
  today = todayStr(); events = signal<EventPlan[]>([]);
  form = this.fb.group({
    title: ['', [Validators.required, Validators.minLength(3)]], description: ['', [Validators.required, Validators.minLength(10)]], eventId: [''], eventDate: ['', [Validators.required, futureDateValidator]],
    deadline: ['', [Validators.required, futureDateValidator]], budget: [0]
  }, { validators: g => (g.get('deadline')?.value && g.get('eventDate')?.value && g.get('deadline')!.value > g.get('eventDate')!.value ? { deadlineAfter: true } : null) });
  constructor() { this.planning.eventsForUser(this.auth.currentUser()!).subscribe(l => this.events.set(l.filter(e => e.customerId === this.auth.currentUser()!.id))); }
  fromEvent(id: string) { const e = this.events().find(x => x.id === id); if (e) this.form.patchValue({ eventDate: e.date, budget: e.budget }); }
  save() {
    const v = this.form.getRawValue();
    this.api.create({ customerId: this.auth.currentUser()!.id, title: v.title, description: v.description, eventDate: v.eventDate, deadline: v.deadline, status: 'Open', quotes: [], createdAt: nowIso(),
      ...(v.eventId ? { eventId: v.eventId } : {}), ...(v.budget > 0 ? { budget: v.budget } : {}) }).subscribe(r => { this.toast.success('rfq.published'); this.router.navigate(['/me/rfqs', r.id]); });
  }
}

@Component({
  selector: 'app-rfq-details-page', standalone: false,
  template: `
    @if (rfq(); as r) {
      <div class="container col">
        <app-page-header [title]="r.title"><app-status-badge [status]="'rfq.' + r.status" /></app-page-header>
        <div class="card col"><p>{{ r.description }}</p><div class="muted small">{{ 'events.date' | translate }}: {{ r.eventDate | localDate }} · {{ 'rfq.deadline' | translate }}: {{ r.deadline | localDate }} @if (r.budget) { · {{ r.budget | money }} }</div></div>
        <h3>{{ 'rfq.quotes' | translate }} ({{ r.quotes.length }})</h3>
        @for (q of sorted(); track q.id) {
          <div class="card col"><div class="row-between"><b>{{ q.businessName }}</b><span class="price">{{ q.price | money }}</span></div>
            <div style="white-space:pre-line">{{ q.details }}</div><div class="muted small">{{ 'rfq.validUntil' | translate }}: {{ q.validUntil | localDate }}</div>
            <div class="row"><app-status-badge [status]="'quote.' + q.status" />
              <button mat-stroked-button (click)="analyze(q)"><mat-icon>auto_awesome</mat-icon>{{ 'rfq.analyze' | translate }}</button>
              @if (q.status === 'Submitted') { <button mat-flat-button color="primary" (click)="accept(q)">{{ 'rfq.accept' | translate }}</button> }</div>
            @if (analysis()[q.id]; as a) { <div class="alert col"><b>{{ a.summary }}</b>
              @for (c of a.hiddenCosts; track c.title) { <div><mark>{{ c.title }}</mark> — {{ c.excerpt }}</div> }
              @for (c of a.clauses; track c.title) { <div class="muted small">{{ c.title }}: {{ c.excerpt }}</div> }</div> }
          </div> } @empty { <app-empty-state message="rfq.noQuotes" icon="hourglass_empty" /> }
        @if (r.status === 'Awarded') { <div class="alert">{{ 'rfq.awardedNote' | translate }}</div> }
      </div> } @else { <app-skeleton /> }`
})
export class RfqDetailsPage {
  private api = inject(RfqsApiService); private route = inject(ActivatedRoute); private ai = inject(AiFeaturesService);
  private notify = inject(NotificationService); private toast = inject(ToastService); private dir = inject(DirectoryService);
  rfq = signal<Rfq | null>(null); analysis = signal<Record<string, { summary: string; clauses: any[]; hiddenCosts: any[] }>>({});
  sorted = computed(() => [...(this.rfq()?.quotes ?? [])].sort((a, b) => a.price - b.price));
  constructor() { this.api.getById(this.route.snapshot.paramMap.get('id')!).subscribe(r => this.rfq.set(expireRfq(r))); }
  analyze(q: RfqQuote) { this.ai.analyzeContract(q.details).subscribe({ next: a => this.analysis.update(m => ({ ...m, [q.id]: a })), error: () => this.toast.error('ai.failed') }); }
  async accept(q: RfqQuote) {
    const r = this.rfq()!;
    const quotes = r.quotes.map(x => ({ ...x, status: x.id === q.id ? 'Accepted' as const : 'Rejected' as const }));
    this.rfq.set(await firstValueFrom(this.api.update(r.id, { quotes, status: 'Awarded' })));
    const biz = (await firstValueFrom(this.dir.everyone())).get(q.businessId);
    this.notify.send(q.businessId, 'QuoteAccepted', biz?.role === 'ServiceProvider' ? '/provider/rfqs' : '/company/rfqs', { title: r.title }).subscribe();
    this.toast.success('rfq.accepted');
  }
}

const cust = { canActivate: [authGuard, roleGuard], data: { roles: ['Customer'] } };
/** هذه الوحدة تُحمَّل بمطابق me/rfqs الذي يستهلك المقطعين، فتكون المسارات نسبية له */
const routes: Routes = [
  { path: '', component: MyRfqsPage, ...cust },
  { path: 'new', component: RfqFormPage, ...cust },
  { path: ':id', component: RfqDetailsPage, ...cust }
];

@NgModule({ declarations: [MyRfqsPage, RfqFormPage, RfqDetailsPage], imports: [SharedModule, RouterModule.forChild(routes)] })
export class RfqModule {}
