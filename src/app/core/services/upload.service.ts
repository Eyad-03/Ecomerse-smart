import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';

/** رفع الصور إلى Cloudinary (Upload Preset من نوع Unsigned) وإرجاع الرابط. Firestore يخزّن الرابط فقط. */
@Injectable({ providedIn: 'root' })
export class UploadService {
  private http = inject(HttpClient);
  private url = `https://api.cloudinary.com/v1_1/${environment.cloudinary.cloudName}/image/upload`;

  upload(file: File | Blob | string): Observable<string> {
    const f = new FormData();
    f.append('file', file);
    f.append('upload_preset', environment.cloudinary.uploadPreset);
    return this.http.post<{ secure_url: string }>(this.url, f).pipe(map(r => r.secure_url));
  }
  uploadMany(files: (File | Blob | string)[]): Observable<string[]> {
    return files.length ? forkJoin(files.map(f => this.upload(f))) : of([]);
  }
}
