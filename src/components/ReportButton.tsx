'use client';

import { useState } from 'react';
import { Flag } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { REPORT_REASON_LABELS } from '@/lib/constants';
import type { ReportReason, ReportTargetType } from '@/lib/types';
import { Modal } from '@/components/ui/Modal';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, labelClass, selectClass, textareaClass } from '@/components/ui/styles';
import { cn } from '@/lib/cn';

const REASONS: ReportReason[] = ['spam', 'abuse', 'wrong_answer', 'copyright', 'other'];

/**
 * Nút "Báo cáo" + modal gửi báo cáo tới moderator.
 * Chỉ nên render khi người xem đã đăng nhập và không phải tác giả nội dung.
 */
export function ReportButton({
  targetType,
  targetId,
  className,
  compact = false,
}: {
  targetType: ReportTargetType;
  targetId: string;
  className?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function openModal() {
    setOpen(true);
    setError(null);
    setDone(false);
  }

  function closeModal() {
    if (busy) return;
    setOpen(false);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: { targetType, targetId, reason, details: details.trim() },
      });
      setDone(true);
      setDetails('');
      setReason('spam');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const labels: Record<ReportTargetType, string> = {
    post: 'bài đăng',
    solution: 'lời giải',
    comment: 'bình luận',
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={cn(
          compact
            ? 'inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger'
            : 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger',
          className,
        )}
        title={`Báo cáo ${labels[targetType]} vi phạm`}
      >
        <Flag className="h-3.5 w-3.5" />
        {compact ? 'Báo cáo' : `Báo cáo ${labels[targetType]}`}
      </button>

      <Modal
        open={open}
        onClose={closeModal}
        title={`Báo cáo ${labels[targetType]}`}
        description="Moderator sẽ xem xét báo cáo của bạn. Nội dung vi phạm có thể bị ẩn khỏi cộng đồng."
        size="md"
        footer={
          done ? (
            <button type="button" onClick={closeModal} className={buttonClass('primary', 'sm')}>
              Đóng
            </button>
          ) : (
            <>
              <button type="button" onClick={closeModal} disabled={busy} className={buttonClass('ghost', 'sm')}>
                Hủy
              </button>
              <button type="submit" form="report-form" disabled={busy} className={buttonClass('danger', 'sm')}>
                {busy ? <Spinner label="Đang gửi…" /> : 'Gửi báo cáo'}
              </button>
            </>
          )
        }
      >
        {done ? (
          <Alert tone="success" title="Đã gửi báo cáo">
            Cảm ơn bạn đã giúp cộng đồng sạch hơn. Bạn sẽ nhận được thông báo khi báo cáo được xử lý.
          </Alert>
        ) : (
          <form id="report-form" onSubmit={submit} className="space-y-4">
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div>
              <label htmlFor={`report-reason-${targetId}`} className={labelClass}>
                Lý do báo cáo
              </label>
              <select
                id={`report-reason-${targetId}`}
                value={reason}
                onChange={(event) => setReason(event.target.value as ReportReason)}
                className={selectClass}
              >
                {REASONS.map((value) => (
                  <option key={value} value={value}>
                    {REPORT_REASON_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`report-details-${targetId}`} className={labelClass}>
                Chi tiết thêm <span className="font-normal text-ink-muted">(không bắt buộc)</span>
              </label>
              <textarea
                id={`report-details-${targetId}`}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={1000}
                rows={4}
                placeholder="Mô tả ngắn gọn vấn đề bạn gặp (vd. lời giải sai ở bước 2, nội dung quảng cáo…)"
                className={textareaClass}
              />
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
