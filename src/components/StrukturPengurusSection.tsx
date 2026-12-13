import { ArrowLeft, Maximize2, Minimize2, Printer } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface StrukturPengurusSectionProps {
  regionCode?: string;
  onBackHome?: () => void;
}

const STRUKTUR_ASSET_URL = '/assets/aistudio/struktur-rt01-rw05_4e439f70.html';

export function StrukturPengurusSection({
  regionCode = 'RT 01 / RW 05',
  onBackHome,
}: StrukturPengurusSectionProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [iframeHeight, setIframeHeight] = useState<number>(980);
  const [loaded, setLoaded] = useState(false);
  const [mobileZoomed, setMobileZoomed] = useState(false);

  const measureIframeHeight = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const bodyHeight = doc.body?.scrollHeight || 0;
      const docHeight = doc.documentElement?.scrollHeight || 0;
      const nextHeight = Math.max(bodyHeight, docHeight);
      if (nextHeight > 200) {
        setIframeHeight(nextHeight + 8);
      }
    } catch {
      // Ignore cross-origin edge cases safely
    }
  }, []);

  useEffect(() => {
    const handleResize = () => measureIframeHeight();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [measureIframeHeight]);

  useEffect(() => {
    const timer = window.setTimeout(measureIframeHeight, 120);
    return () => window.clearTimeout(timer);
  }, [mobileZoomed, measureIframeHeight]);

  const handleIframeLoad = () => {
    setLoaded(true);
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (doc) {
        // Trim extra outer padding inside embedded view while preserving print layout
        if (doc.body) {
          doc.body.style.padding = '8px';
          doc.body.style.background = '#ffffff';
        }
        measureIframeHeight();
        if (typeof ResizeObserver !== 'undefined' && doc.body) {
          const ro = new ResizeObserver(() => measureIframeHeight());
          ro.observe(doc.body);
        }
      }
    } catch {
      // Fallback height already set
    }
  };

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    } else {
      window.print();
    }
  };

  return (
    <section aria-labelledby="struktur-page-heading" className="space-y-5">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kembali ke Home</span>
            </button>
          )}
          <h1
            id="struktur-page-heading"
            className="font-display text-lg sm:text-2xl font-bold text-slate-900 tracking-tight"
          >
            Bagan Struktur Pengurus {regionCode}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Susunan kepengurusan lengkap, bidang kerja, Karang Taruna, Modin, PKK, dan Dewan Musyawarah Periode 2027 – 2031.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Mobile zoom toggle: fit-to-screen vs comfortable pan */}
          <div className="sm:hidden inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setMobileZoomed(false)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                !mobileZoomed
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pas Layar</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileZoomed(true)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mobileZoomed
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Perbesar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cetak Bagan</span>
          </button>
        </div>
      </div>

      {mobileZoomed && (
        <p className="sm:hidden text-[11px] text-slate-500 px-1">
          Mode diperbesar aktif — geser ke kiri/kanan untuk membaca detail tiap bidang dengan tulisan lebih besar.
        </p>
      )}

      {/* Embedded Org Chart Container */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 sm:p-5 overflow-x-auto shadow-xs">
        {!loaded && (
          <div className="py-12 text-center text-xs text-slate-500">
            Memuat bagan struktur pengurus...
          </div>
        )}
        <div
          className={
            mobileZoomed
              ? 'min-w-[760px] sm:min-w-0 sm:w-full mx-auto'
              : 'w-full mx-auto'
          }
        >
          <iframe
            ref={iframeRef}
            src={STRUKTUR_ASSET_URL}
            title="Struktur Pengurus RT.01 RW.05 Periode 2027 – 2031"
            onLoad={handleIframeLoad}
            scrolling="no"
            style={{ height: `${iframeHeight}px` }}
            className={`w-full border-0 block transition-opacity duration-200 ${
              loaded ? 'opacity-100' : 'opacity-0 h-0'
            }`}
          />
        </div>
      </div>
    </section>
  );
}
