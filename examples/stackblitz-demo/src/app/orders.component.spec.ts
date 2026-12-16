import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { OrdersComponent } from './orders.component';

describe('OrdersComponent', () => {
  it('stops loading', fakeAsync(() => {
    const fixture = TestBed.createComponent(OrdersComponent);
    fixture.detectChanges();
    tick(500);
    expect(fixture.componentInstance.loading).toBe(false);
  }));
});
