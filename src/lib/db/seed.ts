import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from './types';
import { hashPassword } from '../auth/password';
import { slugify } from '../slug';

const SEED_PDF = 'seed-de-thi-giua-ky-giai-tich-1.pdf';
const SEED_PNG = 'seed-loi-giai-cau-3.png';

function insertRow(tx: DbClient, table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row);
  const cols = keys.map((k) => `"${k}"`).join(', ');
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
  const values = keys.map((k) => row[k]);
  return tx.query(`INSERT INTO ${table} (${cols}) VALUES (${placeholders})`, values);
}

/**
 * Seed dữ liệu demo tiếng Việt. Idempotent: nếu đã có user thì bỏ qua.
 * Chỉ dùng cho PGlite local. Ảnh/PDF mẫu được copy vào thư mục storage.
 */
export async function seedDatabase(
  db: Db,
  options: { storageDir?: string } = {},
): Promise<{ seeded: boolean }> {
  const [countRow] = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM users');
  if (Number(countRow?.count ?? 0) > 0) return { seeded: false };

  const storageDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), options.storageDir ?? process.env.STORAGE_LOCAL_DIR ?? 'storage/uploads');
  const assetsDir = path.join(/*turbopackIgnore: true*/ process.cwd(), 'seed-assets');
  await fs.mkdir(storageDir, { recursive: true });
  const seedFiles: Array<[source: string, destKey: string]> = [
    ['de-thi-giua-ky-giai-tich-1.pdf', SEED_PDF],
    ['loi-giai-cau-3.png', SEED_PNG],
  ];
  for (const [source, destKey] of seedFiles) {
    const dest = path.join(/*turbopackIgnore: true*/ storageDir, destKey);
    try {
      await fs.access(dest);
    } catch {
      await fs.copyFile(path.join(/*turbopackIgnore: true*/ assetsDir, source), dest);
    }
  }
  const pdfSize = (await fs.stat(path.join(/*turbopackIgnore: true*/ storageDir, SEED_PDF))).size;
  const pngSize = (await fs.stat(path.join(/*turbopackIgnore: true*/ storageDir, SEED_PNG))).size;

  const NOW = Date.now();
  const ago = (days: number, hours = 0) =>
    new Date(NOW - (days * 24 + hours) * 60 * 60 * 1000).toISOString();

  // --- Users ---------------------------------------------------------------
  const userDefs = [
    {
      key: 'admin',
      email: 'admin@vohoc.vn',
      password: 'Admin@12345',
      display_name: 'Quản trị viên',
      role: 'admin',
      bio: 'Đội ngũ vận hành Vở Học.',
      reputation: 120,
    },
    {
      key: 'mod',
      email: 'mod@vohoc.vn',
      password: 'Mod@12345',
      display_name: 'Minh Anh',
      role: 'moderator',
      bio: 'Thạc sĩ Toán ứng dụng • Moderator Giải tích & Đại số.',
      reputation: 860,
    },
    {
      key: 'an',
      email: 'an@vohoc.vn',
      password: 'User@12345',
      display_name: 'Nguyễn Văn An',
      role: 'user',
      bio: 'Sinh viên K65 — yêu thích Giải tích và CTDL&GT.',
      reputation: 340,
    },
    {
      key: 'linh',
      email: 'linh@vohoc.vn',
      password: 'User@12345',
      display_name: 'Trần Thị Linh',
      role: 'user',
      bio: 'Học để hiểu, không học để nhớ.',
      reputation: 275,
    },
    {
      key: 'duc',
      email: 'duc@vohoc.vn',
      password: 'User@12345',
      display_name: 'Lê Minh Đức',
      role: 'user',
      bio: 'Thành viên mới của Vở Học.',
      reputation: 45,
    },
    {
      key: 'ha',
      email: 'ha@vohoc.vn',
      password: 'User@12345',
      display_name: 'Phạm Thu Hà',
      role: 'user',
      bio: 'Sinh viên K66 — đang ôn thi học kỳ đầu tiên.',
      reputation: 18,
    },
  ] as const;

  const hashes = await Promise.all(userDefs.map((u) => hashPassword(u.password)));
  const users = Object.fromEntries(
    userDefs.map((u, i) => [
      u.key as (typeof userDefs)[number]['key'],
      { id: randomUUID(), ...u, password_hash: hashes[i]! },
    ]),
  ) as unknown as Record<(typeof userDefs)[number]['key'], { id: string; email: string; display_name: string; role: string; password_hash: string; bio: string; reputation: number }>;

  // --- IDs -----------------------------------------------------------------
  const g1 = randomUUID();
  const g2 = randomUUID();

  const subjectIds = { gt: randomUUID(), dstt: randomUUID(), vl: randomUUID(), ctdl: randomUUID(), tin: randomUUID() };
  const chapterIds = {
    c1: randomUUID(), c2: randomUUID(), c3: randomUUID(), c4: randomUUID(),
    c5: randomUUID(), c6: randomUUID(), c7: randomUUID(),
    c8: randomUUID(), c9: randomUUID(), c10: randomUUID(),
    c11: randomUUID(), c12: randomUUID(), c13: randomUUID(), c14: randomUUID(),
  };

  const tagDefs = [
    ['gioi-han', 'Giới hạn'], ['dao-ham', 'Đạo hàm'], ['tich-phan', 'Tích phân'],
    ['de-thi', 'Đề thi'], ['on-thi', 'Ôn thi'], ['co-ban', 'Cơ bản'], ['nang-cao', 'Nâng cao'],
    ['ma-tran', 'Ma trận'], ['tri-rieng', 'Trị riêng'], ['cheo-hoa', 'Chéo hóa'],
    ['dien-truong', 'Điện trường'], ['gauss', 'Định luật Gauss'],
    ['quy-hoach-dong', 'Quy hoạch động'], ['do-thi', 'Đồ thị'], ['de-quy', 'Đệ quy'],
  ] as const;
  const tags = Object.fromEntries(tagDefs.map(([slug, name]) => [slug, { id: randomUUID(), slug, name }])) as Record<
    (typeof tagDefs)[number][0],
    { id: string; slug: string; name: string }
  >;

  const p = {
    p1: randomUUID(), p2: randomUUID(), p3: randomUUID(), p4: randomUUID(), p5: randomUUID(),
    p6: randomUUID(), p7: randomUUID(), p8: randomUUID(), p9: randomUUID(), p10: randomUUID(),
    p11: randomUUID(), p12: randomUUID(), p13: randomUUID(),
  };
  const s = {
    s1: randomUUID(), s2: randomUUID(), s3: randomUUID(), s4: randomUUID(), s5: randomUUID(),
    s6: randomUUID(), s7: randomUUID(), s8: randomUUID(), s9: randomUUID(), s10: randomUUID(),
    s11: randomUUID(), s12: randomUUID(), s13: randomUUID(), s14: randomUUID(), s15: randomUUID(),
  };
  const c = {
    c1: randomUUID(), c2: randomUUID(), c3: randomUUID(), c4: randomUUID(), c5: randomUUID(),
    c6: randomUUID(), c7: randomUUID(), c8: randomUUID(), c9: randomUUID(), c10: randomUUID(),
    c11: randomUUID(), c12: randomUUID(), c13: randomUUID(), c14: randomUUID(), c15: randomUUID(),
  };

  // --- Nội dung markdown + LaTeX -------------------------------------------
  const p1Body = String.raw`> **Thời gian:** 90 phút • **Hình thức:** Tự luận • **Không sử dụng tài liệu**

**Câu 1 (2,0 điểm).** Tính các giới hạn sau:

a) $\lim\limits_{x \to 0} \dfrac{\sqrt{1+2x}-1}{x}$

b) $\lim\limits_{x \to +\infty} \dfrac{3x^2-5x+2}{2x^2+x-1}$

**Câu 2 (2,0 điểm).** Cho hàm số $f(x)=x^3-3x^2+2$.

a) Tìm các khoảng đơn điệu và cực trị của hàm số.
b) Viết phương trình tiếp tuyến của đồ thị $(C)$ tại điểm có hoành độ $x_0=2$.

**Câu 3 (3,0 điểm).** Tính tích phân $I=\displaystyle\int_0^1 x e^{2x}\,dx$ bằng phương pháp tích phân từng phần. Kiểm tra lại kết quả bằng cách lấy đạo hàm.

**Câu 4 (3,0 điểm).** Cho dãy số $(u_n)$ xác định bởi $u_1=1$ và $u_{n+1}=\dfrac{u_n+2}{2}$ với mọi $n\ge 1$.

a) Chứng minh $(u_n)$ bị chặn và đơn điệu. Từ đó suy ra $(u_n)$ hội tụ.
b) Tìm $L=\lim\limits_{n\to+\infty} u_n$.
c) Chứng minh bằng quy nạp rằng $u_n = 2-\dfrac{1}{2^{n-1}}$.

---

**Gợi ý ôn tập:** xem lại dạng vô định $\frac{0}{0}$, quy tắc L'Hôpital, bảng biến thiên và phương pháp quy nạp. Các em có thể nộp nhiều cách giải bên dưới; đáp án chuẩn sẽ được ghim.`;

  const p2Body = String.raw`## Vì sao giới hạn là phần "khó nuốt" nhất học kỳ đầu?

Giới hạn không khó vì phép tính, mà vì **bạn phải chọn đúng hướng trước khi tính**. Dưới đây là 6 nhóm dạng thường gặp nhất trong đề giữa kỳ, kèm dấu hiệu nhận biết.

### Dạng 1. Hữu tỉ $\frac{0}{0}$ — phân tích thành nhân tử

$$ \lim_{x\to 2}\frac{x^2-4}{x-2}=\lim_{x\to 2}\frac{(x-2)(x+2)}{x-2}=4. $$

Nếu thấy đa thức: **thử thay nghiệm trước**, sau đó phân tích hoặc chia Horner.

### Dạng 2. Căn thức — nhân lượng liên hợp

$$ \lim_{x\to 0}\frac{\sqrt{1+x}-1}{x}=\lim_{x\to 0}\frac{1}{\sqrt{1+x}+1}=\frac{1}{2}. $$

### Dạng 3. Vô định $\frac{\infty}{\infty}$ — chia theo bậc cao nhất

$$ \lim_{x\to+\infty}\frac{3x^2-5x+2}{2x^2+x-1}=\frac{3}{2}. $$

### Dạng 4. L'Hôpital — chỉ dùng cho $\frac{0}{0}$ hoặc $\frac{\infty}{\infty}$

$$ \lim_{x\to 0}\frac{e^x-1-x}{x^2}\overset{\text{L'H}}{=}\lim_{x\to 0}\frac{e^x-1}{2x}=\frac{1}{2}. $$

> **Lỗi thường gặp:** dùng L'Hôpital cho tổng, ví dụ $\lim \frac{x+\sin x}{x}$. Hãy chia tử mẫu cho $x$ thay vì đạo hàm cả tổng.

### Dạng 5. Vô cùng bé tương đương

Khi $x\to 0$:

- $\sin x \sim x$, $\tan x \sim x$, $1-\cos x \sim \frac{x^2}{2}$
- $e^x-1 \sim x$, $\ln(1+x) \sim x$

$$ \lim_{x\to 0}\frac{1-\cos 3x}{x^2}=\lim_{x\to 0}\frac{\frac{9x^2}{2}}{x^2}=\frac{9}{2}. $$

### Dạng 6. Dãy số — nguyên lý kẹp & đơn điệu bị chặn

Với dãy cho bởi công thức truy hồi $u_{n+1}=f(u_n)$:

1. Dự đoán giới hạn $L$ từ phương trình $L=f(L)$.
2. Chứng minh dãy bị chặn (thường bằng quy nạp).
3. Chứng minh đơn điệu bằng dấu của $u_{n+1}-u_n$.

---

## Bài tập tự kiểm tra nhanh

| Bài | Giới hạn | Gợi ý |
| --- | --- | --- |
| 1 | $\lim\limits_{x\to 1}\dfrac{x^3-1}{x-1}$ | Phân tích hằng đẳng thức |
| 2 | $\lim\limits_{x\to 0}\dfrac{\sqrt{4+x}-2}{x}$ | Liên hợp |
| 3 | $\lim\limits_{x\to+\infty}\left(\sqrt{x^2+x}-x\right)$ | Liên hợp |
| 4 | $\lim\limits_{x\to 0}\dfrac{\ln(1+2x)}{x}$ | Vô cùng bé tương đương |

Đáp số: **1)** $3$ • **2)** $\frac{1}{4}$ • **3)** $\frac{1}{2}$ • **4)** $2$.`;

  const p3BodyV2 = String.raw`Cùng luyện 5 bài tích phân từng phần từ cơ bản đến nâng cao. Với mỗi bài, hãy xác định rõ **$u$** và **$dv$** trước khi áp dụng công thức

$$ \int u\,dv = uv - \int v\,du. $$

## Danh sách bài tập

1. $I_1 = \displaystyle\int x e^{x}\,dx$
2. $I_2 = \displaystyle\int x^2 \sin x\,dx$
3. $I_3 = \displaystyle\int x \ln x\,dx$
4. $I_4 = \displaystyle\int e^{x}\cos x\,dx$ — tích phân "vòng" kinh điển
5. $I_5 = \displaystyle\int_0^1 x \arctan x\,dx$ — kết hợp từng phần và đổi biến

## Yêu cầu

- Trình bày đủ các bước, ghi rõ hằng số $C$ với tích phân bất định.
- Với $I_5$, tính ra giá trị chính xác (không làm tròn).
- Có thể nộp nhiều cách giải khác nhau bên dưới. Đáp án đầy đủ đã được ghim để đối chiếu.

> **Mẹo chọn $u$:** ưu tiên theo thứ tự **Logarithm – Inverse trig – Algebraic – Trigonometric – Exponential** (LIATE).`;

  const p3BodyV1 = String.raw`Cùng luyện 4 bài tích phân từng phần cơ bản. Với mỗi bài, hãy xác định rõ **$u$** và **$dv$** trước khi áp dụng công thức

$$ \int u\,dv = uv - \int v\,du. $$

## Danh sách bài tập

1. $I_1 = \displaystyle\int x e^{x}\,dx$
2. $I_2 = \displaystyle\int x^2 \sin x\,dx$
3. $I_3 = \displaystyle\int x \ln x\,dx$
4. $I_4 = \displaystyle\int e^{x}\cos x\,dx$

## Yêu cầu

- Trình bày đủ các bước, ghi rõ hằng số $C$ với tích phân bất định.
- Có thể nộp nhiều cách giải khác nhau bên dưới.`;

  const p4Body = String.raw`> **Thời gian:** 90 phút • **Hình thức:** Tự luận • **Được sử dụng máy tính bỏ túi (không có CAS)**

**Câu 1 (2,0 điểm).** Tính giới hạn $\lim\limits_{x\to 0}\dfrac{e^x-1-x}{x^2}$.

**Câu 2 (2,0 điểm).** Tìm giá trị lớn nhất, giá trị nhỏ nhất của hàm số $f(x)=x+\sqrt{4-x^2}$ trên đoạn $[-2;2]$.

**Câu 3 (2,0 điểm).** Tính tích phân $I=\displaystyle\int_0^1 \frac{2x+1}{x^2+x+1}\,dx$.

**Câu 4 (2,0 điểm).** Xét sự hội tụ của chuỗi $\displaystyle\sum_{n=1}^{\infty}\frac{(-1)^{n+1}}{n}$ và tìm miền hội tụ của chuỗi lũy thừa $\displaystyle\sum_{n=0}^{\infty}\frac{(x-1)^n}{2^n(n+1)}$.

**Câu 5 (2,0 điểm).** Cho dãy số $u_n=\dfrac{(-1)^n}{n^2+1}$. Chứng minh rằng dãy $(u_n)$ hội tụ và tìm giới hạn.

---

**Thang điểm chi tiết:** mỗi câu 2,0 điểm; trình bày rõ lập luận được 0,5 điểm. Câu 4 và câu 5 là hai câu phân loại.`;

  const p5Body = String.raw`## Định nghĩa

Ma trận vuông $A$ cấp $n$ gọi là **chéo hóa được** nếu tồn tại ma trận khả nghịch $P$ và ma trận đường chéo $D$ sao cho

$$ A = P D P^{-1}. $$

Khi đó các phần tử trên đường chéo của $D$ là các trị riêng của $A$, còn các cột của $P$ là các vector riêng tương ứng.

## Tiêu chuẩn thực dụng

- Nếu $A$ có $n$ trị riêng phân biệt thì $A$ chéo hóa được (trên $\mathbb{C}$).
- Nếu trị riêng $\lambda$ có bội đại số $k$ thì cần bội hình học bằng $k$: $\dim E_\lambda = n - \operatorname{rank}(A-\lambda I) = k$.
- Tổng số vector riêng độc lập tuyến tính của tất cả các trị riêng bằng $n$ ⇔ $A$ chéo hóa được.

> Ma trận có trị riêng lặp **vẫn có thể** chéo hóa được (ví dụ $I_2$ hoặc ma trận đối xứng thực). Đừng kết luận vội chỉ vì phương trình đặc trưng có nghiệm kép.

## Ví dụ mẫu

Cho $A=\begin{pmatrix} 4 & 1 \\ 2 & 3 \end{pmatrix}$. Phương trình đặc trưng:

$$ \det(A-\lambda I)=(4-\lambda)(3-\lambda)-2=\lambda^2-7\lambda+10=(\lambda-5)(\lambda-2)=0. $$

- Với $\lambda_1=5$: $E_5=\operatorname{span}\{(1,1)^T\}$.
- Với $\lambda_2=2$: $E_2=\operatorname{span}\{(1,-2)^T\}$.

Vậy $P=\begin{pmatrix}1 & 1\\ 1 & -2\end{pmatrix}$, $D=\begin{pmatrix}5 & 0\\ 0 & 2\end{pmatrix}$ và $A=PDP^{-1}$.

## Quy trình 4 bước khi làm bài thi

1. Viết đa thức đặc trưng, tìm trị riêng và bội đại số.
2. Với mỗi trị riêng, giải $(A-\lambda I)x=0$ để tìm vector riêng.
3. Đếm số vector riêng độc lập tuyến tính. Nếu thiếu → **không chéo hóa được**.
4. Lập $P$ từ các vector riêng và $D$ từ các trị riêng tương ứng.`;

  const p6Body = String.raw`> **Thời gian:** 75 phút • **Hình thức:** Tự luận • **Không sử dụng tài liệu**

**Câu 1 (2,5 điểm).** Cho ma trận $A=\begin{pmatrix} 2 & -1 & 0 \\ 1 & 3 & 1 \\ 0 & 2 & -1 \end{pmatrix}$. Tính $\det(A)$ và tìm hạng của $A$.

**Câu 2 (2,5 điểm).** Giải hệ phương trình tuyến tính sau bằng phương pháp khử Gauss:

$$ \begin{cases} x+y+z=4 \\ 2x-y+z=3 \\ x+2y-z=1 \end{cases} $$

**Câu 3 (2,5 điểm).** Trong $\mathbb{R}^3$, cho các vector $u=(1,2,1)$, $v=(2,1,0)$, $w=(1,1,1)$.

a) Chứng minh $\{u,v,w\}$ là một cơ sở của $\mathbb{R}^3$.
b) Tìm tọa độ của $x=(3,3,2)$ trong cơ sở trên.

**Câu 4 (2,5 điểm).** Cho ma trận $A=\begin{pmatrix} 3 & 1 \\ 2 & 4 \end{pmatrix}$. Tìm trị riêng, vector riêng và chéo hóa $A$ (nếu được).`;

  const p7Body = String.raw`## Ôn nhanh công thức

Định luật Gauss dạng tích phân:

$$ \oint_S \vec{E}\cdot d\vec{A}=\frac{Q_{\text{trong}}}{\varepsilon_0}. $$

Chìa khóa để giải bài tập là **chọn mặt Gauss** sao cho $\vec{E}$ vuông góc hoặc song song với pháp tuyến và có độ lớn không đổi trên mặt đó.

## 5 bài tập

**Bài 1.** Mặt cầu bán kính $R$ tích điện đều $Q$ trên mặt. Tính cường độ điện trường tại điểm cách tâm một khoảng $r>R$ và $r<R$.

**Bài 2.** Quả cầu đặc bán kính $R$ tích điện đều với mật độ điện khối $\rho>0$. Tính $E(r)$ với $r<R$ và $r>R$.

**Bài 3.** Mặt phẳng rộng vô hạn tích điện đều mật độ $\sigma>0$. Tính cường độ điện trường tại một điểm cách mặt phẳng khoảng $h$.

**Bài 4.** Hai mặt phẳng song song, tích điện đều trái dấu với mật độ $+\sigma$ và $-\sigma$. Tính điện trường trong và ngoài hai mặt phẳng.

**Bài 5.** Dây dẫn thẳng dài vô hạn tích điện đều mật độ dài $\lambda>0$. Tính điện trường tại điểm cách dây khoảng $r$.

> **Yêu cầu:** vẽ hình, nêu rõ mặt Gauss và lập luận về phương, chiều của $\vec{E}$ trước khi tính.`;

  const p8Body = String.raw`## Đề bài

Cho $n$ món đồ, món thứ $i$ có khối lượng $w_i$ và giá trị $v_i$. Một chiếc túi có sức chứa tối đa $W$. Mỗi món đồ chỉ được chọn **tối đa một lần** (bài toán cái túi 0/1). Hãy chọn tập món đồ sao cho tổng khối lượng không vượt quá $W$ và tổng giá trị là lớn nhất.

## Định dạng input

- Dòng 1: hai số nguyên $n$ và $W$ $(1 \le n \le 1000,\ 1 \le W \le 1000)$.
- Dòng 2: $n$ số nguyên $w_1, w_2, \dots, w_n$.
- Dòng 3: $n$ số nguyên $v_1, v_2, \dots, v_n$.

## Định dạng output

- Dòng 1: tổng giá trị lớn nhất.
- Dòng 2: chỉ số các món đồ được chọn (theo thứ tự tăng dần), nếu có nhiều cách chọn thì in một cách bất kỳ.

## Ví dụ

~~~text
Input:
4 7
1 3 4 5
1 4 5 7

Output:
9
2 3
~~~

Giải thích: chọn món 2 (khối lượng 3, giá trị 4) và món 3 (khối lượng 4, giá trị 5) có tổng khối lượng $3+4=7$ và tổng giá trị $4+5=9$. Nếu chọn món 4 (khối lượng 5, giá trị 7) thì chỉ còn 2 kg, không thể chọn thêm món 2 hay món 3. ✓

## Yêu cầu

1. Xây dựng công thức truy hồi cho $dp[i][w]$ và giải thích ý nghĩa.
2. Cài đặt bằng Python hoặc C++ (có truy vết lời giải).
3. Tối ưu bộ nhớ xuống $O(W)$ và giải thích vì sao phải duyệt $w$ theo chiều giảm.`;

  const p9Body = String.raw`> **Thời gian:** 90 phút • **Hình thức:** Tự luận + viết mã giả • **Không sử dụng tài liệu**

**Câu 1 (2,0 điểm).** Phân tích độ phức tạp thời gian của thuật toán có hệ thức truy hồi

$$ T(n)=2T\left(\frac{n}{2}\right)+O(n),\qquad T(1)=O(1). $$

**Câu 2 (2,5 điểm).** Cho dãy khóa $[50, 30, 70, 20, 40, 60, 80, 35]$.

a) Dựng cây tìm kiếm nhị phân (BST) bằng cách chèn lần lượt các khóa.
b) Cho biết kết quả duyệt trung thứ tự (in-order).
c) Trình bày thao tác xóa nút có hai con (nút 30) và vẽ cây sau khi xóa.

**Câu 3 (2,5 điểm).** Cho đồ thị có hướng, trọng số không âm gồm các cạnh:

$A\to B: 4,\ A\to C: 2,\ C\to B: 1,\ B\to D: 5,\ C\to D: 8,\ C\to E: 10,\ D\to E: 2,\ D\to F: 6,\ E\to F: 3.$

Trình bày các bước chạy thuật toán Dijkstra từ đỉnh $A$ và cho biết đường đi ngắn nhất từ $A$ đến $F$.

**Câu 4 (3,0 điểm).** Cho hai xâu $X=\text{"ABCBDAB"}$ và $Y=\text{"BDCABA"}$.

a) Xây dựng bảng quy hoạch động tìm dãy con chung dài nhất (LCS).
b) Cho biết độ dài LCS và truy vết một dãy con chung dài nhất.
c) Nêu độ phức tạp thời gian và bộ nhớ của thuật toán.`;

  const p10Body = String.raw`> **Lưu ý:** Đề nội bộ lớp K65, vui lòng không chia sẻ ra ngoài nhóm.

**Câu 1 (3,0 điểm).** Tính $\lim\limits_{x\to 1}\dfrac{\sqrt{x+3}-2}{x-1}$.

**Câu 2 (3,5 điểm).** Cho hàm số $y=\dfrac{2x-1}{x+1}$ có đồ thị $(C)$.

a) Tìm các khoảng đồng biến, nghịch biến và tiệm cận của $(C)$.
b) Viết phương trình tiếp tuyến của $(C)$ tại giao điểm với trục tung.

**Câu 3 (3,5 điểm).** Tính $I=\displaystyle\int_0^{\pi/2} x\sin x\,dx$.`;

  const p11Body = String.raw`## 6 lỗi sai thường gặp khi tính giới hạn

1. **Không kiểm tra dạng vô định** đã rồi mới dùng L'Hôpital. Luôn thay giá trị vào trước.
2. **Dùng L'Hôpital cho tổng**: quy tắc chỉ áp dụng cho $\frac{f(x)}{g(x)}$. Với $\frac{x+\sin x}{x}$, hãy chia từng hạng tử cho $x$.
3. **Quên đổi cận** khi tích phân từng phần có cận: $\int_a^b u\,dv = [uv]_a^b - \int_a^b v\,du$.
4. **Kết luận cực trị** mà không xét dấu đạo hàm (hoặc không lập bảng biến thiên).
5. **Nhầm $\sqrt{x^2}=|x|$**: khi $x\to -\infty$ thì $\sqrt{x^2}=-x$, không phải $x$.
6. **Quên điều kiện của tiêu chuẩn so sánh** khi xét chuỗi số dương.

> Ghi chú cá nhân — tự tổng hợp sau buổi ôn tập tuần 4.`;

  const p12Body = String.raw`Tài liệu tóm tắt lý thuyết và bài tập tự luyện phục vụ kỳ thi giữa kỳ Giải tích 1.

## Nội dung dự kiến

- Giới hạn hàm số: các dạng vô định và quy tắc L'Hôpital.
- Đạo hàm, vi phân và ứng dụng hình học.
- Tích phân bất định, tích phân xác định và ứng dụng tính diện tích.
- 20 bài tập trắc nghiệm có đáp án.

Mình đang biên soạn tiếp phần lời giải chi tiết, mong được mọi người góp ý.`;

  const p13Body = String.raw`Mình tổng hợp file công thức Giải tích 1 "cực ngắn" cho mọi người ôn thi giữa kỳ.

- Giới hạn: 12 công thức
- Đạo hàm: bảng đạo hàm đầy đủ
- Tích phân: bảng nguyên hàm mở rộng

Ai cần thì nhắn tin riêng để nhận file nhé, mình gửi miễn phí.`;

  const s1Body = String.raw`## Câu 1 (2,0 điểm)

**a)** Nhân lượng liên hợp:

$$ \lim_{x\to 0}\frac{\sqrt{1+2x}-1}{x}=\lim_{x\to 0}\frac{(1+2x)-1}{x\left(\sqrt{1+2x}+1\right)}=\lim_{x\to 0}\frac{2}{\sqrt{1+2x}+1}=1. $$

**b)** Chia cả tử và mẫu cho $x^2$:

$$ \lim_{x\to+\infty}\frac{3x^2-5x+2}{2x^2+x-1}=\lim_{x\to+\infty}\frac{3-\frac{5}{x}+\frac{2}{x^2}}{2+\frac{1}{x}-\frac{1}{x^2}}=\frac{3}{2}. $$

## Câu 2 (2,0 điểm)

**a)** $f'(x)=3x^2-6x=3x(x-2)$. Dấu của $f'(x)$:

| Khoảng | $(-\infty;0)$ | $(0;2)$ | $(2;+\infty)$ |
| --- | :---: | :---: | :---: |
| $f'(x)$ | $+$ | $-$ | $+$ |
| $f(x)$ | đồng biến | nghịch biến | đồng biến |

Hàm số đạt cực đại tại $x=0$ với $y_{CĐ}=f(0)=2$; đạt cực tiểu tại $x=2$ với $y_{CT}=f(2)=-2$.

**b)** $f'(2)=3\cdot 2\cdot(2-2)=0$, $f(2)=-2$. Tiếp tuyến tại $x_0=2$:

$$ y=f'(2)(x-2)+f(2)=-2. $$

## Câu 3 (3,0 điểm)

Đặt $u=x$, $dv=e^{2x}dx$. Khi đó $du=dx$, $v=\frac{1}{2}e^{2x}$. Áp dụng công thức tích phân từng phần:

$$ I=\left[\frac{x}{2}e^{2x}\right]_0^1-\int_0^1\frac{1}{2}e^{2x}\,dx=\frac{e^2}{2}-\left[\frac{1}{4}e^{2x}\right]_0^1=\frac{e^2}{2}-\frac{e^2-1}{4}=\frac{e^2+1}{4}. $$

**Kiểm tra:** $\left(\frac{1}{4}e^{2x}(2x-1)\right)'=\frac{1}{4}\left(2e^{2x}(2x-1)+2e^{2x}\right)=x e^{2x}$. ✓

## Câu 4 (3,0 điểm)

**a)** Bằng quy nạp, chứng minh $1\le u_n<2$ với mọi $n\ge 1$. Thật vậy, $u_1=1$ đúng. Nếu $1\le u_n<2$ thì $1\le \frac{u_n+2}{2}<\frac{4}{2}=2$, nên $u_{n+1}\in[1;2)$.

Xét hiệu:

$$ u_{n+1}-u_n=\frac{u_n+2}{2}-u_n=\frac{2-u_n}{2}>0. $$

Vậy $(u_n)$ tăng và bị chặn trên bởi $2$, do đó hội tụ (tính chất của dãy đơn điệu bị chặn).

**b)** Vì $(u_n)$ hội tụ, đặt $L=\lim u_n$. Chuyển giới hạn qua hệ thức truy hồi:

$$ L=\frac{L+2}{2}\iff 2L=L+2\iff L=2. $$

**c)** Với $n=1$: $2-\frac{1}{2^0}=1=u_1$. Giả sử $u_k=2-\frac{1}{2^{k-1}}$. Khi đó:

$$ u_{k+1}=\frac{u_k+2}{2}=\frac{\left(2-\frac{1}{2^{k-1}}\right)+2}{2}=2-\frac{1}{2^k}. $$

Theo nguyên lý quy nạp, $u_n=2-\frac{1}{2^{n-1}}$ với mọi $n\ge 1$.`;

  const s2Body = String.raw`Mình làm theo hướng ngắn gọn, ưu tiên các bước biến đổi để kịp giờ phòng thi.

**Câu 1a.** Khi $x\to 0$, $\sqrt{1+2x}-1 \sim \frac{2x}{2}=x$, nên giới hạn bằng $1$.

**Câu 1b.** Bậc tử bằng bậc mẫu bằng $2$, hệ số dẫn đầu là $3$ và $2$, nên giới hạn bằng $\frac{3}{2}$.

**Câu 2a.** $f'(x)=3x(x-2)$. Lập bảng xét dấu: hàm đồng biến trên $(-\infty;0)$ và $(2;+\infty)$, nghịch biến trên $(0;2)$. Cực đại $(0;2)$, cực tiểu $(2;-2)$.

**Câu 3.** Mình trình bày đầy đủ trong ảnh đính kèm. Chốt kết quả $I=\frac{e^2+1}{4}$.

**Câu 4c.** Dùng quy nạp: $u_{k+1}=\frac{2-\frac{1}{2^{k-1}}+2}{2}=2-\frac{1}{2^k}$, khớp với công thức cần chứng minh.`;

  const s3Body = String.raw`**Câu 1b.** Chia tử và mẫu cho $x^2$: $\frac{3-5/x+2/x^2}{2+1/x-1/x^2}\to \frac{3}{2}$.

**Câu 2.** $f'(x)=3x(x-2)$.

- $f$ đồng biến trên $(-\infty;0)$ và $(2;+\infty)$.
- $f$ nghịch biến trên $(0;2)$.
- Cực đại tại $x=0$, $y=2$; cực tiểu tại $x=2$, $y=-2$.
- Tiếp tuyến tại $x_0=2$: vì $f'(2)=0$ nên $y=-2$.

**Câu 4a (tóm tắt).** Ta có $u_n<2$ theo quy nạp, nên $u_{n+1}-u_n=\frac{2-u_n}{2}>0$. Dãy tăng, bị chặn trên bởi $2$, suy ra hội tụ.`;

  const s4Body = String.raw`## Đáp án 5 bài tích phân từng phần

### Bài 1

$$ I_1=\int x e^x\,dx=\int x\,d(e^x)=x e^x-\int e^x\,dx=(x-1)e^x+C. $$

### Bài 2 — từng phần hai lần

Đặt $u=x^2$, $dv=\sin x\,dx$:

$$ I_2=-x^2\cos x+2\int x\cos x\,dx. $$

Tiếp tục với $\int x\cos x\,dx = x\sin x+\cos x$, ta được

$$ I_2=-x^2\cos x+2x\sin x+2\cos x+C. $$

### Bài 3

Đặt $u=\ln x$, $dv=x\,dx$:

$$ I_3=\frac{x^2}{2}\ln x-\frac{1}{2}\int x\,dx=\frac{x^2}{2}\ln x-\frac{x^2}{4}+C. $$

### Bài 4 — tích phân vòng

Đặt $J=\int e^x\cos x\,dx$. Từng phần hai lần đưa về phương trình $J=e^x\sin x+ e^x\cos x-J$, suy ra

$$ I_4=\frac{e^x(\sin x+\cos x)}{2}+C. $$

### Bài 5

Đặt $u=\arctan x$, $dv=x\,dx$:

$$ I_5=\left[\frac{x^2}{2}\arctan x\right]_0^1-\frac{1}{2}\int_0^1\frac{x^2}{1+x^2}\,dx=\frac{\pi}{8}-\frac{1}{2}\int_0^1\left(1-\frac{1}{1+x^2}\right)dx. $$

Do $\int_0^1\frac{dx}{1+x^2}=\frac{\pi}{4}$, ta có

$$ I_5=\frac{\pi}{8}-\frac{1}{2}\left(1-\frac{\pi}{4}\right)=\frac{\pi}{4}-\frac{1}{2}. $$

> **Đối chiếu nhanh:** $I_1=(x-1)e^x+C$, $I_2=(-x^2+2)\cos x+2x\sin x+C$, $I_3=\frac{x^2}{2}\ln x-\frac{x^2}{4}+C$, $I_4=\frac{e^x}{2}(\sin x+\cos x)+C$, $I_5=\frac{\pi}{4}-\frac{1}{2}$.`;

  const s4OldBody = String.raw`## Đáp án 4 bài đầu

- $I_1=(x-1)e^x+C$
- $I_2=-x^2\cos x+2x\sin x+2\cos x+C$
- $I_3=\frac{x^2}{2}\ln x-\frac{x^2}{4}+C$
- $I_4=\frac{e^x(\sin x+\cos x)}{2}+C$

(Mình sẽ bổ sung bài 5 sau khi kiểm tra lại.)`;

  const s5Body = String.raw`Mình góp thêm hai cách xử lý nhanh cho bài 3 và bài 5.

**Bài 3.** Đặt $u=\ln x$, $dv=x\,dx$ như đáp án chuẩn là nhanh nhất. Nếu đặt ngược lại $u=x$, $dv=\ln x\,dx$ sẽ phức tạp hơn vì phải biết nguyên hàm của $\ln x$.

**Bài 4.** Có thể dùng công thức Euler: $\cos x=\operatorname{Re}(e^{ix})$, khi đó

$$ \int e^x\cos x\,dx=\operatorname{Re}\int e^{(1+i)x}\,dx=\operatorname{Re}\frac{e^{(1+i)x}}{1+i}=\frac{e^x(\sin x+\cos x)}{2}+C. $$

**Bài 5.** Sau khi từng phần, dùng phép chia đa thức:

$$ \frac{x^2}{1+x^2}=1-\frac{1}{1+x^2}, $$

rồi thay cận sẽ ra ngay $\frac{\pi}{4}-\frac{1}{2}$.`;

  const s6Body = String.raw`## Câu 1 (2,0 điểm)

Dạng $\frac{0}{0}$. Dùng L'Hôpital hai lần:

$$ \lim_{x\to 0}\frac{e^x-1-x}{x^2}=\lim_{x\to 0}\frac{e^x-1}{2x}=\lim_{x\to 0}\frac{e^x}{2}=\frac{1}{2}. $$

## Câu 2 (2,0 điểm)

Tập xác định $D=[-2;2]$. Với $x\in(-2;2)$:

$$ f'(x)=1-\frac{x}{\sqrt{4-x^2}}. $$

$f'(x)=0\iff \sqrt{4-x^2}=x\iff x=\sqrt{2}$ (nhận; $x=-\sqrt{2}$ loại vì $\sqrt{4-x^2}\ge 0$).

Ta có $f(-2)=-2$, $f(2)=2$, $f(\sqrt{2})=2\sqrt{2}$. Vậy $\max_{[-2;2]} f=2\sqrt{2}$ tại $x=\sqrt{2}$, $\min_{[-2;2]} f=-2$ tại $x=-2$.

## Câu 3 (2,0 điểm)

Nhận xét $(x^2+x+1)'=2x+1$, do đó

$$ I=\int_0^1\frac{d(x^2+x+1)}{x^2+x+1}=\left[\ln(x^2+x+1)\right]_0^1=\ln 3-\ln 1=\ln 3. $$

## Câu 4 (2,0 điểm)

- Chuỗi $\sum \frac{(-1)^{n+1}}{n}$ hội tụ theo tiêu chuẩn Leibniz: $\frac{1}{n}$ giảm về $0$. Chuỗi giá trị tuyệt đối $\sum \frac{1}{n}$ phân kỳ, nên chuỗi hội tụ **có điều kiện**.
- Với chuỗi lũy thừa, đặt $t=x-1$: $\sum \frac{t^n}{2^n(n+1)}$. Bán kính hội tụ $R=2$ (hoặc dùng tỉ số: $\lim \frac{a_{n+1}}{a_n}=\frac{1}{2}$). Tại $t=2$: $\sum \frac{1}{n+1}$ phân kỳ. Tại $t=-2$: $\sum \frac{(-1)^n}{n+1}$ hội tụ theo Leibniz. Vậy miền hội tụ là $x\in[-1;3)$.

## Câu 5 (2,0 điểm)

Ta có $0\le |u_n|=\frac{1}{n^2+1}\le \frac{1}{n^2}\to 0$. Theo nguyên lý kẹp, $\lim u_n=0$. Vậy dãy hội tụ về $0$.`;

  const s7Body = String.raw`**Câu 4b — phần mình làm chắc chắn nhất:**

Đặt $t=x-1$, chuỗi trở thành $\sum_{n=0}^{\infty}\frac{t^n}{2^n(n+1)}$. Áp dụng công thức Cauchy–Hadamard hoặc tiêu chuẩn tỉ số:

$$ \lim_{n\to\infty}\left|\frac{a_{n+1}}{a_n}\right|=\lim_{n\to\infty}\frac{2^n(n+1)}{2^{n+1}(n+2)}=\frac{1}{2}\implies R=2. $$

Khoảng hội tụ $|t|<2\iff -1<x<3$.

- Tại $x=3$: chuỗi $\sum \frac{1}{n+1}$ phân kỳ (so sánh với $\frac{1}{n}$).
- Tại $x=-1$: chuỗi $\sum \frac{(-1)^n}{n+1}$ hội tụ theo tiêu chuẩn Leibniz.

Vậy miền hội tụ là $[-1;3)$.`;

  const s8Body = String.raw`## Quy trình chuẩn để chéo hóa

Cho $A=\begin{pmatrix}4&1\\2&3\end{pmatrix}$ như trong bài lý thuyết.

**Bước 1 — Trị riêng.** $\det(A-\lambda I)=(4-\lambda)(3-\lambda)-2=(\lambda-5)(\lambda-2)$. Hai trị riêng phân biệt $\lambda_1=5$, $\lambda_2=2$, nên chắc chắn chéo hóa được.

**Bước 2 — Vector riêng.**

- $\lambda_1=5$: $(A-5I)x=0\Rightarrow \begin{pmatrix}-1&1\\2&-2\end{pmatrix}\begin{pmatrix}x_1\\x_2\end{pmatrix}=0\Rightarrow x_1=x_2$. Chọn $v_1=(1,1)^T$.
- $\lambda_2=2$: $(A-2I)x=0\Rightarrow \begin{pmatrix}2&1\\2&1\end{pmatrix}x=0\Rightarrow 2x_1+x_2=0$. Chọn $v_2=(1,-2)^T$.

**Bước 3 — Lập $P$, $D$.**

$$ P=\begin{pmatrix}1&1\\1&-2\end{pmatrix},\qquad D=\begin{pmatrix}5&0\\0&2\end{pmatrix}. $$

**Bước 4 — Kiểm tra.** $P^{-1}=\frac{1}{-3}\begin{pmatrix}-2&-1\\-1&1\end{pmatrix}=\frac{1}{3}\begin{pmatrix}2&1\\1&-1\end{pmatrix}$, và $PDP^{-1}=\begin{pmatrix}4&1\\2&3\end{pmatrix}=A$. ✓

## Phản ví dụ quan trọng

$B=\begin{pmatrix}1&1\\0&1\end{pmatrix}$ có trị riêng $\lambda=1$ bội $2$, nhưng

$$ \dim E_1=\dim\ker(B-I)=\dim\ker\begin{pmatrix}0&1\\0&0\end{pmatrix}=1<2. $$

Vậy $B$ **không chéo hóa được** dù chỉ có một trị riêng. Khi làm bài, luôn đếm số vector riêng độc lập tuyến tính.`;

  const s9Body = String.raw`## Câu 1 (2,5 điểm)

Khai triển theo hàng 1:

$$ \det(A)=2\begin{vmatrix}3&1\\2&-1\end{vmatrix}-(-1)\begin{vmatrix}1&1\\0&-1\end{vmatrix}+0=2(-3-2)+1(-1-0)=-11. $$

Vì $\det(A)=-11\ne 0$, ma trận $A$ khả nghịch, do đó $\operatorname{rank}(A)=3$.

## Câu 2 (2,5 điểm)

Ma trận bổ sung:

$$ \left(\begin{array}{ccc|c}1&1&1&4\\2&-1&1&3\\1&2&-1&1\end{array}\right)\xrightarrow[R_3\leftarrow R_3-R_1]{R_2\leftarrow R_2-2R_1}\left(\begin{array}{ccc|c}1&1&1&4\\0&-3&-1&-5\\0&1&-2&-3\end{array}\right). $$

Đổi chỗ $R_2,R_3$ rồi khử tiếp:

$$ \left(\begin{array}{ccc|c}1&1&1&4\\0&1&-2&-3\\0&0&-7&-14\end{array}\right)\Rightarrow z=2,\ y=1,\ x=1. $$

Nghiệm duy nhất $(x,y,z)=(1,1,2)$.

## Câu 3 (2,5 điểm)

**a)** Lập ma trận với các cột là $u,v,w$:

$$ \det\begin{pmatrix}1&2&1\\2&1&1\\1&0&1\end{pmatrix}=1(1-0)-2(2-1)+1(0-1)=-2\ne 0. $$

Ba vector độc lập tuyến tính trong $\mathbb{R}^3$ nên là một cơ sở.

**b)** Giải $a u+b v+c w=x$:

$$ \begin{cases}a+2b+c=3\\2a+b+c=3\\a+c=2\end{cases}\Rightarrow a=b=\frac{1}{2},\ c=\frac{3}{2}. $$

Vậy $[x]_{\{u,v,w\}}=\left(\frac{1}{2};\frac{1}{2};\frac{3}{2}\right)$.

## Câu 4 (2,5 điểm)

$$ \det(A-\lambda I)=(3-\lambda)(4-\lambda)-2=\lambda^2-7\lambda+10=(\lambda-5)(\lambda-2). $$

- $\lambda_1=5$: $(A-5I)x=0\Rightarrow -2x_1+x_2=0$, chọn $v_1=(1,2)^T$.
- $\lambda_2=2$: $(A-2I)x=0\Rightarrow x_1+x_2=0$, chọn $v_2=(1,-1)^T$.

Do có hai trị riêng phân biệt, $A$ chéo hóa được với

$$ P=\begin{pmatrix}1&1\\2&-1\end{pmatrix},\qquad D=\begin{pmatrix}5&0\\0&2\end{pmatrix}. $$`;

  const s10Body = String.raw`Mình xin bổ sung cách trình bày gọn cho câu 3 và câu 4.

**Câu 3b.** Từ hệ phương trình tọa độ, trừ phương trình thứ nhất cho phương trình thứ ba:

$$ (a+2b+c)-(a+c)=3-2\Rightarrow 2b=1\Rightarrow b=\frac{1}{2}. $$

Trừ phương trình thứ hai cho phương trình thứ nhất: $a-b=0\Rightarrow a=\frac{1}{2}$, suy ra $c=2-a=\frac{3}{2}$.

**Câu 4.** Có thể tính nhanh bằng vết và định thức: $\operatorname{tr}(A)=7$, $\det(A)=10$, nên $\lambda_1+\lambda_2=7$, $\lambda_1\lambda_2=10$, suy ra $\lambda\in\{5;2\}$. Vector riêng:

- $\lambda=5$: $A-5I=\begin{pmatrix}-2&1\\2&-1\end{pmatrix}$ → $v_1=(1,2)^T$.
- $\lambda=2$: $A-2I=\begin{pmatrix}1&1\\2&2\end{pmatrix}$ → $v_2=(1,-1)^T$.

Vậy $A=PDP^{-1}$ với $P=\begin{pmatrix}1&1\\2&-1\end{pmatrix}$, $D=\operatorname{diag}(5,2)$.`;

  const s11Body = String.raw`## Bài 1 — Mặt cầu tích điện đều trên mặt

- Với $r>R$: chọn mặt Gauss là mặt cầu bán kính $r$. $E\cdot 4\pi r^2=\frac{Q}{\varepsilon_0}\Rightarrow E=\frac{Q}{4\pi\varepsilon_0 r^2}$.
- Với $r<R$: điện tích trong mặt Gauss bằng $0$, nên $E=0$.

## Bài 2 — Quả cầu đặc

- Với $r>R$: $E=\frac{Q}{4\pi\varepsilon_0 r^2}$ với $Q=\frac{4}{3}\pi R^3\rho$.
- Với $r<R$: $Q_{\text{trong}}=\rho\cdot\frac{4}{3}\pi r^3$, nên

$$ E(r)=\frac{\rho r}{3\varepsilon_0}. $$

## Bài 3 — Mặt phẳng vô hạn

Chọn mặt Gauss hình trụ hai đáy song song với mặt phẳng. $2EA=\frac{\sigma A}{\varepsilon_0}\Rightarrow E=\frac{\sigma}{2\varepsilon_0}$, hướng ra xa mặt phẳng nếu $\sigma>0$.

## Bài 4 — Hai mặt phẳng trái dấu

- Trong hai mặt phẳng: hai điện trường cùng chiều, $E=\frac{\sigma}{\varepsilon_0}$.
- Ngoài hai mặt phẳng: hai điện trường triệt tiêu, $E=0$.

## Bài 5 — Dây dài vô hạn

Chọn mặt Gauss hình trụ đồng trục bán kính $r$, chiều dài $L$: $E\cdot 2\pi r L=\frac{\lambda L}{\varepsilon_0}\Rightarrow E=\frac{\lambda}{2\pi\varepsilon_0 r}$.`;

  const s12Body = String.raw`## 1. Công thức truy hồi

Gọi $dp[i][w]$ là giá trị lớn nhất khi xét $i$ món đầu tiên với sức chứa $w$.

- Cơ sở: $dp[0][w]=0$ với mọi $w$.
- Nếu $w_i>w$: $dp[i][w]=dp[i-1][w]$.
- Ngược lại:

$$ dp[i][w]=\max\big(dp[i-1][w],\ dp[i-1][w-w_i]+v_i\big). $$

Kết quả là $dp[n][W]$. Độ phức tạp $O(nW)$ thời gian, $O(nW)$ bộ nhớ.

## 2. Cài đặt Python (2 chiều + truy vết)

~~~python
def knapsack(weights, values, W):
    n = len(weights)
    dp = [[0] * (W + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        wi, vi = weights[i - 1], values[i - 1]
        for w in range(W + 1):
            dp[i][w] = dp[i - 1][w]
            if w >= wi:
                dp[i][w] = max(dp[i][w], dp[i - 1][w - wi] + vi)

    chosen = []
    w = W
    for i in range(n, 0, -1):
        if dp[i][w] != dp[i - 1][w]:
            chosen.append(i)
            w -= weights[i - 1]
    chosen.reverse()
    return dp[n][W], chosen
~~~

## 3. Vì sao duyệt $w$ giảm khi dùng 1 chiều?

Khi nén còn $dp[w]$ và duyệt $w$ từ $W$ xuống $w_i$, giá trị $dp[w-w_i]$ vẫn thuộc **lớp $i-1$** (chưa bị cập nhật bởi món $i$), nên mỗi món chỉ được chọn một lần. Nếu duyệt tăng, món $i$ có thể bị chọn lặp lại (bài toán cái túi không giới hạn).`;

  const s13Body = String.raw`## Tối ưu bộ nhớ xuống $O(W)$

~~~python
def knapsack_1d(weights, values, W):
    dp = [0] * (W + 1)
    for wi, vi in zip(weights, values):
        for w in range(W, wi - 1, -1):
            dp[w] = max(dp[w], dp[w - wi] + vi)
    return dp[W]
~~~

**Giải thích:** duyệt $w$ giảm đảm bảo $dp[w-w_i]$ chưa được cập nhật trong vòng lặp của món hiện tại. Thời gian $O(nW)$, bộ nhớ $O(W)$.

**Lưu ý:** nếu $w_i>W$ thì vòng lặp trong không chạy, món đó bị bỏ qua — đúng với ý nghĩa bài toán. Nếu cần truy vết với bộ nhớ $O(W)$, có thể dùng mảng bit hoặc chia để trị; trong phạm vi $n,W\le 1000$ thì bảng 2 chiều $O(nW)$ là đủ và dễ cài đặt.`;

  const s14Body = String.raw`## Câu 1 (2,0 điểm)

Vẽ cây đệ quy: mỗi tầng có tổng chi phí $cn$, cây có $\log_2 n$ tầng, nên

$$ T(n)=O(n\log n). $$

Đây là độ phức tạp của merge sort / quick sort trường hợp tốt.

## Câu 2 (2,5 điểm)

**a)** Chèn lần lượt:

~~~text
          50
        /    \
      30      70
     /  \    /  \
   20   40  60  80
         \
          35
~~~

**b)** Duyệt trung thứ tự: $20, 30, 35, 40, 50, 60, 70, 80$ (dãy tăng dần).

**c)** Xóa nút 30 có hai con: thay bằng phần tử lớn nhất của cây con trái (nút 20) hoặc nhỏ nhất của cây con phải (nút 35). Nếu thay bằng **nút 20** (predecessor), cây sau khi xóa:

~~~text
          50
        /    \
      20      70
        \    /  \
        40  60  80
       /
      35
~~~

## Câu 3 (2,5 điểm)

Khởi tạo $d(A)=0$, các đỉnh còn lại $\infty$. Mỗi bước chọn đỉnh chưa xử lý có $d$ nhỏ nhất:

| Bước | Đỉnh chốt | Cập nhật |
| --- | --- | --- |
| 1 | $A(0)$ | $d(B)=4,\ d(C)=2$ |
| 2 | $C(2)$ | $d(B)=\min(4,2+1)=3,\ d(D)=10,\ d(E)=12$ |
| 3 | $B(3)$ | $d(D)=\min(10,3+5)=8$ |
| 4 | $D(8)$ | $d(F)=14,\ d(E)=\min(12,8+2)=10$ |
| 5 | $E(10)$ | $d(F)=\min(14,10+3)=13$ |
| 6 | $F(13)$ | xong |

Đường đi ngắn nhất $A\to F$: $A\to C\to B\to D\to E\to F$ với tổng trọng số $2+1+5+2+3=13$.

## Câu 4 (3,0 điểm)

**a)** Bảng LCS (hàng là $X$, cột là $Y$):

| | ∅ | B | D | C | A | B | A |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| ∅ | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| A | 0 | 0 | 0 | 0 | 1 | 1 | 1 |
| B | 0 | 1 | 1 | 1 | 1 | 2 | 2 |
| C | 0 | 1 | 1 | 2 | 2 | 2 | 2 |
| B | 0 | 1 | 1 | 2 | 2 | 3 | 3 |
| D | 0 | 1 | 2 | 2 | 2 | 3 | 3 |
| A | 0 | 1 | 2 | 2 | 3 | 3 | 4 |
| B | 0 | 1 | 2 | 2 | 3 | 4 | 4 |

**b)** Độ dài LCS là $4$. Truy vết một dãy con chung dài nhất: **BCBA** (hoặc BCAB, BDAB).

**c)** Thời gian $O(mn)$, bộ nhớ $O(mn)$; có thể tối ưu bộ nhớ còn $O(\min(m,n))$ nếu chỉ cần độ dài.`;

  const s15Body = String.raw`**Câu 1.** Nhân liên hợp:

$$ \lim_{x\to 1}\frac{\sqrt{x+3}-2}{x-1}=\lim_{x\to 1}\frac{x-1}{(x-1)(\sqrt{x+3}+2)}=\frac{1}{4}. $$

**Câu 2.** $y'=\frac{3}{(x+1)^2}>0$ với mọi $x\ne -1$, nên hàm số đồng biến trên $(-\infty;-1)$ và $(-1;+\infty)$. Tiệm cận đứng $x=-1$, tiệm cận ngang $y=2$.

Giao với trục tung: $x=0\Rightarrow y=-1$. Hệ số góc tiếp tuyến $y'(0)=3$, nên tiếp tuyến là $y=3x-1$.

**Câu 3.** Đặt $u=x$, $dv=\sin x\,dx\Rightarrow du=dx$, $v=-\cos x$:

$$ I=\left[-x\cos x\right]_0^{\pi/2}+\int_0^{\pi/2}\cos x\,dx=0+\left[\sin x\right]_0^{\pi/2}=1. $$`;

  const commentBodies = {
    c1: String.raw`Cho mình hỏi ở câu 2b, tại $x_0=2$ thì hệ số góc tiếp tuyến bằng $f'(2)=0$ đúng không ạ? Nếu vậy tiếp tuyến nằm ngang phải không?`,
    c2: String.raw`Đúng rồi em. $f'(2)=3\cdot 2\cdot(2-2)=0$ và $f(2)=-2$, nên tiếp tuyến là đường thẳng nằm ngang $y=-2$. Em chú ý ghi rõ cả hai bước tính $f'(x_0)$ và $f(x_0)$ để không mất điểm trình bày nhé.`,
    c3: String.raw`Câu 4c có thể làm bằng quy nạp rất gọn: giả sử $u_k=2-\frac{1}{2^{k-1}}$, thay vào hệ thức truy hồi là ra ngay $u_{k+1}=2-\frac{1}{2^k}$.`,
    c4: String.raw`Cách trình bày câu 3 rất rõ, phần kiểm tra lại bằng đạo hàm ở cuối làm mình nhớ lâu hơn hẳn. Cảm ơn anh!`,
    c5: String.raw`Ở câu 4b, đoạn giải phương trình $L=\frac{L+2}{2}$ nên ghi rõ "vì dãy hội tụ nên tồn tại giới hạn hữu hạn $L$" trước khi chuyển giới hạn qua hai vế.`,
    c6: String.raw`Ảnh chụp nét quá, phần kiểm tra lại kết quả câu 3 thuyết phục. Mình sẽ thử làm theo cách này trong bài kiểm tra 15 phút.`,
    c7: String.raw`Bài 4 có cần đặt $t=\cos x$ trước khi tích phân từng phần không ạ? Mình làm trực tiếp hai lần thì thấy hơi rối dấu.`,
    c8: String.raw`Không cần đổi biến đâu em. Cứ đặt $u=e^x$, $dv=\cos x\,dx$ rồi từng phần hai lần, sau đó đưa về phương trình $J = \dots - J$ để giải ra $J$.`,
    c9: String.raw`Cách tối ưu 1 chiều này mình mới học, đọc giải thích "duyệt giảm để không dùng lại món" mới thấy dễ hiểu.`,
    c10: String.raw`Đáp án câu 4b mình ra $(-1;3)$ nhưng quên xét điểm $x=3$, may quá đọc lại mới thấy chuỗi phân kỳ tại đó.`,
    c11: String.raw`Bạn nào cần tài liệu giải sẵn ib mình nhé, giá rất rẻ, có đủ đề giữa kỳ và cuối kỳ 🎁`,
    c12: String.raw`Cảm ơn mod đã ghim đáp án, phần bảng LCS nhìn vào là nhớ cách truy vết luôn.`,
  };

  // --- Ghi dữ liệu ---------------------------------------------------------
  await db.tx(async (tx) => {
    for (const u of Object.values(users)) {
      await insertRow(tx, 'users', {
        id: u.id,
        email: u.email,
        password_hash: u.password_hash,
        display_name: u.display_name,
        bio: u.bio,
        role: u.role,
        reputation: u.reputation,
        created_at: ago(30),
        updated_at: ago(1),
      });
    }

    // Groups
    await insertRow(tx, 'groups', {
      id: g1, name: 'K65 – Giải tích 1 (CLC)', slug: 'k65-giai-tich-1-clc',
      description: 'Nhóm học nội bộ lớp K65: đề ôn tập, thắc mắc và bài giải trước mỗi kỳ thi.',
      owner_id: users.an.id, created_at: ago(20),
    });
    await insertRow(tx, 'groups', {
      id: g2, name: 'Ôn thi Giải tích 1 – HK1', slug: 'on-thi-giai-tich-1-hk1',
      description: 'Cùng nhau ôn tập Giải tích 1 trước kỳ thi giữa kỳ.',
      owner_id: users.linh.id, created_at: ago(10),
    });
    const memberships: Array<[string, string, string]> = [
      [g1, users.an.id, 'owner'], [g1, users.linh.id, 'member'], [g1, users.duc.id, 'member'], [g1, users.mod.id, 'member'],
      [g2, users.linh.id, 'owner'], [g2, users.an.id, 'member'],
    ];
    for (const [groupId, userId, role] of memberships) {
      await insertRow(tx, 'group_members', { group_id: groupId, user_id: userId, role, joined_at: ago(15) });
    }

    // Subjects
    const subjectDefs = [
      { id: subjectIds.gt, name: 'Giải tích 1', slug: 'giai-tich-1', color: '#2457d6', icon: 'integral', sort_order: 1, description: 'Giới hạn, đạo hàm, tích phân và chuỗi — nền tảng giải tích cho sinh viên năm nhất.' },
      { id: subjectIds.dstt, name: 'Đại số tuyến tính', slug: 'dai-so-tuyen-tinh', color: '#0f8a7a', icon: 'matrix', sort_order: 2, description: 'Ma trận, hệ phương trình, không gian vector và trị riêng.' },
      { id: subjectIds.vl, name: 'Vật lý đại cương', slug: 'vat-ly-dai-cuong', color: '#d9480f', icon: 'atom', sort_order: 3, description: 'Cơ học, điện từ và nhiệt học qua bài tập có lời giải.' },
      { id: subjectIds.ctdl, name: 'Cấu trúc dữ liệu & Giải thuật', slug: 'cau-truc-du-lieu-giai-thuat', color: '#6d3fc0', icon: 'binary', sort_order: 4, description: 'Phân tích thuật toán, cấu trúc dữ liệu, đồ thị và quy hoạch động.' },
      { id: subjectIds.tin, name: 'Tin cơ sở', slug: 'tin-co-so', color: '#1f7a3d', icon: 'book', sort_order: 5, description: 'Máy tính, hệ điều hành, mạng máy tính, cơ sở dữ liệu và ứng dụng tin học cơ bản.' },
    ];
    for (const subj of subjectDefs) {
      await insertRow(tx, 'subjects', { ...subj, created_by: users.admin.id, created_at: ago(25), updated_at: ago(20) });
    }

    const chapterDefs: Array<[string, string, string, string, number]> = [
      [chapterIds.c1, subjectIds.gt, 'Giới hạn & Liên tục', 'gioi-han-lien-tuc', 1],
      [chapterIds.c2, subjectIds.gt, 'Đạo hàm & Ứng dụng', 'dao-ham-ung-dung', 2],
      [chapterIds.c3, subjectIds.gt, 'Tích phân', 'tich-phan', 3],
      [chapterIds.c4, subjectIds.gt, 'Chuỗi số & Chuỗi lũy thừa', 'chuoi-so-luy-thua', 4],
      [chapterIds.c5, subjectIds.dstt, 'Ma trận & Hệ phương trình', 'ma-tran-he-phuong-trinh', 1],
      [chapterIds.c6, subjectIds.dstt, 'Không gian vector', 'khong-gian-vector', 2],
      [chapterIds.c7, subjectIds.dstt, 'Trị riêng & Chéo hóa', 'tri-rieng-cheo-hoa', 3],
      [chapterIds.c8, subjectIds.vl, 'Cơ học chất điểm', 'co-hoc-chat-diem', 1],
      [chapterIds.c9, subjectIds.vl, 'Điện trường & Điện thế', 'dien-truong-dien-the', 2],
      [chapterIds.c10, subjectIds.vl, 'Từ trường', 'tu-truong', 3],
      [chapterIds.c11, subjectIds.ctdl, 'Phân tích thuật toán', 'phan-tich-thuat-toan', 1],
      [chapterIds.c12, subjectIds.ctdl, 'Cấu trúc dữ liệu cơ bản', 'cau-truc-du-lieu-co-ban', 2],
      [chapterIds.c13, subjectIds.ctdl, 'Đồ thị', 'do-thi', 3],
      [chapterIds.c14, subjectIds.ctdl, 'Quy hoạch động', 'quy-hoach-dong', 4],
    ];
    for (const [id, subjectId, name, slug, position] of chapterDefs) {
      await insertRow(tx, 'chapters', { id, subject_id: subjectId, name, slug, position, description: '', created_at: ago(25) });
    }

    for (const tag of Object.values(tags)) {
      await insertRow(tx, 'tags', { id: tag.id, name: tag.name, slug: tag.slug, created_at: ago(25) });
    }

    // Posts
    const postDefs = [
      {
        id: p.p1, author_id: users.mod.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c2,
        title: 'Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026', body_md: p1Body, type: 'exam', visibility: 'public', group_id: null,
        status: 'published', exam_type: 'midterm', difficulty: 3, semester: 1, school_year: '2025-2026', is_pinned: true,
        view_count: 428, created_at: ago(2, 3), updated_at: ago(2, 3), published_at: ago(2, 3),
        tags: ['de-thi', 'gioi-han', 'dao-ham', 'on-thi', 'co-ban'],
      },
      {
        id: p.p2, author_id: users.mod.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c1,
        title: 'Giới hạn hàm số: 12 dạng bài và cách chọn hướng giải', body_md: p2Body, type: 'theory', visibility: 'public', group_id: null,
        status: 'published', exam_type: null, difficulty: 2, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 612, created_at: ago(4), updated_at: ago(4), published_at: ago(4),
        tags: ['gioi-han', 'co-ban', 'on-thi'],
      },
      {
        id: p.p3, author_id: users.an.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c3,
        title: 'Tích phân từng phần – bộ 5 bài tự luyện có đáp án', body_md: p3BodyV2, type: 'problem', visibility: 'public', group_id: null,
        status: 'published', exam_type: null, difficulty: 3, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 287, created_at: ago(1, 4), updated_at: ago(0, 9), published_at: ago(1, 4),
        tags: ['tich-phan', 'on-thi', 'nang-cao'],
      },
      {
        id: p.p4, author_id: users.mod.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c3,
        title: 'Đề thi cuối kỳ Giải tích 1 – HK2 2024–2025', body_md: p4Body, type: 'exam', visibility: 'public', group_id: null,
        status: 'published', exam_type: 'final', difficulty: 4, semester: 2, school_year: '2024-2025', is_pinned: false,
        view_count: 534, created_at: ago(8), updated_at: ago(8), published_at: ago(8),
        tags: ['de-thi', 'tich-phan', 'on-thi', 'nang-cao'],
      },
      {
        id: p.p5, author_id: users.mod.id, subject_id: subjectIds.dstt, chapter_id: chapterIds.c7,
        title: 'Chéo hóa ma trận: khi nào và làm sao?', body_md: p5Body, type: 'theory', visibility: 'public', group_id: null,
        status: 'published', exam_type: null, difficulty: 3, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 231, created_at: ago(3, 2), updated_at: ago(3, 2), published_at: ago(3, 2),
        tags: ['ma-tran', 'tri-rieng', 'cheo-hoa'],
      },
      {
        id: p.p6, author_id: users.linh.id, subject_id: subjectIds.dstt, chapter_id: chapterIds.c5,
        title: 'Đề giữa kỳ Đại số tuyến tính – HK1 2025–2026', body_md: p6Body, type: 'exam', visibility: 'public', group_id: null,
        status: 'published', exam_type: 'midterm', difficulty: 3, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 356, created_at: ago(5), updated_at: ago(5), published_at: ago(5),
        tags: ['de-thi', 'ma-tran', 'on-thi'],
      },
      {
        id: p.p7, author_id: users.mod.id, subject_id: subjectIds.vl, chapter_id: chapterIds.c9,
        title: 'Định luật Gauss – 5 bài tập điện trường có lời giải', body_md: p7Body, type: 'problem', visibility: 'public', group_id: null,
        status: 'published', exam_type: null, difficulty: 3, semester: 2, school_year: '2025-2026', is_pinned: false,
        view_count: 198, created_at: ago(6), updated_at: ago(6), published_at: ago(6),
        tags: ['dien-truong', 'gauss', 'co-ban'],
      },
      {
        id: p.p8, author_id: users.an.id, subject_id: subjectIds.ctdl, chapter_id: chapterIds.c14,
        title: 'Quy hoạch động: Bài toán cái túi 0/1 từ con số 0', body_md: p8Body, type: 'problem', visibility: 'public', group_id: null,
        status: 'published', exam_type: null, difficulty: 3, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 412, created_at: ago(3, 6), updated_at: ago(3, 6), published_at: ago(3, 6),
        tags: ['quy-hoach-dong', 'nang-cao', 'co-ban'],
      },
      {
        id: p.p9, author_id: users.mod.id, subject_id: subjectIds.ctdl, chapter_id: chapterIds.c14,
        title: 'Đề thi cuối kỳ CTDL & Giải thuật – HK2 2024–2025', body_md: p9Body, type: 'exam', visibility: 'public', group_id: null,
        status: 'published', exam_type: 'final', difficulty: 4, semester: 2, school_year: '2024-2025', is_pinned: false,
        view_count: 489, created_at: ago(10), updated_at: ago(10), published_at: ago(10),
        tags: ['de-thi', 'do-thi', 'quy-hoach-dong', 'on-thi'],
      },
      {
        id: p.p10, author_id: users.linh.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c2,
        title: 'Nhóm K65 – Đề ôn tập giữa kỳ (nội bộ lớp)', body_md: p10Body, type: 'problem', visibility: 'group', group_id: g1,
        status: 'published', exam_type: 'midterm', difficulty: 3, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 58, created_at: ago(1, 1), updated_at: ago(1, 1), published_at: ago(1, 1),
        tags: ['on-thi', 'dao-ham', 'de-thi'],
      },
      {
        id: p.p11, author_id: users.an.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c1,
        title: 'Ghi chú cá nhân: 6 lỗi sai thường gặp khi tính giới hạn', body_md: p11Body, type: 'theory', visibility: 'private', group_id: null,
        status: 'published', exam_type: null, difficulty: 2, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 9, created_at: ago(2, 6), updated_at: ago(2, 6), published_at: ago(2, 6),
        tags: ['gioi-han', 'co-ban'],
      },
      {
        id: p.p12, author_id: users.duc.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c1,
        title: 'Đề cương ôn tập Giải tích 1 – bản cập nhật 2026', body_md: p12Body, type: 'theory', visibility: 'public', group_id: null,
        status: 'pending', exam_type: null, difficulty: 2, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 0, created_at: ago(0, 5), updated_at: ago(0, 5), published_at: null,
        tags: ['gioi-han', 'on-thi'],
      },
      {
        id: p.p13, author_id: users.ha.id, subject_id: subjectIds.gt, chapter_id: chapterIds.c1,
        title: 'Tổng hợp file công thức Giải tích 1 cực ngắn cho kỳ thi giữa kỳ', body_md: p13Body, type: 'theory', visibility: 'public', group_id: null,
        status: 'pending', exam_type: null, difficulty: 1, semester: 1, school_year: '2025-2026', is_pinned: false,
        view_count: 0, created_at: ago(0, 9), updated_at: ago(0, 9), published_at: null,
        tags: ['gioi-han', 'on-thi'],
      },
    ] as const;

    for (const post of postDefs) {
      const { tags: postTags, ...row } = post;
      await insertRow(tx, 'posts', { ...row, solution_count: 0 });
      for (const tagSlug of postTags) {
        await insertRow(tx, 'post_tags', { post_id: post.id, tag_id: tags[tagSlug].id });
      }
    }

    // Post versions (v1 cho tất cả; p3 có thêm v2)
    for (const post of postDefs) {
      if (post.id === p.p3) {
        await insertRow(tx, 'post_versions', {
          id: randomUUID(), post_id: p.p3, version: 1, title: post.title, body_md: p3BodyV1,
          metadata: JSON.stringify({ note: 'Bản đầu tiên: 4 bài tập' }), editor_id: users.an.id, created_at: ago(1, 4),
        });
        await insertRow(tx, 'post_versions', {
          id: randomUUID(), post_id: p.p3, version: 2, title: post.title, body_md: p3BodyV2,
          metadata: JSON.stringify({ note: 'Bổ sung bài 5 (tích phân có cận) và mẹo LIATE' }), editor_id: users.an.id, created_at: ago(0, 9),
        });
      } else {
        await insertRow(tx, 'post_versions', {
          id: randomUUID(), post_id: post.id, version: 1, title: post.title, body_md: post.body_md,
          metadata: JSON.stringify({ note: 'Khởi tạo' }), editor_id: post.author_id, created_at: post.created_at,
        });
      }
    }

    // Solutions
    const solutionDefs = [
      { id: s.s1, post_id: p.p1, author_id: users.mod.id, title: 'Đáp án chuẩn – đầy đủ 4 câu', body_md: s1Body, is_pinned: true, pinned_by: users.mod.id, pinned_at: ago(1, 20), created_at: ago(1, 22), updated_at: ago(1, 20) },
      { id: s.s2, post_id: p.p1, author_id: users.linh.id, title: 'Bài làm của mình (câu 1, 3, 4)', body_md: s2Body, is_pinned: false, pinned_by: null, pinned_at: null, created_at: ago(1, 12), updated_at: ago(1, 12) },
      { id: s.s3, post_id: p.p1, author_id: users.an.id, title: 'Câu 1b và câu 2 theo hướng đạo hàm', body_md: s3Body, is_pinned: false, pinned_by: null, pinned_at: null, created_at: ago(1, 6), updated_at: ago(1, 6) },
      { id: s.s4, post_id: p.p3, author_id: users.linh.id, title: 'Đáp án đầy đủ 5 bài + nhận xét nhanh', body_md: s4Body, is_pinned: true, pinned_by: users.an.id, pinned_at: ago(0, 18), created_at: ago(0, 22), updated_at: ago(0, 20) },
      { id: s.s5, post_id: p.p3, author_id: users.an.id, title: 'Góp thêm cách làm bài 3, 4, 5', body_md: s5Body, is_pinned: false, pinned_by: null, pinned_at: null, created_at: ago(0, 10), updated_at: ago(0, 10) },
      { id: s.s6, post_id: p.p4, author_id: users.mod.id, title: 'Lời giải chi tiết toàn bộ đề', body_md: s6Body, is_pinned: true, pinned_by: users.mod.id, pinned_at: ago(7, 12), created_at: ago(7, 20), updated_at: ago(7, 12) },
      { id: s.s7, post_id: p.p4, author_id: users.ha.id, title: 'Câu 4b: bán kính và miền hội tụ', body_md: s7Body, is_pinned: false, pinned_by: null, pinned_at: null, created_at: ago(2, 2), updated_at: ago(2, 2) },
      { id: s.s8, post_id: p.p5, author_id: users.linh.id, title: 'Quy trình 4 bước + phản ví dụ không chéo hóa được', body_md: s8Body, is_pinned: true, pinned_by: users.mod.id, pinned_at: ago(2, 20), created_at: ago(2, 23), updated_at: ago(2, 23) },
      { id: s.s9, post_id: p.p6, author_id: users.linh.id, title: 'Đáp án tham khảo đầy đủ 4 câu', body_md: s9Body, is_pinned: true, pinned_by: users.linh.id, pinned_at: ago(4, 12), created_at: ago(4, 18), updated_at: ago(4, 12) },
      { id: s.s10, post_id: p.p6, author_id: users.an.id, title: 'Cách giải gọn câu 3 và câu 4', body_md: s10Body, is_pinned: false, pinned_by: null, pinned_at: null, created_at: ago(3, 8), updated_at: ago(3, 8) },
      { id: s.s11, post_id: p.p7, author_id: users.mod.id, title: 'Lời giải 5 bài điện trường', body_md: s11Body, is_pinned: true, pinned_by: users.mod.id, pinned_at: ago(5, 12), created_at: ago(5, 18), updated_at: ago(5, 12) },
      { id: s.s12, post_id: p.p8, author_id: users.an.id, title: 'Công thức truy hồi + code Python có truy vết', body_md: s12Body, is_pinned: true, pinned_by: users.an.id, pinned_at: ago(3, 2), created_at: ago(3, 4), updated_at: ago(3, 2) },
      { id: s.s13, post_id: p.p8, author_id: users.linh.id, title: 'Tối ưu bộ nhớ 1 chiều', body_md: s13Body, is_pinned: false, pinned_by: null, pinned_at: null, created_at: ago(2, 4), updated_at: ago(2, 4) },
      { id: s.s14, post_id: p.p9, author_id: users.mod.id, title: 'Đáp án chi tiết + bảng truy vết', body_md: s14Body, is_pinned: true, pinned_by: users.mod.id, pinned_at: ago(9, 12), created_at: ago(9, 18), updated_at: ago(9, 12) },
      { id: s.s15, post_id: p.p10, author_id: users.an.id, title: 'Bài giải nội bộ nhóm K65', body_md: s15Body, is_pinned: true, pinned_by: users.linh.id, pinned_at: ago(0, 20), created_at: ago(0, 23), updated_at: ago(0, 23) },
    ] as const;

    for (const sol of solutionDefs) {
      await insertRow(tx, 'solutions', { ...sol, status: 'published', vote_count: 0, comment_count: 0 });
      if (sol.id === s.s4) {
        await insertRow(tx, 'solution_versions', {
          id: randomUUID(), solution_id: s.s4, version: 1, title: 'Đáp án 4 bài đầu', body_md: s4OldBody,
          editor_id: users.linh.id, created_at: ago(0, 22),
        });
        await insertRow(tx, 'solution_versions', {
          id: randomUUID(), solution_id: s.s4, version: 2, title: sol.title, body_md: sol.body_md,
          editor_id: users.linh.id, created_at: ago(0, 20),
        });
      } else {
        await insertRow(tx, 'solution_versions', {
          id: randomUUID(), solution_id: sol.id, version: 1, title: sol.title, body_md: sol.body_md,
          editor_id: sol.author_id, created_at: sol.created_at,
        });
      }
    }

    // Comments
    const commentDefs = [
      { id: c.c1, post_id: p.p1, solution_id: null, author_id: users.duc.id, parent_id: null, context_type: 'question', question_label: 'Câu 2b', body_md: commentBodies.c1, status: 'published', created_at: ago(1, 18) },
      { id: c.c2, post_id: p.p1, solution_id: null, author_id: users.mod.id, parent_id: c.c1, context_type: 'question', question_label: 'Câu 2b', body_md: commentBodies.c2, status: 'published', created_at: ago(1, 16) },
      { id: c.c3, post_id: p.p1, solution_id: null, author_id: users.linh.id, parent_id: null, context_type: 'post', question_label: null, body_md: commentBodies.c3, status: 'published', created_at: ago(1, 10) },
      { id: c.c4, post_id: p.p1, solution_id: s.s1, author_id: users.ha.id, parent_id: null, context_type: 'solution', question_label: null, body_md: commentBodies.c4, status: 'published', created_at: ago(1, 15) },
      { id: c.c5, post_id: p.p1, solution_id: s.s1, author_id: users.an.id, parent_id: null, context_type: 'solution', question_label: null, body_md: commentBodies.c5, status: 'published', created_at: ago(1, 8) },
      { id: c.c6, post_id: p.p1, solution_id: s.s2, author_id: users.duc.id, parent_id: null, context_type: 'solution', question_label: null, body_md: commentBodies.c6, status: 'published', created_at: ago(1, 6) },
      { id: c.c7, post_id: p.p3, solution_id: null, author_id: users.ha.id, parent_id: null, context_type: 'question', question_label: 'Bài 4', body_md: commentBodies.c7, status: 'published', created_at: ago(1, 2) },
      { id: c.c8, post_id: p.p3, solution_id: null, author_id: users.an.id, parent_id: c.c7, context_type: 'question', question_label: 'Bài 4', body_md: commentBodies.c8, status: 'published', created_at: ago(0, 23) },
      { id: c.c9, post_id: p.p8, solution_id: s.s12, author_id: users.duc.id, parent_id: null, context_type: 'solution', question_label: null, body_md: commentBodies.c9, status: 'published', created_at: ago(2, 20) },
      { id: c.c10, post_id: p.p4, solution_id: s.s6, author_id: users.linh.id, parent_id: null, context_type: 'solution', question_label: null, body_md: commentBodies.c10, status: 'published', created_at: ago(7, 2) },
      { id: c.c11, post_id: p.p3, solution_id: null, author_id: users.duc.id, parent_id: null, context_type: 'post', question_label: null, body_md: commentBodies.c11, status: 'published', created_at: ago(0, 14) },
      { id: c.c12, post_id: p.p9, solution_id: s.s14, author_id: users.an.id, parent_id: null, context_type: 'solution', question_label: null, body_md: commentBodies.c12, status: 'published', created_at: ago(8, 20) },
    ] as const;

    for (const comment of commentDefs) {
      await insertRow(tx, 'comments', { ...comment, is_deleted: false, vote_count: 0, updated_at: comment.created_at });
      await insertRow(tx, 'comment_versions', {
        id: randomUUID(), comment_id: comment.id, version: 1, body_md: comment.body_md,
        editor_id: comment.author_id, created_at: comment.created_at,
      });
    }

    // Attachments mẫu
    await insertRow(tx, 'attachments', {
      id: randomUUID(), uploader_id: users.mod.id, post_id: p.p1, solution_id: null, comment_id: null,
      file_name: 'de-thi-giua-ky-giai-tich-1.pdf', storage_key: SEED_PDF, mime_type: 'application/pdf',
      size_bytes: pdfSize, kind: 'pdf', status: 'attached', expires_at: null, created_at: ago(2, 3),
    });
    await insertRow(tx, 'attachments', {
      id: randomUUID(), uploader_id: users.linh.id, post_id: null, solution_id: s.s2, comment_id: null,
      file_name: 'loi-giai-cau-3.png', storage_key: SEED_PNG, mime_type: 'image/png',
      size_bytes: pngSize, kind: 'image', status: 'attached', expires_at: null, created_at: ago(1, 12),
    });

    // Votes (upvote) — sau đó đồng bộ vote_count
    const solutionVotes: Array<[string, string]> = [
      [users.an.id, s.s1], [users.linh.id, s.s1], [users.duc.id, s.s1], [users.ha.id, s.s1], [users.admin.id, s.s1],
      [users.mod.id, s.s2], [users.an.id, s.s2], [users.duc.id, s.s2], [users.ha.id, s.s2],
      [users.mod.id, s.s3], [users.linh.id, s.s3], [users.ha.id, s.s3],
      [users.an.id, s.s4], [users.mod.id, s.s4], [users.duc.id, s.s4], [users.ha.id, s.s4],
      [users.linh.id, s.s5], [users.ha.id, s.s5],
      [users.an.id, s.s6], [users.linh.id, s.s6], [users.duc.id, s.s6], [users.ha.id, s.s6],
      [users.an.id, s.s7], [users.mod.id, s.s7],
      [users.mod.id, s.s8], [users.an.id, s.s8], [users.duc.id, s.s8], [users.ha.id, s.s8],
      [users.mod.id, s.s9], [users.an.id, s.s9], [users.duc.id, s.s9], [users.ha.id, s.s9],
      [users.mod.id, s.s10], [users.linh.id, s.s10], [users.ha.id, s.s10],
      [users.an.id, s.s11], [users.linh.id, s.s11], [users.duc.id, s.s11],
      [users.mod.id, s.s12], [users.linh.id, s.s12], [users.duc.id, s.s12], [users.ha.id, s.s12],
      [users.mod.id, s.s13], [users.an.id, s.s13], [users.ha.id, s.s13],
      [users.an.id, s.s14], [users.linh.id, s.s14], [users.duc.id, s.s14],
      [users.linh.id, s.s15], [users.duc.id, s.s15],
    ];
    for (const [userId, solutionId] of solutionVotes) {
      await insertRow(tx, 'votes', { id: randomUUID(), user_id: userId, solution_id: solutionId, comment_id: null, created_at: ago(1, 5) });
    }
    const commentVotes: Array<[string, string]> = [
      [users.an.id, c.c3], [users.mod.id, c.c3], [users.duc.id, c.c3],
      [users.an.id, c.c4],
      [users.linh.id, c.c6],
      [users.mod.id, c.c8],
      [users.an.id, c.c9], [users.linh.id, c.c9],
      [users.mod.id, c.c12],
    ];
    for (const [userId, commentId] of commentVotes) {
      await insertRow(tx, 'votes', { id: randomUUID(), user_id: userId, solution_id: null, comment_id: commentId, created_at: ago(1, 2) });
    }

    await tx.query(`UPDATE solutions s SET
      vote_count = (SELECT count(*) FROM votes v WHERE v.solution_id = s.id),
      comment_count = (SELECT count(*) FROM comments cm WHERE cm.solution_id = s.id AND cm.status = 'published' AND cm.is_deleted = false)`);
    await tx.query(`UPDATE comments cm SET vote_count = (SELECT count(*) FROM votes v WHERE v.comment_id = cm.id)`);
    await tx.query(`UPDATE posts p SET solution_count = (SELECT count(*) FROM solutions s WHERE s.post_id = p.id AND s.status = 'published')`);

    // Collections + bookmarks
    type CollectionSeed = { id: string; userId: string; name: string; description: string; color: string; isDefault: boolean; createdAt: string; postIds: string[] };
    const seedCollections: CollectionSeed[] = [
      { id: randomUUID(), userId: users.an.id, name: 'Ôn tập của tôi', description: 'Những nội dung mình muốn xem lại thường xuyên.', color: '#2457d6', isDefault: true, createdAt: ago(18), postIds: [p.p2, p.p8, p.p9] },
      { id: randomUUID(), userId: users.an.id, name: 'Giữa kỳ Giải tích 1', description: 'Trọng tâm ôn thi giữa kỳ: giới hạn, đạo hàm, tích phân.', color: '#e76f51', isDefault: false, createdAt: ago(12), postIds: [p.p1, p.p3, p.p4, p.p10] },
      { id: randomUUID(), userId: users.an.id, name: 'Đại số – thi cuối kỳ', description: 'Chéo hóa và hệ phương trình tuyến tính.', color: '#0f8a7a', isDefault: false, createdAt: ago(7), postIds: [p.p6, p.p5] },
      { id: randomUUID(), userId: users.linh.id, name: 'Ôn tập của tôi', description: '', color: '#2457d6', isDefault: true, createdAt: ago(20), postIds: [p.p1, p.p4, p.p8] },
      { id: randomUUID(), userId: users.mod.id, name: 'Ôn tập của tôi', description: '', color: '#2457d6', isDefault: true, createdAt: ago(20), postIds: [p.p1, p.p9] },
      { id: randomUUID(), userId: users.duc.id, name: 'Ôn tập của tôi', description: '', color: '#2457d6', isDefault: true, createdAt: ago(10), postIds: [p.p2, p.p3] },
      { id: randomUUID(), userId: users.ha.id, name: 'Ôn tập của tôi', description: '', color: '#2457d6', isDefault: true, createdAt: ago(8), postIds: [p.p4, p.p6] },
      { id: randomUUID(), userId: users.admin.id, name: 'Ôn tập của tôi', description: '', color: '#2457d6', isDefault: true, createdAt: ago(25), postIds: [] },
    ];
    for (const col of seedCollections) {
      await insertRow(tx, 'collections', {
        id: col.id, user_id: col.userId, name: col.name, description: col.description, color: col.color,
        is_default: col.isDefault, created_at: col.createdAt, updated_at: col.createdAt,
      });
      for (const postId of col.postIds) {
        await insertRow(tx, 'bookmarks', { id: randomUUID(), user_id: col.userId, post_id: postId, collection_id: col.id, created_at: col.createdAt });
      }
    }

    // Trạng thái học cá nhân
    const studyStatuses: Array<[string, string, string]> = [
      [users.an.id, p.p1, 'done'],
      [users.an.id, p.p2, 'done'],
      [users.an.id, p.p8, 'done'],
      [users.an.id, p.p3, 'doing'],
      [users.an.id, p.p6, 'doing'],
      [users.an.id, p.p4, 'review'],
      [users.an.id, p.p10, 'todo'],
      [users.an.id, p.p5, 'todo'],
      [users.linh.id, p.p1, 'review'],
      [users.linh.id, p.p4, 'done'],
      [users.linh.id, p.p8, 'done'],
      [users.duc.id, p.p2, 'doing'],
    ];
    for (const [userId, postId, status] of studyStatuses) {
      await insertRow(tx, 'user_post_status', { user_id: userId, post_id: postId, status, updated_at: ago(0, 6) });
    }

    // Notifications
    const notificationDefs = [
      { userId: users.an.id, actorId: users.linh.id, type: 'new_solution', postId: p.p3, solutionId: s.s4, commentId: null, message: 'Trần Thị Linh vừa nộp lời giải mới cho đề "Tích phân từng phần – bộ 5 bài tự luyện có đáp án".', readAt: null, createdAt: ago(0, 22) },
      { userId: users.an.id, actorId: users.mod.id, type: 'new_comment', postId: p.p1, solutionId: null, commentId: c.c2, message: 'Minh Anh đã trả lời bình luận của bạn trong đề "Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026".', readAt: null, createdAt: ago(1, 16) },
      { userId: users.an.id, actorId: users.linh.id, type: 'new_solution', postId: p.p8, solutionId: s.s13, commentId: null, message: 'Trần Thị Linh vừa nộp lời giải mới cho đề "Quy hoạch động: Bài toán cái túi 0/1 từ con số 0".', readAt: ago(2, 0), createdAt: ago(2, 4) },
      { userId: users.an.id, actorId: users.ha.id, type: 'solution_vote', postId: p.p3, solutionId: s.s5, commentId: null, message: 'Phạm Thu Hà đã upvote lời giải của bạn trong đề "Tích phân từng phần – bộ 5 bài tự luyện có đáp án".', readAt: ago(0, 12), createdAt: ago(0, 14) },
      { userId: users.an.id, actorId: null, type: 'system', postId: null, solutionId: null, commentId: null, message: 'Chào mừng bạn đến với Vở Học! Hãy lưu đề yêu thích vào bộ sưu tập để nhận thông báo khi có lời giải mới.', readAt: ago(14), createdAt: ago(15) },
      { userId: users.linh.id, actorId: users.duc.id, type: 'new_comment', postId: p.p1, solutionId: s.s2, commentId: c.c6, message: 'Lê Minh Đức đã bình luận về lời giải của bạn trong đề "Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026".', readAt: null, createdAt: ago(1, 6) },
      { userId: users.linh.id, actorId: users.an.id, type: 'solution_vote', postId: p.p6, solutionId: s.s9, commentId: null, message: 'Nguyễn Văn An đã upvote lời giải của bạn trong đề "Đề giữa kỳ Đại số tuyến tính – HK1 2025–2026".', readAt: ago(2), createdAt: ago(3, 8) },
      { userId: users.duc.id, actorId: users.an.id, type: 'new_solution', postId: p.p8, solutionId: s.s12, commentId: null, message: 'Nguyễn Văn An vừa nộp lời giải mới cho đề "Quy hoạch động: Bài toán cái túi 0/1 từ con số 0" mà bạn đã lưu.', readAt: null, createdAt: ago(3, 4) },
      { userId: users.mod.id, actorId: null, type: 'system', postId: null, solutionId: null, commentId: null, message: 'Có 2 bài đăng mới đang chờ duyệt và 2 báo cáo cần xử lý.', readAt: null, createdAt: ago(0, 5) },
    ];
    for (const n of notificationDefs) {
      await insertRow(tx, 'notifications', {
        id: randomUUID(), user_id: n.userId, actor_id: n.actorId, type: n.type, post_id: n.postId,
        solution_id: n.solutionId, comment_id: n.commentId, message: n.message, read_at: n.readAt, created_at: n.createdAt,
      });
    }

    // Reports
    await insertRow(tx, 'reports', {
      id: randomUUID(), reporter_id: users.linh.id, target_type: 'comment', post_id: null, solution_id: null,
      comment_id: c.c11, reason: 'spam', details: 'Bình luận quảng cáo bán tài liệu, không liên quan đến nội dung bài học.',
      status: 'open', resolved_by: null, resolution_note: '', created_at: ago(0, 13), resolved_at: null,
    });
    await insertRow(tx, 'reports', {
      id: randomUUID(), reporter_id: users.duc.id, target_type: 'solution', post_id: null, solution_id: s.s13,
      comment_id: null, reason: 'wrong_answer', details: 'Mình nghĩ phần tối ưu bộ nhớ chưa xét trường hợp vật có khối lượng lớn hơn sức chứa túi. Nhờ moderator kiểm tra giúp.',
      status: 'open', resolved_by: null, resolution_note: '', created_at: ago(1, 9), resolved_at: null,
    });

    // Moderation logs
    const logs = [
      { action: 'approve_post', targetType: 'post', targetId: p.p1, note: 'Duyệt đề thi giữa kỳ Giải tích 1.', createdAt: ago(2, 3) },
      { action: 'pin_solution', targetType: 'solution', targetId: s.s1, note: 'Ghim đáp án chuẩn cho đề giữa kỳ.', createdAt: ago(1, 20) },
      { action: 'pin_solution', targetType: 'solution', targetId: s.s4, note: 'Chủ bài ghim đáp án đầy đủ 5 bài.', createdAt: ago(0, 18) },
    ];
    for (const log of logs) {
      await insertRow(tx, 'moderation_logs', {
        id: randomUUID(), moderator_id: users.mod.id, action: log.action, target_type: log.targetType,
        target_id: log.targetId, note: log.note, created_at: log.createdAt,
      });
    }
  });

  return { seeded: true };
}

export const seedConstants = {
  seedPdfKey: SEED_PDF,
  seedPngKey: SEED_PNG,
  slugify,
};
