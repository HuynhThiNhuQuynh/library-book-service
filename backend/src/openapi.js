import { z } from 'zod';
import * as v from './validation.js';

const json = schema => z.toJSONSchema(schema, { io:'input', unrepresentable:'any' });
const definitions = [
  ['get','/books','Tìm kiếm, lọc và phân trang sách','public',null,v.bookQuery],
  ['post','/books','Thêm sách và nhập kho ban đầu','staff',v.createBook],
  ['get','/internal/stats/books','Thống kê kho sách cho Admin','adminOrInternal'],
  ['get','/books/{id}','Chi tiết sách','public'],
  ['put','/books/{id}','Cập nhật thông tin sách (không sửa số lượng/ISBN)','staff',v.updateBook],
  ['delete','/books/{id}','Ngừng lưu hành sách','staff'],
  ['post','/books/{id}/restock','Nhập kho bổ sung','staff',v.restock],
  ['patch','/books/stock','Xuất/hoàn kho nguyên tử toàn phiếu, chống retry lặp','internal',v.stock],
  ['post','/books/reserve-stock','Giữ toàn bộ sách và chụp đơn giá gốc','internal',v.reserve],
  ['post','/books/release-stock','Nhả toàn bộ giữ chỗ','internal',v.release],
  ['get','/internal/stats/reads','Thống kê lượt đọc theo kỳ và đầu sách','internal',null,v.readStats],
  ['put','/books/{id}/ebook','Upload PDF hoặc đổi quyền FREE/VIP','staff',v.ebook],
  ['delete','/books/{id}/ebook','Gỡ Ebook, giữ sách giấy và thống kê phiên','staff'],
  ['get','/books/{id}/ebook/read','Cấp duy nhất trang PDF được phép, ghi phiên đọc','reader',null,v.readPage],
  ['get','/books/{id}/ebook/progress','Lấy tiến độ và trang tiếp tục trong quyền hiện tại','reader'],
  ['put','/books/{id}/ebook/progress','Lưu tiến độ; không tạo lượt đọc','reader',v.progress],
  ['get','/me/reading-history','Lịch sử đầu sách của độc giả hiện tại','reader',null,v.pagination],
  ['get','/books/{id}/reviews/moderation','Xem toàn bộ hoặc lọc đánh giá cần kiểm duyệt','staff',null,v.moderation],
  ['get','/books/{id}/inventory-logs','Lịch sử biến động kho','staff',null,v.logQuery],
  ['get','/books/{id}/reviews','Đánh giá công khai và điểm trung bình','public',null,v.pagination],
  ['post','/books/{id}/reviews','Gửi hoặc cập nhật đánh giá của người dùng hiện tại','reader',v.review],
  ['patch','/books/{id}/review/{reviewId}/hide','Ẩn hoặc hiện đánh giá','staff',v.hide],
];
for(const [resource,schema] of [['categories',v.category],['authors',v.author],['publishers',v.publisher]]) {
  definitions.push(['get',`/${resource}`,'Danh sách danh mục','public'],['post',`/${resource}`,'Thêm danh mục','staff',schema],
    ['put',`/${resource}/{id}`,'Cập nhật danh mục','staff',schema],['delete',`/${resource}/{id}`,'Xóa danh mục chưa có liên kết','staff']);
}
const paths={};
for(const [method,path,summary,access,body,query] of definitions) {
  const parameters=[...path.matchAll(/\{(\w+)\}/g)].map(([,name])=>({name,in:'path',required:true,schema:{type:'integer',minimum:1}}));
  if(query) {const definition=json(query);for(const [name,schema] of Object.entries(definition.properties)) parameters.push({name,in:'query',required:definition.required?.includes(name)||false,schema});}
  (paths[path]??={})[method]={
    summary, tags:[path.split('/')[1]], description:`Quyền: ${access}. JWT RS256 + introspection không cache; roles lấy từ User. API key giới hạn theo service và method/path.`,
    security: access==='public'?[]:access==='internal'?[{InternalApiKey:[]}]:access==='adminOrInternal'?[{BearerAuth:[]},{InternalApiKey:[]}]:[{BearerAuth:[]}],
    parameters,
    ...(body?{requestBody:{required:true,content:{'application/json':{schema:json(body)}}}}:{}),
    responses:Object.fromEntries([...(method==='post' && !path.endsWith('/reviews') && !path.endsWith('/restock')?[201]:[200]),400,401,403,404,409,500].map(status=>[status,{description:status<300?'Thành công: { success: true, data, message?, pagination? }':'Lỗi: { success: false, message, errors? }'}])),
  };
}
const count=z.int().nonnegative();
const timestamp=z.iso.datetime({offset:true});
const statsResponse=(description,data)=>({
  description,
  content:{'application/json':{schema:z.toJSONSchema(z.object({success:z.literal(true),data}))}},
});
paths['/internal/stats/books'].get.responses[200]=statsResponse(
  'Kho đang lưu hành. byCategory đếm đầu sách ACTIVE theo thể loại chính, không đếm số bản. Kho trống trả [].',
  z.object({
    totalTitles:count,totalPhysicalTitles:count,totalCopies:count,availableCopies:count,borrowedCopies:count,
    reservedCopies:count,availableToBorrowCopies:count,totalEbooks:count,readerEbookPairs:count,
    byCategory:z.array(z.object({category:z.string(),count})),
  }),
);
paths['/internal/stats/reads'].get.responses[200]=statsResponse(
  'Phiên đọc trong [from, to), lọc theo bookId nếu có. Hạng thẻ tại thời điểm đọc. Kỳ rỗng trả 0. Các trường *Reads và bucketStart được giữ cho client cũ.',
  z.object({
    from:timestamp,to:timestamp,granularity:v.readStats.shape.granularity,timezone:z.literal('Asia/Ho_Chi_Minh'),
    total:count,byMemberTier:z.object({FREE:count,VIP:count}),uniqueReaders:count,totalReads:count,
    series:z.array(z.object({start:timestamp,free:count,vip:count,bucketStart:timestamp,freeReads:count,vipReads:count,totalReads:count})),
  }),
);
const ebookPut=paths['/books/{id}/ebook'].put;
ebookPut.requestBody.content['multipart/form-data']={schema:{type:'object',additionalProperties:false,required:['file','accessLevel'],properties:{file:{type:'string',format:'binary',description:'PDF không mã hóa, tối đa 50 MiB; backend xác định số trang.'},accessLevel:{type:'string',enum:['FREE','VIP']}}}};
ebookPut.responses[201]={description:'Tạo Ebook lần đầu.'};ebookPut.responses[413]={description:'File vượt 50 MiB.'};
paths['/books/{id}/ebook/read'].get.parameters.push({name:'X-Reading-Session-Id',in:'header',required:true,schema:{type:'string',format:'uuid'}});
paths['/books/{id}/ebook/read'].get.responses[200]={description:'Chỉ một trang được phép. Không trả PDF gốc; Cache-Control: no-store.',content:{'application/pdf':{schema:{type:'string',format:'binary'}}},headers:Object.fromEntries(['X-Ebook-Page','X-Ebook-Total-Pages','X-Ebook-File-Version','X-Ebook-Preview-Pages','X-Reading-Session-Id'].map(name=>[name,{schema:{type:'string'}}]))};
for(const path of ['/books/{id}/ebook/read','/books/{id}/ebook/progress'])for(const operation of Object.values(paths[path]))operation.responses[503]={description:'Không xác minh được quyền từ User/Admin hoặc file không sẵn sàng.'};
for(const path of ['/books/reserve-stock','/books/release-stock']) {delete paths[path].post.responses[201];paths[path].post.responses[200]={description:'Thành công hoặc retry cùng nội dung.'};}
export const openapi={
  openapi:'3.1.0',info:{title:'LibHub Book & E-Reading Service',version:'2.0.0',description:'34 API cho thành viên 2. Cần chạy migration giữ dữ liệu trước khi khởi động với schema cũ. Không tự seed. User/Admin là API phụ thuộc, không tính vào 34 API.'},
  servers:[{url:'/api/v1'},{url:'/api'}],
  components:{securitySchemes:{BearerAuth:{type:'http',scheme:'bearer',bearerFormat:'RS256 at+jwt',description:'User cấp JWT (kid=user-access-v1, iss=urn:library:user-service, aud=library-api). Book verify RSA Public Key và introspect phiên/roles mỗi request.'},InternalApiKey:{type:'apiKey',in:'header',name:'X-Internal-Api-Key',description:'BORROW_TO_BOOK_KEY: reserve/release/stock và GET sách. ADMIN_TO_BOOK_KEY: stats/books, stats/reads. Không dùng khóa chung hoặc header cũ.'}}},paths,
};
