# Lộ trình kiểm thử 34 API LibHub bằng Postman

Mục tiêu là kiểm tra đủ 34 API Book Service theo đúng backend hiện tại, gồm luồng thành công, phân quyền, dữ liệu sai, retry, rollback kho, FREE/VIP và thống kê. Collection có **147 request, 366 assertion**, không phải 147 API khác nhau. Các request LAB chỉ điều khiển môi trường thử, không tính vào 34 API sản phẩm.

## 1 Chuẩn bị môi trường chạy được toàn bộ luồng

User Service và Admin Service thật hiện chưa có. Nếu chỉ gọi backend thật ở cổng 3002, API cần xác minh quyền Ebook sẽ trả 503. Không thể đánh dấu các ca đọc thành công là đã đạt chỉ vì nhận được lỗi này.

Bộ đi kèm chạy **backend thật với PostgreSQL tạm riêng**, User/Admin giả lập ở localhost và kho PDF tạm. Không kết nối BookDB thật trên 5432, không chạy migration hoặc sửa .env. Dữ liệu lab biến mất khi dừng lab bằng npm run postman:stop. Đây là kiểm thử Book Service với phụ thuộc giả lập, chưa phải tích hợp bốn service thật.

Mở PowerShell:

```powershell
cd "C:\Mingxin's documents\School\SOA-Service Oriented Architecture\SOA_project\library-book-service\backend"
npm install
npm run postman:lab
```

Đợi khoảng 60–90 giây cho tới dòng **LAB READY**. Giữ terminal chạy trong suốt buổi test. Cần PostgreSQL binaries trên máy; mặc định Windows là C:/Program Files/PostgreSQL/18/bin. Nếu khác, đặt PG_BIN theo hướng dẫn backend.

| Thành phần | Địa chỉ mặc định | Mục đích |
| --- | --- | --- |
| Book Service trong lab | http://127.0.0.1:3102 | Cùng code backend sản phẩm, dùng DB/file tạm |
| Base URL test | http://127.0.0.1:3102/api/v1 | Prefix của 34 API |
| Swagger lab | http://127.0.0.1:3102/docs/ | Đọc hợp đồng API |
| User/Admin giả lập và LAB helpers | http://127.0.0.1:3101 | Trả trạng thái, hạn VIP, policy; mô phỏng lỗi/hết hạn |
| Backend thật của bạn | http://127.0.0.1:3002 | Hoạt động độc lập; collection lab không gọi tới đây |

Nếu cổng 3101/3102 bận, đặt POSTMAN_MOCK_PORT và POSTMAN_API_PORT trước khi chạy. File environment tự sinh sẽ dùng cổng mới.

## 2 Import vào Postman Desktop

1. Chọn **Import** và nhập LibHub_34_API.postman_collection.json.
2. Sau khi lab báo READY, import **.local/LibHub.local.postman_environment.json**. Chọn environment tên **LibHub - isolated Postman lab** ở góc phải. File template chỉ minh họa biến, chưa có token/key để chạy.
3. Vào Settings → General → Working directory, chọn thư mục **backend/postman** trong project. Đây là thư mục chứa collection và files/.
4. Mở request upload, kiểm tra Body → form-data có accessLevel dạng Text và file dạng File. Nếu Postman yêu cầu chọn lại file sau import, chọn đúng file trong postman/files cho mỗi request upload. Không tự đặt Content-Type multipart/form-data vì Postman cần tự thêm boundary.
5. Bắt đầu ở folder 00. Không gửi request tạo/giữ/trả/gỡ sách ngoài thứ tự nếu chưa có biến ID.

Postman dùng working directory để đọc các đường dẫn file tương đối; xem [hướng dẫn working directory](https://learning.postman.com/latest-v-12/docs/getting-started/installation/settings/working-directory).

| File | Được dùng ở đâu | Kết quả |
| --- | --- | --- |
| files/LibHub_20_pages.pdf | Tạo Ebook VIP lần đầu | 201; totalPages=20; fileVersion=1 |
| files/LibHub_6_pages.pdf | Thay file Ebook | 200; totalPages=6; fileVersion=2 |
| files/invalid.pdf | Kiểm tra nội dung hỏng | 400 |
| files/too-large.pdf | Kiểm tra giới hạn upload | 413; lớn hơn 50 MiB, lab tự tạo file này |

Các PDF chỉ chứa nội dung thử do bộ test sinh. too-large.pdf là dữ liệu cố ý vượt giới hạn, không phải tài liệu để đọc.

## 3 Biến và cách xác thực

| Biến | Giá trị hoặc cách có được |
| --- | --- |
| serverUrl | Origin lab, mặc định http://127.0.0.1:3102 |
| baseUrl | serverUrl + /api/v1 |
| labUrl | Origin mock/control, mặc định http://127.0.0.1:3101 |
| librarianToken | JWT role LIBRARIAN, user 2 |
| adminToken | JWT role ADMIN, user 1 |
| readerToken | JWT role READER, user 3; hạng thực tế được mock thay đổi trong bài test |
| vipToken | JWT cũng role READER, user 4; User mock xác nhận VIP còn hạn |
| borrowBookKey | X-Internal-Api-Key cho reserve/release/stock, Book cấp cho Borrow |
| adminBookKey | X-Internal-Api-Key cho stats/books, stats/reads, Book cấp cho Admin |
| labKey | Header X-Lab-Key chỉ cho request LAB |
| runId, referenceId | Request đầu tự tạo để tránh trùng khi chạy lại |
| bookA, bookB, reviewId, reservationId | Tự lưu từ response; không tự nhập ID đoán trước |
| reserveVersionA/B | Lấy bằng GET chi tiết ngay trước lần giữ đầu |
| sessionFree, sessionVip và các session khác | UUID giữ nguyên trong một phiên, đổi khi mở phiên mới hoặc thay file |
| from, to | Tự đặt quanh thời điểm chạy, dùng ISO 8601 có Z |

Không có endpoint đăng nhập trong Book Service. Lab giả lập User để tạo token RS256 hợp lệ trong 1 giờ và introspection roles ở mỗi request; không cần mật khẩu PostgreSQL để import environment. Sau khi dừng/khởi động lại lab, phải **import lại environment mới** vì khóa và DB tạm đã đổi. Không nhập JWT_SECRET vào Postman.

Request đã có sẵn Authorization/header đúng loại. VIP là hạng hội viên từ User Service, không phải role VIP. API thống kê reads yêu cầu khóa nội bộ; JWT ADMIN một mình không thay thế khóa ở API này. Riêng stats/books nhận ADMIN JWT hoặc khóa nội bộ.

Collection dùng pm.environment.set để lưu biến; xem [biến environment trong Postman](https://learning.postman.com/latest-v-12/docs/use/send-requests/variables/environment-variables).

## 4 Thứ tự thực hành

Thời gian gợi ý dưới đây dành cho học thủ công: mở request, xem body/header/response rồi đọc assertion. Runner chạy nhanh hơn nhiều.

| Giai đoạn | Request số | Số request | Thời gian gợi ý |
| --- | --- | --- | --- |
| 00 - Khởi tạo lab và biến | 1–3 | 3 | 5 phút |
| 01 - Danh mục: tạo, sửa, xóa độc lập | 4–22 | 19 | 15 phút |
| 02 - Sách: quyền, CRUD, giá và nhập kho | 23–38 | 16 | 15 phút |
| 03 - Giữ, xuất, trả và nhả kho toàn phiếu | 39–72 | 34 | 20 phút |
| 04 - Đánh giá và kiểm duyệt | 73–84 | 12 | 10 phút |
| 05 - Ebook: upload, FREE/VIP, tiến độ và phiên đọc | 85–128 | 44 | 25 phút |
| 06 - Thống kê và gỡ Ebook giữ lượt đọc | 129–141 | 13 | 10 phút |
| 07 - Ngừng lưu hành và đối soát sau cùng | 142–147 | 6 | 5 phút |

### Giai đoạn 00 Khởi tạo

Gửi request đầu để tạo runId, referenceId, khoảng thống kê và các UUID. Health phải connected. Request LAB tiếp theo đặt User FREE/ACTIVE, Admin preview 10% và bỏ lỗi giả lập cũ. OpenAPI phải có 34 operation; response OpenAPI không có envelope success như API nghiệp vụ.

### Giai đoạn 01 Danh mục

Lần lượt GET → POST → POST trùng → PUT → DELETE → DELETE lại cho Categories, Authors và Publishers. Dữ liệu tạo ở giai đoạn này chưa gán vào Books nên xóa thành công. Xóa Category 1 của seed phải bị từ chối 400 vì vẫn được sách tham chiếu.

### Giai đoạn 02 Sách và nhập kho

Tạo hai sách thử A/B, mỗi sách có 5 bản giấy, dựa trên Category 1, Publisher 3 và Authors 2/3 của seed lab. Không sửa/xóa sách seed. Kiểm tra thiếu JWT=401, role READER tạo sách=403, ISBN trùng=409, initialQuantity=0=400.

Sửa giá A thành rentalPrice=12000, depositPrice=110000; Version phải tăng 1→2. Nhập thêm 2 bản, A có Total=Available=7. PUT metadata không được nhận availableQuantity hoặc các trường kho do client tự sửa.

### Giai đoạn 03 Kho toàn phiếu

1. GET A/B lưu Version trước reserve. Giữ A=2, B=1 bằng một requestId.
2. A vẫn Available=7 nhưng Reserved=2 và AvailableToBorrow=5. Retry nguyên request không giữ thêm. Không thay Version trong body retry; dùng lại bản body đầu, vì fingerprint bao gồm version.
3. Cùng requestId nhưng đổi quantity →409; requestId mới dùng Version cũ →409; bookId trùng →400.
4. BORROW phải gửi đủ A/B và reservationId. Thiếu một dòng →409. Request LAB tạo lỗi ghi log ở B; gọi BORROW →500, rồi tắt lỗi. Cả A lẫn B phải còn nguyên trạng thái đang giữ, chứng minh rollback toàn phiếu.
5. BORROW hợp lệ: A Available=5/Reserved=0, B Available=4/Reserved=0. Lưu snapshot response. Nhập thêm A một bản rồi retry BORROW: response cũ phải giữ nguyên, không trừ thêm kho.
6. RETURN bỏ reservationId, gửi quantity dương và đủ items của lần BORROW. Sai tập sách →409, quantity âm →400. Thành công: A=8/8, B=5/5. Retry không cộng thêm.
7. Thử giữ rồi release: HELD→RELEASED; retry không giảm Reserved lần nữa. COMMITTED không được release.
8. LAB đẩy một reservation khác quá hạn và chạy job. release-stock trả EXPIRED, không nhả thêm. Kết thúc: A=8/8, Reserved=0; BORROW log của A chỉ có một dòng cho phiếu thử.

Không tạo phiếu mượn hay giữ tiền ví bằng Book API. userId trong reserve là dữ liệu Borrow gửi nội bộ; độc giả không được tự gọi reserve bằng JWT thường.

### Giai đoạn 04 Đánh giá

Gửi 5 sao → public có 1 review, average=5. Thủ thư ẩn → public có 0 review, average=0, nhưng moderation vẫn xem được. READER không được vào moderation hoặc ẩn review. Độc giả sửa review đã ẩn không tự làm nó hiện lại. Kiểm tra reviewId thuộc Book A không sửa qua path Book B. Bỏ ẩn → average mới là 4.

### Giai đoạn 05 Ebook và quyền đọc

1. READER upload →403; file hỏng →400; file vượt 50 MiB →413; thủ thư upload VIP 20 trang →201, version=1.
2. User 3 FREE, preview=10% nên chỉ được trang 1–2. Chưa đọc: data=null, resumePage=1. Thiếu UUID phiên →400. Trang 3 →403 EBOOK_PREVIEW_LIMIT, previewPages=2; lượt đọc vẫn 0.
3. Đọc trang 1/2 cùng sessionFree: response là application/pdf, chỉ một trang, no-store; vẫn chỉ 1 lượt. PUT progress không tạo lượt. Lưu trang 2 rồi GET progress phải current=max=resume=2.
4. User 4 VIP được trang 20. Dùng sessionFree của user 3 cho user 4 →409. Lúc này có 2 lượt, 2 độc giả, FREE=1 và VIP=1.
5. LAB nâng user 3 lên VIP, mở UUID mới đọc trang 10. Sau đó cho VIP hết hạn: vị trí lịch sử vẫn 10 nhưng resumePage bị giới hạn về 2.
6. Khóa user tại User mock dù JWT còn hạn →401 do introspection active=false. User không hoạt động →503. Admin lỗi khi cần policy →503. Đổi Ebook sang FREE thì vẫn đọc toàn bộ khi Admin lỗi, vì vẫn xác minh User nhưng không cần policy Admin.
7. Admin preview=0%: resumePage=null, không cấp cả trang 1. Preview=50%: FREE đọc được đến trang 10/20.
8. Thay PDF 6 trang: FileVersion=2, needsRestart=true. PUT tiến độ version=1 →409 EBOOK_VERSION_CHANGED; UUID phiên bản cũ →409. Dùng UUID mới đọc trang 2, maxPageRead đặt lại 2, preview=3, needsRestart=false.

Postman có thể hiển thị dữ liệu PDF trong Body hoặc lưu response để mở xem. Không dùng nút tải file gốc hoặc đường dẫn storageKey; API không cung cấp chúng. Các request upload có cùng method/path nhưng kiểm tra cả nhánh tạo mới, đổi quyền và thay file.

### Giai đoạn 06 Thống kê và gỡ Ebook

Với `stats/books`, kiểm tra 9 chỉ số kho và Ebook cùng `byCategory`. Mỗi phần tử có `category` và `count`. Tổng số đầu sách ACTIVE của các thể loại phải bằng `totalTitles` và `totalPhysicalTitles`. Số bản có thể giữ mới bằng `availableCopies - reservedCopies`.

Với `stats/reads`, lọc Book A theo khoảng `[from,to)` và múi giờ `Asia/Ho_Chi_Minh`. Admin phải nhận `total=6`, `byMemberTier.FREE=4`, `byMemberTier.VIP=2`. Kiểm tra mỗi phần tử `series` có `start`, `free`, `vip` khớp với `bucketStart`, `freeReads`, `vipReads`. Kỳ trống vẫn có hai số 0.

Sau luồng định sẵn, Book A có **6 phiên, 2 người đọc, FREE=4, VIP=2**. Chuyển trang, retry cùng UUID, PUT progress và request bị chặn không cộng lượt. Hạng lưu trên session là ảnh chụp lúc bắt đầu; nâng/hết VIP sau đó không đổi các session cũ.

Thống kê tuần cũng tổng 6. Ca khoảng 2000-01-01T00:00Z→2000-01-03T00:00Z có 0 lượt và 3 bucket ngày ở Việt Nam vì hai mốc UTC đều rơi lúc 07:00 địa phương; không phải hai mốc nửa đêm Việt Nam.

DELETE Ebook: Books/kho giấy còn, đọc nội dung trả 404, tiến độ không còn trong history. stats/reads vẫn 6 vì ReadingSessions được giữ với EbookFileId=NULL.

### Giai đoạn 07 Kết thúc và đối soát

Chỉ ngừng lưu hành A/B sau khi đã trả/nhả hết. DELETE Books trả DISCONTINUED; GET công khai trả 404 nhưng inventory-logs vẫn còn (A có 5 dòng INITIAL, 2 RESTOCK, BORROW, RETURN). Số đầu sách ACTIVE quay về 10 của seed.

Reserved toàn hệ thống cuối run là **1**, không phải 0: seed có một HELD của sách 8. Riêng A/B đã về Reserved=0. Không nhầm số này với lỗi không nhả kho của collection.

## 5 Danh sách đủ 34 API để đánh dấu

Path nằm sau baseUrl. API-xx là mã checklist trong bộ test này, không thay thế mã UC/FR của đề tài. Cột HTTP là nhánh thành công; các lỗi mong đợi ở CSV và từng request.

| Mã checklist | Method | Path | Quyền | HTTP thành công | Nội dung |
| --- | --- | --- | --- | --- | --- |
| API-01 | GET | `/categories` | No Auth | 200 | Danh sách danh mục |
| API-02 | POST | `/categories` | Bearer librarianToken hoặc adminToken | 201 | Thêm danh mục |
| API-03 | PUT | `/categories/{id}` | Bearer librarianToken hoặc adminToken | 200 | Cập nhật danh mục |
| API-04 | DELETE | `/categories/{id}` | Bearer librarianToken hoặc adminToken | 200 | Xóa danh mục chưa có liên kết |
| API-05 | GET | `/authors` | No Auth | 200 | Danh sách danh mục |
| API-06 | POST | `/authors` | Bearer librarianToken hoặc adminToken | 201 | Thêm danh mục |
| API-07 | PUT | `/authors/{id}` | Bearer librarianToken hoặc adminToken | 200 | Cập nhật danh mục |
| API-08 | DELETE | `/authors/{id}` | Bearer librarianToken hoặc adminToken | 200 | Xóa danh mục chưa có liên kết |
| API-09 | GET | `/publishers` | No Auth | 200 | Danh sách danh mục |
| API-10 | POST | `/publishers` | Bearer librarianToken hoặc adminToken | 201 | Thêm danh mục |
| API-11 | PUT | `/publishers/{id}` | Bearer librarianToken hoặc adminToken | 200 | Cập nhật danh mục |
| API-12 | DELETE | `/publishers/{id}` | Bearer librarianToken hoặc adminToken | 200 | Xóa danh mục chưa có liên kết |
| API-13 | POST | `/books` | Bearer librarianToken hoặc adminToken | 201 | Thêm sách và nhập kho ban đầu |
| API-14 | GET | `/books` | No Auth | 200 | Tìm kiếm, lọc và phân trang sách |
| API-15 | GET | `/books/{id}` | No Auth | 200 | Chi tiết sách |
| API-16 | PUT | `/books/{id}` | Bearer librarianToken hoặc adminToken | 200 | Cập nhật thông tin sách (không sửa số lượng/ISBN) |
| API-17 | POST | `/books/{id}/restock` | Bearer librarianToken hoặc adminToken | 200 | Nhập kho bổ sung |
| API-18 | DELETE | `/books/{id}` | Bearer librarianToken hoặc adminToken | 200 | Ngừng lưu hành sách |
| API-19 | POST | `/books/reserve-stock` | X-Internal-Api-Key | 200 | Giữ toàn bộ sách và chụp đơn giá gốc |
| API-20 | POST | `/books/release-stock` | X-Internal-Api-Key | 200 | Nhả toàn bộ giữ chỗ |
| API-21 | PATCH | `/books/stock` | X-Internal-Api-Key | 200 | Xuất/hoàn kho nguyên tử toàn phiếu, chống retry lặp |
| API-22 | GET | `/books/{id}/inventory-logs` | Bearer librarianToken hoặc adminToken | 200 | Lịch sử biến động kho |
| API-23 | POST | `/books/{id}/reviews` | Bearer readerToken | 200 | Gửi hoặc cập nhật đánh giá của người dùng hiện tại |
| API-24 | GET | `/books/{id}/reviews` | No Auth | 200 | Đánh giá công khai và điểm trung bình |
| API-25 | GET | `/books/{id}/reviews/moderation` | Bearer librarianToken hoặc adminToken | 200 | Xem toàn bộ hoặc lọc đánh giá cần kiểm duyệt |
| API-26 | PATCH | `/books/{id}/review/{reviewId}/hide` | Bearer librarianToken hoặc adminToken | 200 | Ẩn hoặc hiện đánh giá |
| API-27 | PUT | `/books/{id}/ebook` | Bearer librarianToken hoặc adminToken | 201 tạo / 200 cập nhật | Upload PDF hoặc đổi quyền FREE/VIP |
| API-28 | GET | `/books/{id}/ebook/read` | Bearer readerToken | 200 | Cấp duy nhất trang PDF được phép, ghi phiên đọc |
| API-29 | GET | `/books/{id}/ebook/progress` | Bearer readerToken | 200 | Lấy tiến độ và trang tiếp tục trong quyền hiện tại |
| API-30 | PUT | `/books/{id}/ebook/progress` | Bearer readerToken | 200 | Lưu tiến độ; không tạo lượt đọc |
| API-31 | GET | `/me/reading-history` | Bearer readerToken | 200 | Lịch sử đầu sách của độc giả hiện tại |
| API-32 | DELETE | `/books/{id}/ebook` | Bearer librarianToken hoặc adminToken | 200 | Gỡ Ebook, giữ sách giấy và thống kê phiên |
| API-33 | GET | `/internal/stats/books` | X-Internal-Api-Key hoặc Bearer adminToken | 200 | Thống kê kho sách cho Admin |
| API-34 | GET | `/internal/stats/reads` | X-Internal-Api-Key | 200 | Thống kê lượt đọc theo kỳ và đầu sách |

## 6 Ba body kho quan trọng

Reserve phải lấy version mới nhất từ GET chi tiết trước lần giữ đầu. Trong request retry phải giữ nguyên requestId và body gốc.

```json
{
  "requestId": "{{runId}}-hold",
  "userId": 3,
  "items": [
    {"bookId": {{bookA}}, "quantity": 2, "version": {{reserveVersionA}}},
    {"bookId": {{bookB}}, "quantity": 1, "version": {{reserveVersionB}}}
  ]
}
```

BORROW:

```json
{
  "referenceId": {{referenceId}},
  "transactionType": "BORROW",
  "reservationId": {{reservationId}},
  "items": [{"bookId": {{bookA}}, "quantity": 2}, {"bookId": {{bookB}}, "quantity": 1}]
}
```

RETURN:

```json
{
  "referenceId": {{referenceId}},
  "transactionType": "RETURN",
  "items": [{"bookId": {{bookA}}, "quantity": 2}, {"bookId": {{bookB}}, "quantity": 1}]
}
```

Đây là body template Postman; các placeholder số không đặt trong dấu nháy. Sau khi thay biến, body gửi lên là JSON hợp lệ. Trong Postman chọn Body → raw → JSON.

## 7 Chạy toàn bộ bằng Collection Runner

Chọn collection → Run, giữ thứ tự folder 00→07, chọn environment lab và Iterations=1. Chạy từ đầu để tạo dữ liệu/biến. Không chỉ chọn folder 05 ngay khi chưa tạo Book A. Đọc Test Results từng request hoặc kết quả tổng ở Runner. Postman hỗ trợ chạy tuần tự và quản lý biến trong một collection run; xem [Collection Runner](https://learning.postman.com/docs/tests-and-scripts/running-collections/intro-to-collection-runs/configure-collection-run/).

HTTP 400/401/403/404/409/413/500/503 trong các ca lỗi định sẵn là **kết quả đúng**, không tự đánh FAIL theo mã màu status. Chỉ đánh FAIL khi assertion không đúng. LAB cố ý tạo 500 ở đúng ca rollback và 503 ở đúng ca mất service; log Request failed trong terminal lúc đó là dự kiến.

Có thể chạy lại toàn bộ collection trên cùng lab: runId mới tạo ISBN/name/requestId mới. Cuối mỗi run A/B được DISCONTINUED, dữ liệu phiên vẫn giữ để đối soát trong lab. Không bật nhiều Runner đồng thời vì các request LAB thay chung trạng thái User/Admin.

Nếu muốn chạy bằng CLI, giữ terminal lab đang mở và dùng terminal thứ hai:

```powershell
cd "C:\Mingxin's documents\School\SOA-Service Oriented Architecture\SOA_project\library-book-service\backend"
npm exec --yes --package=newman -- newman run postman/LibHub_34_API.postman_collection.json -e postman/.local/LibHub.local.postman_environment.json --working-dir postman --bail failure
```

Tham khảo [Newman options](https://learning.postman.com/docs/collections/using-newman-cli/newman-options): -e chọn environment, --working-dir đọc file tương đối, --bail failure dừng khi assertion lỗi.

## 8 Cách ghi nhận kết quả và tiêu chí đạt

Dùng Test_Case_34_API.csv để ghi HTTP thực tế, PASS/FAIL và tên ảnh chứng minh. Bộ test đã được chạy bằng Newman: **147 request, 366 assertion, 0 thất bại**. File verification-summary.json lưu kết quả tóm tắt không kèm token. .local/newman-run.json là báo cáo chi tiết local, có thể chứa header/token; không dùng nó làm file chia sẻ mặc định.

Một lần test đạt khi:

- Đủ cả 34 mã checklist có ít nhất một nhánh thành công đúng hợp đồng; không chỉ mở Swagger hoặc gửi GET.
- Tất cả request lỗi định sẵn trả đúng status/code, không tạo biến động ngoài ý muốn.
- Kho không bị âm, không giữ/trả lặp, lỗi dòng B không làm dòng A commit riêng.
- FREE/VIP/hết hạn/quyền 0% và các nhánh dịch vụ lỗi đều đúng; không nhận hạng thẻ do client tự khai.
- Sáu phiên và hai độc giả được đếm đúng trước/sau gỡ Ebook và ngừng lưu hành.
- Không đưa mật khẩu PostgreSQL, JWT_SECRET hoặc token nội bộ thật vào file bằng chứng.

## 9 Kiểm thử lại trên backend thật cổng 3002

Chỉ chuyển sang bước này khi có User/Admin thật và cấu hình URL/key đúng trong .env. Không dùng nguyên environment lab cho backend thật vì JWT/key của lab là ngẫu nhiên riêng. Tạo environment mới với serverUrl=http://127.0.0.1:3002 và baseUrl=http://127.0.0.1:3002/api/v1; lấy access token RS256 bằng đăng nhập qua User/Gateway thật; Book không còn tự ký token development.

Cơ chế xác thực mới: JWT không chứa role; Book lấy roles hiện tại qua POST introspection dạng form. Trường hợp tài khoản/phiên bị thu hồi trả 401 active=false, không phải 403 thiếu role. Các khóa service tách theo chiều gọi, không có fallback khóa chung.

Các request LAB không tồn tại trong backend sản phẩm. Không chạy cả collection 147 request vào cổng 3002; dùng bảng 34 API và CSV để chọn các request nghiệp vụ cần kiểm thử thủ công, tự tạo dữ liệu/ID của môi trường thật. Không giả định các ID seed lab cũng đúng ở môi trường nhóm. Nhánh VIP/banned/upstream outage cần thành viên User/Admin tạo trạng thái test tương ứng thay cho LAB helpers. Phần trả lỗi 503 khi thiếu phụ thuộc có thể kiểm tra trước, nhưng chưa thay thế nhánh đọc thành công.

Ngừng lưu hành sách không xóa vật lý Books; vì vậy không kỳ vọng xóa thành công Category/Author/Publisher đã gán cho nó sau DELETE Books. Dùng danh mục thử chưa liên kết để test DELETE thành công như folder 01. Không chạy BookDB.sql có DROP TABLE để dọn dữ liệu test thật.

## 10 Dừng lab

Mở terminal thứ hai tại backend và chạy npm run postman:stop. Lệnh này gửi yêu cầu dừng có khóa tới lab, đợi đóng server rồi dừng/dọn PostgreSQL tạm và kho Ebook tạm; BookDB thật không đổi. Ưu tiên lệnh này thay vì đóng cưỡng bức terminal hoặc Task Manager vì chúng có thể để lại file tạm của PostgreSQL. Các PDF mẫu nhỏ và collection vẫn nằm trong postman để lần sau dùng tiếp. Restart lab rồi import lại environment mới trước lần chạy kế tiếp.
