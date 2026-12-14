export interface CitationSource {
    documentId: string;
    sourceName: string;
    pageNumber?: number;
    snippet: string;
    relevanceScore?: number;
  }
  
  export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    citations?: CitationSource[];
    timestamp: Date;
    modelUsed?: string;
  }
  
  export interface AskRequest {
    question: string;
    tenantId: string;
    allowedRoles: string[];
  }
  
  export interface AskResponse {
    answer: string;
    citations: CitationSource[];
    modelUsed?: string;
  }
  
  export interface UploadedDoc {
    documentId: string;
    fileName: string;
    status: 'Uploading' | 'Indexed' | 'Failed';
    allowedRoles: string[];
  }