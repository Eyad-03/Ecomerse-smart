import { HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { catchError, finalize, throwError } from 'rxjs';
import { LoadingService } from '../services/loading.service';
import { ToastService } from '../services/toast.service';
import { environment } from '../../../environments/environment';

const isOllama = (url: string) => url.startsWith(environment.ollama.url);

/** يزيد عدّاد التحميل مع كل طلب HttpClient (Face++ و Cloudinary). طلبات Ollama الطويلة لها مؤشر خاص داخل المكوّن */
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  if (isOllama(req.url)) return next(req);
  const loading = inject(LoadingService);
  loading.show();
  return next(req).pipe(finalize(() => loading.hide()));
};

/** Toast مترجم لأخطاء HttpClient */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  // الحقن كسول: المترجِم نفسه يحمّل ملفاته عبر HttpClient، فالحقن المباشر هنا يسبب اعتمادًا دائريًا (NG0200)
  const injector = inject(Injector);
  return next(req).pipe(catchError(err => {
    if (!isOllama(req.url)) {
      const key = err.status === 0 ? 'http.network' : err.status === 429 ? 'http.rateLimit' : 'http.error';
      injector.get(ToastService).error(key);
    }
    return throwError(() => err);
  }));
};
