import jwt from 'jsonwebtoken';
import { timingSafeEqual } from 'node:crypto';
import { ApiError } from './errors.js';

export function authentication(config) {
  const requireJwt = (req, res, next) => {
    const match = /^Bearer (\S+)$/i.exec(req.get('Authorization') || '');
    if (!match) throw new ApiError(401, 'Cần JWT Bearer token.');
    if (!config.jwt.secret) throw new ApiError(503, 'Chưa cấu hình xác minh JWT của User Service.');
    let claims;
    try {
      claims = jwt.verify(match[1], config.jwt.secret, { algorithms: ['HS256'], issuer: config.jwt.issuer, audience: config.jwt.audience });
    } catch { throw new ApiError(401, 'Token không hợp lệ hoặc đã hết hạn.'); }
    if (!claims || typeof claims !== 'object' || !Number.isFinite(claims.exp)) throw new ApiError(401, 'Token phải có hạn sử dụng.');
    const userId = Number(claims.sub ?? claims.userId ?? claims.id);
    if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647) throw new ApiError(401, 'Token thiếu mã người dùng hợp lệ.');
    if (claims.status !== undefined && claims.status !== 'ACTIVE') throw new ApiError(403, 'Tài khoản không hoạt động.');
    req.user = { id: userId, role: claims.role };
    next();
  };
  const roles = (...allowed) => (req, res, next) => {
    if (!allowed.includes(req.user?.role)) throw new ApiError(403, 'Bạn không có quyền thực hiện thao tác này.');
    next();
  };
  const internalValid = req => {
    // The agreed header takes precedence; keep the old header for existing callers.
    const actual = Buffer.from(req.get('X-Internal-Api-Key') ?? req.get('X-Internal-Service-Token') ?? '');
    const expected = Buffer.from(config.internalToken || '');
    return expected.length > 0 && actual.length === expected.length && timingSafeEqual(actual, expected);
  };
  const internal = (req, res, next) => {
    if (!internalValid(req)) throw new ApiError(401, 'Token dịch vụ nội bộ không hợp lệ.');
    next();
  };
  const adminOrInternal = (req, res, next) => {
    if (internalValid(req)) return next();
    requireJwt(req, res, () => roles('ADMIN')(req, res, next));
  };
  return { requireJwt, roles, internal, adminOrInternal, staff: [requireJwt, roles('LIBRARIAN', 'ADMIN')] };
}
