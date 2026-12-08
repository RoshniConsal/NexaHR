import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, PDFWorker, RenderTask } from 'pdfjs-dist';

const MAX_CANVAS_SIDE = 2048;
const MAX_CANVAS_PIXELS = 3_000_000;

@Component({
  selector: 'app-pdf-preview',
  templateUrl: './pdf-preview.html',
  styleUrl: './pdf-preview.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfPreview {
  // The parent supplies only the Blob from its verified, authenticated PDF response.
  readonly pdf = input.required<Blob>();
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('pageCanvas');
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('pageContainer');

  protected readonly pageNumber = signal(1);
  protected readonly pageCount = signal(0);
  protected readonly state = signal<'loading' | 'rendering' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');

  constructor() {
    effect((onCleanup) => {
      const pdf = this.pdf();
      const canvas = this.canvas().nativeElement;
      const container = this.container().nativeElement;
      let active = true;
      let loading: PDFDocumentLoadingTask | undefined;
      let pdfDocument: PDFDocumentProxy | undefined;
      let rendering: RenderTask | undefined;
      let worker: Worker | undefined;
      let pdfWorker: PDFWorker | undefined;

      const release = () => {
        if (!active) return;
        active = false;
        this.renderNext = undefined;
        rendering?.cancel();
        rendering = undefined;

        const localWorker = worker;
        const localPdfWorker = pdfWorker;
        let stopped = false;
        const shutdown = () => {
          if (stopped) return;
          stopped = true;
          localPdfWorker?.destroy();
          localWorker?.terminate();
        };
        if (loading) {
          // Give PDF.js time to clear its transport and fonts, even if parsing stalls the worker.
          const timeout = setTimeout(shutdown, 1000);
          void loading
            .destroy()
            .catch(() => {})
            .finally(() => {
              clearTimeout(timeout);
              shutdown();
            });
        } else {
          shutdown();
        }
        loading = undefined;
        worker = undefined;
        pdfWorker = undefined;
        pdfDocument = undefined;
        canvas.width = 0;
        canvas.height = 0;
      };

      const fail = (reason: string) => {
        if (!active) return;
        release();
        this.state.set('error');
        this.error.set(reason);
      };

      this.pageNumber.set(1);
      this.pageCount.set(0);
      this.error.set('');
      this.state.set('loading');
      onCleanup(release);

      const renderPage = async (document: PDFDocumentProxy, pageNumber: number) => {
        try {
          const page = await document.getPage(pageNumber);
          if (!active) return;

          const viewport = page.getViewport({ scale: 1 });
          const cssWidth = container.clientWidth || 800;
          const density = Math.min(window.devicePixelRatio || 1, 2);
          const scale = Math.min(
            (Math.min(cssWidth, viewport.width) * density) / viewport.width,
            MAX_CANVAS_SIDE / Math.max(viewport.width, viewport.height),
            Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)),
          );
          if (!Number.isFinite(scale) || scale <= 0) throw new Error();

          const scaled = page.getViewport({ scale });
          canvas.width = Math.max(1, Math.floor(scaled.width));
          canvas.height = Math.max(1, Math.floor(scaled.height));
          canvas.style.width = `${Math.min(cssWidth, viewport.width)}px`;
          rendering = page.render({ canvas, viewport: scaled, annotationMode: 0 });
          await rendering.promise;
          if (!active) return;
          rendering = undefined;
          page.cleanup();
          this.state.set('ready');
        } catch {
          fail('This PDF page could not be rendered. Use Download CV to open the file.');
        }
      };

      // Page controls are disabled while a render is in progress, so one canvas is sufficient.
      this.renderNext = (pageNumber) => {
        if (!active || !pdfDocument || this.state() !== 'ready') return;
        this.pageNumber.set(pageNumber);
        this.state.set('rendering');
        void renderPage(pdfDocument, pageNumber);
      };

      void (async () => {
        try {
          const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
          if (!active) return;
          const bytes = await pdf.arrayBuffer();
          if (!active) return;

          const assets = new URL('pdfjs/', container.ownerDocument.baseURI);
          if (assets.origin !== window.location.origin) throw new Error();
          worker = new Worker(new URL(`pdf.worker.min.mjs?v=${pdfjs.version}`, assets), {
            type: 'module',
          });
          worker.addEventListener(
            'error',
            () => {
              fail('The PDF preview could not start. Use Download CV to open the file.');
            },
            { once: true },
          );
          pdfWorker = pdfjs.PDFWorker.create({ port: worker, verbosity: pdfjs.VerbosityLevel.ERRORS });
          loading = pdfjs.getDocument({
            worker: pdfWorker,
            disableWorkerRendering: true,
            data: new Uint8Array(bytes),
            cMapUrl: new URL('cmaps/', assets).href,
            standardFontDataUrl: new URL('standard_fonts/', assets).href,
            iccUrl: new URL('iccs/', assets).href,
            wasmUrl: new URL('wasm/', assets).href,
            enableXfa: false,
            stopAtErrors: true,
            maxImageSize: 12_000_000,
            canvasMaxAreaInBytes: 16_000_000,
            verbosity: pdfjs.VerbosityLevel.ERRORS,
          });
          loading.onPassword = () => {
            fail('Password-protected PDFs cannot be previewed. Use Download CV to open the file.');
          };
          const loaded = await loading.promise;
          if (!active) return;
          pdfDocument = loaded;
          this.pageCount.set(loaded.numPages);
          this.state.set('rendering');
          await renderPage(loaded, 1);
        } catch {
          fail('This PDF could not be opened. Use Download CV to open the file.');
        }
      })();
    });
  }

  private renderNext?: (pageNumber: number) => void;

  protected changePage(offset: number): void {
    const pageNumber = this.pageNumber() + offset;
    if (pageNumber >= 1 && pageNumber <= this.pageCount()) {
      this.renderNext?.(pageNumber);
    }
  }
}
