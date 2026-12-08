import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { Comment, Review } from '../../core/models/models';

@Component({
  selector: 'app-review-list', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (r of reviews(); track r.id) {
      <div class="card flat col mb">
        <div class="row-between"><b>{{ r.customerName || ('review.anonymous' | translate) }}</b><span class="muted small">{{ r.createdAt | timeAgo }}</span></div>
        <app-rating-stars [value]="r.rating" [showNumber]="false" />
        <div>{{ r.comment }}</div>
      </div>
    } @empty { <app-empty-state message="review.none" icon="rate_review" /> }`
})
export class ReviewListComponent { readonly reviews = input.required<Review[]>(); }

/** النموذج يظهر فقط لمن يحق له التقييم */
@Component({
  selector: 'app-review-form', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (eligible()) {
      <div class="card col">
        <h3>{{ 'review.write' | translate }}</h3>
        <app-rating-stars [value]="rating()" (valueChange)="rating.set($event)" [editable]="true" [showNumber]="false" />
        <mat-form-field><mat-label>{{ 'review.comment' | translate }}</mat-label>
          <textarea matInput rows="3" [value]="comment()" (input)="comment.set($any($event.target).value)"></textarea></mat-form-field>
        <div><button mat-flat-button color="primary" [disabled]="rating() < 1 || comment().trim().length < 3 || busy()" (click)="send()">{{ 'review.submit' | translate }}</button></div>
      </div>
    } @else if (reason()) { <div class="alert muted small">{{ reason()! | translate }}</div> }`
})
export class ReviewFormComponent {
  readonly eligible = input(false);
  readonly reason = input<string>();
  readonly busy = input(false);
  readonly submitted = output<{ rating: number; comment: string }>();
  rating = signal(0);
  comment = signal('');
  send() { this.submitted.emit({ rating: this.rating(), comment: this.comment().trim() }); this.rating.set(0); this.comment.set(''); }
}

/** تعليقات + ردود متداخلة + إعجابات */
@Component({
  selector: 'app-comment-thread', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (userId()) {
      <div class="row mb"><mat-form-field style="flex:1"><mat-label>{{ 'comment.write' | translate }}</mat-label>
        <input matInput [value]="text()" (input)="text.set($any($event.target).value)" (keyup.enter)="post(undefined)" /></mat-form-field>
        <button mat-flat-button color="primary" [disabled]="!text().trim()" (click)="post(undefined)">{{ 'comment.post' | translate }}</button></div>
    } @else { <div class="alert muted small mb">{{ 'comment.loginToWrite' | translate }}</div> }
    @for (c of roots(); track c.id) {
      <ng-container *ngTemplateOutlet="node; context: { $implicit: c, depth: 0 }" />
    } @empty { <app-empty-state message="comment.none" icon="forum" /> }

    <ng-template #node let-c let-depth="depth">
      <div class="cm" [style.margin-inline-start.rem]="depth * 1.5">
        <div class="row-between"><b>{{ c.userName }}</b><span class="muted small">{{ c.createdAt | timeAgo }}</span></div>
        <div>{{ c.text }}</div>
        <div class="row gap-s">
          <button mat-button (click)="like.emit(c)" [disabled]="!userId()"><mat-icon style="font-size:18px;width:18px;height:18px" [style.color]="c.likes.includes(userId()) ? 'var(--danger)' : ''">{{ c.likes.includes(userId()) ? 'favorite' : 'favorite_border' }}</mat-icon> {{ c.likes.length }}</button>
          @if (userId() && depth < 3) { <button mat-button (click)="replyTo.set(replyTo() === c.id ? '' : c.id)">{{ 'comment.reply' | translate }}</button> }
        </div>
        @if (replyTo() === c.id) {
          <div class="row"><mat-form-field style="flex:1"><mat-label>{{ 'comment.reply' | translate }}</mat-label>
            <input matInput [value]="text()" (input)="text.set($any($event.target).value)" (keyup.enter)="post(c.id)" /></mat-form-field>
            <button mat-flat-button color="primary" [disabled]="!text().trim()" (click)="post(c.id)">{{ 'comment.post' | translate }}</button></div>
        }
        @for (r of childrenOf(c.id); track r.id) { <ng-container *ngTemplateOutlet="node; context: { $implicit: r, depth: depth + 1 }" /> }
      </div>
    </ng-template>`,
  styles: [`.cm { border-inline-start: 2px solid var(--border); padding: .4rem .75rem; margin-bottom: .6rem; }`]
})
export class CommentThreadComponent {
  readonly comments = input.required<Comment[]>();
  readonly userId = input<string>('');
  readonly add = output<{ text: string; parentId?: string }>();
  readonly like = output<Comment>();
  readonly text = signal('');
  readonly replyTo = signal('');
  readonly roots = computed(() => this.comments().filter(c => !c.parentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  childrenOf(id: string) { return this.comments().filter(c => c.parentId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
  post(parentId?: string) {
    const t = this.text().trim();
    if (!t) return;
    this.add.emit({ text: t, parentId });
    this.text.set(''); this.replyTo.set('');
  }
}
