import { z } from 'zod';
import * as v from './validation.js';

const json = schema => z.toJSONSchema(schema, { io:'input', unrepresentable:'any' });
const definitions = [
  ['get','/books','Tìm kiếm, lọc và phân trang sách','public',null,v.bookQuery],
  ['post','/books','Thêm sách và nhập kho ban đầu','staff',v.createBook],
  ['get','/books/statistics','Thống kê kho sách','adminOrInternal'],
  ['get','/books/{id}','Chi tiết sách','public'],
  ['put','/books/{id}','Cập nhật thông tin sách (không sửa số lượng/ISBN)','staff',v.updateBook],
  ['delete','/books/{id}','Ngừng lưu hành sách','staff'],
  ['post','/books/{id}/restock','Nhập kho bổ sung','staff',v.restock],
  ['patch','/books/{id}/stock','Cập nhật kho khi mượn/trả (gọi lại an toàn theo mã phiếu)','internal',v.stock],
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
  if(query) for(const [name,schema] of Object.entries(json(query).properties)) parameters.push({name,in:'query',required:false,schema});
  (paths[path]??={})[method]={
    summary, tags:[path.split('/')[1]], description:`Quyền: ${access}.`,
    security: access==='public'?[]:access==='internal'?[{InternalServiceToken:[]}]:access==='adminOrInternal'?[{BearerAuth:[]},{InternalServiceToken:[]}]:[{BearerAuth:[]}],
    parameters,
    ...(body?{requestBody:{required:true,content:{'application/json':{schema:json(body)}}}}:{}),
    responses:Object.fromEntries([...(method==='post' && !path.endsWith('/reviews') && !path.endsWith('/restock')?[201]:[200]),400,401,403,404,409,500].map(status=>[status,{description:status<300?'Thành công: { success: true, data, message?, pagination? }':'Lỗi: { success: false, message, errors? }'}])),
  };
}
export const openapi={
  openapi:'3.1.0',info:{title:'Book Catalog Service — BookDB',version:'1.0.0',description:'24 API cho thành viên 2. Không tự tạo bảng hoặc seed lại. Query limit tối đa 100. Sách ngừng lưu hành không xuất hiện ở API công khai.'},
  servers:[{url:'/api'},{url:'/api/v1'}],
  components:{securitySchemes:{BearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'},InternalServiceToken:{type:'apiKey',in:'header',name:'X-Internal-Service-Token'}}},paths,
};
