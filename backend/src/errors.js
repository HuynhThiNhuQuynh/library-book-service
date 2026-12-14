export class ApiError extends Error {
  constructor(status, message, details, code) { super(message); this.status = status; this.details = details; this.apiCode=code; }
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let status = err.status || 500;
  let message = err.message;
  if (err.code === '23505') { status = 409; message = 'ISBN hoặc tên danh mục đã tồn tại.'; }
  if (['23503','23001'].includes(err.code)) { status = 400; message = 'Dữ liệu tham chiếu không tồn tại hoặc danh mục đang được sách sử dụng.'; }
  if (['23514', '22003', '22001'].includes(err.code)) { status = 400; message = 'Dữ liệu vượt giới hạn hoặc vi phạm ràng buộc cơ sở dữ liệu.'; }
  if (err.type === 'entity.parse.failed') { status = 400; message = 'JSON không hợp lệ.'; }
  if(err.code==='LIMIT_FILE_SIZE') {status=413;message='File vượt giới hạn 50 MiB.';}
  else if(err.name==='MulterError') {status=400;message='Dữ liệu upload không hợp lệ.';}
  if (status >= 500) {
    console.error('Request failed:', err.code || err.name);
    message = status===503?'Không thể xác minh quyền hoặc truy cập dịch vụ cần thiết.':'Lỗi máy chủ hoặc kết nối BookDB.';
  }
  res.status(status).json({ success: false, message,...(err.apiCode?{code:err.apiCode}:{}), ...(err.details ? { errors: err.details,...(err.details.previewPages!==undefined?{previewPages:err.details.previewPages}:{}) } : {}) });
}
