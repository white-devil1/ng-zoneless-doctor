// The same component, ready for zoneless. Nothing here is flagged.
import { Component, OnInit, afterNextRender, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-orders-fixed',
  standalone: true,
  template: `
    @if (loading()) { <p>Loading…</p> }
    <p>{{ orders().length }} orders, total {{ total() }}</p>
  `,
})
export class OrdersFixedComponent implements OnInit {
  private http = inject(HttpClient);

  loading = signal(true);
  orders = signal<string[]>([]);
  total = signal(0);

  constructor() {
    afterNextRender(() => console.log('rendered'));
  }

  ngOnInit() {
    setTimeout(() => this.loading.set(false), 500);
    this.http.get<string[]>('/api/orders').subscribe((list) => this.orders.set(list));
  }

  async refreshTotal() {
    const res = await fetch('/api/total');
    this.total.set(await res.json());
  }
}
