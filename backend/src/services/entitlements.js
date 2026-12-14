import {ApiError} from '../errors.js';

export function entitlements(config) {
  async function get(base,path,key) {
    if(!base||!key)throw new ApiError(503,'Chưa cấu hình dịch vụ kiểm tra quyền.');
    let response,body;
    try {
      const url=new URL(path,base);
      if(!['http:','https:'].includes(url.protocol))throw Error('Invalid protocol');
      response=await fetch(url,{headers:{'X-Internal-Api-Key':key,Accept:'application/json'},signal:AbortSignal.timeout(config.serviceTimeoutMs||5000),redirect:'error'});
      if(!response.ok)throw Error('Upstream rejected request');
      body=await response.json();
      if(body.success!==true||!body.data||typeof body.data!=='object')throw Error('Invalid envelope');
    } catch {throw new ApiError(503,'Không xác minh được quyền từ User/Admin.');}
    return body.data;
  }
  return async(userId,ebook)=>{
    const user=await get(config.userServiceUrl,`/api/v1/internal/users/${userId}`,config.userServiceKey||config.internalToken);
    if(Number(user.id)!==userId||!['ACTIVE','BANNED','DELETED'].includes(user.status)||typeof user.membershipTier!=='string')throw new ApiError(503,'User Service trả dữ liệu không hợp lệ.');
    if(user.status!=='ACTIVE')throw new ApiError(403,'Tài khoản không hoạt động.');
    const expiry=Date.parse(user.vipExpiredAt);
    if(user.membershipTier==='VIP'&&!Number.isFinite(expiry))throw new ApiError(503,'Thiếu hạn VIP hợp lệ.');
    const tier=user.membershipTier==='VIP'&&expiry>Date.now()?'VIP':'FREE';
    if(ebook.accesslevel==='FREE'||tier==='VIP')return {tier,previewPages:ebook.totalpages};
    const policy=await get(config.adminServiceUrl,'/api/v1/admin/packages/FREE',config.adminServiceKey||config.internalToken);
    const percent=policy.freeEbookPreviewPercent??policy.FreeEbookPreviewPercent;
    if(typeof percent!=='number'||!Number.isFinite(percent)||percent<0||percent>100)throw new ApiError(503,'Cấu hình đọc thử không hợp lệ.');
    return {tier,previewPages:percent===0?0:Math.min(ebook.totalpages,Math.max(1,Math.floor(ebook.totalpages*percent/100)))};
  };
}
