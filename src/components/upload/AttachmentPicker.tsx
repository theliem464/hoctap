'use client';

import { useRef, useState } from 'react';
import { File, FileText, Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { acceptAttribute, FILE_TYPE_RULES, fmtLimit, getFileRule, guessMimeType } from '@/lib/file-types';
import { formatBytes } from '@/lib/format';
import type { Attachment } from '@/lib/types';
import { cn } from '@/lib/cn';

interface PickerItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: Attachment['kind'];
  status: 'existing' | 'uploading' | 'ready' | 'error';
  error?: string;
}

interface PresignResponse {
  uploadId: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
}

function kindOf(mimeType: string): Attachment['kind'] {
  return getFileRule(mimeType)?.kind ?? 'document';
}

function KindIcon({ kind }: { kind: Attachment['kind'] }) {
  if (kind === 'pdf') return <FileText className="h-4 w-4" />;
  if (kind === 'image') return <ImageIcon className="h-4 w-4" />;
  return <File className="h-4 w-4" />;
}

/**
 * Chọn & tải tệp qua luồng presign → PUT → finalize.
 * `attachmentIds` là danh sách ID cuối cùng (tệp cũ giữ lại + tệp mới tải xong).
 */
export function AttachmentPicker({
  initial = [],
  max,
  onChange,
  onPendingChange,
}: {
  initial?: Attachment[];
  max: number;
  onChange: (ids: string[]) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [items, setItems] = useState<PickerItem[]>(() =>
    initial.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      kind: a.kind,
      status: 'existing',
    })),
  );
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploading = items.some((i) => i.status === 'uploading');

  function commit(next: PickerItem[]) {
    setItems(next);
    onChange(next.filter((i) => i.status === 'existing' || i.status === 'ready').map((i) => i.id));
    onPendingChange?.(next.some((i) => i.status === 'uploading'));
  }

  async function uploadOne(file: File, placeholderId: string) {
    const mimeType = file.type || guessMimeType(file.name) || '';
    try {
      const presign = await apiFetch<PresignResponse>('/api/uploads/presign', {
        method: 'POST',
        body: { fileName: file.name, mimeType, sizeBytes: file.size },
      });
      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: presign.headers,
        body: file,
      });
      if (!putRes.ok) {
        let message = `Tải tệp lên thất bại (mã ${putRes.status}).`;
        try {
          const payload = (await putRes.json()) as { error?: { message?: string } };
          if (payload.error?.message) message = payload.error.message;
        } catch {
          /* body không phải JSON */
        }
        throw new Error(message);
      }
      const finalize = await apiFetch<{ attachment: Attachment }>(`/api/uploads/${presign.uploadId}/finalize`, {
        method: 'POST',
      });
      return finalize.attachment;
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  }

  async function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remaining = max - items.length;
    const accepted: Array<{ file: File; placeholderId: string; mimeType: string }> = [];
    const rejected: PickerItem[] = [];

    for (const [index, file] of files.entries()) {
      const mimeType = file.type || guessMimeType(file.name) || '';
      const rule = getFileRule(mimeType);
      const placeholderId = `local-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;
      if (accepted.length >= remaining) {
        rejected.push({
          id: placeholderId,
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          kind: kindOf(mimeType),
          status: 'error',
          error: `Tối đa ${max} tệp đính kèm.`,
        });
        continue;
      }
      if (!rule) {
        rejected.push({
          id: placeholderId,
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          kind: 'document',
          status: 'error',
          error: 'Định dạng không được hỗ trợ (chỉ nhận PDF, PNG, JPG, WEBP, GIF, DOCX, PPTX, TXT).',
        });
        continue;
      }
      if (file.size > rule.maxBytes) {
        rejected.push({
          id: placeholderId,
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          kind: rule.kind,
          status: 'error',
          error: `Tệp vượt quá giới hạn ${fmtLimit(rule.maxBytes)}.`,
        });
        continue;
      }
      if (file.size === 0) {
        rejected.push({
          id: placeholderId,
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          kind: rule.kind,
          status: 'error',
          error: 'Tệp rỗng không hợp lệ.',
        });
        continue;
      }
      accepted.push({ file, placeholderId, mimeType });
    }

    const placeholders: PickerItem[] = accepted.map(({ file, placeholderId, mimeType }) => ({
      id: placeholderId,
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
      kind: kindOf(mimeType),
      status: 'uploading',
    }));

    let current = [...items, ...placeholders, ...rejected];
    commit(current);
    if (inputRef.current) inputRef.current.value = '';

    for (const { file, placeholderId, mimeType } of accepted) {
      try {
        const attachment = await uploadOne(file, placeholderId);
        current = current.map((item) =>
          item.id === placeholderId
            ? {
                id: attachment.id,
                fileName: attachment.fileName,
                mimeType: attachment.mimeType,
                sizeBytes: attachment.sizeBytes,
                kind: attachment.kind,
                status: 'ready',
              }
            : item,
        );
      } catch (error) {
        current = current.map((item) =>
          item.id === placeholderId ? { ...item, status: 'error', error: errorMessage(error) } : item,
        );
      }
      commit(current);
    }
  }

  function removeItem(id: string) {
    commit(items.filter((item) => item.id !== id));
  }

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (event.dataTransfer.files.length > 0) void handleFiles(event.dataTransfer.files);
        }}
        className={cn(
          'rounded-xl border-2 border-dashed px-4 py-4 transition-colors',
          dragOver ? 'border-cobalt bg-cobalt-soft/60' : 'border-line-strong bg-paper/40',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-ink-soft">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cobalt-soft text-cobalt">
              <Upload className="h-4 w-4" />
            </span>
            <div>
              <p className="font-semibold text-ink">Kéo thả tệp vào đây hoặc chọn từ máy</p>
              <p className="text-xs text-ink-muted">
                PDF ≤ 25MB · Ảnh ≤ 8MB · DOCX/PPTX ≤ 15MB · TXT ≤ 2MB · tối đa {max} tệp
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={items.length >= max}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-card px-3.5 text-xs font-semibold text-ink transition-colors hover:border-cobalt/40 hover:text-cobalt disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Chọn tệp
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={acceptAttribute()}
          className="sr-only"
          onChange={(event) => {
            if (event.target.files) void handleFiles(event.target.files);
          }}
        />
      </div>

      {items.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className={cn(
                'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm',
                item.status === 'error' ? 'border-danger/30 bg-danger-soft/60' : 'border-line bg-card',
              )}
            >
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink-soft">
                {item.status === 'uploading' ? <Loader2 className="h-4 w-4 animate-spin text-cobalt" /> : <KindIcon kind={item.kind} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">{item.fileName}</p>
                <p className={cn('text-xs', item.status === 'error' ? 'text-danger' : 'text-ink-muted')}>
                  {item.status === 'error'
                    ? item.error
                    : item.status === 'uploading'
                      ? 'Đang tải lên & kiểm tra tệp…'
                      : `${item.status === 'existing' ? 'Đã đính kèm' : 'Sẵn sàng'} · ${formatBytes(item.sizeBytes)}`}
                </p>
              </div>
              {item.status !== 'uploading' ? (
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  aria-label={`Bỏ ${item.fileName}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-danger"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {uploading ? <p className="mt-2 text-xs font-medium text-cobalt">Đang tải tệp lên, vui lòng đợi hoàn tất trước khi gửi…</p> : null}
      <p className="sr-only" aria-live="polite">
        {FILE_TYPE_RULES.length} định dạng được hỗ trợ
      </p>
    </div>
  );
}
