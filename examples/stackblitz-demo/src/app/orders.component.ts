// This component has code that breaks without zone.js.
// Run `npm start` to see what ng-zoneless-doctor finds here.
import { Component, NgZone, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-orders',
  standalone: true,
  template: `
    @if (loading) { <p>Loading…</p> }
    <p>{{ orders.length }} orders, total {{ total }}</p>
  `,
})
export class OrdersComponent implements OnInit {
  private http = inject(HttpClient);
  private zone = inject(NgZone);

  loading = true;
  orders: string[] = [];
  total = 0;

  ngOnInit() {
    // Plain fields changed in async callbacks: the view may not update.
    setTimeout(() => (this.loading = false), 500);
    this.http.get<string[]>('/api/orders').subscribe((list) => {
      this.orders = list;
    });

    // NgZone stability events never fire without zone.js.
    this.zone.onStable.subscribe(() => console.log('stable'));
  }

  async refreshTotal() {
    const res = await fetch('/api/total');
    // Changed after an await: the view may not update.
    this.total = await res.json();
  }
}
