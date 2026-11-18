# Book Catalog Service — Thành viên 2 (BookDB)

Backend Node.js + Express 5, PostgreSQL qua `pg`. Triển khai đủ **24 API** trong `Thiết kế API.xlsx`, đối chiếu với hai tài liệu phân chia service/phân công CSDL và schema `BookDB.sql`.

## Chạy lần đầu

Yêu cầu Node.js >= 22 và PostgreSQL đang chạy. Mở terminal tại thư mục `library-book-service/backend`:

```powershell
npm install
npm run setup
npm run db:check
npm run dev
```

`npm run setup` hỏi thông tin kết nối, tạo `.env` và sinh khóa thử nghiệm local. Mật khẩu không hiển thị khi nhập. File `.env` được `.gitignore` bỏ qua. Có thể sao chép `.env.example` thành `.env` và tự điền thay cho bước setup; cần đặt `JWT_SECRET` và `INTERNAL_SERVICE_TOKEN` có ít nhất 32 ký tự ngẫu nhiên.

Đã kiểm tra cấu hình PostgreSQL trên máy: server đang chạy ở **localhost:5432**. Database dự kiến là **BookDB**, username mặc định thường là **postgres**.

Nếu chưa biết thông tin kết nối:

1. Mở pgAdmin → Servers → chuột phải server đang dùng → Properties → Connection. Xem **Host name/address**, **Port**, **Username**.
2. Mở Databases để xem đúng tên database, bao gồm chữ hoa/thường (`BookDB` khác `bookdb`).
3. Mật khẩu là mật khẩu PostgreSQL đã dùng khi tạo kết nối. Nếu pgAdmin nhớ mật khẩu, bạn có thể đang không cần nhập lại khi mở pgAdmin; đó không phải mật khẩu mới do backend tạo.
4. Điền các trường `DB_*` trong `.env`. `npm run db:check` chỉ đọc số lượng bản ghi, không ghi dữ liệu.

Mở sau khi chạy thành công:

- Swagger: <http://127.0.0.1:3002/docs>
- Health check: <http://127.0.0.1:3002/health>
- Danh sách sách: <http://127.0.0.1:3002/api/books>

`npm start` chạy bình thường, `npm run dev` tự khởi động lại khi sửa code. Để truy cập từ Android/thiết bị khác, đổi `HOST=0.0.0.0` trong `.env`, dùng IP LAN của máy và cấu hình firewall phù hợp. `CORS_ORIGINS` là danh sách origin web được phép, ngăn cách bằng dấu phẩy.

## Xác thực và thử trên Swagger/Postman

Chưa có User Service thì tạo JWT thử nghiệm ở local:

```powershell
npm run token:dev -- LIBRARIAN
npm run token:dev -- READER
npm run token:dev -- ADMIN
```

Copy **chỉ dòng token** vào nút Authorize → BearerAuth trong Swagger; với Postman chọn Authorization → Bearer Token. ID thử theo seed nhóm: ADMIN=1, LIBRARIAN=2, READER=3. Không có endpoint đăng nhập hoặc bỏ qua xác thực trong Book Service.

Khi tích hợp, thống nhất với thành viên 1: token **HS256**, `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`; JWT có `sub` (hoặc `userId`/`id`), `role`, `exp` và `status`. Nếu User Service dùng RS256/JWKS, cần thay cấu hình xác minh trong `src/auth.js`. Token có `status=BANNED` bị từ chối. Backend hiện đọc trạng thái trong JWT; khóa tài khoản sau khi đã cấp token cần cơ chế thu hồi token hoặc kiểm tra trạng thái với User Service do nhóm thống nhất.

Stock API chỉ nhận header:

```text
X-Internal-Service-Token: <INTERNAL_SERVICE_TOKEN trong .env>
```

Chia sẻ token này riêng với Borrow Service và Admin Service. JWT của thủ thư không thay thế được token nội bộ cho API cập nhật kho. API thống kê nhận token nội bộ **hoặc** JWT ADMIN. Không dùng khóa local thử nghiệm làm khóa triển khai thật.

## Danh sách 24 API

Base path chính `/api` theo Excel; hỗ trợ thêm `/api/v1` theo tài liệu kiến trúc. Ví dụ `/api/books` và `/api/v1/books` có cùng hành vi.

| Method | Path (sau base path) | Quyền | Chức năng |
| --- | --- | --- | --- |
| GET | `/books` | Public | Tìm kiếm, lọc, phân trang |
| GET | `/books/:id` | Public | Chi tiết sách, tác giả, thể loại, NXB, điểm đánh giá |
| POST | `/books` | LIBRARIAN, ADMIN | Thêm sách, tác giả liên kết và log INITIAL |
| PUT | `/books/:id` | LIBRARIAN, ADMIN | Cập nhật thông tin, đồng bộ tác giả |
| DELETE | `/books/:id` | LIBRARIAN, ADMIN | Xóa mềm DISCONTINUED |
| POST | `/books/:id/restock` | LIBRARIAN, ADMIN | Nhập kho và log RESTOCK |
| PATCH | `/books/:id/stock` | Internal | Cập nhật mượn/trả và log BORROW/RETURN |
| GET | `/books/statistics` | Internal hoặc ADMIN | Thống kê tổng đầu sách/số lượng/tồn/đang mượn |
| GET | `/books/:id/inventory-logs` | LIBRARIAN, ADMIN | Lịch sử biến động, lọc type, phân trang |
| GET | `/books/:id/reviews` | Public | Đánh giá chưa bị ẩn và điểm trung bình |
| POST | `/books/:id/reviews` | READER | Upsert đánh giá của người dùng hiện tại |
| PATCH | `/books/:id/review/:reviewId/hide` | LIBRARIAN, ADMIN | Ẩn/hiện đánh giá |
| GET | `/categories` | Public | Danh sách thể loại |
| POST | `/categories` | LIBRARIAN, ADMIN | Thêm thể loại |
| PUT | `/categories/:id` | LIBRARIAN, ADMIN | Sửa thể loại |
| DELETE | `/categories/:id` | LIBRARIAN, ADMIN | Xóa thể loại chưa được sử dụng |
| GET | `/authors` | Public | Danh sách tác giả |
| POST | `/authors` | LIBRARIAN, ADMIN | Thêm tác giả |
| PUT | `/authors/:id` | LIBRARIAN, ADMIN | Sửa tác giả |
| DELETE | `/authors/:id` | LIBRARIAN, ADMIN | Xóa tác giả chưa được sử dụng |
| GET | `/publishers` | Public | Danh sách NXB |
| POST | `/publishers` | LIBRARIAN, ADMIN | Thêm NXB |
| PUT | `/publishers/:id` | LIBRARIAN, ADMIN | Sửa NXB |
| DELETE | `/publishers/:id` | LIBRARIAN, ADMIN | Xóa NXB chưa được sử dụng |

Route ẩn đánh giá trong Excel có hai biến cùng tên `:id`; code phân biệt `:id` là mã sách và `:reviewId` là mã đánh giá, đồng thời hỗ trợ alias `/books/:id/reviews/:reviewId/hide`.

## Payload mẫu

Thêm sách — POST `/api/books`:

```json
{
  "title": "Sách mới",
  "isbn": "978-604-00-9999-1",
  "authorIds": [2, 3],
  "categoryId": 1,
  "publisherId": 3,
  "price": 150000,
  "publicationYear": 2026,
  "pageCount": 300,
  "language": "Tiếng Việt",
  "initialQuantity": 5,
  "summary": "Giới thiệu sách",
  "coverUrl": "https://example.com/cover.jpg"
}
```

Cập nhật — PUT `/api/books/:id`: nhận các trường thông tin như trên, có thể gửi riêng trường cần sửa. **Không nhận** `isbn`, `initialQuantity`, `totalQuantity`, `availableQuantity` hoặc `status`; trường không được hỗ trợ trả 400. Để xóa nội dung tùy chọn như `summary`, gửi `null`. Tác giả mới có vai trò mặc định “Tác giả chính”; tác giả còn giữ lại không mất vai trò cũ từ seed.

Nhập kho — POST `/api/books/:id/restock`:

```json
{ "addedQuantity": 20, "note": "Nhập bổ sung" }
```

Duyệt mượn — PATCH `/api/books/:id/stock`:

```json
{ "changeQuantity": -1, "referenceId": 123, "transactionType": "BORROW", "note": "Duyệt phiếu 123" }
```

Trả sách dùng cùng `referenceId`, `transactionType="RETURN"`, `changeQuantity=1`. Gộp số lượng mỗi đầu sách trong một phiếu trước khi gọi. Gọi lại cùng bộ `(bookId, referenceId, transactionType)` và cùng số lượng trả kết quả đã ghi, không cộng/trừ lần nữa; số lượng khác trả 409. Phạm vi transaction là **một cuốn sách**; Borrow Service cần xử lý bù hoặc điều phối nếu một phiếu chứa nhiều đầu sách và một lời gọi bị lỗi.

Đánh giá — POST `/api/books/:id/reviews`:

```json
{ "rating": 5, "comment": "Sách rất hay" }
```

UserId lấy từ JWT. Gửi lại sẽ sửa đánh giá cũ, không tạo thêm; chỉnh sửa không tự hiện lại nhận xét đã bị thủ thư ẩn.

Ẩn/hiện — PATCH `/api/books/:id/review/:reviewId/hide`:

```json
{ "isHidden": true }
```

Tìm kiếm mẫu: `/api/books?keyword=Martin&categoryId=1&authorId=2&publisherId=3&availableOnly=true&page=1&limit=10`. `keyword` tìm theo tên sách/ISBN/tên tác giả, không phân biệt hoa thường. `page`, `limit` là số nguyên dương, `limit` tối đa 100. Inventory logs hỗ trợ `type=INITIAL|RESTOCK|BORROW|RETURN|ADJUSTMENT`.

Response thành công có `success: true`, `data`, `message` nếu là thao tác ghi, `pagination` nếu phân trang. Lỗi có `success: false`, `message`, và `errors` nếu lỗi validation. Tạo mới trả 201; lỗi dữ liệu 400, chưa xác thực 401, thiếu quyền 403, không tìm thấy 404, trùng ISBN/tên hoặc mâu thuẫn giao dịch 409.

## Cơ sở dữ liệu và phạm vi

- Không có thao tác tự chạy `BookDB.sql`, seed hay migration khi khởi động. Hai script SQL gốc có lệnh xóa bảng nên không chạy lại trên dữ liệu của bạn.
- Dùng tên bảng/cột lowercase (`books`, `bookauthors`, `availablequantity`...), đúng hành vi PostgreSQL khi script khai báo không có dấu nháy kép.
- Mỗi thao tác nhập sách/nhập kho/mượn trả và ghi lịch sử dùng cùng một PostgreSQL client trong transaction. Khóa hàng sách và atomic UPDATE ngăn âm kho hoặc trả vượt tổng kho khi có yêu cầu đồng thời.
- Xóa sách là cập nhật `DISCONTINUED`; từ chối nếu số bản khả dụng nhỏ hơn tổng số bản. Danh mục đang liên kết bị PostgreSQL từ chối xóa, backend trả 400.
- Thống kê tính các sách ACTIVE. Lịch sử kho của sách đã ngừng lưu hành vẫn tra cứu được bởi nhân viên.
- Chỉ truy cập BookDB; UserId/ReferenceId là tham chiếu logic, không tạo khóa ngoại sang database khác.
- Tài liệu `Mo_Ta_Pham_Vi_Va_Cap_Nhat_UseCase.docx` mới có Ebook/VIP, RentalPrice, DepositPrice nhưng file Excel và schema BookDB được cung cấp chưa có bảng/cột/API tương ứng. Bản này triển khai 24 API trong danh sách, chưa triển khai phần mở rộng đó hoặc tự thay đổi schema.

## Kiểm thử

```powershell
npm test
```

Kiểm thử tích hợp tạo **PostgreSQL cluster tạm riêng**, chạy schema/seed gốc tại cluster tạm, kiểm tra qua HTTP, rồi dừng và dọn cluster. Không sử dụng biến DB_* của ứng dụng hoặc BookDB đang dùng. Trên máy hiện tại dùng PostgreSQL 18 tại `C:/Program Files/PostgreSQL/18/bin`; máy khác có thể đặt biến `PG_BIN` trỏ tới thư mục chứa `initdb`, `pg_ctl`. Trên Linux mặc định lấy từ `pg_config --bindir` và cần chạy bằng tài khoản cho phép `initdb` (không phải root).

Kiểm tra gồm: 24 API, quan hệ nhiều tác giả, lọc và phân trang, xác thực/phân quyền, khóa tài khoản trong JWT, khóa ngoại, ISBN/tên trùng, upsert/ẩn đánh giá, nhập kho, log, ngừng lưu hành, hai yêu cầu mượn đồng thời, gọi lại mượn/trả, và rollback khi ghi log lỗi.

## Cấu trúc

```text
src/
  app.js                 Express middleware và mount routes
  server.js              Kiểm tra kết nối, mở cổng, graceful shutdown
  config.js              Đọc biến môi trường
  db.js                  Pool, transaction, kiểm tra schema
  auth.js                JWT, role, token nội bộ
  validation.js          Schema dữ liệu Zod
  routes.js              Routes sách và danh mục
  services/books.js      SQL và nghiệp vụ sách/đánh giá/kho
  openapi.js             Đặc tả Swagger cho 24 API
scripts/                 Cấu hình local, kiểm tra kết nối, token thử
test/                    Kiểm thử tích hợp PostgreSQL tạm
```

Tham khảo cách dùng thư viện: [node-postgres transactions](https://node-postgres.com/features/transactions), [Express 5 error handling](https://expressjs.com/en/guide/error-handling/).
