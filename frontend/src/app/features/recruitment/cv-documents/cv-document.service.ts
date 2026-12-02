import { HttpClient, HttpEvent, HttpParams, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import {
  CvDisposition,
  CvDocument,
  CvDocumentListResponse,
  CvDocumentOperationResponse,
  CvDocumentQuery,
} from './cv-document.models';

@Injectable({ providedIn: 'root' })
export class CvDocumentService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/cv-documents`;

  private documentUrl(documentId: string): string {
    return `${this.url}/${encodeURIComponent(documentId)}`;
  }

  // API-057: Upload a new CV version.
  upload(file: File): Observable<HttpEvent<CvDocumentOperationResponse>> {
    const body = new FormData();

    body.append('file', file, file.name);

    return this.http.post<CvDocumentOperationResponse>(this.url, body, {
      observe: 'events',
      reportProgress: true,
    });
  }

  // API-058: Candidate's own CV versions.
  list(query: CvDocumentQuery = {}): Observable<CvDocumentListResponse> {
    const params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);

    return this.http.get<CvDocumentListResponse>(this.url, { params });
  }

  // API-059: Candidate's own document metadata.
  getDetails(documentId: string): Observable<CvDocument> {
    return this.http.get<CvDocument>(this.documentUrl(documentId));
  }

  // API-060: Authorized binary document access.
  getContent(
    documentId: string,
    disposition: CvDisposition = 'attachment',
  ): Observable<HttpResponse<Blob>> {
    const params = new HttpParams().set('disposition', disposition);

    return this.http.get(`${this.documentUrl(documentId)}/content`, {
      params,
      observe: 'response',
      responseType: 'blob',
    });
  }
}
