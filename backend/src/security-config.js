import {createPublicKey} from 'node:crypto';

export function validateSecurityConfig(config){
  const errors=[];
  try{
    const key=createPublicKey(config.jwt.publicKey);
    if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)throw Error();
  }catch{errors.push('JWT_PUBLIC_KEY_PATH phải trỏ tới RSA Public Key hợp lệ (ít nhất 2048 bit).');}
  if(config.jwt.issuer!=='urn:library:user-service'||config.jwt.audience!=='library-api'||config.jwt.kid!=='user-access-v1')errors.push('JWT_ISSUER/JWT_AUDIENCE/JWT_KEY_ID chưa khớp hợp đồng User.');
  if(!config.userServiceUrl||!config.bookToUserKey)errors.push('Thiếu USER_SERVICE_URL hoặc BOOK_TO_USER_KEY do User cấp.');
  const entries=[...Object.entries(config.internalKeys).map(([who,key])=>[who==='BORROW'?'BORROW_TO_BOOK_KEY':'ADMIN_TO_BOOK_KEY',key]),['BOOK_TO_USER_KEY',config.bookToUserKey],['BOOK_TO_ADMIN_KEY',config.bookToAdminKey]].filter(([,key])=>key);
  for(const [name,key]of entries)if(!/^[a-f0-9]{64}$/i.test(key))errors.push(`${name} phải là khóa ngẫu nhiên 256 bit mã hóa hex (64 ký tự).`);
  if(new Set(entries.map(([,key])=>key)).size!==entries.length)errors.push('Các chiều gọi phải dùng khóa khác nhau.');
  for(const [name,url]of [['USER_SERVICE_URL',config.userServiceUrl],['ADMIN_SERVICE_URL',config.adminServiceUrl]]){
    if(!url)continue;
    try{const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=='/')throw Error();if(config.nodeEnv==='production'&&parsed.protocol!=='https:')throw Error();}catch{errors.push(`${name} phải là origin hợp lệ; production yêu cầu HTTPS.`);}
  }
  if(config.adminServiceUrl&&!config.bookToAdminKey)errors.push('Đã cấu hình Admin nhưng thiếu BOOK_TO_ADMIN_KEY do Admin cấp.');
  return errors;
}
