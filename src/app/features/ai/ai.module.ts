import { Component, ElementRef, NgModule, computed, inject, input, output, signal, viewChild, effect } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule, Routes } from '@angular/router';
import { Observable } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { authGuard } from '../../core/guards/guards';
import { AiFeaturesService, ZonePlan } from '../../core/services/ai-features.service';
import { AuthService } from '../../core/services/auth.service';
import { CartService } from '../../core/services/cart.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { ProductsApiService, EventsApiService } from '../../core/services/api';
import { EventPlan, Product } from '../../core/models/models';
import { positiveValidator } from '../../shared/validators/validators';
import { uid } from '../../core/utils/date.utils';

const strip = (d: string) => d.replace(/^data:image\/\w+;base64,/, '');

/** اختيار صورة محليًا (لا تُرفع لأي خادم؛ تُرسل إلى Ollama المحلي فقط) */
@Component({
  selector: 'app-ai-image-input', standalone: false,
  template: `<div class="col"><label mat-stroked-button style="cursor:pointer"><mat-icon>image</mat-icon> {{ 'ai.pickImage' | translate }}<input type="file" accept="image/*" hidden (change)="pick($event)" /></label>
    @if (preview()) { <img [src]="preview()" alt="" style="max-width:320px;border-radius:12px" /> }</div>`
})
export class AiImageInputComponent {
  readonly picked = output<string>();   // data URL
  readonly preview = signal('');
  pick(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => { this.preview.set(String(r.result)); this.picked.emit(String(r.result)); };
    r.readAsDataURL(f);
  }
}

/** صفوف المنتجات المقترحة (حقيقية من Firestore) مع زر للسلة */
@Component({
  selector: 'app-ai-products', standalone: false,
  template: `<div class="col">@for (p of items(); track p.product.id) {
    <div class="card row"><img class="avatar" style="width:56px;height:56px;border-radius:8px" appImageFallback [src]="p.product.images[0]" alt="" />
      <div class="grow"><a [routerLink]="['/products', p.product.id]"><b>{{ p.product.name }}</b></a><div class="muted small">{{ p.reason }}</div></div>
      <span class="nowrap muted">× {{ p.quantity }}</span><span class="price nowrap">{{ (p.product.salePrice ?? p.product.dailyPrice ?? 0) | money }}</span>
      @if (p.product.salePrice) { <button mat-icon-button (click)="add(p.product, p.quantity)"><mat-icon>add_shopping_cart</mat-icon></button> }</div> }</div>`
})
export class AiProductsComponent {
  readonly items = input.required<{ product: Product; quantity: number; reason?: string }[]>();
  private cart = inject(CartService); private toast = inject(ToastService);
  add(p: Product, q: number) {
    this.cart.add({ productId: p.id, companyId: p.companyId, name: p.name, image: p.images[0], mode: 'buy', quantity: Math.max(1, q), unitPrice: p.salePrice ?? 0, deliveryFee: p.deliveryFee });
    this.toast.success('cart.added');
  }
}

abstract class AiPageBase {
  protected ai = inject(AiFeaturesService); protected toast = inject(ToastService);
  busy = signal(false); error = signal(false);
  protected run<T>(obs: Observable<T>, done: (r: T) => void) {
    this.busy.set(true); this.error.set(false);
    obs.subscribe({ next: r => { this.busy.set(false); done(r); }, error: () => { this.busy.set(false); this.error.set(true); } });
  }
}

const TOOLS = [
  { path: 'designer', icon: 'design_services', key: 'designer' }, { path: 'room-scanner', icon: 'photo_camera', key: 'roomScanner' }, { path: 'budget', icon: 'savings', key: 'budget' },
  { path: 'visual-search', icon: 'image_search', key: 'visualSearch' }, { path: 'rent-or-buy', icon: 'balance', key: 'rentOrBuy' }, { path: 'contract', icon: 'gavel', key: 'contract' }, { path: 'analyzer', icon: 'troubleshoot', key: 'analyzer' }
];

@Component({
  selector: 'app-ai-hub-page', standalone: false,
  template: `<div class="container col"><app-page-header title="ai.hub.title" /><p class="muted">{{ 'ai.hub.subtitle' | translate }}</p>
    <div class="alert small">{{ 'ai.localNote' | translate }}</div>
    <div class="grid">@for (t of tools; track t.path) { <a class="card col" [routerLink]="['/ai', t.path]"><mat-icon color="primary">{{ t.icon }}</mat-icon><b>{{ 'ai.' + t.key + '.title' | translate }}</b><span class="muted small">{{ 'ai.' + t.key + '.desc' | translate }}</span></a> }</div></div>`
})
export class AiHubPage { tools = TOOLS; }

@Component({
  selector: 'app-ai-error', standalone: false,
  template: `@if (show()) { <div class="alert warning">{{ 'ai.failed' | translate }}</div> }`
})
export class AiErrorComponent { readonly show = input(false); }

@Component({
  selector: 'app-ai-designer-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.designer.title" />
      <mat-tab-group>
        <mat-tab [label]="'ai.designer.tabDesign' | translate"><div class="col" style="padding:1rem 0">
          <form class="card col" [formGroup]="form" (ngSubmit)="design()">
            <div class="grid-3"><mat-form-field><mat-label>{{ 'events.typeLabel' | translate }}</mat-label><mat-select formControlName="type">@for (t of types; track t) { <mat-option [value]="t">{{ 'events.type.' + t | translate }}</mat-option> }</mat-select></mat-form-field>
              <mat-form-field><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" formControlName="attendees" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'events.budget' | translate }}</mat-label><input matInput type="number" formControlName="budget" /></mat-form-field></div>
            <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="3" formControlName="description"></textarea></mat-form-field>
            <app-ai-image-input (picked)="image.set($event)" />
            <div class="row"><button mat-flat-button color="primary" [disabled]="form.invalid || busy()">@if (busy()) { <mat-spinner diameter="18" /> } @else { <mat-icon>auto_awesome</mat-icon> }{{ 'ai.generate' | translate }}</button></div></form>
          <app-ai-error [show]="error()" />
          @for (z of zones(); track z.zone) { <div class="card col"><h3>{{ z.zone }}</h3><p class="muted">{{ z.note }}</p><app-ai-products [items]="z.suggestions" /></div> }
          @if (zones().length && event(); as e) { <div class="row"><button mat-stroked-button (click)="saveRequirements(e)">{{ 'ai.designer.saveToEvent' | translate }}: {{ e.name }}</button></div> }
        </div></mat-tab>
        <mat-tab [label]="'ai.designer.tabLayout' | translate"><div class="col" style="padding:1rem 0">
          <form class="card col" [formGroup]="lform" (ngSubmit)="layout()">
            <div class="grid-3"><mat-form-field><mat-label>{{ 'ai.layout.width' | translate }}</mat-label><input matInput type="number" formControlName="width" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'ai.layout.length' | translate }}</mat-label><input matInput type="number" formControlName="length" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" formControlName="attendees" /></mat-form-field></div>
            <mat-form-field><mat-label>{{ 'ai.layout.style' | translate }}</mat-label><mat-select formControlName="style">@for (s of styles; track s) { <mat-option [value]="s">{{ 'ai.layout.' + s | translate }}</mat-option> }</mat-select></mat-form-field>
            <div><button mat-flat-button color="primary" [disabled]="lform.invalid || busy()"><mat-icon>auto_awesome</mat-icon>{{ 'ai.generate' | translate }}</button></div></form>
          @if (plan(); as p) {
            <div class="card"><svg [attr.viewBox]="'-0.5 -0.5 ' + (p.width + 1) + ' ' + (p.length + 1)" style="width:100%;max-width:720px;background:var(--surface-2);border-radius:8px">
              <rect x="0" y="0" [attr.width]="p.width" [attr.height]="p.length" fill="none" stroke="currentColor" stroke-width="0.08" />
              @for (it of p.items; track $index) { <rect [attr.x]="it.x" [attr.y]="it.y" [attr.width]="it.w" [attr.height]="it.h" fill="var(--primary)" fill-opacity=".35" stroke="var(--primary)" stroke-width="0.04" rx="0.1" />
                <text [attr.x]="it.x + it.w / 2" [attr.y]="it.y + it.h / 2" text-anchor="middle" dominant-baseline="middle" [attr.font-size]="fontSize(it)" fill="currentColor">{{ it.label }}</text> }</svg></div> }
        </div></mat-tab>
      </mat-tab-group></div>`
})
export class AiDesignerPage extends AiPageBase {
  private fb = inject(NonNullableFormBuilder); private route = inject(ActivatedRoute); private eventsApi = inject(EventsApiService); private planning = inject(EventPlanningService);
  types = ['Wedding', 'Conference', 'Exhibition', 'Birthday', 'Graduation', 'Other']; styles = ['theater', 'banquet', 'classroom', 'cocktail'];
  image = signal(''); zones = signal<ZonePlan[]>([]); event = signal<EventPlan | null>(null); plan = signal<{ width: number; length: number; items: { label: string; x: number; y: number; w: number; h: number }[] } | null>(null);
  form = this.fb.group({ type: ['Wedding'], attendees: [100, [Validators.required, positiveValidator]], budget: [3000, [Validators.required, positiveValidator]], description: ['', [Validators.required, Validators.minLength(5)]] });
  lform = this.fb.group({ width: [20, [Validators.required, positiveValidator]], length: [30, [Validators.required, positiveValidator]], attendees: [100, [Validators.required, positiveValidator]], style: ['banquet'] });
  constructor() {
    super();
    const id = this.route.snapshot.queryParamMap.get('event');
    if (id) this.eventsApi.getById(id).subscribe(e => { this.event.set(e); this.form.patchValue({ type: e.type, attendees: e.attendees, budget: e.budget, description: e.description ?? e.name }); this.lform.patchValue({ attendees: e.attendees }); });
  }
  design() { const v = this.form.getRawValue(); this.run(this.ai.designEvent({ ...v, ...(this.image() ? { image: strip(this.image()) } : {}) }), z => this.zones.set(z)); }
  layout() { this.run(this.ai.optimizeLayout(this.lform.getRawValue()), p => this.plan.set(p)); }
  fontSize(it: { w: number; h: number; label: string }) { return Math.max(0.3, Math.min(it.h * 0.4, it.w / Math.max(4, it.label.length) * 1.4)); }
  async saveRequirements(e: EventPlan) {
    const reqs = this.zones().flatMap(z => z.suggestions.map(s => ({ id: uid('r'), title: `${z.zone}: ${s.product.name}`, categoryId: s.product.categoryId, quantity: s.quantity, status: 'Needed' as const })));
    this.eventsApi.update(e.id, { requirements: [...e.requirements, ...reqs] }).subscribe(u => { this.event.set(u); this.toast.success('common.saved'); });
  }
}

@Component({
  selector: 'app-ai-room-scanner-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.roomScanner.title" /><p class="muted">{{ 'ai.roomScanner.desc' | translate }}</p>
      <div class="card col"><mat-form-field style="max-width:200px"><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" [value]="attendees()" (input)="attendees.set(+$any($event.target).value)" /></mat-form-field>
        <app-camera-capture [mirror]="false" (captured)="image.set($event)" />
        <div><button mat-flat-button color="primary" [disabled]="!image() || busy()" (click)="scan()"><mat-icon>auto_awesome</mat-icon>{{ 'ai.roomScanner.scan' | translate }}</button> @if (busy()) { <mat-spinner diameter="20" style="display:inline-block" /> }</div></div>
      <app-ai-error [show]="error()" />
      @if (result(); as r) {
        <div class="grid-2"><div class="card col"><h3>{{ 'ai.roomScanner.before' | translate }}</h3><img [src]="image()" alt="" style="width:100%;border-radius:8px" /></div>
          <div class="card col"><h3>{{ 'ai.roomScanner.after' | translate }}</h3><canvas #cv style="width:100%;border-radius:8px"></canvas></div></div>
        <div class="card col"><b>{{ r.venueType }}</b>@for (p of r.placements; track $index) { <div class="row-between"><span>{{ $index + 1 }}. {{ p.label }}</span>@if (p.product) { <a [routerLink]="['/products', p.product.id]">{{ p.product.name }}</a> } </div> }</div> }
    </div>`
})
export class AiRoomScannerPage extends AiPageBase {
  image = signal(''); attendees = signal(100);
  result = signal<{ venueType: string; placements: { label: string; x: number; y: number; categoryId: string | null; product?: Product }[] } | null>(null);
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  constructor() { super(); effect(() => { const c = this.cv(), r = this.result(); if (c && r) this.draw(c.nativeElement, r); }); }
  scan() { this.run(this.ai.scanRoom(strip(this.image()), this.attendees()), r => this.result.set(r)); }
  private draw(canvas: HTMLCanvasElement, r: any) {
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width; canvas.height = img.height;
      const g = canvas.getContext('2d')!; g.drawImage(img, 0, 0);
      r.placements.forEach((p: any, i: number) => {
        const x = p.x / 100 * img.width, y = p.y / 100 * img.height, rad = Math.max(14, img.width / 40);
        g.fillStyle = 'rgba(91,60,196,.85)'; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = `bold ${rad}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x, y);
      });
    };
    img.src = this.image();
  }
}

@Component({
  selector: 'app-ai-budget-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.budget.title" />
      <form class="card col" [formGroup]="form" (ngSubmit)="go()"><div class="grid-3">
        <mat-form-field><mat-label>{{ 'events.typeLabel' | translate }}</mat-label><mat-select formControlName="type">@for (t of types; track t) { <mat-option [value]="t">{{ 'events.type.' + t | translate }}</mat-option> }</mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" formControlName="attendees" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'events.budget' | translate }}</mat-label><input matInput type="number" formControlName="budget" /></mat-form-field></div>
        <div><button mat-flat-button color="primary" [disabled]="form.invalid || busy()"><mat-icon>auto_awesome</mat-icon>{{ 'ai.generate' | translate }}</button></div></form>
      <app-ai-error [show]="error()" />
      @if (res(); as r) { <div class="grid-2"><app-chart-card title="events.byLine" type="doughnut" [labels]="labels()" [datasets]="[{ label: '%', data: values() }]" />
        <div class="card col">@for (a of r.allocation; track a.label) { <div class="row-between"><span>{{ a.label }}</span><b>{{ a.percent }}% · {{ a.amount | money }}</b></div> }
          @for (t of r.tips; track t) { <div class="alert small">{{ t }}</div> }</div></div> }
    </div>`
})
export class AiBudgetPage extends AiPageBase {
  private fb = inject(NonNullableFormBuilder);
  types = ['Wedding', 'Conference', 'Exhibition', 'Birthday', 'Graduation', 'Other'];
  res = signal<{ allocation: { label: string; percent: number; amount: number }[]; tips: string[] } | null>(null);
  labels = computed(() => this.res()?.allocation.map(a => a.label) ?? []); values = computed(() => this.res()?.allocation.map(a => a.percent) ?? []);
  form = this.fb.group({ type: ['Wedding'], attendees: [100, [Validators.required, positiveValidator]], budget: [3000, [Validators.required, positiveValidator]] });
  go() { this.run(this.ai.planBudget(this.form.getRawValue()), r => this.res.set(r)); }
}

@Component({
  selector: 'app-ai-visual-search-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.visualSearch.title" />
      <div class="card col"><app-ai-image-input (picked)="image.set($event)" /><div><button mat-flat-button color="primary" [disabled]="!image() || busy()" (click)="go()"><mat-icon>image_search</mat-icon>{{ 'ai.visualSearch.search' | translate }}</button></div></div>
      <app-ai-error [show]="error()" />
      @if (res(); as r) { <div class="row">@for (k of r.keywords; track k) { <span class="badge info">{{ k }}</span> }</div>
        <div class="grid">@for (p of r.products; track p.id) { <app-product-card [product]="p" /> } @empty { <app-empty-state message="catalog.noResults" icon="search_off" /> }</div> }
    </div>`
})
export class AiVisualSearchPage extends AiPageBase {
  image = signal(''); res = signal<{ keywords: string[]; products: Product[] } | null>(null);
  go() { this.run(this.ai.visualSearch(strip(this.image())), r => this.res.set(r)); }
}

@Component({
  selector: 'app-ai-rent-or-buy-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.rentOrBuy.title" />
      <div class="card col"><mat-form-field><mat-label>{{ 'ai.rentOrBuy.product' | translate }}</mat-label><mat-select [value]="productId()" (selectionChange)="productId.set($event.value)">@for (p of products(); track p.id) { <mat-option [value]="p.id">{{ p.name }}</mat-option> }</mat-select></mat-form-field>
        <div class="grid-2"><mat-form-field><mat-label>{{ 'ai.rentOrBuy.days' | translate }}</mat-label><input matInput type="number" min="1" [value]="days()" (input)="days.set(+$any($event.target).value)" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'ai.rentOrBuy.times' | translate }}</mat-label><input matInput type="number" min="1" [value]="times()" (input)="times.set(+$any($event.target).value)" /></mat-form-field></div>
        <div><button mat-flat-button color="primary" [disabled]="!selected() || days() < 1 || times() < 1 || busy()" (click)="go()"><mat-icon>balance</mat-icon>{{ 'ai.rentOrBuy.compare' | translate }}</button></div></div>
      <app-ai-error [show]="error()" />
      @if (res(); as r) { <div class="grid-3"><app-stat-card title="ai.rentOrBuy.rentTotal" [value]="r.rentTotal | money" icon="event_repeat" /><app-stat-card title="ai.rentOrBuy.buyTotal" [value]="r.buyTotal | money" icon="shopping_bag" />
        <app-stat-card title="ai.rentOrBuy.breakEven" [value]="r.breakEvenTimes" icon="trending_flat" /></div>
        <div class="card col"><h3>{{ 'ai.rentOrBuy.verdict.' + r.verdict | translate }}</h3><p>{{ r.explanation }}</p>@if (selected(); as p) { <a mat-stroked-button [routerLink]="['/products', p.id]">{{ 'catalog.viewProduct' | translate }}</a> }</div> }
    </div>`
})
export class AiRentOrBuyPage extends AiPageBase {
  private prods = inject(ProductsApiService); private route = inject(ActivatedRoute);
  products = signal<Product[]>([]); productId = signal(this.route.snapshot.queryParamMap.get('product') ?? ''); days = signal(2); times = signal(3);
  selected = computed(() => this.products().find(p => p.id === this.productId()) ?? null);
  res = signal<{ rentTotal: number; buyTotal: number; breakEvenTimes: number; verdict: 'rent' | 'buy'; explanation: string } | null>(null);
  constructor() { super(); this.prods.getAll().subscribe(l => this.products.set(l.filter(p => p.offerType === 'both'))); }
  go() { this.run(this.ai.rentOrBuy(this.selected()!, this.days(), this.times()), r => this.res.set(r)); }
}

@Component({
  selector: 'app-ai-contract-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.contract.title" /><p class="muted">{{ 'ai.contract.desc' | translate }}</p>
      <div class="card col"><mat-form-field><mat-label>{{ 'ai.contract.text' | translate }}</mat-label><textarea matInput rows="10" [value]="text()" (input)="text.set($any($event.target).value)"></textarea></mat-form-field>
        <div><button mat-flat-button color="primary" [disabled]="text().trim().length < 20 || busy()" (click)="go()"><mat-icon>gavel</mat-icon>{{ 'ai.contract.analyze' | translate }}</button></div></div>
      <app-ai-error [show]="error()" />
      @if (res(); as r) {
        <div class="alert"><b>{{ r.summary }}</b></div>
        <div class="card" style="white-space:pre-wrap;line-height:1.9" [innerHTML]="highlighted()"></div>
        <div class="grid-2"><div class="card col"><h3>{{ 'ai.contract.clauses' | translate }}</h3>@for (c of r.clauses; track c.title) { <div><b>{{ c.title }}</b><div class="muted small">{{ c.excerpt }}</div></div> }</div>
          <div class="card col"><h3>{{ 'ai.contract.hidden' | translate }}</h3>@for (c of r.hiddenCosts; track c.title) { <div><b>{{ c.title }}</b><div class="muted small">{{ c.excerpt }}</div></div> } @empty { <span class="muted">{{ 'common.none' | translate }}</span> }</div></div> }
    </div>`
})
export class AiContractPage extends AiPageBase {
  text = signal(''); res = signal<{ clauses: { title: string; excerpt: string }[]; hiddenCosts: { title: string; excerpt: string }[]; summary: string } | null>(null);
  /** التمييز على النص بعد تهريب HTML، فالمقاطع تُطابق حرفيًا ولا يُحقن أي HTML */
  highlighted = computed(() => {
    const r = this.res(); if (!r) return '';
    const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
    let html = esc(this.text());
    const mark = (list: { excerpt: string }[], cls: string) => list.forEach(c => { const e = esc(c.excerpt); if (e && html.includes(e)) html = html.replace(e, `<mark class="${cls}">${e}</mark>`); });
    mark(r.clauses, 'clause'); mark(r.hiddenCosts, 'hidden');
    return html;
  });
  go() { this.run(this.ai.analyzeContract(this.text()), r => this.res.set(r)); }
}

@Component({
  selector: 'app-ai-analyzer-page', standalone: false,
  template: `
    <div class="container col"><app-page-header title="ai.analyzer.title" />
      <div class="card col"><mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="4" [value]="text()" (input)="text.set($any($event.target).value)"></textarea></mat-form-field>
        <div class="grid-2"><mat-form-field><mat-label>{{ 'events.budget' | translate }}</mat-label><input matInput type="number" [value]="budget()" (input)="budget.set(+$any($event.target).value)" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" [value]="attendees()" (input)="attendees.set(+$any($event.target).value)" /></mat-form-field></div></div>
      <app-ai-error [show]="error()" />
      <mat-tab-group (selectedIndexChange)="tab.set($event)">
        <mat-tab [label]="'ai.analyzer.feasibility' | translate"><div class="col" style="padding:1rem 0"><div><button mat-flat-button color="primary" [disabled]="!text().trim() || busy()" (click)="feasibility()">{{ 'ai.generate' | translate }}</button></div>
          @if (feas(); as f) { <div class="card col"><h3>{{ 'ai.analyzer.challenges' | translate }}</h3>@for (c of f.challenges; track c) { <div>• {{ c }}</div> }</div>
            <div class="card col"><h3>{{ 'ai.analyzer.missing' | translate }}</h3>@for (m of f.missing; track m.label) { <div class="row-between"><span>{{ m.label }}</span>@if (m.categoryId) { <a mat-button routerLink="/search" [queryParams]="{ category: m.categoryId }">{{ 'events.find' | translate }}</a> }</div> }</div> }</div></mat-tab>
        <mat-tab [label]="'ai.analyzer.risks' | translate"><div class="col" style="padding:1rem 0"><div><button mat-flat-button color="primary" [disabled]="!text().trim() || busy()" (click)="risks()">{{ 'ai.generate' | translate }}</button></div>
          @if (risk(); as r) { @for (x of r.risks; track x.title) { <div class="card col"><b>{{ x.title }}</b><span class="muted">{{ x.mitigation }}</span></div> }
            @if (events().length) { <div class="row"><mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'booking.event' | translate }}</mat-label><mat-select [value]="eventId()" (selectionChange)="eventId.set($event.value)">@for (e of events(); track e.id) { <mat-option [value]="e.id">{{ e.name }}</mat-option> }</mat-select></mat-form-field>
              <button mat-stroked-button [disabled]="!eventId()" (click)="addTasks()">{{ 'ai.analyzer.addTasks' | translate }}</button></div> } }</div></mat-tab>
        <mat-tab [label]="'ai.analyzer.sustainability' | translate"><div class="col" style="padding:1rem 0"><div><button mat-flat-button color="primary" [disabled]="!text().trim() || busy()" (click)="sustain()">{{ 'ai.generate' | translate }}</button></div>
          @if (sus(); as s) { <div class="card col">@for (x of s.suggestions; track x) { <div>🌱 {{ x }}</div> }</div><div class="grid">@for (p of s.products; track p.id) { <app-product-card [product]="p" /> }</div> }</div></mat-tab>
      </mat-tab-group></div>`
})
export class AiAnalyzerPage extends AiPageBase {
  private auth = inject(AuthService); private planning = inject(EventPlanningService); private eventsApi = inject(EventsApiService);
  text = signal(''); budget = signal(3000); attendees = signal(100); tab = signal(0);
  feas = signal<{ challenges: string[]; missing: { label: string; categoryId: string | null }[] } | null>(null);
  risk = signal<{ risks: { title: string; mitigation: string }[] } | null>(null); sus = signal<{ suggestions: string[]; products: Product[] } | null>(null);
  events = signal<EventPlan[]>([]); eventId = signal('');
  constructor() { super(); const u = this.auth.currentUser(); if (u) this.planning.eventsForUser(u).subscribe(l => this.events.set(l.filter(e => this.planning.canEdit(e, u)))); }
  feasibility() { this.run(this.ai.feasibility(this.text(), this.budget(), this.attendees()), r => this.feas.set(r)); }
  risks() { this.run(this.ai.risks(this.text()), r => this.risk.set(r)); }
  sustain() { this.run(this.ai.sustainability(this.text()), r => this.sus.set(r)); }
  addTasks() {
    const e = this.events().find(x => x.id === this.eventId()); if (!e || !this.risk()) return;
    const tasks = this.risk()!.risks.map(r => ({ id: uid('t'), title: r.mitigation || r.title, done: false }));
    this.eventsApi.update(e.id, { tasks: [...e.tasks, ...tasks] }).subscribe(() => this.toast.success('common.saved'));
  }
}

const routes: Routes = [
  { path: 'ai', component: AiHubPage, canActivate: [authGuard] },
  { path: 'ai/designer', component: AiDesignerPage, canActivate: [authGuard] },
  { path: 'ai/room-scanner', component: AiRoomScannerPage, canActivate: [authGuard] },
  { path: 'ai/budget', component: AiBudgetPage, canActivate: [authGuard] },
  { path: 'ai/visual-search', component: AiVisualSearchPage, canActivate: [authGuard] },
  { path: 'ai/rent-or-buy', component: AiRentOrBuyPage, canActivate: [authGuard] },
  { path: 'ai/contract', component: AiContractPage, canActivate: [authGuard] },
  { path: 'ai/analyzer', component: AiAnalyzerPage, canActivate: [authGuard] }
];

@NgModule({
  declarations: [AiImageInputComponent, AiProductsComponent, AiErrorComponent, AiHubPage, AiDesignerPage, AiRoomScannerPage, AiBudgetPage, AiVisualSearchPage, AiRentOrBuyPage, AiContractPage, AiAnalyzerPage],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class AiModule {}
