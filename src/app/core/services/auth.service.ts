import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Auth, createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword,
  signOut, updatePassword, User as FbUser
} from '@angular/fire/auth';
import { BehaviorSubject, filter, firstValueFrom, map, take } from 'rxjs';
import { Role, User, Address, BusinessProfile } from '../models/models';
import { UsersApiService } from './api';
import { nowIso } from '../utils/date.utils';

export interface RegisterData {
  fullName: string; email: string; phone: string; password: string;
  role: Role; business?: BusinessProfile; faceToken?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  private users = inject(UsersApiService);

  readonly currentUser = signal<User | null>(null);
  readonly role = computed(() => this.currentUser()?.role ?? null);
  readonly isLoggedIn = computed(() => !!this.currentUser());
  private ready = new BehaviorSubject(false);
  /** يُصدر مستخدم Firebase الجاهز بعد جلب سجله (حتى لا يُطرد المستخدم عند تحديث الصفحة) */
  readonly userReady$ = this.ready.pipe(filter(r => r), take(1), map(() => this.currentUser()));
  private registering = false;

  constructor() {
    onAuthStateChanged(this.auth, fb => this.onAuth(fb));
  }

  private async onAuth(fb: FbUser | null) {
    if (!fb) { this.currentUser.set(null); this.ready.next(true); return; }
    if (this.registering) return;
    try {
      this.currentUser.set(await firstValueFrom(this.users.getByIdOrNull(fb.uid)));
    } catch { this.currentUser.set(null); }
    this.ready.next(true);
  }

  homeFor(role: Role | null | undefined): string {
    switch (role) {
      case 'Company': return '/company';
      case 'ServiceProvider': return '/provider';
      case 'Admin': return '/admin';
      default: return '/';
    }
  }

  async login(email: string, password: string): Promise<User> {
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    const u = await firstValueFrom(this.users.getByIdOrNull(cred.user.uid));
    if (!u) throw { code: 'app/profile-missing' };
    this.currentUser.set(u);
    return u;
  }

  async register(d: RegisterData): Promise<User> {
    this.registering = true;
    try {
      const cred = await createUserWithEmailAndPassword(this.auth, d.email, d.password);
      const uid = cred.user.uid;
      const data: Omit<User, 'id'> = {
        firebaseUid: uid, email: d.email, password: d.password, fullName: d.fullName, phone: d.phone,
        role: d.role, status: d.role === 'Customer' ? 'Approved' : 'Pending',
        faceToken: d.faceToken, addresses: [], wishlist: [], business: d.business, createdAt: nowIso()
      };
      const user = await firstValueFrom(this.users.set(uid, data));
      this.currentUser.set(user);
      return user;
    } finally {
      this.registering = false;
      this.ready.next(true);
    }
  }

  async logout() {
    await signOut(this.auth);
    this.currentUser.set(null);
  }

  /** تغيير كلمة المرور في Firebase Auth وفي مستند users معًا، وإلا يتوقف الدخول بالوجه */
  async changePassword(newPassword: string) {
    const fb = this.auth.currentUser;
    const u = this.currentUser();
    if (!fb || !u) return;
    await updatePassword(fb, newPassword);
    this.currentUser.set(await firstValueFrom(this.users.update(u.id, { password: newPassword })));
  }

  async refresh() {
    const u = this.currentUser();
    if (u) this.currentUser.set(await firstValueFrom(this.users.getById(u.id)));
  }

  async patch(changes: Partial<User>) {
    const u = this.currentUser();
    if (!u) return;
    this.currentUser.set(await firstValueFrom(this.users.update(u.id, changes)));
  }

  addressesOf(u: User | null): Address[] { return u?.addresses ?? []; }
}
