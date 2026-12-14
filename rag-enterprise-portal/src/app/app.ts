import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TenantContextService } from './services/tenant-context.service';
import { RagApiService } from './services/rag-api.service';
import { ChatMessage, CitationSource, UploadedDoc } from './models/rag.models';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="shell">
      <!-- Top Enterprise Governance Bar -->
      <header class="topbar">
        <div class="brand">
          <span class="badge">PRIVATE RAG</span>
          <h1>Enterprise Knowledge & Multimodal Intelligence</h1>
        </div>

        <div class="controls">
          <label>
            Tenant (X-Tenant-Id):
            <select [ngModel]="ctx.selectedTenant()" (ngModelChange)="ctx.selectedTenant.set($event)">
              @for (t of ctx.tenants; track t) {
                <option [value]="t">{{ t }}</option>
              }
            </select>
          </label>

          <label>
            Simulate RBAC Role:
            <select [ngModel]="ctx.activeRole()" (ngModelChange)="ctx.activeRole.set($event)">
              @for (r of ctx.availableRoles; track r) {
                <option [value]="r">{{ r }}</option>
              }
            </select>
          </label>
        </div>
      </header>

      <main class="workspace">
        <!-- Left Sidebar: Multimodal Ingestion -->
        <aside class="sidebar">
          <h2>Multimodal Ingestion</h2>
          <p class="hint">Supports PDF, DOCX, Excel (.xlsx via ClosedXML), & Images (Qwen2.5-VL)</p>

          <div class="role-tags">
            <span>Assign Document ACLs:</span>
            @for (role of ctx.availableRoles; track role) {
              <label class="chip">
                <input
                  type="checkbox"
                  [checked]="selectedUploadRoles().includes(role)"
                  (change)="toggleUploadRole(role)"
                />
                {{ role }}
              </label>
            }
          </div>

          <label class="dropzone">
            <input type="file" (change)="onFileSelected($event)" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" hidden />
            <span>+ Click to Upload & Index Document</span>
          </label>

          <div class="doc-list">
            <h3>Indexed in {{ ctx.selectedTenant() }}</h3>
            @for (doc of uploadedDocs(); track doc.documentId) {
              <div class="doc-item">
                <div class="doc-name">{{ doc.fileName }}</div>
                <div class="doc-meta">
                  <span class="status" [class.ok]="doc.status === 'Indexed'">{{ doc.status }}</span>
                  <span class="acls">ACL: {{ doc.allowedRoles.join(', ') }}</span>
                </div>
              </div>
            } @empty {
              <p class="empty">No documents uploaded in this session.</p>
            }
          </div>
        </aside>

        <!-- Center: Cited Conversational Q&A -->
        <section class="chat-area">
          <div class="messages">
            @for (msg of messages(); track msg.id) {
              <div class="msg" [class.user]="msg.role === 'user'">
                <div class="msg-header">
                  <strong>{{ msg.role === 'user' ? 'You (' + ctx.activeRole() + ')' : 'Private LLM Assistant' }}</strong>
                  @if (msg.modelUsed) {
                    <span class="model-pill">{{ msg.modelUsed }}</span>
                  }
                </div>
                <div class="msg-body">{{ msg.content }}</div>

                @if (msg.citations?.length) {
                  <div class="citations">
                    <span>Grounded Sources:</span>
                    @for (c of msg.citations; track $index) {
                      <button class="cite-btn" (click)="selectedCitation.set(c)">
                        [{{ $index + 1 }}] {{ c.sourceName }}
                      </button>
                    }
                  </div>
                }
              </div>
            } @empty {
              <div class="welcome">
                <h3>Zero-Data-Leakage Enterprise Q&A</h3>
                <p>Queries run locally against Qdrant + Ollama/vLLM filtered by <strong>{{ ctx.selectedTenant() }}</strong> and role <strong>{{ ctx.activeRole() }}</strong>.</p>
              </div>
            }

            @if (isLoading()) {
              <div class="msg assistant loading">Retrieving authorized chunks & synthesizing answer...</div>
            }
          </div>

          <form class="composer" (ngSubmit)="sendMessage()">
            <input
              type="text"
              [(ngModel)]="promptInput"
              name="prompt"
              placeholder="Ask about uploaded term sheets, Excel tables, or scanned reports..."
              [disabled]="isLoading()"
            />
            <button type="submit" [disabled]="isLoading() || !promptInput.trim()">Ask</button>
          </form>
        </section>

        <!-- Right Drawer: Citation Evidence Inspector -->
        @if (selectedCitation(); as cite) {
          <aside class="inspector">
            <div class="inspector-head">
              <h3>Source Evidence</h3>
              <button (click)="selectedCitation.set(null)">✕</button>
            </div>
            <p><strong>File:</strong> {{ cite.sourceName }}</p>
            @if (cite.pageNumber) {
              <p><strong>Page/Sheet:</strong> {{ cite.pageNumber }}</p>
            }
            <pre class="snippet">{{ cite.snippet }}</pre>
          </aside>
        }
      </main>
    </div>
  `,
  styles: [`
    :host { font-family: 'Segoe UI', system-ui, sans-serif; color: #0f172a; }
    .shell { display: flex; flex-direction: column; height: 100vh; background: #f8fafc; }
    .topbar { display: flex; justify-content: space-between; align-items: center; padding: 12px 24px; background: #0f2942; color: #fff; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand h1 { font-size: 16px; margin: 0; font-weight: 600; }
    .badge { background: #1d6fa5; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; }
    .controls { display: flex; gap: 16px; font-size: 13px; }
    .controls select { margin-left: 6px; padding: 4px 8px; border-radius: 4px; border: none; }
    .workspace { display: flex; flex: 1; overflow: hidden; }
    .sidebar { width: 310px; background: #fff; border-right: 1px solid #e2e8f0; padding: 18px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
    .sidebar h2 { font-size: 15px; margin: 0; color: #0f2942; }
    .hint { font-size: 12px; color: #64748b; margin: 0; }
    .role-tags { display: flex; flex-wrap: wrap; gap: 6px; font-size: 12px; }
    .role-tags > span { width: 100%; font-weight: 600; }
    .chip { background: #f1f5f9; padding: 3px 8px; border-radius: 12px; cursor: pointer; }
    .dropzone { border: 2px dashed #94a3b8; border-radius: 8px; padding: 20px; text-align: center; cursor: pointer; font-size: 13px; font-weight: 600; color: #1d6fa5; background: #f8fafc; }
    .dropzone:hover { border-color: #1d6fa5; background: #eff6ff; }
    .doc-list h3 { font-size: 13px; margin: 8px 0; color: #334155; }
    .doc-item { padding: 8px; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 8px; font-size: 12px; }
    .doc-name { font-weight: 600; word-break: break-all; }
    .doc-meta { display: flex; justify-content: space-between; margin-top: 4px; color: #64748b; }
    .status.ok { color: #15803d; font-weight: 600; }
    .chat-area { flex: 1; display: flex; flex-direction: column; }
    .messages { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
    .welcome { margin: auto; text-align: center; max-width: 480px; color: #475569; }
    .msg { max-width: 78%; padding: 14px 16px; border-radius: 10px; background: #fff; border: 1px solid #e2e8f0; line-height: 1.5; font-size: 14px; }
    .msg.user { align-self: flex-end; background: #0f2942; color: #fff; border-color: #0f2942; }
    .msg-header { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 6px; opacity: 0.8; }
    .model-pill { background: #e2e8f0; color: #0f172a; padding: 1px 6px; border-radius: 4px; }
    .citations { margin-top: 10px; padding-top: 8px; border-top: 1px solid #f1f5f9; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; }
    .cite-btn { background: #eff6ff; color: #1d6fa5; border: 1px solid #bfdbfe; border-radius: 4px; padding: 2px 8px; cursor: pointer; font-size: 11px; }
    .composer { display: flex; gap: 10px; padding: 16px 24px; background: #fff; border-top: 1px solid #e2e8f0; }
    .composer input { flex: 1; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 14px; }
    .composer button { padding: 10px 22px; background: #1d6fa5; color: #fff; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; }
    .composer button:disabled { opacity: 0.5; cursor: not-allowed; }
    .inspector { width: 320px; background: #fff; border-left: 1px solid #e2e8f0; padding: 18px; overflow-y: auto; font-size: 13px; }
    .inspector-head { display: flex; justify-content: space-between; align-items: center; }
    .snippet { white-space: pre-wrap; background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0; font-size: 12px; }
  `]
})
export class App {
  readonly ctx = inject(TenantContextService);
  private readonly ragApi = inject(RagApiService);

  promptInput = '';
  readonly isLoading = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly uploadedDocs = signal<UploadedDoc[]>([]);
  readonly selectedCitation = signal<CitationSource | null>(null);
  readonly selectedUploadRoles = signal<string[]>(['Finance', 'Executive']);

  toggleUploadRole(role: string): void {
    const current = this.selectedUploadRoles();
    this.selectedUploadRoles.set(
      current.includes(role) ? current.filter(r => r !== role) : [...current, role]
    );
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const roles = [...this.selectedUploadRoles()];
    const tempId = crypto.randomUUID();

    this.uploadedDocs.update(docs => [
      { documentId: tempId, fileName: file.name, status: 'Uploading', allowedRoles: roles },
      ...docs
    ]);

    this.ragApi.uploadDocument(file, roles).subscribe({
      next: res => {
        this.uploadedDocs.update(docs =>
          docs.map(d => d.documentId === tempId ? { ...d, documentId: res.documentId, status: 'Indexed' } : d)
        );
      },
      error: () => {
        this.uploadedDocs.update(docs =>
          docs.map(d => d.documentId === tempId ? { ...d, status: 'Failed' } : d)
        );
      }
    });

    input.value = '';
  }

  sendMessage(): void {
    const question = this.promptInput.trim();
    if (!question || this.isLoading()) return;

    this.messages.update(m => [
      ...m,
      { id: crypto.randomUUID(), role: 'user', content: question, timestamp: new Date() }
    ]);
    this.promptInput = '';
    this.isLoading.set(true);

    this.ragApi.askQuestion(question).subscribe({
      next: res => {
        this.messages.update(m => [
          ...m,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: res.answer,
            citations: res.citations,
            modelUsed: res.modelUsed ?? 'Llama 3.1 (Local)',
            timestamp: new Date()
          }
        ]);
        this.isLoading.set(false);
      },
      error: () => {
        this.messages.update(m => [
          ...m,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: 'Unable to reach the local .NET 9 RAG API. Verify the backend is running on localhost:5005.',
            timestamp: new Date()
          }
        ]);
        this.isLoading.set(false);
      }
    });
  }
}