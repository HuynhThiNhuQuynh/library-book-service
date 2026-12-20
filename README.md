# Library Book Service

Backend Node.js + Express 5 cho thành viên 2, sở hữu PostgreSQL BookDB. Triển khai 34 API quản lý sách, danh mục, đánh giá, kho trọn phiếu, Ebook, tiến độ/lượt đọc và thống kê.

## Chạy backend

```sh
cd backend
npm ci
npm run setup
npm run db:migrate
npm run db:check
npm run dev
```

Cấu hình database qua `backend/.env` trên máy của bạn. File này không được commit; dùng `.env.example` làm mẫu hoặc chạy `npm run setup` để tạo cấu hình local. Khi khởi động, backend chỉ kiểm tra schema và dữ liệu sẵn có, không tự tạo bảng hoặc seed lại.

- Swagger: http://127.0.0.1:3002/docs
- Health: http://127.0.0.1:3002/health
- API: `/api/books`, `/api/categories`, `/api/authors`, `/api/publishers`.
- Hỗ trợ thêm base path `/api/v1`.

Xem [hướng dẫn đầy đủ, payload và phân quyền](backend/README.md) và [hợp đồng xác thực](backend/docs/AUTHENTICATION.md). Book verify RS256 bằng public key của User, gọi introspection ở mỗi request bảo vệ và dùng roles hiện tại. Nhận USER_SERVICE_URL và BOOK_TO_USER_KEY từ User trước khi khởi động backend thật; thiếu cấu hình thì server dừng với thông báo rõ ràng. Khóa Borrow/Admin gọi vào Book tách riêng theo phạm vi. Test độc lập bằng npm run postman:lab, không cần User/Admin thật.

## Kiểm thử

```sh
cd backend
npm test
```

Bộ kiểm thử tạo PostgreSQL cluster tạm độc lập, sử dụng script tại `backend/sql`, kiểm tra HTTP và dọn cluster khi kết thúc. Cần PostgreSQL binaries; đặt biến `PG_BIN` nếu PostgreSQL không ở đường dẫn mặc định. Kiểm thử không sử dụng BookDB hiện có hoặc thông tin kết nối trong `.env`.

Script schema BookDB.sql có lệnh xóa bảng: chỉ dùng để khởi tạo database mới hoặc trong môi trường kiểm thử riêng. Database hiện có dùng npm run db:migrate, tự xuất bản sao lưu trước khi nâng cấp lên 12 bảng và giữ nguyên dữ liệu gốc.
