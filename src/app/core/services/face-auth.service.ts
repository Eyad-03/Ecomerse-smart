import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

/**
 * الدخول بالوجه (Face++): Detect + FaceSet + Search. قرار تدريبي، غير آمن للإنتاج.
 * الصورة تُرسل Base64 بدون البادئة data:image/jpeg;base64,
 */
@Injectable({ providedIn: 'root' })
export class FaceAuthService {
  private http = inject(HttpClient);
  private base = '/facepp/facepp/v3';   // عبر proxy.conf.json
  private outerId = environment.facepp.outerId;

  private form(extra: Record<string, string>) {
    const f = new FormData();
    f.append('api_key', environment.facepp.key);
    f.append('api_secret', environment.facepp.secret);
    Object.entries(extra).forEach(([k, v]) => f.append(k, v));
    return f;
  }

  static strip(dataUrl: string): string { return dataUrl.replace(/^data:image\/\w+;base64,/, ''); }

  /** صورة → face_token (يجب أن يوجد وجه واحد بالضبط) */
  detect(imageBase64: string): Observable<string> {
    return this.http.post<any>(`${this.base}/detect`, this.form({ image_base64: imageBase64 })).pipe(
      map(res => {
        if (res.faces?.length !== 1) throw new Error('FACE_COUNT');
        return res.faces[0].face_token as string;
      })
    );
  }

  /** يضيف الرمز إلى الـ FaceSet (وإلا ينتهي بعد 72 ساعة). ينشئ الـ FaceSet إذا لم يوجد. */
  addToFaceSet(token: string): Observable<string> {
    const add = () => this.http.post(`${this.base}/faceset/addface`, this.form({ outer_id: this.outerId, face_tokens: token }));
    return add().pipe(
      catchError(err => {
        const msg = JSON.stringify(err?.error ?? '');
        if (msg.includes('INVALID_OUTER_ID')) {
          return this.http.post(`${this.base}/faceset/create`, this.form({ outer_id: this.outerId, display_name: 'event-platform' }))
            .pipe(switchMap(() => add()));
        }
        return throwError(() => err);
      }),
      map(() => token)
    );
  }

  enroll(imageBase64: string): Observable<string> {
    return this.detect(imageBase64).pipe(switchMap(t => this.addToFaceSet(t)));
  }

  /** صورة → face_token المطابق أو null */
  identify(imageBase64: string): Observable<string | null> {
    return this.http.post<any>(`${this.base}/search`,
      this.form({ image_base64: imageBase64, outer_id: this.outerId })).pipe(
      map(res => {
        const best = res.results?.[0];
        return best && best.confidence >= res.thresholds['1e-5'] ? best.face_token as string : null;
      }),
      catchError(err => {
        // FaceSet فارغ أو غير موجود بعد: لا يوجد تطابق
        const msg = JSON.stringify(err?.error ?? '');
        return msg.includes('INVALID_OUTER_ID') || msg.includes('EMPTY') ? of(null) : throwError(() => err);
      })
    );
  }
}
