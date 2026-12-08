import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private snack = inject(MatSnackBar);
  private translate = inject(TranslateService);

  private open(key: string, cls: string, params?: object) {
    const msg = this.translate.instant(key, params);
    this.snack.open(msg, '✕', { duration: 4000, panelClass: [cls], horizontalPosition: 'center', verticalPosition: 'bottom' });
  }
  success(key: string, params?: object) { this.open(key, 'toast-success', params); }
  error(key: string, params?: object) { this.open(key, 'toast-error', params); }
  info(key: string, params?: object) { this.open(key, 'toast-info', params); }
}
