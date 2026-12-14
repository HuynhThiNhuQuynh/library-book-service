import { z } from 'zod';
import { ApiError } from './errors.js';

const int = z.number().int().min(1).max(2147483647);
const queryInt = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(int);
const text = max => z.string().trim().min(1).max(max);
const optionalText = max => z.string().trim().max(max).nullable().optional();
export const idSchema = queryInt;
export const pagination = z.object({ page: queryInt.default(1), limit: queryInt.pipe(z.number().max(100)).default(10) });
export const bookQuery = pagination.extend({
  keyword: z.string().trim().max(250).optional(), categoryId: queryInt.optional(), authorId: queryInt.optional(),
  publisherId: queryInt.optional(), availableOnly: z.enum(['true', 'false']).transform(v => v === 'true').default(false),
  hasEbook: z.enum(['true','false']).transform(v=>v==='true').optional(), ebookAccessLevel:z.enum(['FREE','VIP']).optional(),
}).strict().refine(q=>!(q.hasEbook===false&&q.ebookAccessLevel),'Bộ lọc Ebook mâu thuẫn.');
export const logQuery = pagination.extend({ type: z.enum(['INITIAL', 'RESTOCK', 'BORROW', 'RETURN', 'ADJUSTMENT']).optional() }).strict();
const bookFields = {
  title: text(250), authorIds: z.array(int).min(1).max(100).refine(a => new Set(a).size === a.length, 'Tác giả bị trùng.'),
  categoryId: int, publisherId: int, price: z.number().min(0).max(99999999.99).multipleOf(0.01),
  publicationYear: z.number().int().min(1).max(9999).nullable().optional(), pageCount: int.nullable().optional(),
  language: text(50), summary: optionalText(100000), coverUrl: optionalText(500),
  rentalPrice:z.number().min(0).max(99999999.99).multipleOf(0.01),
  depositPrice:z.number().min(0).max(9999999999.99).multipleOf(0.01),
};
export const createBook = z.object({ ...bookFields, isbn: text(20), price: bookFields.price.default(0),
  language: bookFields.language.default('Tiếng Việt'),rentalPrice:bookFields.rentalPrice.default(0),depositPrice:bookFields.depositPrice.default(0), initialQuantity: int }).strict();
export const updateBook = z.object(bookFields).partial().strict().refine(v => Object.keys(v).length > 0, 'Cần ít nhất một trường cập nhật.');
export const restock = z.object({ addedQuantity: int, note: optionalText(250) }).strict();
const items = schema=>z.array(schema).min(1).max(100).refine(a=>new Set(a.map(i=>i.bookId)).size===a.length,'bookId bị trùng.');
const item=z.object({bookId:int,quantity:int}).strict();
const version=z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
export const reserve=z.object({requestId:text(100),userId:int,items:items(item.extend({version}))}).strict();
export const release=z.object({reservationId:int,reason:text(250)}).strict();
export const stock=z.object({referenceId:int,transactionType:z.enum(['BORROW','RETURN']),reservationId:int.optional(),items:items(item),note:optionalText(250)}).strict()
  .refine(v=>v.transactionType==='BORROW'?v.reservationId!==undefined:v.reservationId===undefined,'BORROW cần reservationId; RETURN không nhận reservationId.');
export const ebook=z.object({accessLevel:z.enum(['FREE','VIP'])}).strict();
export const readPage=z.object({page:queryInt}).strict();
export const sessionId=z.uuid();
export const progress=z.object({currentPage:int,fileVersion:int}).strict();
export const moderation=pagination.extend({isHidden:z.enum(['true','false']).transform(v=>v==='true').optional()}).strict();
export const readStats=z.object({from:z.iso.datetime({offset:true}),to:z.iso.datetime({offset:true}),granularity:z.enum(['hour','day','week','month']),bookId:queryInt.optional()}).strict()
  .refine(q=>Date.parse(q.from)<Date.parse(q.to),'from phải nhỏ hơn to.');
export const review = z.object({ rating: z.number().int().min(1).max(5), comment: text(10000) }).strict();
export const hide = z.object({ isHidden: z.boolean() }).strict();
export const category = z.object({ name: text(100), description: optionalText(500) }).strict();
export const author = z.object({ name: text(150), bio: optionalText(100000) }).strict();
export const publisher = z.object({ name: text(150), address: optionalText(250), phoneNumber: optionalText(20),
  email: z.union([z.email().max(100), z.literal('')]).nullable().optional(),
  website: z.union([z.url().max(255).refine(v => /^https?:\/\//i.test(v), 'Website phải dùng HTTP/HTTPS.'), z.literal('')]).nullable().optional(),
}).strict();

export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, 'Dữ liệu đầu vào không hợp lệ.', result.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })));
  return result.data;
}
export function validate(schema, source = 'body') {
  return (req, res, next) => { req.validated ??= {}; req.validated[source] = parse(schema, req[source]); next(); };
}
export function validateId(param) {
  return (req, res, next) => { req.ids ??= {}; req.ids[param] = parse(idSchema, req.params[param]); next(); };
}
