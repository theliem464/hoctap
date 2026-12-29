'use client';

import { useState } from 'react';
import { HelpCircle, MessageCircle, Plus, Send } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import type { CommentCollections, CommentItem } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, inputClass, labelClass, textareaClass } from '@/components/ui/styles';
import { CommentThread, countComments, type ThreadViewer } from '@/components/comments/CommentThread';
import { cn } from '@/lib/cn';

interface QuestionThreadState {
  label: string;
  comments: CommentItem[];
  rev: number;
}

function buildQuestionThreads(general: CommentItem[]): QuestionThreadState[] {
  const map = new Map<string, CommentItem[]>();
  for (const comment of general) {
    if (comment.contextType !== 'question') continue;
    const label = (comment.questionLabel ?? 'Câu hỏi khác').trim() || 'Câu hỏi khác';
    const list = map.get(label) ?? [];
    list.push(comment);
    map.set(label, list);
  }
  return [...map.entries()].map(([label, comments]) => ({ label, comments, rev: 0 }));
}

export function PostComments({
  postId,
  viewer,
  postAuthorId,
  collections,
  loginHref,
}: {
  postId: string;
  viewer: ThreadViewer | null;
  postAuthorId: string;
  collections: CommentCollections;
  loginHref: string;
}) {
  const generalComments = collections.general.filter((c) => c.contextType !== 'question');
  const [threads, setThreads] = useState<QuestionThreadState[]>(() => buildQuestionThreads(collections.general));
  const [tab, setTab] = useState<'general' | 'questions'>('general');

  const [label, setLabel] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generalCount = countComments(generalComments);
  const questionCount = threads.reduce((sum, thread) => sum + countComments(thread.comments), 0);

  async function askQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanLabel = label.trim().replace(/\s+/g, ' ');
    const text = body.trim();
    if (!cleanLabel) {
      setError('Vui lòng nhập câu hỏi bạn muốn thảo luận (vd. Câu 2b, Bài 4…).');
      return;
    }
    if (!text) {
      setError('Vui lòng nhập nội dung câu hỏi.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ comment: CommentItem }>(`/api/posts/${postId}/comments`, {
        method: 'POST',
        body: { bodyMd: text, contextType: 'question', questionLabel: cleanLabel, attachmentIds: [] },
      });
      setThreads((prev) => {
        const existing = prev.find((t) => t.label.toLowerCase() === cleanLabel.toLowerCase());
        if (existing) {
          return prev.map((t) =>
            t.label === existing.label ? { ...t, comments: [...t.comments, data.comment], rev: t.rev + 1 } : t,
          );
        }
        return [...prev, { label: cleanLabel, comments: [data.comment], rev: 0 }];
      });
      setBody('');
      setLabel('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="binh-luan" className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-2xl font-semibold text-ink">
          <MessageCircle className="h-5 w-5 text-cobalt" /> Hỏi đáp &amp; bình luận
        </h2>
        <div className="inline-flex rounded-xl border border-line bg-card p-1">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors',
              tab === 'general' ? 'bg-cobalt text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            Thảo luận chung
            <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold', tab === 'general' ? 'bg-white/20' : 'bg-ink/5')}>
              {generalCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('questions')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors',
              tab === 'questions' ? 'bg-cobalt text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            Hỏi theo câu
            <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold', tab === 'questions' ? 'bg-white/20' : 'bg-ink/5')}>
              {questionCount}
            </span>
          </button>
        </div>
      </div>

      {tab === 'general' ? (
        <div className="mt-5">
          <CommentThread
            postId={postId}
            viewer={viewer}
            postAuthorId={postAuthorId}
            contextType="post"
            initialComments={generalComments}
            loginHref={loginHref}
            placeholder="Đặt câu hỏi hoặc chia sẻ nhận xét về đề bài này… Hỗ trợ Markdown & LaTeX."
          />
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {viewer ? (
            <form onSubmit={askQuestion} className="rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5">
              <p className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                <HelpCircle className="h-4 w-4 text-coral" /> Hỏi / thảo luận theo từng câu
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                Gắn câu hỏi của bạn với nhãn câu (vd. “Câu 2b”, “Bài 4”) để mọi người thảo luận đúng chỗ, không bị lẫn với câu khác.
              </p>
              {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
              <div className="mt-4 grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)]">
                <div>
                  <label htmlFor="question-label" className={labelClass}>
                    Câu hỏi / bài số
                  </label>
                  <input
                    id="question-label"
                    list="question-label-suggestions"
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    maxLength={40}
                    placeholder="VD: Câu 2b"
                    className={inputClass}
                  />
                  <datalist id="question-label-suggestions">
                    {threads.map((t) => (
                      <option key={t.label} value={t.label} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="question-body" className={labelClass}>
                    Nội dung cần hỏi
                  </label>
                  <textarea
                    id="question-body"
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    rows={3}
                    maxLength={4000}
                    placeholder="VD: Ở Câu 2b, vì sao mình có thể đổi thứ tự lấy giới hạn và đạo hàm? Mình làm tới đây thì bị vướng…"
                    className={textareaClass}
                  />
                </div>
              </div>
              <div className="mt-3 flex justify-end">
                <button type="submit" disabled={busy} className={buttonClass('primary', 'sm')}>
                  {busy ? <Spinner label="Đang gửi…" /> : (
                    <>
                      <Send className="h-3.5 w-3.5" /> Gửi câu hỏi
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-card/70 px-4 py-3.5">
              <p className="text-sm text-ink-soft">Đăng nhập để đặt câu hỏi theo từng câu và theo dõi câu trả lời.</p>
              <a href={loginHref} className={buttonClass('soft', 'sm')}>
                Đăng nhập
              </a>
            </div>
          )}

          {threads.length === 0 ? (
            <EmptyState
              icon={HelpCircle}
              tone="coral"
              title="Chưa có câu hỏi nào theo câu"
              description="Bạn đang vướng ở câu nào? Hãy đặt câu hỏi đầu tiên kèm nhãn câu để mọi người cùng gỡ rối."
            />
          ) : (
            threads.map((thread) => (
              <div key={`${thread.label}-${thread.rev}`} id={`cau-hoi-${encodeURIComponent(thread.label)}`} className="rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 pb-3">
                  <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                    <span className="rounded-lg bg-coral-soft px-2.5 py-1 text-sm font-bold text-[#b8462b]">{thread.label}</span>
                  </h3>
                  <span className="text-xs font-medium text-ink-muted">{countComments(thread.comments)} bình luận</span>
                </div>
                <div className="mt-4">
                  <CommentThread
                    postId={postId}
                    viewer={viewer}
                    postAuthorId={postAuthorId}
                    contextType="question"
                    questionLabel={thread.label}
                    initialComments={thread.comments}
                    loginHref={loginHref}
                    placeholder={`Viết câu trả lời hoặc thảo luận thêm về ${thread.label}…`}
                  />
                </div>
              </div>
            ))
          )}
          {viewer && threads.length > 0 ? (
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <Plus className="h-3.5 w-3.5" /> Muốn hỏi câu khác? Dùng ô “Hỏi / thảo luận theo từng câu” ở phía trên.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
