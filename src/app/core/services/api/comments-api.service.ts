import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Comment } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class CommentsApiService extends BaseFirestoreService<Comment> {
  protected path = COLLECTIONS.comments;
}
