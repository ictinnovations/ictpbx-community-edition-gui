import { Component, OnInit } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AppService } from '../../app.service';

interface Webhook {
  id: string;
  customer_id: string | null;
  url: string;
  description: string | null;
  events: string[];
  active: boolean;
  failing_since: string | null;
  created: string;
  secret?: string;
}

interface Delivery {
  id: string;
  event_type: string;
  status: string;
  attempts: number;
  response_code: number | null;
  duration_ms: number | null;
  error: string | null;
  next_attempt_at: string | null;
  last_attempt_at: string | null;
  created: string;
}

export const WEBHOOK_EVENTS: { event: string, label: string }[] = [
  { event: 'call.completed',   label: 'An outbound call is rated' },
  { event: 'payment.received', label: 'A payment or top-up is recorded' },
  { event: 'balance.low',      label: 'Balance falls below the alert threshold' },
  { event: 'customer.created', label: 'A customer is created' },
  { event: 'did.assigned',     label: 'A DID is assigned to a customer' },
  { event: 'fax.received',     label: 'An inbound fax is delivered' },
  { event: 'sms.received',     label: 'An inbound SMS arrives' },
];

/**
 * Webhook subscriptions, managed through the Integration API v1 (/api/v1/webhooks)
 * with the portal session.
 */
@Component({
  selector: 'ngx-webhooks',
  templateUrl: './webhooks.component.html',
  styleUrls: ['./webhooks.component.scss'],
})
export class WebhooksComponent implements OnInit {
  hooks: Webhook[] = [];
  loading = false;
  saving = false;
  error = '';
  notice = '';

  isAdmin = localStorage.getItem('is_admin') === '1';
  tenants: { tenant_id: number, company: string }[] = [];
  events = WEBHOOK_EVENTS;

  showForm = false;
  form = { url: '', description: '', customer_id: '', events: {} as { [e: string]: boolean } };

  // Shown once, right after a create.
  createdSecret = '';
  copied = false;

  openId: string | null = null;
  deliveries: Delivery[] = [];
  deliveriesLoading = false;
  testing: string | null = null;

  constructor(private http: HttpClient, private appService: AppService) {}

  private get base() {
    return `${this.appService.apiUrlV1}/webhooks`;
  }

  ngOnInit() {
    this.load();
    if (this.isAdmin) {
      this.http.get<any[]>(this.appService.apiUrlTenants, { headers: this.headers() })
        .subscribe({ next: d => this.tenants = (d || []).map(t => ({ tenant_id: +t.tenant_id, company: t.company })),
                     error: () => {} });
    }
  }

  private headers(): HttpHeaders {
    const token = localStorage.getItem('copy_token') ||
      JSON.parse(localStorage.getItem('auth_app_token') || '{}').value;
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  load() {
    this.loading = true;
    this.http.get<any>(`${this.base}?limit=100`, { headers: this.headers() })
      .subscribe({
        next: d => { this.loading = false; this.hooks = d?.data || []; },
        error: e => { this.loading = false; this.error = this.msg(e); },
      });
  }

  startNew() {
    this.showForm = true;
    this.createdSecret = '';
    this.error = '';
    this.form = { url: '', description: '', customer_id: '', events: {} };
  }

  allEvents(on: boolean) {
    this.events.forEach(e => this.form.events[e.event] = on);
  }

  create() {
    const events = this.events.map(e => e.event).filter(e => this.form.events[e]);
    if (!this.form.url.trim().startsWith('https://')) {
      this.error = 'The URL must start with https://';
      return;
    }
    if (events.length === 0) {
      this.error = 'Choose at least one event';
      return;
    }
    const body: any = { url: this.form.url.trim(), description: this.form.description.trim(), events };
    if (this.isAdmin && this.form.customer_id) body.customer_id = this.form.customer_id;
    this.saving = true;
    this.error = '';
    this.http.post<any>(this.base, body, { headers: this.headers() })
      .subscribe({
        next: d => {
          this.saving = false;
          this.showForm = false;
          this.createdSecret = d?.data?.secret || '';
          this.copied = false;
          this.load();
        },
        error: e => { this.saving = false; this.error = this.msg(e); },
      });
  }

  toggleActive(h: Webhook) {
    this.http.patch<any>(`${this.base}/${h.id}`, { active: !h.active }, { headers: this.headers() })
      .subscribe({ next: () => this.load(), error: e => this.error = this.msg(e) });
  }

  remove(h: Webhook) {
    if (!confirm(`Delete the webhook to ${h.url}? Queued deliveries to it are dropped.`)) return;
    this.http.delete<any>(`${this.base}/${h.id}`, { headers: this.headers() })
      .subscribe({ next: () => { if (this.openId === h.id) this.openId = null; this.load(); },
                   error: e => this.error = this.msg(e) });
  }

  test(h: Webhook) {
    this.testing = h.id;
    this.notice = '';
    this.error = '';
    this.http.post<any>(`${this.base}/${h.id}/test`, {}, { headers: this.headers() })
      .subscribe({
        next: d => {
          this.testing = null;
          const r: Delivery = d?.data;
          if (r?.status === 'success') {
            this.notice = `Test event delivered: HTTP ${r.response_code} in ${r.duration_ms} ms.`;
          } else {
            this.error = `Test event failed: ${r?.error || ('HTTP ' + r?.response_code)}. It will be retried.`;
          }
          if (this.openId === h.id) this.loadDeliveries(h.id);
        },
        error: e => { this.testing = null; this.error = this.msg(e); },
      });
  }

  toggleDeliveries(h: Webhook) {
    if (this.openId === h.id) {
      this.openId = null;
      return;
    }
    this.openId = h.id;
    this.loadDeliveries(h.id);
  }

  loadDeliveries(id: string) {
    this.deliveriesLoading = true;
    this.deliveries = [];
    this.http.get<any>(`${this.base}/${id}/deliveries?limit=50`, { headers: this.headers() })
      .subscribe({
        next: d => { this.deliveriesLoading = false; this.deliveries = d?.data || []; },
        error: e => { this.deliveriesLoading = false; this.error = this.msg(e); },
      });
  }

  resend(h: Webhook, d: Delivery) {
    this.http.post<any>(`${this.base}/${h.id}/deliveries/${d.id}/resend`, {}, { headers: this.headers() })
      .subscribe({
        next: () => { this.notice = 'Queued again; it will be sent within a minute.'; this.loadDeliveries(h.id); },
        error: e => this.error = this.msg(e),
      });
  }

  copySecret() {
    navigator.clipboard?.writeText(this.createdSecret).then(() => this.copied = true).catch(() => {});
  }

  tenantName(id: string | null): string {
    if (!id) return 'All customers';
    const t = this.tenants.find(x => x.tenant_id === Number(id));
    return t ? t.company : `Customer ${id}`;
  }

  private msg(e: any): string {
    return e?.error?.error?.message || e?.error?.message || 'Request failed';
  }
}
