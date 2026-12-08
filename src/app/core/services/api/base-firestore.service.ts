import { inject } from '@angular/core';
import {
  Firestore, collection, collectionData, doc, getDoc, getDocs, addDoc, setDoc, updateDoc,
  deleteDoc, query, where, increment
} from '@angular/fire/firestore';
import { Observable, catchError, defer, finalize, map, of, switchMap, throwError } from 'rxjs';
import { LoadingService } from '../loading.service';
import { ToastService } from '../toast.service';

export type Filters = Record<string, string | number | boolean>;

/**
 * الخدمة العامة لكل المجموعات. كل الدوال ترجع Observable.
 * Firestore لا يمر بالـ Interceptors، لذلك تتبّع التحميل وعرض الأخطاء يتم هنا.
 * الاستعلامات بفلاتر المساواة فقط؛ الفرز والنطاقات والبحث النصي داخل Angular (بدون Composite Indexes).
 */
export abstract class BaseFirestoreService<T extends { id: string }> {
  protected db = inject(Firestore);
  private loading = inject(LoadingService);
  private toast = inject(ToastService);
  protected abstract path: string;

  private col() { return collection(this.db, this.path); }
  private q(filters?: Filters) {
    return filters && Object.keys(filters).length
      ? query(this.col(), ...Object.entries(filters).map(([k, v]) => where(k, '==', v)))
      : this.col();
  }

  private run<R>(fn: () => Promise<R>, silent = false): Observable<R> {
    this.loading.show();
    return defer(fn).pipe(
      catchError(err => {
        if (!silent) this.toast.error(`firebase.${err?.code ?? 'unknown'}`);
        return throwError(() => err);
      }),
      finalize(() => this.loading.hide())
    );
  }

  /** قراءة لمرة واحدة (تكتمل، فتعمل مع forkJoin) */
  getAll(filters?: Filters): Observable<T[]> {
    return this.run(() => getDocs(this.q(filters)))
      .pipe(map(s => s.docs.map(d => ({ ...d.data(), id: d.id }) as T)));
  }

  getById(id: string): Observable<T> {
    return this.run(() => getDoc(doc(this.db, this.path, id))).pipe(
      switchMap(s => s.exists()
        ? of({ ...s.data(), id: s.id } as T)
        : throwError(() => ({ code: 'not-found' })))
    );
  }

  /** مثل getById لكن يرجع null بدون إظهار خطأ إذا لم يوجد المستند */
  getByIdOrNull(id: string): Observable<T | null> {
    return this.run(() => getDoc(doc(this.db, this.path, id)), true)
      .pipe(map(s => (s.exists() ? ({ ...s.data(), id: s.id } as T) : null)));
  }

  /** قراءة لحظية (لا تكتمل): للإشعارات فقط */
  watch(filters?: Filters): Observable<T[]> {
    return collectionData(this.q(filters), { idField: 'id' }) as Observable<T[]>;
  }

  create(item: Omit<T, 'id'>): Observable<T> {
    return this.run(() => addDoc(this.col(), item as any))
      .pipe(map(ref => ({ ...item, id: ref.id }) as T));
  }

  /** إنشاء بمعرّف محدد (users: المعرّف = uid) */
  set(id: string, item: Omit<T, 'id'>): Observable<T> {
    return this.run(() => setDoc(doc(this.db, this.path, id), item as any))
      .pipe(map(() => ({ ...item, id }) as T));
  }

  /** تحديث جزئي، ثم إرجاع المستند بعد التحديث */
  update(id: string, changes: Partial<T>): Observable<T> {
    return this.run(() => updateDoc(doc(this.db, this.path, id), changes as any))
      .pipe(switchMap(() => this.getById(id)));
  }

  /** زيادة حقل رقمي بشكل ذري (لتفادي ضياع التحديثات عند دفعين متزامنين) */
  incrementField(id: string, field: keyof T & string, by: number): Observable<void> {
    return this.run(() => updateDoc(doc(this.db, this.path, id), { [field]: increment(by) } as any));
  }

  delete(id: string): Observable<void> {
    return this.run(() => deleteDoc(doc(this.db, this.path, id)));
  }
}
