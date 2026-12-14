# LibHub Book & E-Reading Service

Backend Node.js 22+, Express 5 và PostgreSQL 12+. Triển khai 34 API của thành viên 2: sách/danh mục, kho trọn phiếu, Ebook, tiến độ/phiên đọc, kiểm duyệt và thống kê. User/Admin là dịch vụ phụ thuộc, không được tính vào 34 API Book.

## Chạy với database hiện có

Chạy trong thư mục `library-book-service/backend`:

```powershell
npm install
# Chỉ chạy setup nếu chưa có .env hoặc cần cập nhật kết nối:
npm run setup
npm run db:migrate
npm run db:check
npm run dev
```

`db:migrate` xuất bản sao lưu pg_dump vào `backend/backups`, chạy migration giữ dữ liệu rồi kiểm tra số dòng của 7 bảng gốc. Migration có thể chạy lại. Có thể cấu hình `PG_BIN` trỏ tới thư mục bin của PostgreSQL; trên Windows mặc định dùng PostgreSQL 18. Không dùng schema khởi tạo để nâng cấp database đang có dữ liệu.

`sql/BookDB.sql` có DROP TABLE và chỉ dành cho khởi tạo lại môi trường mới; `sql/BookDB_SeedData.sql` nạp một lần sau schema này. Không tự chạy schema, seed hoặc migration khi server khởi động. Hai file này đồng nhất với bản ở SOA_project. Metadata Ebook trong seed không kèm PDF thật; bản migration không tạo Ebook/lượt đọc giả hoặc thay giá sách đang có.

Swagger: http://127.0.0.1:3002/docs ; OpenAPI: /openapi.json (môi trường ngoài production). Base path chuẩn `/api/v1`; hỗ trợ `/api` tương thích. `GET /books/statistics` là alias cho `GET /internal/stats/books`, không tính thêm API. Đường dẫn kho từng sách `PATCH /books/:id/stock` đã được thay bằng `PATCH /books/stock`; client Borrow phải chuyển sang body toàn phiếu.

## Cấu hình và xác thực

Giữ cấu hình DB_* và JWT trong .env. Không commit .env, thư mục file riêng hoặc dump database. JWT vẫn kiểm tra HS256, issuer, audience, exp và vai trò; cần thống nhất khóa/cấu hình với User Service khi tích hợp.

| Biến | Ý nghĩa |
| --- | --- |
| USER_SERVICE_URL | Origin thực tế của User Service, ví dụ http://localhost:3001; không tự giả định cổng |
| ADMIN_SERVICE_URL | Origin thực tế của Admin Service |
| INTERNAL_API_KEY | Khóa chuẩn của các API nội bộ; hỗ trợ INTERNAL_SERVICE_TOKEN cũ nếu chưa đặt khóa mới |
| USER_SERVICE_API_KEY / ADMIN_SERVICE_API_KEY | Khóa gọi từng dịch vụ; để trống dùng khóa nội bộ chung |
| SERVICE_TIMEOUT_MS | Timeout gọi dịch vụ, mặc định 5000 ms |
| EBOOK_STORAGE_DIR | Kho PDF riêng, mặc định storage/ebooks; không mount static |
| RESERVATION_TTL_SECONDS | 0: không tự hết hạn; chỉ đặt >0 khi Borrow dùng cùng chính sách |

User/Admin hiện chưa có URL thực tế nên các biến URL có thể để trống. API cần xác minh quyền đọc trả 503 khi thiếu cấu hình hoặc dịch vụ không trả dữ liệu hợp lệ. Dịch vụ giả lập chỉ dùng trong test, không dùng để cấp VIP lúc chạy thật.

Book gọi `GET /api/v1/internal/users/{id}` bằng X-Internal-Api-Key, cần `id, status, membershipTier, vipExpiredAt`. Chỉ ACTIVE được đọc. Với Ebook VIP và tài khoản FREE/VIP hết hạn, Book gọi `GET /api/v1/admin/packages/FREE`, đọc `freeEbookPreviewPercent` (hỗ trợ tên PascalCase `FreeEbookPreviewPercent`). Cấu hình 0..100; 0 cho 0 trang, còn lại MIN(totalPages, MAX(1, FLOOR(totalPages*percent/100))). Ebook FREE vẫn xác minh tài khoản nhưng không gọi chính sách Admin. Hạng trong JWT/body/tiến độ không thay thế việc kiểm tra User tại thời điểm cấp nội dung.

Các lời gọi nội bộ nhận X-Internal-Api-Key; header cũ X-Internal-Service-Token còn được chấp nhận. Nếu gửi cả hai thì ưu tiên header mới. Cơ chế shared secret chưa phân biệt danh tính từng service; khóa nội bộ chỉ cấp cho các bên tin cậy. Chuẩn messageCode chung của nhóm chưa được áp đặt; lỗi đọc có code nghiệp vụ EBOOK_PREVIEW_LIMIT, EBOOK_VERSION_CHANGED, READING_SESSION_CONFLICT.

Tạo JWT thử local bằng `npm run token:dev -- READER`, LIBRARIAN hoặc ADMIN. Chỉ sao chép dòng token vào Swagger Authorize. Book không cung cấp đăng nhập hay nâng cấp VIP; các nghiệp vụ này thuộc User/Admin.

## Danh sách 34 API

Các path dưới đây nằm sau /api/v1.

| Method | Path | Quyền | Chức năng |
| --- | --- | --- | --- |
| GET | `/books` | public | Tìm kiếm, lọc và phân trang sách |
| POST | `/books` | staff | Thêm sách và nhập kho ban đầu |
| GET | `/internal/stats/books` | adminOrInternal | Thống kê kho sách cho Admin |
| GET | `/books/{id}` | public | Chi tiết sách |
| PUT | `/books/{id}` | staff | Cập nhật thông tin sách (không sửa số lượng/ISBN) |
| DELETE | `/books/{id}` | staff | Ngừng lưu hành sách |
| POST | `/books/{id}/restock` | staff | Nhập kho bổ sung |
| PATCH | `/books/stock` | internal | Xuất/hoàn kho nguyên tử toàn phiếu, chống retry lặp |
| POST | `/books/reserve-stock` | internal | Giữ toàn bộ sách và chụp đơn giá gốc |
| POST | `/books/release-stock` | internal | Nhả toàn bộ giữ chỗ |
| GET | `/internal/stats/reads` | internal | Thống kê lượt đọc theo kỳ và đầu sách |
| PUT | `/books/{id}/ebook` | staff | Upload PDF hoặc đổi quyền FREE/VIP |
| DELETE | `/books/{id}/ebook` | staff | Gỡ Ebook, giữ sách giấy và thống kê phiên |
| GET | `/books/{id}/ebook/read` | reader | Cấp duy nhất trang PDF được phép, ghi phiên đọc |
| GET | `/books/{id}/ebook/progress` | reader | Lấy tiến độ và trang tiếp tục trong quyền hiện tại |
| PUT | `/books/{id}/ebook/progress` | reader | Lưu tiến độ; không tạo lượt đọc |
| GET | `/me/reading-history` | reader | Lịch sử đầu sách của độc giả hiện tại |
| GET | `/books/{id}/reviews/moderation` | staff | Xem toàn bộ hoặc lọc đánh giá cần kiểm duyệt |
| GET | `/books/{id}/inventory-logs` | staff | Lịch sử biến động kho |
| GET | `/books/{id}/reviews` | public | Đánh giá công khai và điểm trung bình |
| POST | `/books/{id}/reviews` | reader | Gửi hoặc cập nhật đánh giá của người dùng hiện tại |
| PATCH | `/books/{id}/review/{reviewId}/hide` | staff | Ẩn hoặc hiện đánh giá |
| GET | `/categories` | public | Danh sách danh mục |
| POST | `/categories` | staff | Thêm danh mục |
| PUT | `/categories/{id}` | staff | Cập nhật danh mục |
| DELETE | `/categories/{id}` | staff | Xóa danh mục chưa có liên kết |
| GET | `/authors` | public | Danh sách danh mục |
| POST | `/authors` | staff | Thêm danh mục |
| PUT | `/authors/{id}` | staff | Cập nhật danh mục |
| DELETE | `/authors/{id}` | staff | Xóa danh mục chưa có liên kết |
| GET | `/publishers` | public | Danh sách danh mục |
| POST | `/publishers` | staff | Thêm danh mục |
| PUT | `/publishers/{id}` | staff | Cập nhật danh mục |
| DELETE | `/publishers/{id}` | staff | Xóa danh mục chưa có liên kết |

## Quy tắc dữ liệu và kho

Mọi Books đều có bản giấy. Ebook là tùy chọn qua EbookFiles(BookId UNIQUE). Không có HasPhysicalCopy; HasEbook và số có thể mượn là trường tính toán. Mọi request tạo sách yêu cầu initialQuantity nguyên dương. rentalPrice/depositPrice là giá thuê/cọc gốc, không chứa ưu đãi hoặc số dư ví.

0 <= ReservedQuantity <= AvailableQuantity <= TotalQuantity. AvailableQuantity là số chưa xuất, bao gồm số đang giữ. AvailableToBorrow = AvailableQuantity - ReservedQuantity. Version tăng khi đổi kho, metadata hoặc giá. Tìm kiếm và chi tiết trả version để Borrow gửi khi giữ.

- reserve-stock: {requestId,userId,items:[{bookId,quantity,version}]}. Khóa sách theo Id tăng dần; toàn bộ thành công hoặc rollback. Chụp đơn giá gốc, chỉ tăng ReservedQuantity. Cùng requestId/nội dung trả kết quả đã giữ; khác trả 409.
- stock BORROW: {referenceId,transactionType:'BORROW',reservationId,items:[{bookId,quantity}],note?}. Giảm Available và Reserved, ghi đủ logs và chuyển COMMITTED trong cùng transaction. Phải khớp toàn bộ reservation HELD chưa hết hạn.
- stock RETURN: {referenceId,transactionType:'RETURN',items:[{bookId,quantity}],note?}. Bỏ reservationId; phải khớp đủ lần BORROW; tăng Available, giữ nguyên Reserved.
- release-stock: {reservationId,reason}. Nhả toàn bộ HELD; retry RELEASED/EXPIRED không nhả thêm. COMMITTED trả 409. Job 30 giây nhả các giữ chỗ hết hạn; commit quá hạn cũng nhả nguyên tử và trả 409.

quantity luôn dương. Khóa nghiệp vụ cùng referenceId tuần tự hóa cả BORROW và RETURN. Không trả từng phần trong phạm vi này. Lỗi bất kỳ dòng nào rollback cả kho và lịch sử. Timeout không chứng minh thất bại; Borrow retry cùng khóa để đối soát. Book không tạo/hủy phiếu, kiểm tra dư ví, tính ưu đãi hay giữ/hoàn cọc.

Schema giữ 12 bảng. Hai cột kỹ thuật bổ sung phục vụ retry chính xác: StockReservations.ReserveResult JSONB lưu kết quả giữ ban đầu; InventoryLogs.OperationResult JSONB lưu kết quả toàn giao dịch ở log đầu. Snapshot cùng commit với dữ liệu kho, không có bộ đếm/bảng tiền cọc mới. Bản ghi lịch sử trước migration chưa có snapshot; retry vẫn kiểm tra tập items và trả kết quả kho đã lưu trong log, không phát sinh lại biến động.

## Ebook và lượt đọc

PUT Ebook nhận multipart/form-data gồm file và accessLevel FREE/VIP. PDF không mã hóa, tối đa 50 MiB, backend xác định số trang. Có thể gửi JSON {accessLevel} để chỉ đổi quyền của Ebook có sẵn. Tạo lần đầu trả 201, cập nhật trả 200; thay file tăng FileVersion, đổi quyền giữ phiên bản. File được lưu bằng UUID trong kho riêng; rollback metadata dọn file mới, file cũ chỉ dọn sau commit.

GET ebook/read?page=N yêu cầu JWT READER và UUID X-Reading-Session-Id. Chỉ trả PDF chứa đúng trang được phép, Cache-Control no-store; không công khai đường dẫn file gốc. Client tạo UUID mới khi mở trình đọc và giữ nguyên khi chuyển trang/retry. Phiên gắn tài khoản, đầu sách, Ebook và phiên bản; dùng UUID khác ngữ cảnh trả 409.

Trang thành công ghi phiên duy nhất và upsert tiến độ trong transaction. PUT tiến độ không tạo lượt. File đổi đánh dấu needsRestart; lần đọc/lưu hợp lệ của bản mới đặt lại vị trí và maxPageRead. VIP hết hạn không xóa lịch sử nhưng resumePage bị giới hạn quyền hiện tại; không có trang được phép thì null. Gỡ Ebook xóa tiến độ và SET NULL EbookFileId của phiên cũ, vẫn giữ Books và tổng lượt đọc.

stats/reads yêu cầu from/to ISO 8601 có múi giờ, granularity hour|day|week|month, tùy chọn bookId. Khoảng [from,to); bucket Asia/Ho_Chi_Minh, tuần bắt đầu thứ Hai. Trả đủ kỳ rỗng, FREE+VIP=totalReads, uniqueReaders distinct toàn khoảng. Tối đa 10000 kỳ một request. Lượt đọc là phiên được backend cấp nội dung, không phải số trang hoặc chứng minh đã đọc hết.

## Kiểm thử

`npm test` tạo PostgreSQL cluster tạm riêng, không dùng database ứng dụng. Kiểm tra HTTP, khóa kho/cạnh tranh, rollback toàn phiếu, retry snapshot, upload/cấp trang PDF, quyền User/Admin bằng server giả lập, phiên/tiến độ/thống kê và migration 7 lên 12 bảng chạy lại hai lần. Cần PG_BIN khi PostgreSQL không ở đường dẫn mặc định.

## Lộ trình Postman đủ 34 API

Chạy `npm run postman:lab`, đợi LAB READY rồi import collection trong `postman/` và environment tự sinh trong `postman/.local/`. Lab chạy backend thật tại cổng 3102 với PostgreSQL tạm riêng, User/Admin giả lập tại 3101; không dùng BookDB thật hoặc mật khẩu trong .env. Collection có 147 request với 362 assertion bao phủ 34 API và các ca lỗi/rollback/retry.

Xem [lộ trình đầy đủ](postman/LO_TRINH_TEST_34_API.md), [collection](postman/LibHub_34_API.postman_collection.json) và [bảng ghi kết quả](postman/Test_Case_34_API.csv). Đặt Postman working directory vào backend/postman để đọc các PDF mẫu. Chạy lần lượt folder 00–07, 1 iteration; không chạy nguyên collection lab vào cổng 3002. Token/key lab là riêng và phải import lại environment sau mỗi lần khởi động lab. Dừng từ terminal khác bằng `npm run postman:stop` để dọn database/file tạm.
