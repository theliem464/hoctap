'use client';

import { useState } from 'react';
import { Download, ExternalLink, File, FileText, Image as ImageIcon, Paperclip } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { formatBytes } from '@/lib/format';
import type { Attachment } from '@/lib/types';
import { buttonClass } from '@/components/ui/styles';
import { cn } from '@/lib/cn';

function KindIcon({ kind, className }: { kind: Attachment['kind']; className?: string }) {
  if (kind === 'pdf') return <FileText className={className} />;
  if (kind === 'image') return <ImageIcon className={className} />;
  return <File className={className} />;
}

export function AttachmentList({
  attachments,
  className,
  title,
}: {
  attachments: Attachment[];
  className?: string;
  title?: string;
}) {
  const [previewImage, setPreviewImage] = useState<Attachment | null>(null);
  const [openPdfId, setOpenPdfId] = useState<string | null>(null);

  if (attachments.length === 0) return null;
  const pdfs = attachments.filter((a) => a.kind === 'pdf');
  const others = attachments.filter((a) => a.kind !== 'pdf');

  return (
    <div className={cn('space-y-2.5', className)}>
      {title ? (
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">
          <Paperclip className="h-3.5 w-3.5" />
          {title} ({attachments.length})
        </p>
      ) : null}

      {others.map((file) => (
        <div
          key={file.id}
          className="flex items-center gap-3 rounded-xl border border-line bg-card p-2.5 transition-colors hover:border-cobalt/30"
        >
          {file.kind === 'image' ? (
            <button
              type="button"
              onClick={() => setPreviewImage(file)}
              className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-paper"
              aria-label={`Xem ảnh ${file.fileName}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={file.url} alt={file.fileName} className="h-full w-full object-cover transition-transform group-hover:scale-105" />
            </button>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink-soft">
              <KindIcon kind={file.kind} className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{file.fileName}</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {file.kind === 'image' ? 'Hình ảnh' : 'Tài liệu'} · {formatBytes(file.sizeBytes)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {file.kind === 'image' ? (
              <button type="button" onClick={() => setPreviewImage(file)} className={buttonClass('soft', 'xs')}>
                Xem ảnh
              </button>
            ) : null}
            <a href={file.url} download={file.fileName} className={buttonClass('ghost', 'iconSm')} aria-label={`Tải xuống ${file.fileName}`} title="Tải xuống">
              <Download className="h-4 w-4" />
            </a>
          </div>
        </div>
      ))}

      {pdfs.map((file) => {
        const open = openPdfId === file.id;
        return (
          <div key={file.id} className="overflow-hidden rounded-xl border border-line bg-card">
            <div className="flex items-center gap-3 p-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-coral-soft text-coral">
                <FileText className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{file.fileName}</p>
                <p className="mt-0.5 text-xs text-ink-muted">PDF · {formatBytes(file.sizeBytes)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOpenPdfId(open ? null : file.id)}
                  className={buttonClass(open ? 'secondary' : 'soft', 'xs')}
                  aria-expanded={open}
                >
                  {open ? 'Thu gọn' : 'Xem trước'}
                </button>
                <a href={file.url} target="_blank" rel="noreferrer" className={buttonClass('ghost', 'iconSm')} aria-label="Mở PDF trong tab mới" title="Mở tab mới">
                  <ExternalLink className="h-4 w-4" />
                </a>
                <a href={file.url} download={file.fileName} className={buttonClass('ghost', 'iconSm')} aria-label={`Tải xuống ${file.fileName}`} title="Tải xuống">
                  <Download className="h-4 w-4" />
                </a>
              </div>
            </div>
            {open ? (
              <div className="border-t border-line bg-paper/50 p-2">
                <iframe
                  src={file.url}
                  title={`Xem trước ${file.fileName}`}
                  className="h-[540px] w-full rounded-lg border border-line bg-white"
                />
                <p className="px-1 pt-1.5 text-[11px] text-ink-muted">
                  Nếu trình duyệt không hiển thị PDF, hãy bấm biểu tượng mở tab mới hoặc tải xuống.
                </p>
              </div>
            ) : null}
          </div>
        );
      })}

      <Modal
        open={previewImage !== null}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.fileName ?? 'Xem ảnh'}
        description={previewImage ? `Hình ảnh · ${formatBytes(previewImage.sizeBytes)}` : undefined}
        size="xl"
        footer={
          previewImage ? (
            <>
              <a href={previewImage.url} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}>
                <ExternalLink className="h-4 w-4" /> Mở tab mới
              </a>
              <a href={previewImage.url} download={previewImage.fileName} className={buttonClass('primary', 'sm')}>
                <Download className="h-4 w-4" /> Tải xuống
              </a>
            </>
          ) : null
        }
      >
        {previewImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewImage.url} alt={previewImage.fileName} className="mx-auto max-h-[68vh] w-auto rounded-xl border border-line bg-white" />
        ) : null}
      </Modal>
    </div>
  );
}
