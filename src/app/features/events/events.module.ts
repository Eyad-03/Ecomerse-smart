import { Component, Injectable, NgModule, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { authGuard, unsavedChangesGuard, HasUnsaved } from '../../core/guards/guards';
import { AuthService } from '../../core/services/auth.service';
import { EventPlanningService, EventRequests } from '../../core/services/event-planning.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { ToastService } from '../../core/services/toast.service';
import { DirectoryService } from '../../core/services/directory.service';
import { ExportService } from '../../core/services/export.service';
import { LanguageService } from '../../core/services/language.service';
import { CategoriesApiService, EventsApiService } from '../../core/services/api';
import { Category, EventPlan, EventRequirement, EventTask, EventType, RequestKind } from '../../core/models/models';
import { nowIso, todayStr, uid } from '../../core/utils/date.utils';
import { futureDateValidator, positiveValidator, timeRangeValidator } from '../../shared/validators/validators';
import { TableColumn } from '../../shared/components/data.components';
import { CalEvent } from '../../shared/components/data.components';

const EVENT_TYPES: EventType[] = ['Wedding', 'Conference', 'Exhibition', 'Birthday', 'Graduation', 'Other'];

/** حالة الفعالية المفتوحة: تُقدَّم لتبويباتها عبر الـ injector */
@Injectable()
export class EventContext {
  private api = inject(EventsApiService); private planning = inject(EventPlanningService);
  private auth = inject(AuthService); private toast = inject(ToastService);
  readonly event = signal<EventPlan | null>(null);
  readonly requests = signal<EventRequests>({ orders: [], rentals: [], bookings: [] });
  readonly canEdit = computed(() => { const e = this.event(); return !!e && this.planning.canEdit(e, this.auth.currentUser()); });
  readonly isOwner = computed(() => this.event()?.customerId === this.auth.currentUser()?.id);
  readonly budget = computed(() => { const e = this.event(); return e ? this.planning.budget(e, this.requests()) : null; });
  async load(id: string) {
    const e = await firstValueFrom(this.api.getById(id));
    this.event.set(e);
    this.requests.set(await firstValueFrom(this.planning.loadRequests(id)));
  }
  async save(changes: Partial<EventPlan>) {
    const e = this.event(); if (!e) return;
    this.event.set(await firstValueFrom(this.api.update(e.id, changes)));
    this.toast.success('common.saved');
  }
}

@Component({
  selector: 'app-my-events-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="events.title"><a mat-flat-button color="primary" routerLink="/events/new"><mat-icon>add</mat-icon>{{ 'events.new' | translate }}</a></app-page-header>
      <mat-button-toggle-group [value]="view()" (change)="view.set($event.value)"><mat-button-toggle value="list">{{ 'events.list' | translate }}</mat-button-toggle><mat-button-toggle value="calendar">{{ 'events.calendar' | translate }}</mat-button-toggle></mat-button-toggle-group>
      @if (view() === 'calendar') { <app-calendar-view [events]="calEvents()" (eventClick)="open($event.id!)" /> }
      @else {
        <div class="grid">
          @for (e of events(); track e.id) {
            <a class="card col" [routerLink]="['/events', e.id]"><div class="row-between"><b>{{ e.name }}</b><span class="badge info">{{ 'events.type.' + e.type | translate }}</span></div>
              <span class="muted"><mat-icon inline>event</mat-icon> {{ e.date | localDate }} · <mat-icon inline>place</mat-icon> {{ e.location }}</span>
              <span class="muted"><mat-icon inline>groups</mat-icon> {{ e.attendees }} · {{ e.budget | money }}</span>
              @if (e.customerId !== uid()) { <span class="badge neutral">{{ 'events.shared' | translate }}</span> }</a>
          } @empty { <app-empty-state message="events.none" icon="event" /> }
        </div> }
    </div>`
})
export class MyEventsPage {
  private auth = inject(AuthService); private planning = inject(EventPlanningService); private router = inject(Router);
  events = signal<EventPlan[]>([]); view = signal<'list' | 'calendar'>('list');
  uid = computed(() => this.auth.currentUser()?.id);
  calEvents = computed<CalEvent[]>(() => this.events().map(e => ({ id: e.id, title: e.name, start: e.date })));
  constructor() { this.planning.eventsForUser(this.auth.currentUser()!).subscribe(l => this.events.set(l)); }
  open(id: string) { this.router.navigate(['/events', id]); }
}

@Component({
  selector: 'app-event-form-page', standalone: false,
  template: `
    <div class="container-narrow col"><app-page-header [title]="id ? 'events.edit' : 'events.new'" />
      <form class="card col" [formGroup]="form" (ngSubmit)="save()">
        <mat-form-field><mat-label>{{ 'events.name' | translate }}</mat-label><input matInput formControlName="name" />@if (form.controls.name.invalid) { <mat-error>{{ 'validation.required' | translate }}</mat-error> }</mat-form-field>
        <div class="grid-2">
          <mat-form-field><mat-label>{{ 'events.typeLabel' | translate }}</mat-label><mat-select formControlName="type">@for (t of types; track t) { <mat-option [value]="t">{{ 'events.type.' + t | translate }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'events.date' | translate }}</mat-label><input matInput type="date" formControlName="date" [min]="today" />@if (form.controls.date.errors) { <mat-error>{{ 'validation.futureDate' | translate }}</mat-error> }</mat-form-field>
          <mat-form-field><mat-label>{{ 'events.startTime' | translate }}</mat-label><input matInput type="time" formControlName="startTime" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'events.endTime' | translate }}</mat-label><input matInput type="time" formControlName="endTime" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" min="1" formControlName="attendees" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'events.budget' | translate }} (JOD)</mat-label><input matInput type="number" min="1" formControlName="budget" /></mat-form-field></div>
        @if (form.errors?.['timeRange']) { <div class="field-error">{{ 'validation.timeRange' | translate }}</div> }
        <mat-form-field><mat-label>{{ 'events.location' | translate }}</mat-label><input matInput formControlName="location" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="3" formControlName="description"></textarea></mat-form-field>
        <div><div class="muted small">{{ 'events.venueImage' | translate }}</div><app-image-uploader [(urls)]="venueImage" [max]="1" /></div>
        <div class="row"><button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'common.save' | translate }}</button><a mat-button routerLink="/events">{{ 'common.cancel' | translate }}</a></div>
      </form></div>`
})
export class EventFormPage implements HasUnsaved {
  private fb = inject(NonNullableFormBuilder); private api = inject(EventsApiService); private auth = inject(AuthService);
  private route = inject(ActivatedRoute); private router = inject(Router); private toast = inject(ToastService);
  types = EVENT_TYPES; today = todayStr(); id = this.route.snapshot.paramMap.get('id');
  venueImage = signal<string[]>([]); private saved = false;
  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(3)]], type: ['Wedding' as EventType, Validators.required], date: ['', [Validators.required, futureDateValidator]],
    startTime: [''], endTime: [''], location: ['', Validators.required], attendees: [50, [Validators.required, positiveValidator]], budget: [1000, [Validators.required, positiveValidator]], description: ['']
  }, { validators: timeRangeValidator('startTime', 'endTime') });
  constructor() {
    if (this.id) this.api.getById(this.id).subscribe(e => {
      this.form.patchValue({ ...e, startTime: e.startTime ?? '', endTime: e.endTime ?? '', description: e.description ?? '' });
      this.venueImage.set(e.venueImageUrl ? [e.venueImageUrl] : []); this.form.markAsPristine();
    });
  }
  hasUnsaved() { return this.form.dirty && !this.saved; }
  save() {
    const v = this.form.getRawValue();
    const data = { ...v, ...(this.venueImage()[0] ? { venueImageUrl: this.venueImage()[0] } : {}) };
    this.saved = true;
    const obs = this.id ? this.api.update(this.id, data) : this.api.create({ ...data, customerId: this.auth.currentUser()!.id, requirements: [], tasks: [], team: [], schedule: [], createdAt: nowIso() } as Omit<EventPlan, 'id'>);
    obs.subscribe({ next: e => { this.toast.success('common.saved'); this.router.navigate(['/events', e.id]); }, error: () => (this.saved = false) });
  }
}

@Component({
  selector: 'app-event-details-page', standalone: false, providers: [EventContext],
  template: `
    @if (ctx.event(); as e) {
      <div class="container col">
        <app-page-header [title]="e.name"><a mat-stroked-button [routerLink]="['/events', e.id, 'edit']" [hidden]="!ctx.isOwner()"><mat-icon>edit</mat-icon>{{ 'common.edit' | translate }}</a></app-page-header>
        <div class="muted"><mat-icon inline>event</mat-icon> {{ e.date | localDate }} {{ e.startTime }} · <mat-icon inline>place</mat-icon> {{ e.location }} · <mat-icon inline>groups</mat-icon> {{ e.attendees }}</div>
        @if (!ctx.canEdit()) { <div class="alert small">{{ 'events.viewerOnly' | translate }}</div> }
        <nav mat-tab-nav-bar [tabPanel]="panel">
          @for (t of tabs; track t.path) { <a mat-tab-link [routerLink]="t.path ? ['/events', e.id, t.path] : ['/events', e.id]" routerLinkActive #r="routerLinkActive" [active]="r.isActive" [routerLinkActiveOptions]="{ exact: true }">{{ 'events.tab.' + t.key | translate }}</a> }
        </nav>
        <mat-tab-nav-panel #panel><router-outlet /></mat-tab-nav-panel>
      </div>
    } @else { <app-skeleton /> }`
})
export class EventDetailsPage {
  ctx = inject(EventContext); private route = inject(ActivatedRoute);
  tabs = [{ path: '', key: 'overview' }, { path: 'requirements', key: 'requirements' }, { path: 'team', key: 'team' }, { path: 'schedule', key: 'schedule' }, { path: 'budget', key: 'budget' }, { path: 'report', key: 'report' }];
  constructor() { this.ctx.load(this.route.snapshot.paramMap.get('id')!); }
}

@Component({
  selector: 'app-event-overview-tab', standalone: false,
  template: `
    @if (ctx.event(); as e) {
      @if (ctx.budget(); as b) { <app-budget-bar [spent]="b.spent" [planned]="b.planned" /> }
      <div class="grid-2">
        <div class="card col"><h3>{{ 'events.details' | translate }}</h3><p>{{ e.description || ('common.none' | translate) }}</p>
          @if (e.venueImageUrl) { <img class="cover" appImageFallback [src]="e.venueImageUrl" alt="" /> }</div>
        <div class="card col"><h3>{{ 'events.quick' | translate }}</h3>
          <div class="row-between"><span>{{ 'events.requirementsCount' | translate }}</span><b>{{ e.requirements.length }}</b></div>
          <div class="row-between"><span>{{ 'events.tasksCount' | translate }}</span><b>{{ doneTasks() }}/{{ e.tasks.length }}</b></div>
          <div class="row-between"><span>{{ 'events.requestsCount' | translate }}</span><b>{{ reqCount() }}</b></div>
          <div class="row-between"><span>{{ 'events.team' | translate }}</span><b>{{ e.team.length }}</b></div>
          <a mat-stroked-button routerLink="/ai/designer" [queryParams]="{ event: e.id }"><mat-icon>auto_awesome</mat-icon>{{ 'ai.designer.title' | translate }}</a></div>
      </div>
    }`
})
export class EventOverviewTab {
  ctx = inject(EventContext);
  doneTasks = computed(() => this.ctx.event()?.tasks.filter(t => t.done).length ?? 0);
  reqCount = computed(() => { const r = this.ctx.requests(); return r.orders.length + r.rentals.length + r.bookings.length; });
}

@Component({
  selector: 'app-event-requirements-tab', standalone: false,
  template: `
    @if (ctx.event(); as e) {
      @if (ctx.canEdit()) {
        <form class="card row" [formGroup]="form" (ngSubmit)="add()">
          <mat-form-field class="grow"><mat-label>{{ 'events.reqTitle' | translate }}</mat-label><input matInput formControlName="title" /></mat-form-field>
          <mat-form-field style="width:200px"><mat-label>{{ 'common.category' | translate }}</mat-label><mat-select formControlName="categoryId">@for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ c | categoryName }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field style="width:100px"><mat-label>{{ 'common.quantity' | translate }}</mat-label><input matInput type="number" min="1" formControlName="quantity" /></mat-form-field>
          <button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'common.add' | translate }}</button></form> }
      <div class="col">
        @for (r of e.requirements; track r.id) {
          <div class="card row-between"><div><b>{{ r.title }}</b> × {{ r.quantity }}<div class="muted small">{{ catLabel(r.categoryId) }}</div></div>
            <div class="row"><app-status-badge [status]="'req.' + r.status" />
              @if (r.linkedId) { <a mat-button [routerLink]="['/me', r.linkedType === 'order' ? 'orders' : r.linkedType === 'rental' ? 'rentals' : 'bookings', r.linkedId]">{{ 'events.viewLinked' | translate }}</a> }
              @if (ctx.canEdit()) {
                <a mat-stroked-button [routerLink]="'/search'" [queryParams]="{ category: r.categoryId }">{{ 'events.find' | translate }}</a>
                @if (!r.linkedId) { <button mat-button [matMenuTriggerFor]="m">{{ 'events.link' | translate }}</button>
                  <mat-menu #m="matMenu">@for (l of linkable(); track l.id) { <button mat-menu-item (click)="link(r, l)">{{ l.label }}</button> } @empty { <span class="muted" style="padding:.5rem 1rem">{{ 'events.noRequests' | translate }}</span> }</mat-menu> }
                <button mat-button (click)="done(r)">{{ 'events.markDone' | translate }}</button>
                <button mat-icon-button (click)="remove(r)"><mat-icon>delete</mat-icon></button> }
            </div></div>
        } @empty { <app-empty-state message="events.noRequirements" icon="checklist" /> }
      </div>
    }`
})
export class EventRequirementsTab {
  ctx = inject(EventContext); private fb = inject(NonNullableFormBuilder); private planning = inject(EventPlanningService);
  private cats = inject(CategoriesApiService); private lang = inject(LanguageService);
  categories = signal<Category[]>([]);
  form = this.fb.group({ title: ['', Validators.required], categoryId: ['', Validators.required], quantity: [1, [Validators.required, positiveValidator]] });
  linkable = computed(() => {
    const r = this.ctx.requests(), used = new Set(this.ctx.event()?.requirements.map(x => x.linkedId));
    return [...r.orders.map(x => ({ kind: 'order' as RequestKind, id: x.id, label: x.items.map(i => i.name).join('، ') })),
      ...r.rentals.map(x => ({ kind: 'rental' as RequestKind, id: x.id, label: x.productName ?? '' })),
      ...r.bookings.map(x => ({ kind: 'booking' as RequestKind, id: x.id, label: x.serviceName ?? '' }))].filter(x => !used.has(x.id));
  });
  constructor() { this.cats.getAll().subscribe(c => this.categories.set(c)); }
  catLabel(id: string) { const c = this.categories().find(x => x.id === id); return c ? (this.lang.lang() === 'ar' ? c.nameAr : c.nameEn) : ''; }
  private reqs() { return this.ctx.event()!.requirements; }
  add() { const v = this.form.getRawValue(); void this.ctx.save({ requirements: [...this.reqs(), this.planning.newRequirement(v.title, v.categoryId, v.quantity)] }); this.form.reset({ title: '', categoryId: '', quantity: 1 }); }
  remove(r: EventRequirement) { void this.ctx.save({ requirements: this.reqs().filter(x => x.id !== r.id) }); }
  done(r: EventRequirement) { void this.ctx.save({ requirements: this.reqs().map(x => x.id === r.id ? { ...x, status: 'Done' as const } : x) }); }
  link(r: EventRequirement, l: { kind: RequestKind; id: string }) { void this.ctx.save(this.planning.linkRequirement(this.ctx.event()!, r.id, l.kind, l.id)); }
}

@Component({
  selector: 'app-event-team-tab', standalone: false,
  template: `
    @if (ctx.event(); as e) {
      <div class="grid-2">
        <div class="card col"><h3>{{ 'events.tasks' | translate }}</h3>
          @if (ctx.canEdit()) { <form class="row" [formGroup]="taskForm" (ngSubmit)="addTask()"><mat-form-field class="grow" subscriptSizing="dynamic"><mat-label>{{ 'events.taskTitle' | translate }}</mat-label><input matInput formControlName="title" /></mat-form-field>
            <mat-form-field style="width:150px" subscriptSizing="dynamic"><mat-label>{{ 'events.assignee' | translate }}</mat-label><mat-select formControlName="assigneeEmail"><mat-option value="">—</mat-option>@for (m of members(); track m) { <mat-option [value]="m">{{ m }}</mat-option> }</mat-select></mat-form-field>
            <mat-form-field style="width:150px" subscriptSizing="dynamic"><mat-label>{{ 'events.due' | translate }}</mat-label><input matInput type="date" formControlName="dueDate" /></mat-form-field>
            <button mat-flat-button color="primary" [disabled]="taskForm.invalid">{{ 'common.add' | translate }}</button></form> }
          @for (t of e.tasks; track t.id) { <div class="row-between"><mat-checkbox [checked]="t.done" [disabled]="!ctx.canEdit()" (change)="toggle(t)"><span [style.text-decoration]="t.done ? 'line-through' : 'none'">{{ t.title }}</span></mat-checkbox>
            <span class="muted small">{{ t.assigneeEmail }} {{ t.dueDate }}@if (ctx.canEdit()) { <button mat-icon-button (click)="removeTask(t)"><mat-icon>close</mat-icon></button> }</span></div> }
          @empty { <app-empty-state message="events.noTasks" icon="task_alt" /> }</div>
        <div class="card col"><h3>{{ 'events.team' | translate }}</h3>
          @if (ctx.isOwner()) { <form class="row" [formGroup]="memberForm" (ngSubmit)="addMember()"><mat-form-field class="grow" subscriptSizing="dynamic"><mat-label>{{ 'auth.email' | translate }}</mat-label><input matInput type="email" formControlName="email" /></mat-form-field>
            <mat-form-field style="width:120px" subscriptSizing="dynamic"><mat-select formControlName="role"><mat-option value="Editor">{{ 'events.editor' | translate }}</mat-option><mat-option value="Viewer">{{ 'events.viewer' | translate }}</mat-option></mat-select></mat-form-field>
            <button mat-flat-button color="primary" [disabled]="memberForm.invalid">{{ 'common.add' | translate }}</button></form> }
          @for (m of e.team; track m.email) { <div class="row-between"><span>{{ m.email }} <span class="badge neutral">{{ 'events.' + m.role.toLowerCase() | translate }}</span></span>
            @if (ctx.isOwner()) { <button mat-icon-button (click)="removeMember(m.email)"><mat-icon>close</mat-icon></button> }</div> } @empty { <app-empty-state message="events.noTeam" icon="group" /> }</div>
      </div>
    }`
})
export class EventTeamTab {
  ctx = inject(EventContext); private fb = inject(NonNullableFormBuilder);
  taskForm = this.fb.group({ title: ['', Validators.required], assigneeEmail: [''], dueDate: [''] });
  memberForm = this.fb.group({ email: ['', [Validators.required, Validators.email]], role: ['Editor' as 'Editor' | 'Viewer'] });
  members = computed(() => this.ctx.event()?.team.map(t => t.email) ?? []);
  private tasks() { return this.ctx.event()!.tasks; }
  addTask() { const v = this.taskForm.getRawValue(); const t: EventTask = { id: uid('t'), title: v.title, done: false, ...(v.assigneeEmail ? { assigneeEmail: v.assigneeEmail } : {}), ...(v.dueDate ? { dueDate: v.dueDate } : {}) };
    void this.ctx.save({ tasks: [...this.tasks(), t] }); this.taskForm.reset(); }
  toggle(t: EventTask) { void this.ctx.save({ tasks: this.tasks().map(x => x.id === t.id ? { ...x, done: !x.done } : x) }); }
  removeTask(t: EventTask) { void this.ctx.save({ tasks: this.tasks().filter(x => x.id !== t.id) }); }
  addMember() { const v = this.memberForm.getRawValue(), team = this.ctx.event()!.team; const email = v.email.trim().toLowerCase();
    if (team.some(m => m.email.toLowerCase() === email)) return; void this.ctx.save({ team: [...team, { email, role: v.role }] }); this.memberForm.reset({ email: '', role: 'Editor' }); }
  removeMember(email: string) { void this.ctx.save({ team: this.ctx.event()!.team.filter(m => m.email !== email) }); }
}

@Component({
  selector: 'app-event-schedule-tab', standalone: false,
  template: `
    @if (ctx.event(); as e) {
      @if (ctx.canEdit()) { <div class="row"><button mat-stroked-button [disabled]="busy()" (click)="generate()"><mat-icon>auto_awesome</mat-icon>{{ 'events.generateSchedule' | translate }}</button>@if (busy()) { <mat-spinner diameter="20" /> }</div>
        <form class="card row" [formGroup]="form" (ngSubmit)="add()">
          <mat-form-field style="width:120px"><mat-label>{{ 'events.from' | translate }}</mat-label><input matInput type="time" formControlName="start" /></mat-form-field>
          <mat-form-field style="width:120px"><mat-label>{{ 'events.to' | translate }}</mat-label><input matInput type="time" formControlName="end" /></mat-form-field>
          <mat-form-field class="grow"><mat-label>{{ 'events.item' | translate }}</mat-label><input matInput formControlName="title" /></mat-form-field>
          <mat-form-field style="width:160px"><mat-label>{{ 'events.speaker' | translate }}</mat-label><input matInput formControlName="speaker" /></mat-form-field>
          <button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'common.add' | translate }}</button></form> }
      @if (form.errors?.['timeRange']) { <div class="field-error">{{ 'validation.timeRange' | translate }}</div> }
      <div class="card col">
        @for (s of sorted(); track $index) { <div class="row-between"><span><b class="nowrap">{{ s.start }} – {{ s.end }}</b> · {{ s.title }} @if (s.speaker) { <span class="muted">({{ s.speaker }})</span> }</span>
          @if (ctx.canEdit()) { <button mat-icon-button (click)="remove(s)"><mat-icon>close</mat-icon></button> }</div> } @empty { <app-empty-state message="events.noSchedule" icon="schedule" /> }</div>
    }`
})
export class EventScheduleTab {
  ctx = inject(EventContext); private fb = inject(NonNullableFormBuilder); private ai = inject(AiFeaturesService); private toast = inject(ToastService);
  busy = signal(false);
  form = this.fb.group({ start: ['', Validators.required], end: ['', Validators.required], title: ['', Validators.required], speaker: [''] }, { validators: timeRangeValidator('start', 'end') });
  sorted = computed(() => [...(this.ctx.event()?.schedule ?? [])].sort((a, b) => a.start.localeCompare(b.start)));
  add() { const v = this.form.getRawValue(); void this.ctx.save({ schedule: [...this.ctx.event()!.schedule, { start: v.start, end: v.end, title: v.title, ...(v.speaker ? { speaker: v.speaker } : {}) }] }); this.form.reset(); }
  remove(s: { start: string; title: string }) { void this.ctx.save({ schedule: this.ctx.event()!.schedule.filter(x => !(x.start === s.start && x.title === s.title)) }); }
  generate() {
    this.busy.set(true);
    this.ai.generateSchedule(this.ctx.event()!).subscribe({
      next: list => { this.busy.set(false); void this.ctx.save({ schedule: list }); },
      error: () => { this.busy.set(false); this.toast.error('ai.failed'); }
    });
  }
}

@Component({
  selector: 'app-event-budget-tab', standalone: false,
  template: `
    @if (ctx.event(); as e) { @if (ctx.budget(); as b) {
      <app-budget-bar [spent]="b.spent" [planned]="b.planned" />
      <div class="grid-3"><app-stat-card title="events.planned" [value]="b.planned | money" icon="savings" /><app-stat-card title="events.spent" [value]="b.spent | money" icon="payments" /><app-stat-card title="events.remaining" [value]="b.remaining | money" icon="account_balance_wallet" /></div>
      <div class="grid-2">
        <app-chart-card title="events.byLine" type="doughnut" [labels]="chart().labels" [datasets]="chart().datasets" />
        <div class="card col"><div class="row-between"><h3>{{ 'events.aiBudget' | translate }}</h3>@if (ctx.canEdit()) { <button mat-stroked-button [disabled]="busy()" (click)="plan()"><mat-icon>auto_awesome</mat-icon>{{ 'events.suggest' | translate }}</button> }</div>
          @for (p of e.budgetPlan ?? []; track p.label) { <div class="row-between"><span>{{ p.label }}</span><span>{{ p.percent }}% · {{ p.percent / 100 * e.budget | money }}</span></div> } @empty { <p class="muted">{{ 'events.noBudgetPlan' | translate }}</p> }
          @for (t of tips(); track t) { <div class="alert small">{{ t }}</div> }</div>
      </div>
      <div class="card col"><h3>{{ 'events.linkedRequests' | translate }}</h3>
        @for (l of b.lines; track l.id) { <div class="row-between"><a [routerLink]="['/me', l.kind === 'order' ? 'orders' : l.kind === 'rental' ? 'rentals' : 'bookings', l.id]">{{ l.label }}</a><span class="row"><app-status-badge [status]="l.status" /><b>{{ l.amount | money }}</b></span></div> } @empty { <p class="muted">{{ 'events.noRequests' | translate }}</p> }</div>
    } }`
})
export class EventBudgetTab {
  ctx = inject(EventContext); private ai = inject(AiFeaturesService); private toast = inject(ToastService);
  busy = signal(false); tips = signal<string[]>([]);
  chart = computed(() => { const l = this.ctx.budget()?.lines ?? []; return { labels: l.map(x => x.label.slice(0, 20)), datasets: [{ label: 'JOD', data: l.map(x => x.amount) }] }; });
  plan() {
    const e = this.ctx.event()!; this.busy.set(true);
    this.ai.planBudget({ type: e.type, attendees: e.attendees, budget: e.budget }).subscribe({
      next: r => { this.busy.set(false); this.tips.set(r.tips); void this.ctx.save({ budgetPlan: r.allocation.map(a => ({ label: a.label, percent: a.percent })) }); },
      error: () => { this.busy.set(false); this.toast.error('ai.failed'); }
    });
  }
}

@Component({
  selector: 'app-event-report-tab', standalone: false,
  template: `
    @if (report(); as r) {
      <div class="row-between"><h3>{{ 'events.report' | translate }}</h3><span class="row"><button mat-stroked-button (click)="excel()"><mat-icon>table_view</mat-icon>Excel</button><button mat-stroked-button (click)="pdf()"><mat-icon>picture_as_pdf</mat-icon>PDF</button></span></div>
      <div class="grid-3"><app-stat-card title="events.planned" [value]="r.planned | money" icon="savings" /><app-stat-card title="events.spent" [value]="r.spent | money" icon="payments" />
        <app-stat-card title="events.variance" [value]="r.variance | money" icon="compare_arrows" /></div>
      <div class="grid-2">
        <app-chart-card title="events.plannedVsActual" type="bar" [labels]="['events.planned' | translate, 'events.spent' | translate]" [datasets]="[{ label: 'JOD', data: [r.planned, r.spent] }]" />
        <div class="card col"><div class="row-between"><span>{{ 'events.requirementsDone' | translate }}</span><b>{{ r.requirementsDone }}/{{ r.requirementsTotal }}</b></div>
          <div class="row-between"><span>{{ 'events.tasksDone' | translate }}</span><b>{{ r.tasksDone }}/{{ r.tasksTotal }}</b></div>
          <h4>{{ 'events.vendors' | translate }}</h4>@for (v of r.vendors; track v.id) { <div class="row-between"><span>{{ names().get(v.id)?.business?.name ?? names().get(v.id)?.fullName }}</span><span>{{ v.count }} · {{ v.amount | money }}</span></div> }</div>
      </div>
    }`
})
export class EventReportTab {
  ctx = inject(EventContext); private planning = inject(EventPlanningService); private exporter = inject(ExportService); private lang = inject(LanguageService);
  private dir = inject(DirectoryService);
  names = signal(new Map<string, any>());
  report = computed(() => { const e = this.ctx.event(); return e ? this.planning.report(e, this.ctx.requests()) : null; });
  constructor() { this.dir.everyone().subscribe(m => this.names.set(m)); }
  private rows() { return (this.report()?.vendors ?? []).map(v => ({ vendor: this.names().get(v.id)?.business?.name ?? this.names().get(v.id)?.fullName ?? v.id, count: v.count, amount: v.amount.toFixed(2) })); }
  private cols() { return [{ key: 'vendor', header: this.lang.t('events.vendors') }, { key: 'count', header: '#' }, { key: 'amount', header: this.lang.t('common.total') }]; }
  excel() { void this.exporter.excel('event-report', this.cols(), this.rows()); }
  pdf() { void this.exporter.pdf('event-report', this.ctx.event()!.name, this.cols(), this.rows(), this.lang.lang() === 'ar'); }
}

const routes: Routes = [
  { path: 'events', component: MyEventsPage, canActivate: [authGuard] },
  { path: 'events/new', component: EventFormPage, canActivate: [authGuard], canDeactivate: [unsavedChangesGuard] },
  { path: 'events/:id/edit', component: EventFormPage, canActivate: [authGuard], canDeactivate: [unsavedChangesGuard] },
  { path: 'events/:id', component: EventDetailsPage, canActivate: [authGuard], children: [
    { path: '', component: EventOverviewTab }, { path: 'requirements', component: EventRequirementsTab }, { path: 'team', component: EventTeamTab },
    { path: 'schedule', component: EventScheduleTab }, { path: 'budget', component: EventBudgetTab }, { path: 'report', component: EventReportTab }] }
];

@NgModule({
  declarations: [MyEventsPage, EventFormPage, EventDetailsPage, EventOverviewTab, EventRequirementsTab, EventTeamTab, EventScheduleTab, EventBudgetTab, EventReportTab],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class EventsModule {}
