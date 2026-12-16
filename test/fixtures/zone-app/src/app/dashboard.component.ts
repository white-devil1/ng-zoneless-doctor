import { ChangeDetectorRef, Component, ElementRef, NgZone, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DataService } from './data.service';

declare const Zone: any;

@Component({
  selector: 'app-dashboard',
  template: `{{ loading }} {{ items.length }} {{ count() }}`,
})
export class DashboardComponent {
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);
  private svc = inject(DataService);
  loading = true;
  items: string[] = [];
  messages: string[] = [];
  data: unknown = null;
  total = 0;
  scrolled = false;
  ready = false;
  safe = 0;
  count = signal(0);

  constructor(private ngZone: NgZone, private el: ElementRef<HTMLElement>) {}

  ngOnInit() {
    // POSITIVE: setTimeout
    setTimeout(() => (this.loading = false), 500);

    // POSITIVE: subscribe callback
    this.http.get<string[]>('/api/items').subscribe((d) => {
      this.items = d;
    });

    // POSITIVE: observer object
    this.http.get<number>('/api/total').subscribe({ next: (n) => (this.total = n) });

    // POSITIVE: addEventListener
    this.el.nativeElement.addEventListener('scroll', () => {
      this.scrolled = true;
    });

    // POSITIVE: onmessage handler + array push
    const ws = new WebSocket('wss://example.test');
    ws.onmessage = (e) => this.messages.push(String(e.data));

    // NEGATIVE: signal set
    setTimeout(() => this.count.set(1));

    // NEGATIVE: markForCheck in the same callback
    setTimeout(() => {
      this.ready = true;
      this.cdr.markForCheck();
    });

    // NEGATIVE: injected service mutation
    this.http.get<string[]>('/x').subscribe((d) => this.svc.items.push(...d));

    // NEGATIVE: regular function rebinds this
    setTimeout(function (this: any) {
      this.loading = 1;
    });

    // NEGATIVE: ignore comment
    // zoneless-doctor-ignore
    setTimeout(() => (this.safe = 1));

    // NEGATIVE: sync change
    this.loading = true;

    // ZL001
    this.ngZone.onStable.subscribe(() => console.log('stable'));
    // ZL005
    this.ngZone.runOutsideAngular(() => console.log('outside'));
    // ZL001 static
    if (NgZone.isInAngularZone()) console.log('in zone');
    // ZL002
    console.log(Zone.current.name);
  }

  // POSITIVE: after await
  async load() {
    const res = await fetch('/api/data');
    this.data = await res.json();
  }

  ngDoCheck() {}
}
