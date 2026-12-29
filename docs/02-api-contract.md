# 02 — API Contract

Base URL: `/api`. Mọi body request/response là JSON UTF-8 (trừ `PUT` file nhị phân). Mọi mutation yêu cầu cookie session và (khi trình duyệt gửi) `Origin` cùng origin với app.

## 1. Quy ước chung

### 1.1. Xác thực

- Cookie: `vohoc_session=<token>` — `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` khi production, TTL 30 ngày.
- API trả `401 UNAUTHENTICATED` khi thiếu/hết phiên; `403 FORBIDDEN` khi thiếu quyền.

### 1.2. Định dạng lỗi chuẩn hóa

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu gửi lên không hợp lệ.",
    "details": [{ "path": "title", "message": "Tiêu đề phải có ít nhất 8 ký tự." }]
  }
}
```

| HTTP | Code | Khi nào |
| :---: | --- | --- |
| 400 | `BAD_REQUEST` | JSON hỏng, thiếu tham số bắt buộc. |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` | Chưa đăng nhập / sai email-mật khẩu. |
| 403 | `FORBIDDEN`, `SELF_VOTE_NOT_ALLOWED`, `CANNOT_DEMOTE_SELF`, `CANNOT_REMOVE_OWNER` | Không đủ quyền hoặc thao tác bị cấm. |
| 404 | `NOT_FOUND` | Không tồn tại **hoặc** không có quyền xem (tránh dò ID). |
| 409 | `EMAIL_TAKEN`, `ALREADY_REPORTED`, `ALREADY_MEMBER`, `DEFAULT_COLLECTION`, `SUBJECT_IN_USE`, `UPLOAD_NOT_READY`, `DUPLICATE` | Xung đột trạng thái. |
| 410 | `UPLOAD_EXPIRED` | URL upload hết hạn. |
| 413 | `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE` | File vượt hạn mức. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | MIME không nằm trong allowlist. |
| 422 | `VALIDATION_ERROR` | Zod validation thất bại (`details` liệt kê field). |
| 429 | `RATE_LIMITED` | Quá nhiều yêu cầu đăng nhập/đăng ký. |
| 500 | `INTERNAL_ERROR` | Lỗi không mong đợi (không lộ stack/SQL). |

### 1.3. Phân trang & lỗi upload

- Danh sách trả `{ items, total, page, pageSize, totalPages }`; `page` bắt đầu từ 1, `pageSize` mặc định 8 (tối đa 24).
- Upload lỗi trả cùng cấu trúc `{ error: { code, message } }`; `PUT` file thành công trả `200 { ok: true, uploadId }`.

## 2. Auth

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `POST /api/auth/register` | public | `{ email, password (≥8, chữ+số), displayName (2–60) }` | `201 { user }` + set cookie (tự đăng nhập) |
| `POST /api/auth/login` | public | `{ email, password }` | `200 { user }` + set cookie |
| `POST /api/auth/logout` | session | — | `200 { ok: true }` + xóa cookie |
| `GET /api/auth/me` | public | — | `200 { user: SessionUser \| null }` |

`SessionUser = { id, email, displayName, role, bio, reputation, createdAt }`. Giới hạn: login 20 lần/5 phút/IP, register 10 lần/giờ/IP (in-memory, phù hợp single instance; production nên đặt rate limit ở reverse proxy).

## 3. Môn học & chương

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `GET /api/subjects` | public | — | `200 { subjects: Subject[] }` (kèm `postCount`, `chapterCount`) |
| `POST /api/subjects` | admin | `{ name (2–120), description?, color? (#hex), icon? }` | `201 { subject }` |
| `PATCH /api/subjects/[id]` | admin | một phần các field trên | `200 { subject }` |
| `DELETE /api/subjects/[id]` | admin | — | `200 { ok: true }`; `409 SUBJECT_IN_USE` nếu còn bài |
| `POST /api/chapters` | admin | `{ subjectId, name, description?, position? }` | `201 { chapter }` |
| `PATCH /api/chapters/[id]` | admin | `{ name?, description?, position? }` | `200 { chapter }` |
| `DELETE /api/chapters/[id]` | admin | — | `200 { ok: true }` (bài liên quan chuyển `chapter_id = NULL`) |

## 4. Bài đăng (posts)

### 4.1. `GET /api/posts` — tìm kiếm & lọc

Query params (tất cả tùy chọn):

| Param | Giá trị | Ghi chú |
| --- | --- | --- |
| `q` | chuỗi ≤ 120 ký tự | Full-text không dấu (`websearch_to_tsquery`) + tên tag. |
| `subjectId`, `chapterId`, `tag` | UUID / slug | Lọc theo môn, chương, tag. |
| `type` | `theory \| problem \| exam \| solutions` | `solutions` = bài có ít nhất 1 lời giải published. |
| `examType` | `midterm \| final \| quiz \| essay \| other` | Loại đề. |
| `difficulty` | `1..5` | Độ khó. |
| `semester` | `1 \| 2 \| 3` | HK1 / HK2 / HK hè. |
| `year` | `YYYY-YYYY` | Năm học. |
| `sort` | `newest \| popular \| votes \| difficulty \| relevant` | Mặc định `newest`; `relevant` chỉ khác biệt khi có `q`. |
| `scope` | `mine` | Chỉ bài của chính người gọi (gồm cả `pending`, `hidden`, `rejected`, `private`); guest → `401`. |
| `collectionId` | UUID | Chỉ bài có bookmark trong bộ sưu tập **của chính người gọi**; bộ sưu tập người khác → `404`. |
| `page`, `pageSize` | số nguyên | Mặc định `1`, `8` (max 24). |

Nội bộ (không phơi ra HTTP): `listPosts({ moderation: 'pending' })` trả hàng chờ duyệt cho dashboard mod; `moderation` không được `GET /api/posts` chấp nhận nhằm tránh lộ bài chưa duyệt.

Response `200`:

```json
{
  "items": [{
    "id": "uuid", "title": "…", "excerpt": "…", "type": "exam", "visibility": "public",
    "status": "published", "examType": "midterm", "difficulty": 3, "semester": 1,
    "schoolYear": "2025-2026", "isPinned": true, "solutionCount": 3, "viewCount": 428,
    "attachmentCount": 1, "createdAt": "…", "updatedAt": "…", "publishedAt": "…",
    "author": { "id": "…", "displayName": "Minh Anh", "role": "moderator", "reputation": 860 },
    "subject": { "id": "…", "name": "Giải tích 1", "slug": "giai-tich-1", "color": "#2457d6", "icon": "integral" },
    "chapter": { "id": "…", "name": "Đạo hàm & Ứng dụng" },
    "group": null,
    "tags": [{ "id": "…", "name": "Đề thi", "slug": "de-thi" }]
  }],
  "total": 8, "page": 1, "pageSize": 8, "totalPages": 1
}
```

Mặc định chỉ trả bài `published` mà người gọi được xem: công khai; bài nhóm nếu là thành viên (mod/admin cũng thấy khi kiểm duyệt); bài riêng tư chỉ với chủ bài. Ngoại lệ: `scope=mine` trả mọi trạng thái của chính người gọi. Bài ghim (`is_pinned`) luôn đứng đầu danh sách, sau đó mới tới tiêu chí `sort`.

### 4.2. `POST /api/posts` — đăng bài

Quyền: session. Body:

```json
{
  "title": "Đề ôn tập chương Giới hạn (8–220 ký tự)",
  "bodyMd": "Nội dung Markdown + LaTeX ($x^2$)",
  "subjectId": "uuid", "chapterId": "uuid | null",
  "type": "theory | problem | exam",
  "visibility": "public | group | private", "groupId": "uuid (bắt buộc nếu group)",
  "examType": "midterm | final | quiz | essay | other | null",
  "difficulty": 3, "semester": 1, "schoolYear": "2025-2026 | null",
  "tagNames": ["Giới hạn", "Ôn thi"],
  "attachmentIds": ["uuid upload đã finalize"]
}
```

- `tagNames`: tối đa 8, mỗi tag 1–30 ký tự; tự tạo tag theo slug nếu chưa có.
- `visibility=group`: người gửi phải là thành viên nhóm; nếu không → `403`.
- `attachmentIds`: tối đa 8; upload phải thuộc người gửi, `status='ready'`, chưa gắn vào nội dung khác.
- Trạng thái:
  - `moderator/admin` → `published`.
  - `visibility='private'` → `published` ngay (chỉ chủ bài xem được).
  - `public`/`group`: user có **≥ 2 bài đã published và không phải private** → `published`; còn lại → `pending` (không tính bài riêng tư để tránh "lách" ngưỡng tin cậy).
- Response `201 { post: { id, status, visibility, pending: boolean } }`. Ghi `post_versions` v1; bài vào thẳng `published` được set `published_at`.

### 4.3. Các endpoint khác của post

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `GET /api/posts/[id]` | theo quyền xem | — | `200 { post }` (kèm `bodyMd`, `attachments`, `versionsCount`) |
| `PATCH /api/posts/[id]` | chủ bài | `{ title?, bodyMd?, subjectId?, chapterId?, type?, visibility?, groupId?, examType?, difficulty?, semester?, schoolYear?, tagNames?, attachmentIds?, editNote? }` | `200 { post }`; nếu nội dung/metadata đổi → version mới |
| `GET /api/posts/[id]/versions` | người xem được bài | — | `200 { versions: Version[] }` (mới nhất trước) |

`PATCH` với `attachmentIds`: danh sách **đầy đủ** attachment cuối cùng của bài (giữ attachment cũ + thêm upload mới); attachment cũ bị bỏ → `status='orphan'`.

- Chỉ **tác giả** được sửa; mod/admin cũng không sửa hộ (`403`). Không tồn tại / không được xem → `404`.
- Chỉ tạo version mới khi `title`, `bodyMd` hoặc metadata (môn, chương, loại, visibility, độ khó, học kỳ, năm học, examType) thay đổi. Đổi riêng tag không tạo version.
- Bài đang `rejected` mà tác giả sửa → quay lại `pending`; `pending`/`hidden` giữ nguyên trạng thái.
- `GET /api/posts/[id]` trả thêm `viewerBookmarked`, `viewerStudyStatus`, `versionsCount`, `solutionCount`, `attachments` theo quyền xem của viewer.

## 5. Lời giải (solutions)

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `POST /api/posts/[id]/solutions` | session, xem được bài, bài `published` | `{ title? (≤180), bodyMd (1–60000), attachmentIds? (≤6) }` | `201 { solution }` |
| `PATCH /api/solutions/[id]` | tác giả lời giải | `{ title?, bodyMd?, attachmentIds?, editNote? }` | `200 { solution }` (version mới nếu đổi nội dung) |
| `DELETE /api/solutions/[id]` | tác giả / mod / admin | — | `200 { ok: true }` (ẩn mềm, giảm `solution_count`) |
| `POST /api/solutions/[id]/vote` | session, không phải tác giả | — | `200 { voted, voteCount }` (toggle) |
| `POST /api/solutions/[id]/pin` | mod/admin hoặc chủ bài | `{ pinned: boolean }` | `200 { pinned, pinnedAt }` |
| `GET /api/solutions/[id]/versions` | người xem được bài | — | `200 { versions: Version[] }` |

- `solution` trả về gồm `author`, `attachments`, `version`, `voteCount`, `commentCount`, `isPinned`, `pinnedByName`, `viewerHasVoted`.
- Nộp lời giải: chỉ bài `published` mà người gửi xem được; bài `pending` → `403` với tác giả bài, `404` với người ngoài. `solution_count` tăng trong transaction.
- Ghim: mod/admin hoặc chủ bài; cho phép nhiều đáp án ghim. Ghim lần đầu → thông báo `solution_pinned` cho tác giả lời giải (trừ người ghim) + ghi log `pin_solution`/`unpin_solution`. Ghim lời giải đã ẩn → `400 BAD_REQUEST`.
- Upvote: unique index chống trùng; tự vote → `403 SELF_VOTE_NOT_ALLOWED`; toggle lặp lại không nhân đôi thông báo `solution_vote`.
- Notification `new_solution` gửi tác giả bài + mọi user bookmark bài (kể cả qua nhiều collection), khử trùng, trừ người nộp.
- Sửa/xóa: chỉ tác giả lời giải được sửa; mỗi lần đổi nội dung/tiêu đề tăng version. Xóa là ẩn mềm (`status='hidden'`), giảm `solution_count`, idempotent; mod xóa hộ ghi log `hide_solution` + thông báo `system` cho tác giả.
- `GET /api/solutions/[id]/versions`: 404 nếu lời giải ẩn với người không phải tác giả/mod/admin; tác giả/mod/admin xem được; người xem được bài thấy lịch sử lời giải công khai.

## 6. Bình luận (comments)

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `POST /api/posts/[id]/comments` | session, xem được bài | `{ bodyMd (1–12000), solutionId?, contextType? ('post'\|'question'), questionLabel?, parentId?, attachmentIds? (≤3) }` | `201 { comment }` |
| `PATCH /api/comments/[id]` | tác giả | `{ bodyMd }` | `200 { comment }` (version mới) |
| `DELETE /api/comments/[id]` | tác giả / mod / admin | — | `200 { ok: true }` (xóa mềm) |
| `POST /api/comments/[id]/vote` | session, không phải tác giả | — | `200 { voted, voteCount }` |
| `GET /api/comments/[id]/versions` | người xem được bài | — | `200 { versions: Version[] }` |

Quy tắc ngữ cảnh:

- Có `solutionId` → `contextType='solution'`; lời giải phải thuộc đúng bài và chưa bị ẩn.
- Không có `solutionId` + `contextType='question'` → bắt buộc `questionLabel` (1–40 ký tự, vd. "Câu 2b"); thiếu/rỗng → `422` path `questionLabel`.
- Reply (`parentId`): parent phải cùng bài, cùng `solutionId` (xung đột → `422` path `solutionId`); nếu reply vào câu hỏi thì kế thừa `questionLabel`; parent lạ/khác bài → `422` path `parentId`.
- Thông báo `new_comment` gửi tác giả lời giải (nếu có) + tác giả bài (nếu không có lời giải) + tác giả parent (khử trùng, trừ người gửi).
- Sửa: chỉ tác giả; chỉ tăng version khi `bodyMd` đổi. Xóa: xóa mềm (`is_deleted=true`), giảm `comment_count` nếu thuộc lời giải, idempotent; reply của bình luận bị xóa vẫn hiển thị và được đưa lên cấp gốc khi render; mod xóa hộ ghi log `delete_comment` + thông báo `system`.
- Bình luận dưới bài `pending` → `403` với tác giả bài, `404` với người ngoài. Không vote bình luận đã xóa (`404`).

## 7. Upload file (presigned URL + kiểm tra MIME/size)

### 7.1. Allowlist

| MIME | Đuôi | Kind | Hạn mức | Xem trước |
| --- | --- | --- | --- | --- |
| `application/pdf` | `.pdf` | pdf | 25 MB | iframe PDF |
| `image/png`, `image/jpeg`, `image/webp`, `image/gif` | `.png/.jpg/.webp/.gif` | image | 8 MB | `<img>` + modal |
| `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | `.docx` | document | 15 MB | tải xuống |
| `application/vnd.openxmlformats-officedocument.presentationml.presentation` | `.pptx` | document | 15 MB | tải xuống |
| `text/plain` | `.txt` | document | 2 MB | tải xuống |

Tên file được sanitize (bỏ ký tự điều khiển/path, tối đa 200 ký tự). **Không** chấp nhận SVG/HTML/JS/executable.

### 7.2. Luồng upload

```
1) POST /api/uploads/presign   { fileName, mimeType, sizeBytes }
   → 201 { uploadId, uploadUrl, method:"PUT", headers:{"Content-Type": mimeType},
           fileName, expiresAt, maxSizeBytes }
   (server kiểm tra allowlist + size, tạo attachments status='pending', expires_at = now+15')

2) PUT <uploadUrl>  (body = bytes, header Content-Type: mimeType)
   • Local: PUT /api/uploads/local/<uploadId>?token=…&expires=…
     - xác minh HMAC-SHA256 + hạn + trạng thái pending
     - byteLength === sizeBytes khai báo, ≤ hạn mức
     - kiểm tra magic bytes (PDF %PDF-, PNG/JPEG/GIF/WEBP signature, DOCX/PPTX ZIP PK, text UTF-8)
     - ghi storage/uploads/<uploadId>.<ext>, status='ready'
   • S3: presigned PutObject (ContentType + ContentLength được ký) PUT trực tiếp tới bucket.

3) POST /api/uploads/[id]/finalize
   → 200 { attachment: { id, fileName, mimeType, sizeBytes, kind } }
   • Local: xác nhận status='ready' + file tồn tại đúng kích thước.
   • S3: HeadObject kiểm tra ContentLength/ContentType, rồi status='ready'.

4) Gửi attachmentIds trong POST/PATCH bài/lời giải/bình luận → server gắn status='attached'
   + post_id/solution_id/comment_id. Upload quá hạn không gắn sẽ bị dọn (status='orphan').
```

### 7.3. Xem file

`GET /api/files/[id]` — không lộ đường dẫn storage. Server kiểm tra attachment `attached` + quyền xem bài chứa nó. Local: stream với `Content-Type`, `Content-Disposition` (`inline` cho PDF/ảnh, `attachment` cho tài liệu), hỗ trợ `Range` cho PDF. S3: redirect `302` tới presigned GET ngắn hạn.

## 8. Bộ sưu tập, bookmark & trạng thái học

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `GET /api/collections?postId=` | session | — | `200 { collections: Collection[] }` (kèm `hasPost` nếu truyền `postId`) |
| `POST /api/collections` | session | `{ name (1–80), description?, color? }` | `201 { collection }` |
| `PATCH /api/collections/[id]` | chủ collection | `{ name?, description?, color? }` | `200 { collection }` |
| `DELETE /api/collections/[id]` | chủ collection | — | `200 { ok: true }`; collection mặc định → `409 DEFAULT_COLLECTION` |
| `POST /api/bookmarks` | session | `{ postId, collectionId }` | `201 { bookmark }` (idempotent nếu đã có) |
| `DELETE /api/bookmarks?postId=&collectionId=` | session | — | `200 { ok: true }` |
| `PUT /api/posts/[id]/status` | session, xem được bài | `{ status: "todo"\|"doing"\|"done"\|"review" }` | `200 { status, updatedAt }` |

Đăng ký tài khoản tự tạo collection mặc định **"Ôn tập của tôi"** (`is_default=true`, không thể xóa).

- Tên bộ sưu tập trim + gộp khoảng trắng; trùng tên (không phân biệt hoa thường) trong cùng một user → `409 DUPLICATE`; user khác được phép trùng tên.
- Bộ sưu tập là dữ liệu riêng: người khác (kể cả mod/admin) sửa/xóa/thêm bookmark → `403`; không tồn tại hoặc không sở hữu → `404`.
- `POST /api/bookmarks` idempotent theo cặp `(collection_id, post_id)`; chỉ bookmark được bài mình xem được (`private`/`pending`/nhóm ngoài → `404`). Một bài có thể nằm trong nhiều bộ sưu tập.
- `DELETE /api/bookmarks` idempotent; `PUT /api/posts/[id]/status` upsert trạng thái học cá nhân (`todo | doing | done | review`), bài không xem được → `404`.
- `Collection` trả kèm `postCount`, `doneCount`, `previewTitles` (tối đa 3), `isDefault`, `color`; `hasPost` chỉ có khi truyền `postId`.

## 9. Thông báo

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `GET /api/notifications?unread=1` | session | — | `200 { notifications, unreadCount }` |
| `PATCH /api/notifications` | session | `{ all: true }` hoặc `{ ids: [uuid] }` | `200 { ok: true, unreadCount }` |

## 10. Báo cáo & kiểm duyệt

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `POST /api/reports` | session, xem được target | `{ targetType: "post"\|"solution"\|"comment", targetId, reason: "spam"\|"abuse"\|"wrong_answer"\|"copyright"\|"other", details? (≤1000) }` | `201 { reportId }`; trùng báo cáo đang mở → `409 ALREADY_REPORTED` |
| `GET /api/moderation` | mod/admin | — | `200 { pendingPosts, openReports, logs, counts }` |
| `POST /api/moderation/posts/[id]` | mod/admin | `{ action: "approve"\|"reject"\|"hide"\|"restore", note? }` | `200 { ok: true, status }` |
| `POST /api/moderation/reports/[id]` | mod/admin | `{ action: "hide_target"\|"dismiss", note? }` | `200 { ok: true, status: "resolved"\|"dismissed" }` |

- Chuyển trạng thái bài hợp lệ:
  - `approve` / `reject`: chỉ từ `pending` (`approve` → `published` + set `published_at`; `reject` → `rejected`, cần `note` lý do).
  - `hide`: từ `published` hoặc `pending` → `hidden`.
  - `restore`: từ `hidden` hoặc `rejected` → `published`.
  - Trạng thái sai → `409 DUPLICATE`; không tồn tại → `404`.
  - Mọi thao tác ghi `moderation_logs` (`approve_post`, `reject_post`, `hide_post`, `restore_post`) và gửi thông báo `system` cho tác giả (trừ khi tự thao tác trên bài của mình).
- `hide_target`: ẩn post (`hidden`), solution (`hidden`, giảm `solution_count`), comment (`hidden`, giảm `comment_count` nếu là bình luận lời giải); ghi `moderation_logs` (`hide_post`/`hide_solution`/`hide_comment`); thông báo `system` cho tác giả nội dung; **đóng tất cả báo cáo `open` trên cùng target** và gửi `report_update` cho **mọi** người đã báo cáo nội dung đó.
- `dismiss`: chỉ đóng báo cáo đang xử lý (`dismissed`), không đổi nội dung; ghi log `dismiss_report`; gửi `report_update` cho người báo cáo đó.
- Báo cáo không còn `open` → `409 DUPLICATE`. Target không tồn tại hoặc không được xem → `404`. Trùng báo cáo đang mở của cùng người trên cùng target → `409 ALREADY_REPORTED`. Sau khi báo cáo bị `dismissed`/`resolved`, người dùng được báo cáo lại.
- `GET /api/moderation` trả `{ pendingPosts (cũ nhất trước), openReports (mới nhất trước), logs (mới nhất trước, tối đa 30), counts: { pendingPosts, openReports, logs } }`.

## 11. Quản trị

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `PATCH /api/admin/users/[id]` | admin | `{ role: "user"\|"moderator"\|"admin" }` | `200 { user }`; tự hạ cấp chính mình → `409 CANNOT_DEMOTE_SELF` |

- Chỉ áp đổi role ở mức HTTP được cung cấp qua API; giao diện `/admin` còn quản lý môn học/chương qua các endpoint ở mục 3.
- Đổi role thực sự → ghi `moderation_logs` action `change_role`, target `user`, `note = "Đổi vai trò <cũ> → <mới>"`; đặt lại đúng vai trò cũ không ghi log. User đích không tồn tại → `404`.
- `getAdminData` (cho trang `/admin`): `{ stats: { users, posts, solutions, pendingPosts, openReports }, users (admin → moderator → user, kèm postCount/solutionCount), subjects (kèm chapters) }`.

## 12. Nhóm / lớp

| Method & path | Quyền | Body | Thành công |
| --- | --- | --- | --- |
| `GET /api/groups` | session | — | `200 { groups }` (nhóm mình là thành viên, nhóm sở hữu trước, kèm `members`, `memberCount`, `postCount`, `myRole`) |
| `POST /api/groups` | session | `{ name (3–100), description? }` | `201 { group }` (người tạo thành owner + thành viên đầu tiên; slug tự sinh, trùng tên → thêm hậu tố `-2`, `-3`…) |
| `PATCH /api/groups/[id]` | owner nhóm | `{ name?, description? }` | `200 { group }` (không đổi slug; người khác kể cả mod/admin → `403`) |
| `DELETE /api/groups/[id]` | owner nhóm | — | `200 { ok: true }` (xóa cascade: bài trong nhóm, thành viên, bookmark/attachment liên quan theo FK) |
| `POST /api/groups/[id]/members` | owner nhóm | `{ email }` | `201 { member }` (email trim, không phân biệt hoa thường); đã là thành viên → `409 ALREADY_MEMBER`; email không có tài khoản → `404` |
| `DELETE /api/groups/[id]/members?userId=` | owner nhóm | — | `200 { ok: true }`; xóa owner → `403 CANNOT_REMOVE_OWNER`; không phải thành viên → `404` |

## 13. Bảng tra `Version`

```json
{ "version": 2, "title": "…", "bodyMd": "…", "metadata": { "note": "Bổ sung bài 5" },
  "editorName": "Nguyễn Văn An", "createdAt": "…", "isCurrent": true }
```
