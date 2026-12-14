import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AskRequest, AskResponse } from '../models/rag.models';
import { TenantContextService } from './tenant-context.service';

@Injectable({ providedIn: 'root' })
export class RagApiService {
  private readonly http = inject(HttpClient);
  private readonly ctx = inject(TenantContextService);

  uploadDocument(file: File, allowedRoles: string[]): Observable<{ documentId: string }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('tenantId', this.ctx.selectedTenant());
    allowedRoles.forEach(role => formData.append('allowedRoles', role));

    return this.http.post<{ documentId: string }>(
      `${this.ctx.apiBaseUrl()}/documents/upload`,
      formData
    );
  }

  askQuestion(question: string): Observable<AskResponse> {
    const payload: AskRequest = {
      question,
      tenantId: this.ctx.selectedTenant(),
      allowedRoles: [this.ctx.activeRole()]
    };

    return this.http.post<AskResponse>(`${this.ctx.apiBaseUrl()}/chat/ask`, payload);
  }
}