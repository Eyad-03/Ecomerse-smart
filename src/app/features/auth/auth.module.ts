import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';
import { NgModule } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../../core/services/auth.service';
import { FaceAuthService } from '../../core/services/face-auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { UsersApiService } from '../../core/services/api';
import { BusinessProfile, Role } from '../../core/models/models';
import { authGuard, guestGuard } from '../../core/guards/guards';
import { jordanPhoneValidator } from '../../shared/validators/validators';

function fbError(toast: ToastService, e: any) {
  if (e?.message === 'FACE_COUNT') toast.error('auth.faceCount');
  else toast.error(`firebase.${e?.code ?? 'unknown'}`);
}

@Component({
  selector: 'app-login-page', standalone: false,
  template: `
    <div class="container-narrow">
      <div class="card col">
        <h1>{{ 'auth.loginTitle' | translate }}</h1>
        <mat-tab-group [(selectedIndex)]="tab">
          <mat-tab [label]="'auth.faceLogin' | translate">
            <div class="col" style="padding-top:1rem">
              <p class="muted">{{ 'auth.faceHint' | translate }}</p>
              @if (tab() === 0) { <app-camera-capture (captured)="face($event)" /> }
              @if (busy()) { <div class="row"><mat-spinner diameter="22" /> {{ 'auth.recognizing' | translate }}</div> }
              @if (faceFailed()) { <div class="alert warning">{{ 'auth.faceFailed' | translate }}
                <button mat-button (click)="tab.set(1)">{{ 'auth.useEmail' | translate }}</button></div> }
            </div>
          </mat-tab>
          <mat-tab [label]="'auth.emailLogin' | translate">
            <form class="col" style="padding-top:1rem" [formGroup]="form" (ngSubmit)="email()">
              <mat-form-field><mat-label>{{ 'auth.email' | translate }}</mat-label><input matInput type="email" formControlName="email" autocomplete="username" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'auth.password' | translate }}</mat-label><input matInput type="password" formControlName="password" autocomplete="current-password" /></mat-form-field>
              <button mat-flat-button color="primary" [disabled]="form.invalid || busy()">{{ 'nav.login' | translate }}</button>
            </form>
          </mat-tab>
        </mat-tab-group>
        <div class="center muted">{{ 'auth.noAccount' | translate }} <a routerLink="/register">{{ 'nav.register' | translate }}</a></div>
      </div>
    </div>`
})
export class LoginPage {
  private auth = inject(AuthService); private faceSvc = inject(FaceAuthService); private users = inject(UsersApiService);
  private router = inject(Router); private route = inject(ActivatedRoute); private toast = inject(ToastService);
  private fb = inject(NonNullableFormBuilder);
  tab = signal(0); busy = signal(false); faceFailed = signal(false);
  form = this.fb.group({ email: ['', [Validators.required, Validators.email]], password: ['', Validators.required] });

  private go(role: Role) {
    const ret = this.route.snapshot.queryParamMap.get('returnUrl');
    this.router.navigateByUrl(ret && role === 'Customer' ? ret : this.auth.homeFor(role));
  }
  async email() {
    this.busy.set(true);
    try { const u = await this.auth.login(this.form.getRawValue().email, this.form.getRawValue().password); this.go(u.role); }
    catch (e) { fbError(this.toast, e); }
    this.busy.set(false);
  }
  async face(dataUrl: string) {
    this.busy.set(true); this.faceFailed.set(false);
    try {
      const token = await firstValueFrom(this.faceSvc.identify(FaceAuthService.strip(dataUrl)));
      const match = token ? (await firstValueFrom(this.users.getAll({ faceToken: token })))[0] : undefined;
      if (!match) { this.faceFailed.set(true); this.toast.error('auth.faceNotRecognized'); }
      else { const u = await this.auth.login(match.email, match.password); this.go(u.role); }
    } catch (e) { this.faceFailed.set(true); fbError(this.toast, e); }
    this.busy.set(false);
  }
}

@Component({
  selector: 'app-register-page', standalone: false,
  template: `
    <div class="container-narrow">
      <div class="card">
        <h1>{{ 'auth.registerTitle' | translate }}</h1>
        <mat-stepper linear #stepper>
          <mat-step [stepControl]="account" [label]="'auth.stepAccount' | translate">
            <form class="col" [formGroup]="account" style="padding-top:1rem">
              <mat-form-field><mat-label>{{ 'auth.accountType' | translate }}</mat-label>
                <mat-select formControlName="role">
                  <mat-option value="Customer">{{ 'role.Customer' | translate }}</mat-option>
                  <mat-option value="Company">{{ 'role.Company' | translate }}</mat-option>
                  <mat-option value="ServiceProvider">{{ 'role.ServiceProvider' | translate }}</mat-option></mat-select></mat-form-field>
              @if (isBusiness()) { <div class="alert warning small">{{ 'auth.pendingNote' | translate }}</div> }
              <mat-form-field><mat-label>{{ 'auth.fullName' | translate }}</mat-label><input matInput formControlName="fullName" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'auth.email' | translate }}</mat-label><input matInput type="email" formControlName="email" />
                @if (account.controls.email.errors) { <mat-error>{{ 'validation.email' | translate }}</mat-error> }</mat-form-field>
              <mat-form-field><mat-label>{{ 'auth.phone' | translate }}</mat-label><input matInput formControlName="phone" placeholder="07XXXXXXXX" />
                @if (account.controls.phone.errors) { <mat-error>{{ 'validation.phone' | translate }}</mat-error> }</mat-form-field>
              <mat-form-field><mat-label>{{ 'auth.password' | translate }}</mat-label><input matInput type="password" formControlName="password" />
                @if (account.controls.password.errors) { <mat-error>{{ 'validation.passwordMin' | translate }}</mat-error> }</mat-form-field>
              <mat-form-field><mat-label>{{ 'auth.confirmPassword' | translate }}</mat-label><input matInput type="password" formControlName="confirm" /></mat-form-field>
              @if (account.errors?.['mismatch'] && account.controls.confirm.dirty) { <div class="field-error">{{ 'validation.passwordMismatch' | translate }}</div> }
              <div><button mat-flat-button color="primary" matStepperNext [disabled]="account.invalid">{{ 'common.next' | translate }}</button></div>
            </form>
          </mat-step>
          @if (isBusiness()) {
            <mat-step [stepControl]="business" [label]="'auth.stepBusiness' | translate">
              <form class="col" [formGroup]="business" style="padding-top:1rem">
                <mat-form-field><mat-label>{{ 'business.name' | translate }}</mat-label><input matInput formControlName="name" /></mat-form-field>
                <mat-form-field><mat-label>{{ 'business.description' | translate }}</mat-label><textarea matInput rows="3" formControlName="description"></textarea></mat-form-field>
                <div class="grid-2">
                  <mat-form-field><mat-label>{{ 'business.city' | translate }}</mat-label><input matInput formControlName="city" /></mat-form-field>
                  <mat-form-field><mat-label>{{ 'business.location' | translate }}</mat-label><input matInput formControlName="location" /></mat-form-field></div>
                <mat-form-field><mat-label>{{ 'business.coveredAreas' | translate }}</mat-label><input matInput formControlName="areas" /><mat-hint>{{ 'common.commaSeparated' | translate }}</mat-hint></mat-form-field>
                <div><div class="muted small">{{ 'business.logo' | translate }}</div><app-image-uploader [(urls)]="logo" [max]="1" /></div>
                <div class="row"><button mat-button matStepperPrevious>{{ 'common.back' | translate }}</button><button mat-flat-button color="primary" matStepperNext [disabled]="business.invalid">{{ 'common.next' | translate }}</button></div>
              </form>
            </mat-step>
          }
          <mat-step [label]="'auth.stepFace' | translate">
            <div class="col" style="padding-top:1rem">
              <p class="muted">{{ 'auth.registerFaceHint' | translate }}</p>
              <app-camera-capture (captured)="faceImage.set($event)" />
              <div class="row"><button mat-button matStepperPrevious>{{ 'common.back' | translate }}</button>
                <button mat-flat-button color="primary" [disabled]="busy()" (click)="submit(true)"><mat-icon>face</mat-icon> {{ 'auth.createWithFace' | translate }}</button>
                <button mat-stroked-button [disabled]="busy()" (click)="submit(false)">{{ 'auth.createWithoutFace' | translate }}</button></div>
              @if (busy()) { <mat-spinner diameter="24" /> }
            </div>
          </mat-step>
        </mat-stepper>
      </div>
    </div>`
})
export class RegisterPage {
  private fb = inject(NonNullableFormBuilder); private auth = inject(AuthService); private faceSvc = inject(FaceAuthService);
  private notifications = inject(NotificationService); private users = inject(UsersApiService);
  private toast = inject(ToastService); private router = inject(Router);
  account = this.fb.group({
    role: ['Customer' as Role, Validators.required], fullName: ['', [Validators.required, Validators.minLength(3)]],
    email: ['', [Validators.required, Validators.email]], phone: ['', [Validators.required, jordanPhoneValidator]],
    password: ['', [Validators.required, Validators.minLength(6)]], confirm: ['', Validators.required]
  }, { validators: g => (g.get('password')?.value === g.get('confirm')?.value ? null : { mismatch: true }) });
  business = this.fb.group({
    name: ['', Validators.required], description: ['', [Validators.required, Validators.minLength(10)]],
    city: ['', Validators.required], location: ['', Validators.required], areas: ['']
  });
  logo = signal<string[]>([]);
  faceImage = signal<string | null>(null);
  busy = signal(false);
  private role = signal<Role>('Customer');
  isBusiness = computed(() => this.role() !== 'Customer');
  constructor() { this.account.controls.role.valueChanges.subscribe(r => this.role.set(r)); }

  async submit(withFace: boolean) {
    this.busy.set(true);
    try {
      let faceToken: string | undefined;
      if (withFace) {
        if (!this.faceImage()) { this.toast.error('auth.captureFirst'); this.busy.set(false); return; }
        faceToken = await firstValueFrom(this.faceSvc.detect(FaceAuthService.strip(this.faceImage()!)));   // وجه واحد بالضبط
      }
      const a = this.account.getRawValue();
      const b = this.business.getRawValue();
      const business: BusinessProfile | undefined = a.role === 'Customer' ? undefined : {
        name: b.name, description: b.description, city: b.city, location: b.location, logoUrl: this.logo()[0],
        coveredAreas: b.areas.split(',').map(x => x.trim()).filter(Boolean), gallery: []
      };
      const user = await this.auth.register({ fullName: a.fullName, email: a.email, phone: a.phone, password: a.password, role: a.role, business, faceToken });
      if (faceToken) {
        try { await firstValueFrom(this.faceSvc.addToFaceSet(faceToken)); }
        catch { this.toast.error('auth.faceEnrollFailed'); }
      }
      if (user.role !== 'Customer') {
        const admins = await firstValueFrom(this.users.getAll({ role: 'Admin' }));
        await Promise.all(admins.map(ad => firstValueFrom(this.notifications.send(ad.id, 'AccountPending', '/admin/businesses', { name: business?.name ?? user.fullName }))));
      }
      this.toast.success('auth.registered');
      this.router.navigateByUrl(this.auth.homeFor(user.role));
    } catch (e) { fbError(this.toast, e); }
    this.busy.set(false);
  }
}

@Component({
  selector: 'app-pending-page', standalone: false,
  template: `<div class="container-narrow center card col"><mat-icon style="font-size:64px;width:64px;height:64px;margin:auto;color:var(--warning)">hourglass_top</mat-icon>
    <h1>{{ 'account.pendingTitle' | translate }}</h1><p class="muted">{{ 'account.pendingText' | translate }}</p>
    <div class="row" style="justify-content:center"><a mat-stroked-button routerLink="/">{{ 'nav.home' | translate }}</a><button mat-flat-button (click)="logout()">{{ 'nav.logout' | translate }}</button></div></div>`
})
export class PendingPage { private auth = inject(AuthService); private router = inject(Router); async logout() { await this.auth.logout(); this.router.navigateByUrl('/login'); } }

@Component({
  selector: 'app-suspended-page', standalone: false,
  template: `<div class="container-narrow center card col"><mat-icon style="font-size:64px;width:64px;height:64px;margin:auto;color:var(--danger)">block</mat-icon>
    <h1>{{ 'account.suspendedTitle' | translate }}</h1><p class="muted">{{ 'account.suspendedText' | translate }}</p>
    <div><button mat-flat-button (click)="logout()">{{ 'nav.logout' | translate }}</button></div></div>`
})
export class SuspendedPage { private auth = inject(AuthService); private router = inject(Router); async logout() { await this.auth.logout(); this.router.navigateByUrl('/login'); } }

const routes: Routes = [
  { path: 'login', component: LoginPage, canActivate: [guestGuard] },
  { path: 'register', component: RegisterPage, canActivate: [guestGuard] },
  { path: 'account/pending', component: PendingPage, canActivate: [authGuard] },
  { path: 'account/suspended', component: SuspendedPage, canActivate: [authGuard] }
];

@NgModule({
  declarations: [LoginPage, RegisterPage, PendingPage, SuspendedPage],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class AuthModule {}
