import { Router } from 'express';
import { bookService } from './services/books.js';
import { authentication } from './auth.js';
import { ApiError } from './errors.js';
import * as v from './validation.js';
import multer from 'multer';
import {stockService} from './services/stock.js';
import {ebookService} from './services/ebooks.js';

const ok = (res, data, message, status=200) => res.status(status).json({success:true,...(message ? {message} : {}),...(data === undefined ? {} : {data})});

export function apiRouter(pool, config) {
  const api=Router(), books=Router(), service=bookService(pool), auth=authentication(config);
  const stock=stockService(pool,config),ebooks=ebookService(pool,config);
  const reader=[auth.requireJwt,auth.roles('READER'),(req,res,next)=>{res.set('Cache-Control','private, no-store');next();}];
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:52428800,files:1,fields:1,parts:2,fieldSize:100,fieldNameSize:100}}).single('file');
  api.use(auth.serviceIdentity);
  api.get('/internal/stats/books',auth.adminOrInternal,async(req,res)=>ok(res,await service.statistics()));
  api.get('/internal/stats/reads',auth.internal,v.validate(v.readStats,'query'),async(req,res)=>ok(res,await service.readStatistics(req.validated.query)));
  api.get('/me/reading-history',...reader,v.validate(v.pagination.strict(),'query'),async(req,res)=>res.json({success:true,...await ebooks.history(req.user.id,req.validated.query)}));
  books.get('/',v.validate(v.bookQuery,'query'),async(req,res)=>res.json({success:true,...await service.list(req.validated.query)}));
  // Compatibility alias; the canonical contract is /internal/stats/books.
  books.get('/statistics',auth.adminOrInternal,async(req,res)=>ok(res,await service.statistics()));
  books.post('/',...auth.staff,v.validate(v.createBook),async(req,res)=>ok(res,await service.create(req.validated.body,req.user.id),'Thêm sách mới thành công',201));
  books.post('/reserve-stock',auth.internal,v.validate(v.reserve),async(req,res)=>ok(res,await stock.reserve(req.validated.body)));
  books.post('/release-stock',auth.internal,v.validate(v.release),async(req,res)=>ok(res,await stock.release(req.validated.body)));
  books.patch('/stock',auth.internal,v.validate(v.stock),async(req,res)=>ok(res,await stock.apply(req.validated.body),'Cập nhật tồn kho thành công'));
  books.use('/:id',v.validateId('id'));
  books.get('/:id',async(req,res)=>ok(res,await service.detail(req.ids.id)));
  books.put('/:id',...auth.staff,v.validate(v.updateBook),async(req,res)=>ok(res,await service.update(req.ids.id,req.validated.body),'Cập nhật thông tin sách thành công'));
  books.delete('/:id',...auth.staff,async(req,res)=>ok(res,await service.discontinue(req.ids.id),'Xóa sách thành công'));
  books.post('/:id/restock',...auth.staff,v.validate(v.restock),async(req,res)=>ok(res,await service.restock(req.ids.id,req.validated.body,req.user.id),'Nhập kho bổ sung thành công'));
  books.put('/:id/ebook',...auth.staff,upload,v.validate(v.ebook),async(req,res)=>{
    const result=await ebooks.put(req.ids.id,req.validated.body,req.file,req.user.id);
    ok(res,result.data,undefined,result.created?201:200);
  });
  books.delete('/:id/ebook',...auth.staff,async(req,res)=>{await ebooks.remove(req.ids.id);ok(res,undefined,'Đã gỡ Ebook');});
  books.get('/:id/ebook/read',...reader,v.validate(v.readPage,'query'),async(req,res)=>{
    const sessionId=v.parse(v.sessionId,req.get('X-Reading-Session-Id'));
    const result=await ebooks.read(req.ids.id,req.user.id,req.validated.query.page,sessionId);
    res.set(result.headers).send(result.bytes);
  });
  books.get('/:id/ebook/progress',...reader,async(req,res)=>{
    const result=await ebooks.progress(req.ids.id,req.user.id);
    if(result.data===null)res.json({success:true,...result});else ok(res,result);
  });
  books.put('/:id/ebook/progress',...reader,v.validate(v.progress),async(req,res)=>ok(res,await ebooks.putProgress(req.ids.id,req.user.id,req.validated.body)));
  books.get('/:id/inventory-logs',...auth.staff,v.validate(v.logQuery,'query'),async(req,res)=>res.json({success:true,...await service.logs(req.ids.id,req.validated.query)}));
  books.get('/:id/reviews',v.validate(v.pagination.strict(),'query'),async(req,res)=>res.json({success:true,...await service.reviews(req.ids.id,req.validated.query)}));
  books.get('/:id/reviews/moderation',...auth.staff,v.validate(v.moderation,'query'),async(req,res)=>res.json({success:true,...await service.moderation(req.ids.id,req.validated.query)}));
  books.post('/:id/reviews',auth.requireJwt,auth.roles('READER'),v.validate(v.review),async(req,res)=>ok(res,await service.upsertReview(req.ids.id,req.validated.body,req.user.id),'Gửi đánh giá thành công'));
  // Excel uses the singular /review/ path. Also accept /reviews/ for clients using REST naming.
  books.patch(['/:id/review/:reviewId/hide','/:id/reviews/:reviewId/hide'],...auth.staff,v.validateId('reviewId'),v.validate(v.hide),async(req,res)=>ok(res,await service.hideReview(req.ids.id,req.ids.reviewId,req.validated.body.isHidden),'Cập nhật trạng thái đánh giá thành công'));
  api.use('/books',books);

  // Table/column identifiers below come solely from this fixed allowlist.
  for (const [table,schema,columns] of [
    ['categories',v.category,{name:'name',description:'description'}],
    ['authors',v.author,{name:'name',bio:'bio'}],
    ['publishers',v.publisher,{name:'name',address:'address',phoneNumber:'phonenumber',email:'email',website:'website'}],
  ]) {
    const router=Router();
    const select = `id,${Object.entries(columns).map(([key,column])=>`${column} AS "${key}"`).join(',')},createdat AS "createdAt"`;
    router.get('/',async(req,res)=>ok(res,(await pool.query(`SELECT ${select} FROM ${table} ORDER BY id`)).rows));
    router.post('/',...auth.staff,v.validate(schema),async(req,res)=>{
      const input=req.validated.body, keys=Object.keys(columns);
      const {rows:[item]}=await pool.query(`INSERT INTO ${table} (${keys.map(k=>columns[k]).join(',')}) VALUES (${keys.map((_,i)=>`$${i+1}`).join(',')}) RETURNING ${select}`,keys.map(k=>input[k]??null));
      ok(res,item,'Thêm mới danh mục thành công',201);
    });
    router.put('/:id',...auth.staff,v.validateId('id'),v.validate(schema),async(req,res)=>{
      const keys=Object.keys(columns),input=req.validated.body;
      const {rows:[item]}=await pool.query(`UPDATE ${table} SET ${keys.map((k,i)=>`${columns[k]}=$${i+2}`).join(',')} WHERE id=$1 RETURNING ${select}`,[req.ids.id,...keys.map(k=>input[k]??null)]);
      if(!item) throw new ApiError(404,'Danh mục không tồn tại.');
      ok(res,item,'Cập nhật danh mục thành công');
    });
    router.delete('/:id',...auth.staff,v.validateId('id'),async(req,res)=>{
      const result=await pool.query(`DELETE FROM ${table} WHERE id=$1`,[req.ids.id]);
      if(!result.rowCount) throw new ApiError(404,'Danh mục không tồn tại.');
      ok(res,undefined,'Xóa danh mục thành công');
    });
    api.use(`/${table}`,router);
  }
  return api;
}
