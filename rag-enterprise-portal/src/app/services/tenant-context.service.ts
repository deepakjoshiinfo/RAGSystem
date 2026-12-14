import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class TenantContextService {
  readonly tenants = ['tenant-treasury', 'tenant-healthcare', 'tenant-legal'];
  readonly availableRoles = ['Analyst', 'Finance', 'Executive', 'Compliance'];

  readonly selectedTenant = signal<string>('tenant-treasury');
  readonly activeRole = signal<string>('Finance');
  readonly apiBaseUrl = signal<string>('http://localhost:5005/api');
}