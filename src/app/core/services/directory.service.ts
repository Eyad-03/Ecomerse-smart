import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import { User } from '../models/models';
import { UsersApiService } from './api';

/** دليل الشركات والمزوّدين (يُحمَّل مرة واحدة ويُخزَّن مؤقتًا) لعرض الأسماء في البطاقات */
@Injectable({ providedIn: 'root' })
export class DirectoryService {
  private users = inject(UsersApiService);
  private cache$?: Observable<User[]>;

  private all$(): Observable<User[]> { return (this.cache$ ??= this.users.getAll().pipe(shareReplay(1))); }
  /** كل المستخدمين (لعرض الأسماء) */
  everyone(): Observable<Map<string, User>> { return this.all$().pipe(map(l => new Map(l.map(u => [u.id, u] as const)))); }
  businesses(): Observable<Map<string, User>> {
    return this.all$().pipe(map(list => new Map(list.filter(u => u.role === 'Company' || u.role === 'ServiceProvider').map(u => [u.id, u] as const))));
  }
  refresh() { this.cache$ = undefined; }
  displayName(m: Map<string, User>, id: string): string { const u = m.get(id); return u?.business?.name ?? u?.fullName ?? ''; }
  nameOf(map: Map<string, User>, id: string): string { return map.get(id)?.business?.name ?? ''; }
}
