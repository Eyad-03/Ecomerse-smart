import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, model, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { UploadService } from '../../core/services/upload.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-image-gallery', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gal">
      <img class="main" appImageFallback [src]="images()[current()]" alt="" (click)="zoom.set(true)" />
      @if (images().length > 1) {
        <div class="row">@for (im of images(); track $index) { <img class="t" [class.on]="$index === current()" appImageFallback [src]="im" alt="" (click)="current.set($index)" /> }</div>
      }
    </div>
    @if (zoom()) { <div class="lb" (click)="zoom.set(false)"><img appImageFallback [src]="images()[current()]" alt="" /></div> }`,
  styles: [`.main { width: 100%; max-height: 420px; object-fit: cover; border-radius: 14px; cursor: zoom-in; background: var(--surface-2); } .t { width: 64px; height: 64px; object-fit: cover; border-radius: 8px; cursor: pointer; opacity: .6; } .t.on { opacity: 1; outline: 2px solid var(--primary); }
    .lb { position: fixed; inset: 0; background: rgba(0,0,0,.85); z-index: 3000; display: flex; align-items: center; justify-content: center; cursor: zoom-out; } .lb img { max-width: 94vw; max-height: 92vh; }`]
})
export class ImageGalleryComponent {
  readonly images = input.required<string[]>();
  readonly current = signal(0);
  readonly zoom = signal(false);
}

/** رفع عدة صور إلى Cloudinary مع معاينة وحذف */
@Component({
  selector: 'app-image-uploader', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      @for (u of urls(); track u) {
        <div class="it"><img appImageFallback [src]="u" alt="" /><button type="button" mat-icon-button class="x" (click)="remove(u)"><mat-icon>close</mat-icon></button></div>
      }
      @if (urls().length < max()) {
        <label class="add"><mat-icon>{{ busy() ? 'hourglass_top' : 'add_photo_alternate' }}</mat-icon>
          <input type="file" accept="image/*" [multiple]="max() > 1" hidden (change)="pick($event)" /></label>
      }
    </div>
    @if (label()) { <div class="muted small">{{ label()! | translate }}</div> }`,
  styles: [`.it { position: relative; } .it img { width: 90px; height: 90px; object-fit: cover; border-radius: 10px; } .x { position: absolute; top: -8px; inset-inline-end: -8px; background: var(--surface); width: 28px; height: 28px; line-height: 28px; }
    .add { width: 90px; height: 90px; border: 2px dashed var(--border); border-radius: 10px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--muted); }`]
})
export class ImageUploaderComponent {
  private upload = inject(UploadService);
  private toast = inject(ToastService);
  readonly urls = model<string[]>([]);
  readonly max = input(5);
  readonly label = input<string>();
  readonly busy = signal(false);

  async pick(ev: Event) {
    const files = Array.from((ev.target as HTMLInputElement).files ?? []).slice(0, this.max() - this.urls().length);
    if (!files.length) return;
    this.busy.set(true);
    try {
      const added = await Promise.all(files.map(f => firstValueFrom(this.upload.upload(f))));
      this.urls.update(u => [...u, ...added]);
    } catch { this.toast.error('upload.failed'); }
    this.busy.set(false);
    (ev.target as HTMLInputElement).value = '';
  }
  remove(u: string) { this.urls.update(l => l.filter(x => x !== u)); }
}

/** التقاط صورة من الكاميرا (للوجه وماسح القاعة) */
@Component({
  selector: 'app-camera-capture', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="col">
      @if (error()) { <div class="alert warning">{{ error()! | translate }}</div> }
      @else if (preview()) { <img class="vid" [src]="preview()" alt="" /> }
      @else { <video #video class="vid" autoplay playsinline muted [style.transform]="mirror() ? 'scaleX(-1)' : ''"></video> }
      <div class="row">
        @if (preview()) {
          <button mat-stroked-button type="button" (click)="retake()">{{ 'camera.retake' | translate }}</button>
        } @else {
          <button mat-flat-button color="primary" type="button" [disabled]="!ready()" (click)="capture()"><mat-icon>photo_camera</mat-icon> {{ 'camera.capture' | translate }}</button>
        }
        <label mat-stroked-button class="filebtn"><mat-icon>upload</mat-icon> {{ 'camera.fromFile' | translate }}<input type="file" accept="image/*" hidden (change)="fromFile($event)" /></label>
      </div>
    </div>`,
  styles: [`.vid { width: 100%; max-width: 480px; border-radius: 12px; background: #000; aspect-ratio: 4/3; object-fit: cover; } .filebtn { cursor: pointer; }`]
})
export class CameraCaptureComponent {
  readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  readonly mirror = input(true);
  readonly captured = output<string>();        // data URL كامل
  readonly ready = signal(false);
  readonly error = signal<string | null>(null);
  readonly preview = signal<string | null>(null);
  private stream?: MediaStream;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    queueMicrotask(() => this.start());
  }

  async start() {
    try {
      this.stop();
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      this.preview.set(null); this.error.set(null);
      setTimeout(() => {
        const v = this.video()?.nativeElement;
        if (v) { v.srcObject = this.stream!; v.onloadedmetadata = () => this.ready.set(true); }
      }, 0);
    } catch { this.error.set('camera.unavailable'); }
  }
  private stop() { this.stream?.getTracks().forEach(t => t.stop()); }

  capture() {
    const v = this.video()?.nativeElement;
    if (!v) return;
    const max = 800, ratio = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = v.videoWidth * ratio; c.height = v.videoHeight * ratio;
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.85);
    this.preview.set(url); this.ready.set(false);
    this.captured.emit(url);
  }
  retake() { this.preview.set(null); this.start(); }
  fromFile(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { this.preview.set(String(r.result)); this.captured.emit(String(r.result)); };
    r.readAsDataURL(f);
  }
}
