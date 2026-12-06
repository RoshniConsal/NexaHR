import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfPreview } from './pdf-preview';

const { getDocument, destroyPdfWorker } = vi.hoisted(() => ({
  getDocument: vi.fn(),
  destroyPdfWorker: vi.fn(),
}));

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument,
  PDFWorker: { create: () => ({ destroy: destroyPdfWorker }) },
  VerbosityLevel: { ERRORS: 0 },
  version: 'test-version',
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('PdfPreview with a mocked PDF.js renderer', () => {
  let fixture: ComponentFixture<PdfPreview>;
  let element: HTMLElement;
  let canvas: HTMLCanvasElement;
  let worker: Worker;
  let loading: ReturnType<typeof mockLoad>;
  const terminate = vi.fn();

  function mockLoad() {
    const ready = deferred<{
      numPages: number;
      getPage: ReturnType<typeof vi.fn>;
    }>();
    return {
      ...ready,
      onPassword: () => {},
      destroy: vi.fn().mockResolvedValue(undefined),
    };
  }

  function openFixture() {
    const pdf = new Blob(['%PDF-1.7\n% Synthetic input for the mocked renderer'], {
      type: 'application/pdf',
    });
    fixture.componentRef.setInput('pdf', pdf);
    fixture.detectChanges();
  }

  function mockPage(width = 612, height = 792) {
    return {
      getViewport: vi.fn(({ scale }: { scale: number }) => ({
        width: width * scale,
        height: height * scale,
      })),
      render: vi.fn().mockReturnValue({
        promise: Promise.resolve(),
        cancel: vi.fn(),
      }),
      cleanup: vi.fn(),
    };
  }

  function button(index: number): HTMLButtonElement {
    return element.querySelectorAll('button')[index];
  }

  async function waitFor(assertion: () => void) {
    await vi.waitFor(() => {
      fixture.detectChanges();
      assertion();
    });
  }

  beforeEach(() => {
    getDocument.mockReset();
    terminate.mockReset();
    destroyPdfWorker.mockReset();
    loading = mockLoad();
    getDocument.mockReturnValue(loading);
    vi.stubGlobal(
      'Worker',
      class extends EventTarget {
        terminate = terminate;
        constructor() {
          super();
          worker = this as unknown as Worker;
        }
      },
    );

    fixture = TestBed.createComponent(PdfPreview);
    element = fixture.nativeElement;
    openFixture();
    canvas = element.querySelector('canvas')!;
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  it('loads bytes and uses local assets with a dedicated worker and disabled XFA', async () => {
    expect(element.textContent).toContain('Loading PDF');
    await waitFor(() => expect(getDocument).toHaveBeenCalledOnce());
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.any(Uint8Array),
        cMapUrl: expect.stringMatching(/\/pdfjs\/cmaps\/$/),
        standardFontDataUrl: expect.stringMatching(/\/pdfjs\/standard_fonts\/$/),
        iccUrl: expect.stringMatching(/\/pdfjs\/iccs\/$/),
        wasmUrl: expect.stringMatching(/\/pdfjs\/wasm\/$/),
        worker: expect.anything(),
        enableXfa: false,
      }),
    );

    const page = mockPage();
    loading.resolve({ numPages: 1, getPage: vi.fn().mockResolvedValue(page) });
    await waitFor(() => expect(canvas.hidden).toBe(false));

    expect(page.render).toHaveBeenCalledWith(
      expect.objectContaining({ canvas, annotationMode: 0 }),
    );
    expect(page.cleanup).toHaveBeenCalledOnce();
    expect(element.textContent).toContain('Page 1 of 1');
    expect(button(0).disabled).toBe(true);
    expect(button(1).disabled).toBe(true);
  });

  it('navigates pages in sequence and holds controls during a render', async () => {
    const pending = deferred<void>();
    const first = mockPage();
    first.render.mockReturnValueOnce({ promise: pending.promise, cancel: vi.fn() });
    const getPage = vi.fn().mockResolvedValue(first);
    loading.resolve({ numPages: 2, getPage });

    await waitFor(() => expect(element.textContent).toContain('Rendering page'));
    expect(button(1).disabled).toBe(true);
    pending.resolve();
    await waitFor(() => expect(button(1).disabled).toBe(false));

    button(1).click();
    await waitFor(() => expect(element.textContent).toContain('Page 2 of 2'));
    await waitFor(() => expect(button(0).disabled).toBe(false));
    expect(button(1).disabled).toBe(true);
    button(0).click();
    await waitFor(() => expect(getPage.mock.calls).toEqual([[1], [2], [1]]));
  });

  it('fits a narrow container and bounds the backing canvas for an oversized PDF page', async () => {
    Object.defineProperty(canvas.parentElement, 'clientWidth', { value: 300 });
    const page = mockPage(10_000, 140_000);
    loading.resolve({ numPages: 1, getPage: vi.fn().mockResolvedValue(page) });
    await waitFor(() => expect(canvas.hidden).toBe(false));

    expect(canvas.style.width).toBe('300px');
    expect(canvas.height).toBeLessThanOrEqual(2048);
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(3_000_000);
    expect(canvas.width / canvas.height).toBeCloseTo(10_000 / 140_000, 3);
  });

  it('shows a generic error for malformed data and disposes the worker', async () => {
    await waitFor(() => expect(getDocument).toHaveBeenCalledOnce());
    loading.reject(new Error('Parser details'));
    await waitFor(() =>
      expect(element.querySelector('[role=alert]')?.textContent).toContain('could not be opened'),
    );
    expect(element.textContent).not.toContain('Parser details');
    expect(loading.destroy).toHaveBeenCalledOnce();
    expect(terminate).toHaveBeenCalledOnce();
  });

  it('rejects password-protected documents without prompting', async () => {
    await waitFor(() => expect(getDocument).toHaveBeenCalledOnce());
    loading.onPassword();
    await waitFor(() =>
      expect(element.querySelector('[role=alert]')?.textContent).toContain('Password-protected'),
    );
    expect(loading.destroy).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
  });

  it('fails safely if the local worker is blocked', async () => {
    await waitFor(() => expect(getDocument).toHaveBeenCalledOnce());
    worker.dispatchEvent(new Event('error'));
    await waitFor(() => expect(element.textContent).toContain('preview could not start'));
    expect(terminate).toHaveBeenCalledOnce();
  });

  it('disposes pending loading when the preview closes and ignores late completion', async () => {
    await waitFor(() => expect(getDocument).toHaveBeenCalledOnce());
    fixture.destroy();
    const getPage = vi.fn();
    loading.resolve({ numPages: 1, getPage });
    await vi.waitFor(() => expect(terminate).toHaveBeenCalledOnce());

    expect(getPage).not.toHaveBeenCalled();
    expect(loading.destroy).toHaveBeenCalledOnce();
    expect(destroyPdfWorker).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
  });

  it('cancels an in-progress render and clears the canvas on close', async () => {
    const render = deferred<void>();
    const cancel = vi.fn();
    const page = mockPage();
    page.render.mockReturnValue({ promise: render.promise, cancel });
    loading.resolve({ numPages: 1, getPage: vi.fn().mockResolvedValue(page) });

    await waitFor(() => expect(page.render).toHaveBeenCalledOnce());
    expect(canvas.width).toBeGreaterThan(0);
    fixture.destroy();
    render.resolve();
    await vi.waitFor(() => expect(terminate).toHaveBeenCalledOnce());

    expect(cancel).toHaveBeenCalledOnce();
    expect(page.cleanup).not.toHaveBeenCalled();
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it('ignores a stale page lookup after switching documents', async () => {
    const oldPage = mockPage();
    const pending = deferred<typeof oldPage>();
    const getOldPage = vi.fn().mockReturnValue(pending.promise);
    loading.resolve({ numPages: 1, getPage: getOldPage });
    await waitFor(() => expect(getOldPage).toHaveBeenCalledOnce());

    const replacement = mockLoad();
    getDocument.mockReturnValue(replacement);
    openFixture();
    const newPage = mockPage();
    replacement.resolve({ numPages: 1, getPage: vi.fn().mockResolvedValue(newPage) });
    pending.resolve(oldPage);

    await waitFor(() => expect(newPage.render).toHaveBeenCalledOnce());
    expect(oldPage.render).not.toHaveBeenCalled();
    expect(loading.destroy).toHaveBeenCalledOnce();
  });
});
