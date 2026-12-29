import { test, expect, type Page } from '@playwright/test';

/**
 * E2E smoke cho Vở Học (Chromium thật, server production, DB seed riêng).
 * Chạy: npm run test:e2e
 * Các test trong file chạy tuần tự và có chia sẻ trạng thái DB (bài mới tạo ở test trước
 * được dùng ở test sau), nên đặt mode serial.
 */
test.describe.configure({ mode: 'serial' });

const BASE = `http://127.0.0.1:${process.env.E2E_PORT || '3100'}`;
const P1 = 'Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026';
const P13 = 'Tổng hợp file công thức Giải tích 1 cực ngắn cho kỳ thi giữa kỳ';
const P12 = 'Đề cương ôn tập Giải tích 1 – bản cập nhật 2026';
const RUN = Date.now();
const NEW_TITLE = `Đề ôn tập giới hạn E2E ${RUN}`;
const NEW_SOLUTION_TITLE = `Lời giải E2E của An ${RUN}`;
const NEW_COMMENT = `Bình luận E2E của Đức ${RUN}`;
let createdPostUrl = '';

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(`${BASE}/`);
}

test.describe('Khách (chưa đăng nhập)', () => {
  test('trang chủ, tìm kiếm không dấu, môn học và chi tiết bài đăng', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Mỗi đề bài một cơ hội');
    await expect(page.getByRole('heading', { name: 'Học theo môn' })).toBeVisible();

    // Tìm kiếm full-text tiếng Việt không dấu từ trang chủ
    await page.getByLabel('Tìm kiếm bài đăng').fill('dao ham');
    await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
    await expect(page).toHaveURL(/\/posts\?q=dao\+ham/);
    await expect(page.getByRole('link', { name: P1 }).first()).toBeVisible();

    // Cây môn học → chi tiết môn
    await page.goto('/subjects');
    await expect(page.getByRole('heading', { level: 1, name: 'Môn học' })).toBeVisible();
    await page.getByRole('link', { name: /Giải tích 1/ }).first().click();
    await expect(page).toHaveURL(/\/subjects\/giai-tich-1$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Giải tích 1' })).toBeVisible();
    await expect(page.getByText('Chương / chủ đề').first()).toBeVisible();

    // Thư viện → chi tiết bài đăng (có lời giải + thảo luận + đính kèm)
    await page.goto(`/posts?q=${encodeURIComponent('Đề thi giữa kỳ Giải tích 1')}`);
    await page.getByRole('link', { name: P1 }).first().click();
    await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: P1 })).toBeVisible();
    await expect(page.getByText('Lời giải & đáp án').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hỏi đáp & bình luận' })).toBeVisible();
    await expect(page.getByText(/\.pdf/i).first()).toBeVisible();
    // Khách được mời đăng nhập thay vì thấy form nộp lời giải
    await expect(page.getByRole('link', { name: 'Đăng nhập để nộp lời giải' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Đăng nhập để lưu bài' })).toBeVisible();
  });

  test('khu vực yêu cầu đăng nhập chuyển hướng về /login kèm next', async ({ page }) => {
    await page.goto('/submit');
    await expect(page).toHaveURL(/\/login\?next=%2Fsubmit/);
    await page.goto('/collections');
    await expect(page).toHaveURL(/\/login\?next=%2Fcollections/);
    await page.goto('/moderation');
    await expect(page).toHaveURL(/\/login\?next=%2Fmoderation/);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  });

  test('đăng ký tài khoản mới qua form → tự đăng nhập và vào trang chủ', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /Tạo tài khoản/ })).toBeVisible();
    await page.locator('#register-name').fill('Người Dùng E2E');
    await page.locator('#register-email').fill(`e2e-${RUN}@vohoc.vn`);
    await page.locator('#register-password').fill('E2ePass@12345');
    await page.locator('#register-confirm').fill('E2ePass@12345');
    await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    await expect(page).toHaveURL(`${BASE}/`, { timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Menu tài khoản' })).toBeVisible();
  });
});

test.describe('Luồng học tập của user', () => {
  test('đăng bài mới (đủ tin cậy → published), nộp lời giải, lưu bộ sưu tập, đổi tiến độ', async ({ page }) => {
    await login(page, 'an@vohoc.vn', 'User@12345');
    // Có thông báo chưa đọc trong seed
    await expect(page.getByRole('button', { name: /Thông báo \(\d+ chưa đọc\)/ })).toBeVisible();

    await page.goto('/submit');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Đăng tài liệu / đề bài');
    await expect(page.getByText('sẽ được đăng công khai ngay')).toBeVisible();

    await page.locator('#post-title').fill(NEW_TITLE);
    await page.locator('#post-subject').selectOption({ label: 'Giải tích 1' });
    await page.locator('#post-body').fill('## Câu 1\n\nTính giới hạn $\\lim_{x \\to 0} \\frac{\\sin x}{x}$ bằng định nghĩa.\n\n## Câu 2\n\nTính $\\lim_{x \\to +\\infty} \\frac{2x^2+1}{x^2-3x}$.');
    await page.locator('#post-tags').fill('giới hạn, e2e');
    await page.locator('#post-tags').press('Enter');
    await page.getByRole('button', { name: 'Đăng bài', exact: true }).click();

    await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/, { timeout: 20_000 });
    createdPostUrl = page.url();
    await expect(page.getByRole('heading', { level: 1, name: NEW_TITLE })).toBeVisible();
    // Tài khoản đủ tin cậy → published ngay, không có nhãn "Chờ duyệt"
    await expect(page.getByText('Chờ duyệt')).toHaveCount(0);
    // Công thức được render bằng KaTeX
    await expect(page.locator('.katex').first()).toBeVisible();
    // Bài mới chưa có lời giải
    await expect(page.getByText('Chưa có lời giải nào')).toBeVisible();

    // Nộp lời giải đầu tiên
    await page.getByRole('button', { name: 'Nộp lời giải', exact: true }).click();
    await expect(page.getByText('Nộp lời giải của bạn')).toBeVisible();
    await page.locator('#solution-title').fill(NEW_SOLUTION_TITLE);
    await page.locator('#solution-body').fill('Dùng giới hạn cơ bản: $\\lim_{x\\to 0} \\frac{\\sin x}{x} = 1$.\n\nCâu 2 chia cả tử và mẫu cho $x^2$, kết quả $2$.');
    await page.getByRole('button', { name: 'Gửi lời giải' }).click();
    await expect(page.getByRole('heading', { name: NEW_SOLUTION_TITLE })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Lời giải & đáp án').first()).toContainText('(1)');

    // Lưu vào bộ sưu tập mặc định
    await expect(page.getByRole('button', { name: 'Lưu vào bộ sưu tập' })).toBeVisible();
    await page.getByRole('button', { name: 'Lưu vào bộ sưu tập' }).click();
    await page.getByRole('button', { name: /Ôn tập của tôi/ }).click();
    await expect(page.getByRole('button', { name: /Đã lưu \(1\)/ })).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');

    // Đổi trạng thái học cá nhân
    const studyGroup = page.getByRole('group', { name: 'Trạng thái học cá nhân' });
    await studyGroup.getByRole('button', { name: 'Đã xong' }).click();
    await expect(studyGroup.getByRole('button', { name: 'Đã xong' })).toHaveAttribute('aria-pressed', 'true');

    // Bộ sưu tập hiển thị bài mới và tiến độ cập nhật
    await page.goto('/collections');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bộ sưu tập của tôi');
    await expect(page.getByRole('link', { name: new RegExp(NEW_TITLE.slice(0, 20)) }).first()).toBeVisible();
    await expect(page.getByText('Ôn tập của tôi').first()).toBeVisible();
  });

  test('user khác (duc) bình chọn lời giải, bình luận và không thấy nút tự vote', async ({ page }) => {
    test.skip(!createdPostUrl, 'Cần bài mới tạo ở test trước');
    await login(page, 'duc@vohoc.vn', 'User@12345');
    await page.goto(createdPostUrl);
    await expect(page.getByRole('heading', { level: 1, name: NEW_TITLE })).toBeVisible();

    const card = page.locator('article', { hasText: NEW_SOLUTION_TITLE });
    await expect(card).toHaveCount(1);
    // Chưa vote: 0, bấm vote → 1, aria-pressed=true, nhãn đổi thành "Đã vote"
    const voteButton = card.locator('button[title="Bình chọn lời giải hữu ích"]');
    await expect(voteButton).toContainText('0');
    await voteButton.click();
    await expect(card.getByRole('button', { name: /Đã vote/ })).toContainText('1');
    // Bấm lại để bỏ vote → 0
    await card.getByRole('button', { name: /Đã vote/ }).click();
    await expect(card.locator('button[title="Bình chọn lời giải hữu ích"]')).toContainText('0');
    // Vote lần nữa để kiểm tra thông báo cho tác giả lời giải
    await card.locator('button[title="Bình chọn lời giải hữu ích"]').click();
    await expect(card.getByRole('button', { name: /Đã vote/ })).toContainText('1');

    // Bình luận chung dưới bài
    await page
      .getByPlaceholder('Đặt câu hỏi hoặc chia sẻ nhận xét về đề bài này… Hỗ trợ Markdown & LaTeX.')
      .fill(NEW_COMMENT);
    await page.getByRole('button', { name: 'Gửi bình luận' }).click();
    await expect(page.getByText(NEW_COMMENT)).toBeVisible({ timeout: 15_000 });

    // Gửi câu hỏi theo câu
    await page.getByRole('button', { name: /Hỏi theo câu/ }).click();
    await page.locator('#question-label').fill('Câu 2');
    await page.locator('#question-body').fill('Vì sao chia cả tử và mẫu cho x² là hợp lệ?');
    await page.getByRole('button', { name: 'Gửi câu hỏi' }).click();
    await expect(page.locator('#binh-luan').getByRole('heading', { name: 'Câu 2', exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Vì sao chia cả tử và mẫu cho x² là hợp lệ?')).toBeVisible();
  });

  test('tác giả bài (an) nhận thông báo vote + bình luận mới', async ({ page }) => {
    test.skip(!createdPostUrl, 'Cần bài mới tạo ở test trước');
    await login(page, 'an@vohoc.vn', 'User@12345');
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Thông báo');
    await expect(page.getByText(/upvote lời giải của bạn/).first()).toBeVisible();
    await expect(page.getByText(/đã bình luận về bài đăng trong/).first()).toBeVisible();
    await expect(page.getByText(/đã bình luận về câu Câu 2 trong/).first()).toBeVisible();
    // Có link xem chi tiết trỏ về bài đăng vừa tạo
    await expect(page.locator(`a[href^="${new URL(createdPostUrl).pathname}"]`).first()).toBeVisible();
    const unreadTab = page.getByRole('tab', { name: /Chưa đọc/ });
    await expect(unreadTab).toContainText('5'); // 2 seed + vote + 2 bình luận mới
  });
});

test.describe('Kiểm duyệt & phân quyền', () => {
  test('moderator duyệt bài chờ duyệt, xử lý báo cáo; bài được duyệt hiển thị công khai', async ({ page }) => {
    await login(page, 'mod@vohoc.vn', 'Mod@12345');
    await page.goto('/moderation');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Kiểm duyệt nội dung');

    // Tab Chờ duyệt: có 2 bài seed (p13 cũ hơn đứng trước)
    const pendingTab = page.getByRole('button', { name: /Chờ duyệt/ });
    await expect(pendingTab).toContainText('2');
    await expect(page.getByRole('link', { name: P13 })).toBeVisible();
    await expect(page.getByRole('link', { name: P12 })).toBeVisible();

    // Duyệt p13
    const pendingCard = page.locator('article', { hasText: P13 });
    await pendingCard.getByRole('button', { name: 'Duyệt & đăng công khai' }).click();
    await expect(page.getByText(/Đã duyệt và đăng công khai bài viết/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('link', { name: P13 })).toHaveCount(0);
    await expect(pendingTab).toContainText('1');

    // Tab Báo cáo đang mở: xử lý báo cáo lời giải sai (s13 – "Tối ưu bộ nhớ 1 chiều")
    await page.getByRole('button', { name: /Báo cáo đang mở/ }).click();
    const reportCard = page.locator('article', { hasText: 'Tối ưu bộ nhớ 1 chiều' });
    await expect(reportCard).toBeVisible();
    await reportCard.getByRole('button', { name: 'Ẩn nội dung vi phạm' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('#moderation-note').fill('Lời giải sai kiến thức về quy hoạch động.');
    await dialog.getByRole('button', { name: 'Ẩn nội dung', exact: true }).click();
    await expect(page.getByText('Đã ẩn nội dung vi phạm và đóng các báo cáo liên quan.')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('article', { hasText: 'Tối ưu bộ nhớ 1 chiều' })).toHaveCount(0);

    // Tab Lịch sử có ghi log thao tác vừa thực hiện
    await page.getByRole('button', { name: /Lịch sử kiểm duyệt/ }).click();
    await expect(page.getByText('Duyệt bài').first()).toBeVisible();
    await expect(page.getByText('Ẩn lời giải').first()).toBeVisible();
    await expect(page.getByText('Lời giải sai kiến thức về quy hoạch động.').first()).toBeVisible();

    // Bài vừa duyệt và lời giải vừa ẩn phản ánh ra trang công khai
    await page.goto(`/posts?q=${encodeURIComponent('Tổng hợp file công thức Giải tích 1')}`);
    await expect(page.getByRole('link', { name: P13 }).first()).toBeVisible();
    await page.goto('/moderation');
    await expect(page.getByRole('button', { name: /Chờ duyệt/ })).toContainText('1');
  });

  test('phân quyền trang theo vai trò: user bị đẩy khỏi /moderation & /admin; mod không vào được /admin; admin vào được cả hai', async ({
    browser,
  }) => {
    // user thường
    const userCtx = await browser.newContext({ baseURL: BASE, locale: 'vi-VN' });
    const userPage = await userCtx.newPage();
    await login(userPage, 'an@vohoc.vn', 'User@12345');
    await userPage.goto('/moderation');
    await expect(userPage).toHaveURL(`${BASE}/`, { timeout: 20_000 });
    await userPage.goto('/admin');
    await expect(userPage).toHaveURL(`${BASE}/`, { timeout: 20_000 });
    await userCtx.close();

    // moderator
    const modCtx = await browser.newContext({ baseURL: BASE, locale: 'vi-VN' });
    const modPage = await modCtx.newPage();
    await login(modPage, 'mod@vohoc.vn', 'Mod@12345');
    await modPage.goto('/moderation');
    await expect(modPage.getByRole('heading', { level: 1 })).toContainText('Kiểm duyệt nội dung');
    await modPage.goto('/admin');
    await expect(modPage).toHaveURL(`${BASE}/`, { timeout: 20_000 });
    await modCtx.close();

    // admin
    const adminCtx = await browser.newContext({ baseURL: BASE, locale: 'vi-VN' });
    const adminPage = await adminCtx.newPage();
    await login(adminPage, 'admin@vohoc.vn', 'Admin@12345');
    await adminPage.goto('/admin');
    await expect(adminPage.getByRole('heading', { level: 1 })).toContainText('Quản trị hệ thống');
    await expect(adminPage.getByText('Nguyễn Văn An').first()).toBeVisible();
    await adminPage.goto('/moderation');
    await expect(adminPage.getByRole('heading', { level: 1 })).toContainText('Kiểm duyệt nội dung');
    await adminCtx.close();
  });

  test('các trang còn lại render ổn: /groups, /notifications, /posts/[id]/edit', async ({ page }) => {
    await login(page, 'an@vohoc.vn', 'User@12345');
    await page.goto('/groups');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Nhóm học của tôi');
    await expect(page.getByText('K65 – Giải tích 1 (CLC)').first()).toBeVisible();

    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Thông báo');
    const markAll = page.getByRole('button', { name: /Đánh dấu tất cả đã đọc/ });
    await expect(markAll).toBeEnabled();
    await markAll.click();
    await expect(markAll).toBeDisabled({ timeout: 15_000 });
    const unreadTab = page.getByRole('tab', { name: /Chưa đọc/ });
    await expect(unreadTab).toContainText('0');

    // Trang sửa bài của chính mình
    test.skip(!createdPostUrl, 'Cần bài mới tạo ở test trước');
    await page.goto(`${createdPostUrl}/edit`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sửa bài đăng');
    await expect(page.locator('#post-title')).toHaveValue(NEW_TITLE);
    await page.locator('#post-title').fill(`${NEW_TITLE} (đã chỉnh sửa)`);
    await page.locator('#post-edit-note').fill('Cập nhật tiêu đề E2E');
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect(page).toHaveURL(createdPostUrl, { timeout: 20_000 });
    await expect(page.getByRole('heading', { level: 1, name: `${NEW_TITLE} (đã chỉnh sửa)` })).toBeVisible();
  });
});
