import { Component, OnInit } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AppService } from '../../app.service';

interface ApiKey {
  api_key_id: number;
  name: string;
  key_prefix: string;
  rate_limit: number;
  active: string;
  expires: string;
  last_used: string;
  created: string;
  scopes: string[];
  pin_tenant_id: number | null;
}

interface ScopeDef {
  scope: string;
  label: string;
  adminOnly?: boolean;
}

/** Integration API v1 scopes, mirrored from ApiV1::SCOPES on the backend. */
export const API_SCOPES: ScopeDef[] = [
  { scope: 'customers:read',  label: 'Read customers, users and packages' },
  { scope: 'customers:write', label: 'Create customers and users' },
  { scope: 'pbx:read',        label: 'Read extensions and DIDs' },
  { scope: 'pbx:write',       label: 'Create and change extensions, assign DIDs' },
  { scope: 'cdr:read',        label: 'Read call records with costs' },
  { scope: 'usage:read',      label: 'Read usage, balances and payments' },
  { scope: 'payments:write',  label: 'Record payments and top-ups', adminOnly: true },
  { scope: 'plans:write',     label: 'Change customer packages', adminOnly: true },
  { scope: 'webhooks:manage', label: 'Manage webhook subscriptions' },
];

const PRESETS: { name: string, scopes: string[] }[] = [
  { name: 'Billing system', scopes: ['customers:read', 'cdr:read', 'usage:read', 'payments:write'] },
  { name: 'Provisioning',   scopes: ['customers:read', 'customers:write', 'pbx:read', 'pbx:write', 'plans:write'] },
  { name: 'Read only',      scopes: ['customers:read', 'pbx:read', 'cdr:read', 'usage:read'] },
];

@Component({
  selector: 'ngx-api-keys',
  templateUrl: './api-keys.component.html',
  styleUrls: ['./api-keys.component.scss'],
})
export class ApiKeysComponent implements OnInit {
  keys: ApiKey[] = [];
  loading = false;
  saving = false;
  error = '';

  isAdmin = localStorage.getItem('is_admin') === '1';
  canCreate = this.isAdmin || localStorage.getItem('is_tenant') === '1';
  tenants: { tenant_id: number, company: string }[] = [];

  showForm = false;
  newName = '';
  newRateLimit = 60;
  newExpires = '';
  newScopes: { [scope: string]: boolean } = {};
  newPin: any = '';

  // Scope editing for an existing key, and its request log
  editingId: number | null = null;
  editScopes: { [scope: string]: boolean } = {};
  logId: number | null = null;
  logRows: any[] = [];
  logLoading = false;

  // Only ever populated right after a create — the server cannot return it again.
  createdKey = '';
  copied = false;

  constructor(private http: HttpClient, private appService: AppService) {}

  // Built once: getters returning fresh arrays made *ngFor rebuild these on every
  // change-detection pass, so the buttons were detached mid-click.
  readonly scopeDefs: ScopeDef[] = API_SCOPES.filter(s => this.isAdmin || !s.adminOnly);
  readonly presets = PRESETS.map(p => ({
    ...p, scopes: p.scopes.filter(s => this.scopeDefs.some(d => d.scope === s)),
  }));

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
    this.http.get<ApiKey[]>(this.appService.apiUrlApiKeys, { headers: this.headers() })
      .subscribe({
        next: d => { this.loading = false; this.keys = d || []; },
        error: e => { this.loading = false; this.error = this.msg(e); },
      });
  }

  startNew() {
    this.showForm = true;
    this.createdKey = '';
    this.copied = false;
    this.error = '';
    this.newName = '';
    this.newRateLimit = 60;
    this.newExpires = '';
    this.newScopes = {};
    this.newPin = '';
  }

  cancelNew() {
    this.showForm = false;
    this.error = '';
  }

  applyPreset(target: { [scope: string]: boolean }, scopes: string[]) {
    Object.keys(target).forEach(k => delete target[k]);
    scopes.forEach(s => target[s] = true);
  }

  private chosen(map: { [scope: string]: boolean }): string[] {
    return this.scopeDefs.map(d => d.scope).filter(s => map[s]);
  }

  create() {
    const name = this.newName.trim();
    if (!name) {
      this.error = 'A name is required';
      return;
    }
    const scopes = this.chosen(this.newScopes);
    if (scopes.length === 0) {
      this.error = 'Choose at least one scope — a key without scopes cannot use the Integration API';
      return;
    }
    this.saving = true;
    this.error = '';
    const payload: any = { name, rate_limit: Number(this.newRateLimit) || 0, scopes };
    if (this.newExpires) payload.expires = this.newExpires;
    if (this.isAdmin && this.newPin) payload.pin_tenant_id = Number(this.newPin);

    this.http.post<any>(this.appService.apiUrlApiKeys, payload, { headers: this.headers() })
      .subscribe({
        next: d => {
          this.saving = false;
          this.showForm = false;
          this.createdKey = d?.api_key || '';
          this.copied = false;
          this.load();
        },
        error: e => { this.saving = false; this.error = this.msg(e); },
      });
  }

  startEditScopes(key: ApiKey) {
    this.editingId = key.api_key_id;
    this.editScopes = {};
    (key.scopes || []).forEach(s => this.editScopes[s] = true);
  }

  saveScopes(key: ApiKey) {
    const scopes = this.chosen(this.editScopes);
    this.http.put<any>(`${this.appService.apiUrlApiKeys}/${key.api_key_id}`, { scopes }, { headers: this.headers() })
      .subscribe({
        next: () => { this.editingId = null; this.load(); },
        error: e => this.error = this.msg(e),
      });
  }

  toggleLog(key: ApiKey) {
    if (this.logId === key.api_key_id) {
      this.logId = null;
      return;
    }
    this.logId = key.api_key_id;
    this.logRows = [];
    this.logLoading = true;
    this.http.get<any[]>(`${this.appService.apiUrlApiKeys}/${key.api_key_id}/requests`, { headers: this.headers() })
      .subscribe({
        next: d => { this.logLoading = false; this.logRows = d || []; },
        error: e => { this.logLoading = false; this.error = this.msg(e); },
      });
  }

  toggleActive(key: ApiKey) {
    const active = Number(key.active) === 1 ? 0 : 1;
    this.http.put<any>(`${this.appService.apiUrlApiKeys}/${key.api_key_id}`, { active },
      { headers: this.headers() })
      .subscribe({
        next: () => this.load(),
        error: e => this.error = this.msg(e),
      });
  }

  remove(key: ApiKey) {
    if (!confirm(`Permanently revoke API key "${key.name}"? Any integration using it will stop working.`)) {
      return;
    }
    this.http.delete<any>(`${this.appService.apiUrlApiKeys}/${key.api_key_id}`, { headers: this.headers() })
      .subscribe({
        next: () => this.load(),
        error: e => this.error = this.msg(e),
      });
  }

  copyKey() {
    navigator.clipboard?.writeText(this.createdKey).then(() => this.copied = true).catch(() => {});
  }

  dismissKey() {
    this.createdKey = '';
    this.copied = false;
  }

  isActive(key: ApiKey): boolean {
    return Number(key.active) === 1;
  }

  tenantName(id: number | null): string {
    if (!id) return '';
    const t = this.tenants.find(x => x.tenant_id === Number(id));
    return t ? t.company : `Customer ${id}`;
  }

  private msg(e: any): string {
    return e?.error?.error?.message || e?.error?.message || 'Request failed';
  }
}
