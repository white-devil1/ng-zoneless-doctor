import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class DataService {
  items: string[] = [];
  load() {
    // Services are not components: not checked by ZL003.
    setTimeout(() => (this.items = ['a']));
  }
}
