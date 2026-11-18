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
}).strict();
export const logQuery = pagination.extend({ type: z.enum(['INITIAL', 'RESTOCK', 'BORROW', 'RETURN', 'ADJUSTMENT']).optional() }).strict();
const bookFields = {
  title: text(250), authorIds: z.array(int).min(1).max(100).refine(a => new Set(a).size === a.length, 'Tác giả bị trùng.'),
  categoryId: int, publisherId: int, price: z.number().min(0).max(99999999.99).multipleOf(0.01),
  publicationYear: z.number().int().min(1).max(9999).nullable().optional(), pageCount: int.nullable().optional(),
  language: text(50), summary: optionalText(100000), coverUrl: optionalText(500),
};
export const createBook = z.object({ ...bookFields, isbn: text(20), price: bookFields.price.default(0),
  language: bookFields.language.default('Tiếng Việt'), initialQuantity: int }).strict();
export const updateBook = z.object(bookFields).partial().strict().refine(v => Object.keys(v).length > 0, 'Cần ít nhất một trường cập nhật.');
export const restock = z.object({ addedQuantity: int, note: optionalText(250) }).strict();
export const stock = z.object({ changeQuantity: z.number().int().min(-2147483647).max(2147483647), referenceId: int,
  transactionType: z.enum(['BORROW', 'RETURN']), note: optionalText(250) }).strict()
  .refine(v => v.transactionType === 'BORROW' ? v.changeQuantity < 0 : v.changeQuantity > 0, 'BORROW phải âm, RETURN phải dương.');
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
