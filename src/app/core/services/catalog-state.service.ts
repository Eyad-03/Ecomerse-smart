import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';
import { User } from '../models/models';

type WishType = 'product' | 'service' | 'package';

/** المفضلة (داخل مستند users) وقائمة المقارنة (localStorage) */
@Injectable({ providedIn: 'root' })
export class CatalogStateService {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  readonly compareIds = signal<string[]>(JSON.parse(localStorage.getItem('compare') ?? '[]'));
  readonly wishlist = computed(() => this.auth.currentUser()?.wishlist ?? []);

  constructor() { effect(() => localStorage.setItem('compare', JSON.stringify(this.compareIds()))); }

  isWished(type: WishType, id: string) { return this.wishlist().some(w => w.itemType === type && w.itemId === id); }

  async toggleWish(type: WishType, id: string) {
    const u: User | null = this.auth.currentUser();
    if (!u) { this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } }); return; }
    const has = this.isWished(type, id);
    const wishlist = has ? u.wishlist.filter(w => !(w.itemType === type && w.itemId === id)) : [...u.wishlist, { itemType: type, itemId: id }];
    await this.auth.patch({ wishlist });
    this.toast.success(has ? 'wishlist.removed' : 'wishlist.added');
  }

  inCompare(id: string) { return this.compareIds().includes(id); }
  toggleCompare(id: string) {
    if (this.inCompare(id)) { this.compareIds.update(l => l.filter(x => x !== id)); return; }
    if (this.compareIds().length >= 4) { this.toast.error('compare.max'); return; }
    this.compareIds.update(l => [...l, id]);
    this.toast.success('compare.added');
  }
}
