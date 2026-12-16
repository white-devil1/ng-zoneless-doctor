import { Component, computed, inject, input, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';

@Component({ selector: 'app-root', template: `{{ items() }} {{ total() }}` })
export class AppComponent {
  private http = inject(HttpClient);
  name = input.required<string>();
  items = signal<string[]>([]);
  total = computed(() => this.items().length);
  remote = toSignal(this.http.get<string[]>('/api'), { initialValue: [] });

  ngOnInit() {
    setTimeout(() => this.items.update((l) => [...l, 'x']));
    this.http.get<string[]>('/api').subscribe((d) => this.items.set(d));
  }

  async load() {
    const r = await fetch('/api');
    this.items.set(await r.json());
  }
}
