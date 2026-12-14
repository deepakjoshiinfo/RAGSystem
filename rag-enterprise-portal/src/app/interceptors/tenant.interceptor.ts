import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { TenantContextService } from '../services/tenant-context.service';

export const tenantInterceptor: HttpInterceptorFn = (req, next) => {
  const ctx = inject(TenantContextService);

  const clonedReq = req.clone({
    setHeaders: {
      'X-Tenant-Id': ctx.selectedTenant(),
      'X-User-Roles': ctx.activeRole()
    }
  });

  return next(clonedReq);
};