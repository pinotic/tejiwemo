import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  LetterFormData,
  LetterKopSettings,
  LetterSettings,
  LetterStatus,
  OverlayPlacement,
} from '../types';
import {
  formatLetterDateId,
  formatLetterNumber,
  getDiktumLabel,
  getEffectiveTextBlocks,
  getLetterDocumentTitle,
  hasCommonApplicantBlock,
  parseInlineFormatting,
  splitMixedKeyValueBlocks,
} from '../lib/letterTemplates';

interface LetterA4PreviewProps {
  data: LetterFormData;
  settings: LetterSettings;
  kopOverride?: LetterKopSettings;
  seqNumber: number | null;
  letterNumberOverride?: string;
  regionTagOverride?: string;
  cityNameOverride?: string;
  status?: LetterStatus;
  forPrintRoot?: boolean;
}

function FormattedText({ text }: { text: string }) {
  const runs = parseInlineFormatting(text);
  return (
    <>
      {runs.map((run, idx) => {
        if (run.bold && run.italic) {
          return (
            <strong key={idx}>
              <em>{run.text}</em>
            </strong>
          );
        }
        if (run.bold) {
          return <strong key={idx}>{run.text}</strong>;
        }
        if (run.italic) {
          return <em key={idx}>{run.text}</em>;
        }
        return <span key={idx}>{run.text}</span>;
      })}
    </>
  );
}

function FormattedBlock({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const segments = splitMixedKeyValueBlocks(text);
  if (segments.length === 0) return null;

  return (
    <div className={className}>
      {segments.map((seg, sIdx) => {
        if (seg.type === 'kv') {
          return (
            <div key={sIdx} className="my-1.5 last:mb-0">
              <table className="w-full border-collapse">
                <tbody>
                  {seg.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      <td className="w-px whitespace-nowrap pr-2 align-top text-left">
                        <FormattedText text={row.label} />
                      </td>
                      <td className="w-[4mm] align-top text-center select-none">:</td>
                      <td className="align-top text-left">
                        <FormattedText text={row.value} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <p key={sIdx} className="text-justify whitespace-pre-line mb-1.5 last:mb-0">
            <FormattedText text={seg.text} />
          </p>
        );
      })}
    </div>
  );
}

function KopSuratHeader({ kop }: { kop: LetterKopSettings }) {
  const hasLeft = Boolean(kop.logoLeftUrl?.trim());
  const hasRight = Boolean(kop.logoRightUrl?.trim());
  const hasAnyLogo = hasLeft || hasRight;
  const bottomGapMm =
    typeof kop.bottomMarginMm === 'number' && Number.isFinite(kop.bottomMarginMm)
      ? Math.max(0, Math.min(25, Math.round(kop.bottomMarginMm)))
      : 4;

  return (
    <div style={{ marginBottom: `${bottomGapMm}mm` }}>
      <div className="flex items-center gap-3 pb-2 border-b-[3px] border-double border-slate-900">
        {hasAnyLogo && (
          <div className="w-[18mm] h-[18mm] flex items-center justify-center shrink-0">
            {hasLeft && (
              <img
                src={kop.logoLeftUrl}
                alt="Logo Kiri"
                className="max-w-full max-h-full object-contain"
              />
            )}
          </div>
        )}

        <div className="flex-1 text-center leading-snug text-slate-950">
          {kop.line1.trim() && (
            <div className="text-[12pt] font-bold tracking-wide uppercase">
              {kop.line1}
            </div>
          )}
          {kop.line2.trim() && (
            <div className="text-[11.5pt] font-bold uppercase">{kop.line2}</div>
          )}
          {kop.line3.trim() && (
            <div className="text-[12pt] font-bold uppercase">{kop.line3}</div>
          )}
        </div>

        {hasAnyLogo && (
          <div className="w-[18mm] h-[18mm] flex items-center justify-center shrink-0">
            {hasRight && (
              <img
                src={kop.logoRightUrl}
                alt="Logo Kanan"
                className="max-w-full max-h-full object-contain"
              />
            )}
          </div>
        )}
      </div>

      {kop.motto.trim() && (
        <div className="mt-1.5 px-3 py-1 bg-blue-100 border border-blue-300 text-center italic text-[9.5pt] text-blue-950">
          {kop.motto}
        </div>
      )}
    </div>
  );
}

function overlayStyle(placement: OverlayPlacement): React.CSSProperties {
  const scale = Math.max(0.4, Math.min(1.8, (placement.scale || 100) / 100));
  return {
    transform: `translate(${placement.offsetX || 0}mm, ${placement.offsetY || 0}mm) scale(${scale})`,
    transformOrigin: 'center center',
  };
}

function DualSignatureBlock({
  data,
  settings,
  cityName,
  isSkKep = false,
}: {
  data: LetterFormData;
  settings: LetterSettings;
  cityName: string;
  isSkKep?: boolean;
}) {
  const dateLabel = formatLetterDateId(data.letterDate);
  const showDigital = data.signatureMode === 'digital';
  const kName = data.ketuaName.trim()
    ? `( ${data.ketuaName.trim()} )`
    : '( ................................ )';
  const sName = data.sekretarisName.trim()
    ? `( ${data.sekretarisName.trim()} )`
    : '( ................................ )';
  const rightTitle = (data.sekretarisTitle || 'Sekretaris').trim() || 'Sekretaris';
  const showRightDigital = showDigital && rightTitle.toLowerCase() === 'sekretaris';

  return (
    <div className="print-avoid-break mt-6 text-[10.5pt] text-slate-950 relative">
      {/* Top right date & issuer block */}
      <div className="flex justify-end mb-2">
        {isSkKep ? (
          <div className="w-[68mm] text-left leading-snug">
            <div className="grid grid-cols-[26mm_4mm_1fr]">
              <span>Ditetapkan di</span>
              <span>:</span>
              <span>{cityName || 'Malang'}</span>
            </div>
            <div className="grid grid-cols-[26mm_4mm_1fr]">
              <span>Pada tanggal</span>
              <span>:</span>
              <span>{dateLabel}</span>
            </div>
          </div>
        ) : (
          <div className="w-[64mm] text-center leading-snug">
            <div>
              {cityName || 'Malang'}, {dateLabel}
            </div>
            <div>Pengurus RT.01 RW.05</div>
          </div>
        )}
      </div>

      {/* Dual Signers */}
      <div className="grid grid-cols-2 gap-6 relative">
        {/* Stamp overlay centered between signers */}
        {showDigital && settings.stampImageUrl && (
          <div className="pointer-events-none absolute inset-x-0 top-[6mm] flex justify-center z-10">
            <img
              src={settings.stampImageUrl}
              alt="Stempel RT"
              style={overlayStyle(settings.stampPlacement)}
              className="w-[26mm] h-[22mm] object-contain opacity-90"
            />
          </div>
        )}

        {/* Left: Ketua RT */}
        <div className="text-center flex flex-col items-center">
          <div className="font-bold leading-snug">Ketua RT</div>
          <div className="h-[20mm] w-full flex items-center justify-center relative">
            {showDigital && settings.ketuaSignatureUrl && (
              <img
                src={settings.ketuaSignatureUrl}
                alt="Tanda Tangan Ketua RT"
                style={overlayStyle(settings.ketuaPlacement)}
                className="max-h-[18mm] max-w-[36mm] object-contain relative z-20"
              />
            )}
          </div>
          <div className="font-bold">{kName}</div>
        </div>

        {/* Right: Sekretaris atau Bidang terkait */}
        <div className="text-center flex flex-col items-center">
          <div className="font-bold leading-snug px-1">{rightTitle}</div>
          <div className="h-[20mm] w-full flex items-center justify-center relative">
            {showRightDigital && settings.sekretarisSignatureUrl && (
              <img
                src={settings.sekretarisSignatureUrl}
                alt={`Tanda Tangan ${rightTitle}`}
                style={overlayStyle(settings.sekretarisPlacement)}
                className="max-h-[18mm] max-w-[36mm] object-contain relative z-20"
              />
            )}
          </div>
          <div className="font-bold">{sName}</div>
        </div>
      </div>
    </div>
  );
}

export function LetterA4Preview({
  data,
  settings,
  kopOverride,
  seqNumber,
  letterNumberOverride,
  regionTagOverride,
  cityNameOverride,
  status = 'active',
  forPrintRoot = false,
}: LetterA4PreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scaleRatio, setScaleRatio] = useState(1);
  const [contentHeight, setContentHeight] = useState<number | null>(null);

  const kop = kopOverride || settings.kop;
  const regionTag = regionTagOverride || settings.regionTag || 'RT.01/RW.05';
  const cityName = cityNameOverride || settings.cityName || 'Malang';
  const resolvedNumber =
    letterNumberOverride ||
    formatLetterNumber(seqNumber, data.code, data.letterDate, regionTag);
  const blocks = getEffectiveTextBlocks(data);
  const docTitle = getLetterDocumentTitle(data);

  // Measure available width & inner content height so A4 scales responsively without clipping
  useEffect(() => {
    if (forPrintRoot) return;
    const el = containerRef.current;
    const innerEl = innerRef.current;
    if (!el) return;
    let timerId: number | null = null;
    let lastWidth = -1;
    const updateMetrics = () => {
      const w = el.clientWidth;
      if (w > 0 && w !== lastWidth) {
        lastWidth = w;
        const a4Px = 794;
        const nextScale = Math.min(1, (w - 8) / a4Px);
        setScaleRatio((prev) => (Math.abs(prev - nextScale) >= 0.002 ? nextScale : prev));
      }
      if (innerEl) {
        const nextH = innerEl.scrollHeight;
        setContentHeight((prev) => (prev === null || Math.abs(prev - nextH) >= 2 ? nextH : prev));
      }
    };
    const scheduleUpdate = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        updateMetrics();
      }, 32);
    };
    updateMetrics();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(scheduleUpdate);
      ro.observe(el);
      if (innerEl) ro.observe(innerEl);
      return () => {
        if (timerId !== null) window.clearTimeout(timerId);
        ro.disconnect();
      };
    }
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [forPrintRoot]);

  const pageContent = (
    <div
      ref={forPrintRoot ? undefined : innerRef}
      style={{ fontFamily: 'Arial, Calibri, sans-serif' }}
      className="text-[11pt] leading-[1.45] text-slate-950 relative"
    >
      {status === 'cancelled' && (
        <div className="mb-3 border-2 border-red-600 bg-red-50 px-3 py-1.5 text-center text-[10pt] font-bold tracking-wider text-red-700 uppercase">
          DOKUMEN INI TELAH DIBATALKAN (NOMOR TETAP TERCATAT DI ARSIP)
        </div>
      )}

      {/* Page 1 */}
      <div className="print-letter-page bg-white w-[210mm] min-h-[297mm] p-[20mm] border border-slate-300 shadow-sm relative">
        <KopSuratHeader kop={kop} />

        {data.code === 'UND' || data.code === 'PMB' ? (
          <div>
            {/* Nomor & Perihal di atas Kepada Yth. */}
            <div className="space-y-0.5 mb-4">
              <div className="grid grid-cols-[20mm_4mm_1fr]">
                <span>Nomor</span>
                <span>:</span>
                <span>{resolvedNumber}</span>
              </div>
              <div className="grid grid-cols-[20mm_4mm_1fr]">
                <span>Perihal</span>
                <span>:</span>
                <span className="font-bold">
                  {data.code === 'UND' ? data.undSubject || '-' : data.pmbSubject || '-'}
                </span>
              </div>
            </div>

            {/* Kepada Yth. */}
            <div className="mb-4 leading-snug">
              <div>Kepada Yth.</div>
              {data.code === 'UND' ? (
                <>
                  <div>
                    Bapak/Ibu/Saudara{' '}
                    <strong>{data.undRecipient.trim() || '-'}</strong>
                  </div>
                  <div>di Kelurahan Dinoyo</div>
                </>
              ) : (
                <>
                  <div className="font-bold">
                    {data.pmbRecipient.trim() || 'Seluruh Warga'}
                  </div>
                  <div>di tempat</div>
                </>
              )}
            </div>

            <div className="italic mb-2.5">Assalamualaikum Wr. Wb.</div>

            {blocks.openingText.trim() && (
              <FormattedBlock text={blocks.openingText} className="mb-2.5" />
            )}

            {blocks.bodyParagraphs.map((p, idx) => (
              <FormattedBlock key={idx} text={p} className="mb-2.5" />
            ))}

            {data.code === 'UND' && (
              <div className="my-3 pl-4 space-y-0.5">
                <div className="grid grid-cols-[32mm_4mm_1fr]">
                  <span>Hari/Tanggal</span>
                  <span>:</span>
                  <span>{data.undDayDate || '-'}</span>
                </div>
                <div className="grid grid-cols-[32mm_4mm_1fr]">
                  <span>Jam</span>
                  <span>:</span>
                  <span>{data.undTime ? `${data.undTime} WIB` : '-'}</span>
                </div>
                <div className="grid grid-cols-[32mm_4mm_1fr]">
                  <span>Tuan Rumah</span>
                  <span>:</span>
                  <span>{data.undHost || '-'}</span>
                </div>
                <div className="grid grid-cols-[32mm_4mm_1fr]">
                  <span>Tempat</span>
                  <span>:</span>
                  <span>{data.undPlace || '-'}</span>
                </div>
                <div className="grid grid-cols-[32mm_4mm_1fr]">
                  <span>Acara</span>
                  <span>:</span>
                  <span className="font-bold">{data.undEvent || '-'}</span>
                </div>
              </div>
            )}

            {blocks.closingText.trim() && (
              <FormattedBlock text={blocks.closingText} className="mt-2.5 mb-2.5" />
            )}

            <div className="italic mb-3">Wassalamualaikum Wr. Wb.</div>

            {data.code === 'UND' && blocks.extraNote?.trim() && (
              <div className="mt-3 mb-2 text-[9.5pt] italic text-slate-700">
                Catatan: {blocks.extraNote}
              </div>
            )}

            <DualSignatureBlock data={data} settings={settings} cityName={cityName} />
          </div>
        ) : data.code === 'SK-KEP' ? (
          <div>
            {/* Header SK-KEP */}
            <div className="text-center mb-4">
              <div className="text-[12pt] font-bold">SURAT KEPUTUSAN</div>
              <div className="text-[11pt] font-bold">
                KETUA RUKUN TETANGGA 01 RUKUN WARGA 05 KELURAHAN DINOYO
              </div>
              <div className="mt-0.5">Nomor: {resolvedNumber}</div>
              <div className="mt-3 font-bold">TENTANG</div>
              <div className="font-bold uppercase mt-0.5 px-4">
                {data.skTentang || '-'}
              </div>
            </div>

            <div className="font-bold mb-3">KETUA RT.01 RW.05,</div>

            {/* Menimbang */}
            <div className="grid grid-cols-[30mm_4mm_1fr] mb-2 items-start">
              <div className="font-bold">Menimbang</div>
              <div>:</div>
              <div className="space-y-1">
                {data.skMenimbang
                  .filter((x) => x.trim())
                  .map((item, idx) => (
                    <div key={idx} className="grid grid-cols-[6mm_1fr] text-justify">
                      <span>{String.fromCharCode(97 + idx)}.</span>
                      <span>{item}</span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Mengingat */}
            <div className="grid grid-cols-[30mm_4mm_1fr] mb-2 items-start">
              <div className="font-bold">Mengingat</div>
              <div>:</div>
              <div className="space-y-1">
                {data.skMengingat
                  .filter((x) => x.trim())
                  .map((item, idx) => (
                    <div key={idx} className="grid grid-cols-[6mm_1fr] text-justify">
                      <span>{idx + 1}.</span>
                      <span>{item}</span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Memperhatikan */}
            <div className="grid grid-cols-[30mm_4mm_1fr] mb-4 items-start">
              <div className="font-bold">Memperhatikan</div>
              <div>:</div>
              <FormattedBlock text={blocks.openingText} />
            </div>

            <div className="text-center font-bold tracking-wider mb-3">
              MEMUTUSKAN
            </div>

            <div className="font-bold mb-2">Menetapkan :</div>
            <div className="space-y-2 mb-4">
              {data.skDiktum
                .filter((d) => d.text.trim())
                .map((d, idx) => (
                  <div key={d.id} className="grid grid-cols-[30mm_4mm_1fr] items-start">
                    <div className="font-bold">{getDiktumLabel(idx)}</div>
                    <div>:</div>
                    <div className="text-justify">{d.text}</div>
                  </div>
                ))}
            </div>

            <DualSignatureBlock
              data={data}
              settings={settings}
              cityName={cityName}
              isSkKep
            />
          </div>
        ) : (
          <div>
            {/* Judul Surat SK di tengah, tebal, bergaris bawah, nomor di bawahnya */}
            <div className="text-center mb-5">
              <div className="text-[12.5pt] font-bold underline underline-offset-4">
                {docTitle}
              </div>
              <div className="mt-1">Nomor : {resolvedNumber}</div>
            </div>

            <FormattedBlock text={blocks.openingText} className="mb-3" />

            {/* Shared Applicant Block */}
            {hasCommonApplicantBlock(data.code) && (
              <div className="pl-5 mb-3.5 space-y-0.5">
                {[
                  ['Nama Lengkap', data.applicant.fullName || '-', true],
                  ['NIK', data.applicant.nik || '-'],
                  ['No. KK', data.applicant.noKk || '-'],
                  ['Tempat / Tgl. Lahir', data.applicant.birthPlaceDate || '-'],
                  ['Jenis Kelamin', data.applicant.gender || '-'],
                  ['Agama', data.applicant.religion || '-'],
                  ['Status Perkawinan', data.applicant.maritalStatus || '-'],
                  ['Pekerjaan', data.applicant.occupation || '-'],
                  ['Kewarganegaraan', data.applicant.nationality || '-'],
                  ['Alamat', data.applicant.address || '-'],
                ].map(([label, val, bold], idx) => (
                  <div key={idx} className="grid grid-cols-[40mm_4mm_1fr]">
                    <span>{label}</span>
                    <span>:</span>
                    <span className={bold ? 'font-bold' : ''}>{val}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Body Paragraphs & Tables */}
            {data.code === 'SK-AHLI' ? (
              <>
                {blocks.bodyParagraphs[0] && (
                  <FormattedBlock text={blocks.bodyParagraphs[0]} className="mb-2.5" />
                )}

                <table className="w-full border-collapse border border-slate-700 text-[9.5pt] mb-3">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-700 px-2 py-1 text-center w-9">
                        No
                      </th>
                      <th className="border border-slate-700 px-2 py-1 text-left">
                        Nama Lengkap
                      </th>
                      <th className="border border-slate-700 px-2 py-1 text-left">
                        NIK
                      </th>
                      <th className="border border-slate-700 px-2 py-1 text-center w-16">
                        Umur
                      </th>
                      <th className="border border-slate-700 px-2 py-1 text-left">
                        Hubungan
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.heirs.map((h, i) => (
                      <tr key={h.id}>
                        <td className="border border-slate-700 px-2 py-1 text-center">
                          {i + 1}
                        </td>
                        <td className="border border-slate-700 px-2 py-1">
                          {h.name || '-'}
                        </td>
                        <td className="border border-slate-700 px-2 py-1 font-mono">
                          {h.nik || '-'}
                        </td>
                        <td className="border border-slate-700 px-2 py-1 text-center">
                          {h.age ? `${h.age} th` : '-'}
                        </td>
                        <td className="border border-slate-700 px-2 py-1">
                          {h.relation || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {blocks.bodyParagraphs[1] && (
                  <FormattedBlock text={blocks.bodyParagraphs[1]} className="mb-2.5" />
                )}
              </>
            ) : (
              <>
                {blocks.bodyParagraphs.map((p, idx) => (
                  <FormattedBlock key={idx} text={p} className="mb-2.5" />
                ))}

                {data.code === 'SK-KK' && (
                  <table className="w-full border-collapse border border-slate-700 text-[9.5pt] mb-3.5">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-700 px-2 py-1 text-center w-9">
                          No
                        </th>
                        <th className="border border-slate-700 px-2 py-1 text-left">
                          Nama Anggota Keluarga
                        </th>
                        <th className="border border-slate-700 px-2 py-1 text-left">
                          NIK
                        </th>
                        <th className="border border-slate-700 px-2 py-1 text-left">
                          Hubungan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.kkMembers.map((m, i) => (
                        <tr key={m.id}>
                          <td className="border border-slate-700 px-2 py-1 text-center">
                            {i + 1}
                          </td>
                          <td className="border border-slate-700 px-2 py-1">
                            {m.name || '-'}
                          </td>
                          <td className="border border-slate-700 px-2 py-1 font-mono">
                            {m.nik || '-'}
                          </td>
                          <td className="border border-slate-700 px-2 py-1">
                            {m.relation || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}

            {blocks.closingText.trim() && (
              <FormattedBlock text={blocks.closingText} className="mb-3" />
            )}

            {/* Ruang tanda tangan tambahan khusus SK-AHLI */}
            {data.code === 'SK-AHLI' && (
              <div className="mt-4 space-y-4 text-[10pt]">
                <div className="print-avoid-break">
                  <div className="font-bold mb-1.5">Tanda Tangan Para Ahli Waris:</div>
                  <div className="space-y-2.5 pl-2">
                    {data.heirs.map((h, idx) => (
                      <div key={h.id} className="grid grid-cols-[1fr_55mm] items-end">
                        <span>
                          {idx + 1}. {h.name || '-'}
                        </span>
                        <span className="text-center">( ................................ )</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="print-avoid-break">
                  <div className="font-bold mb-1">Saksi-Saksi:</div>
                  <div className="grid grid-cols-2 gap-6 text-center">
                    <div>
                      <div>Saksi I</div>
                      <div className="h-[14mm]" />
                      <div>( {data.witness1Name.trim() || '........................'} )</div>
                    </div>
                    <div>
                      <div>Saksi II</div>
                      <div className="h-[14mm]" />
                      <div>( {data.witness2Name.trim() || '........................'} )</div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <DualSignatureBlock data={data} settings={settings} cityName={cityName} />

            {data.code === 'SK-AHLI' && (
              <div className="print-avoid-break mt-5 text-[10.5pt]">
                <div className="text-center mb-1">Mengetahui,</div>
                <div className="grid grid-cols-2 gap-6 text-center">
                  <div>
                    <div className="font-bold">Ketua RW 05</div>
                    <div className="h-[16mm]" />
                    <div>( ................................ )</div>
                  </div>
                  <div>
                    <div className="font-bold">Lurah Dinoyo</div>
                    <div className="h-[16mm]" />
                    <div>( ................................ )</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Page 2 Lampiran khusus SK-KEP */}
      {data.code === 'SK-KEP' && (
        <div className="print-page-break print-letter-page bg-white w-[210mm] min-h-[297mm] p-[20mm] border border-slate-300 shadow-sm mt-6 print:mt-0">
          <div className="font-bold text-[11pt]">
            LAMPIRAN : SURAT KEPUTUSAN KETUA RT.01 RW.05 KELURAHAN DINOYO
          </div>
          <div className="mt-1 space-y-0.5 mb-4">
            <div className="grid grid-cols-[20mm_4mm_1fr]">
              <span>Nomor</span>
              <span>:</span>
              <span>{resolvedNumber}</span>
            </div>
            <div className="grid grid-cols-[20mm_4mm_1fr]">
              <span>Tentang</span>
              <span>:</span>
              <span>{data.skTentang || '-'}</span>
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-700 text-[10pt] mb-5">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-700 px-2.5 py-1.5 text-center w-12">
                  No
                </th>
                <th className="border border-slate-700 px-3 py-1.5 text-left w-[72mm]">
                  Jabatan
                </th>
                <th className="border border-slate-700 px-3 py-1.5 text-left">
                  Nama
                </th>
              </tr>
            </thead>
            <tbody>
              {data.skLampiranMembers.map((row, idx) => (
                <tr key={row.id}>
                  <td className="border border-slate-700 px-2.5 py-1.5 text-center">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-700 px-3 py-1.5">
                    {row.jabatan || '-'}
                  </td>
                  <td className="border border-slate-700 px-3 py-1.5 font-medium">
                    {row.nama || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <DualSignatureBlock
            data={data}
            settings={settings}
            cityName={cityName}
            isSkKep
          />
        </div>
      )}
    </div>
  );

  if (forPrintRoot && typeof document !== 'undefined') {
    return createPortal(
      <div id="rt-letter-print-root" className="hidden print:block">
        {pageContent}
      </div>,
      document.body
    );
  }

  const fallbackHeight = data.code === 'SK-KEP' ? 2320 : 1140;
  const resolvedHeight = Math.max(contentHeight || fallbackHeight, fallbackHeight);

  return (
    <div ref={containerRef} className="w-full overflow-hidden">
      <div
        style={{
          width: `${794 * scaleRatio}px`,
          height: `${resolvedHeight * scaleRatio}px`,
          margin: '0 auto',
        }}
      >
        <div
          style={{
            transform: `scale(${scaleRatio})`,
            transformOrigin: 'top left',
            width: '210mm',
          }}
        >
          {pageContent}
        </div>
      </div>
    </div>
  );
}
