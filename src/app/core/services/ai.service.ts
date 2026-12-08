import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize, map, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

/** الاتصال بـ Ollama المحلي. الدالة العامة ask<T>: النموذج يقترح JSON والكود يتحقق. */
@Injectable({ providedIn: 'root' })
export class AiService {
  private http = inject(HttpClient);
  private url = `${environment.ollama.url}/api/chat`;
  private pending = signal(0);
  readonly busy = computed(() => this.pending() > 0);

  /** images: Base64 بدون البادئة data:image/... . إلغاء الطلب = unsubscribe */
  ask<T>(system: string, user: string, schema: object, images?: string[]): Observable<T> {
    this.pending.update(n => n + 1);
    return this.http.post<{ message: { content: string } }>(this.url, {
      model: images?.length ? environment.ollama.visionModel : environment.ollama.textModel,
      stream: false,
      format: schema,
      options: { temperature: 0.2 },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user, ...(images?.length ? { images } : {}) }
      ]
    }).pipe(
      timeout(240_000),
      map(res => JSON.parse(res.message.content) as T),
      finalize(() => this.pending.update(n => Math.max(0, n - 1)))
    );
  }
}
