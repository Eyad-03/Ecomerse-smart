import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { User } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class UsersApiService extends BaseFirestoreService<User> {
  protected path = COLLECTIONS.users;
}
