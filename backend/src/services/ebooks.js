import {PDFDocument,PDFName} from 'pdf-lib';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {transaction} from '../db.js';
import {ApiError} from '../errors.js';
import {entitlements} from './entitlements.js';

const meta=e=>({id:e.id,bookId:e.bookid,accessLevel:e.accesslevel,totalPages:e.totalpages,fileVersion:e.fileversion});
const progressFields=`currentpage AS "currentPage",maxpageread AS "maxPageRead",fileversion AS "fileVersion",lastreadat AS "lastReadAt"`;
export function ebookService(pool,config) {
  const directory=path.resolve(config.ebookStorageDir||'storage/ebooks');
  const rights=entitlements(config);
  const privatePath=key=>{
    // Storage keys are server-generated UUID basenames. Never serve a client-supplied path.
    if(!/^[0-9a-f-]{36}\.pdf$/i.test(key))throw new ApiError(503,'Ebook chưa có file hợp lệ trong kho riêng.');
    return path.join(directory,key);
  };
  async function cleanup(key) {
    if(!key)return;
    try {await unlink(privatePath(key));}catch(e){if(e.code!=='ENOENT')console.error('Ebook cleanup failed:',e.code||e.name);}
  }
  async function book(c,id,write=false) {
    const b=(await c.query(`SELECT id,status FROM books WHERE id=$1 ${write?'FOR UPDATE':'FOR SHARE'}`,[id])).rows[0];
    if(!b||b.status!=='ACTIVE')throw new ApiError(404,'Sách không tồn tại hoặc đã ngừng lưu hành.');
  }
  async function current(c,id) {
    const e=(await c.query('SELECT * FROM ebookfiles WHERE bookid=$1',[id])).rows[0];
    if(!e)throw new ApiError(404,'Ebook không tồn tại.');
    return e;
  }
  function allowed(e,access,page) {
    if(page<1||page>e.totalpages)throw new ApiError(400,'Trang vượt số trang của Ebook.');
    if(page>access.previewPages)throw new ApiError(403,'Đã vượt trang đọc thử. Vui lòng nâng cấp VIP.',{previewPages:access.previewPages},'EBOOK_PREVIEW_LIMIT');
  }
  async function saveProgress(c,e,userId,page) {
    return (await c.query(`INSERT INTO readingprogress(userid,ebookfileid,fileversion,currentpage,maxpageread)
      VALUES($1,$2,$3,$4,$4) ON CONFLICT(userid,ebookfileid) DO UPDATE SET
      fileversion=EXCLUDED.fileversion,currentpage=EXCLUDED.currentpage,
      maxpageread=CASE WHEN readingprogress.fileversion=EXCLUDED.fileversion THEN GREATEST(readingprogress.maxpageread,EXCLUDED.currentpage) ELSE EXCLUDED.currentpage END,
      lastreadat=clock_timestamp() RETURNING ${progressFields}`,[userId,e.id,e.fileversion,page])).rows[0];
  }
  return {
    async put(id,input,file,userId) {
      let key,pages;
      if(file) {
        if(file.size>52428800)throw new ApiError(413,'File vượt 50 MiB.');
        if(file.mimetype!=='application/pdf'||file.buffer.subarray(0,5).toString()!=='%PDF-')throw new ApiError(400,'Chỉ chấp nhận PDF.');
        try {
          const pdf=await PDFDocument.load(file.buffer,{ignoreEncryption:false,throwOnInvalidObject:true,updateMetadata:false});
          pages=pdf.getPageCount();
          if(!pages||pdf.isEncrypted)throw Error('Invalid PDF');
        }catch{throw new ApiError(400,'PDF hỏng, bị mã hóa hoặc không có trang.');}
        key=`${randomUUID()}.pdf`;
        await mkdir(directory,{recursive:true,mode:0o700});
        await writeFile(privatePath(key),file.buffer,{flag:'wx',mode:0o600});
      }
      let result;
      try {
        result=await transaction(pool,async c=>{
          await book(c,id,true);
          const old=(await c.query('SELECT * FROM ebookfiles WHERE bookid=$1',[id])).rows[0];
          if(!file&&!old)throw new ApiError(404,'Cần tải file để tạo Ebook.');
          let e;
          if(!old)e=(await c.query(`INSERT INTO ebookfiles(bookid,storagekey,filename,contenttype,filesizebytes,totalpages,accesslevel,uploadedby)
            VALUES($1,$2,$3,'application/pdf',$4,$5,$6,$7) RETURNING *`,[id,key,path.basename(file.originalname).slice(0,255),file.size,pages,input.accessLevel,userId])).rows[0];
          else if(file)e=(await c.query(`UPDATE ebookfiles SET storagekey=$2,filename=$3,filesizebytes=$4,totalpages=$5,accesslevel=$6,
            uploadedby=$7,fileversion=fileversion+1,updatedat=now() WHERE id=$1 RETURNING *`,[old.id,key,path.basename(file.originalname).slice(0,255),file.size,pages,input.accessLevel,userId])).rows[0];
          else e=(await c.query('UPDATE ebookfiles SET accesslevel=$2,updatedat=now() WHERE id=$1 RETURNING *',[old.id,input.accessLevel])).rows[0];
          return {data:meta(e),created:!old,oldKey:file?old?.storagekey:null};
        });
      }catch(e){await cleanup(key);throw e;}
      await cleanup(result.oldKey);
      return result;
    },
    async remove(id) {
      const key=await transaction(pool,async c=>{
        await book(c,id,true);const e=await current(c,id);
        await c.query('DELETE FROM ebookfiles WHERE id=$1',[e.id]);
        return e.storagekey;
      });
      await cleanup(key);
    },
    async read(id,userId,page,sessionId) {
      return transaction(pool,async c=>{
        await book(c,id);
        const e=await current(c,id),access=await rights(userId,e);
        allowed(e,access,page);
        let bytes;
        try {
          const source=await PDFDocument.load(await readFile(privatePath(e.storagekey)),{ignoreEncryption:false,throwOnInvalidObject:true,updateMetadata:false});
          if(source.getPageCount()!==e.totalpages)throw Error('Metadata mismatch');
          // Remove references before copying so unselected pages, annotations or
          // attached files cannot be pulled into the output object graph through them.
          for(const key of ['Annots','AA','Metadata','PieceInfo','PresSteps','Thumb'])source.getPage(page-1).node.delete(PDFName.of(key));
          const target=await PDFDocument.create();
          const [only]=await target.copyPages(source,[page-1]);target.addPage(only);
          bytes=Buffer.from(await target.save());
        }catch(err){if(err.status)throw err;throw new ApiError(503,'Không đọc được PDF trong kho riêng.');}
        await c.query(`INSERT INTO readingsessions(sessionid,userid,bookid,ebookfileid,fileversion,effectivetier)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(sessionid) DO NOTHING`,[sessionId,userId,id,e.id,e.fileversion,access.tier]);
        const session=(await c.query('SELECT * FROM readingsessions WHERE sessionid=$1',[sessionId])).rows[0];
        if(session.userid!==userId||session.bookid!==id||session.ebookfileid!==e.id||session.fileversion!==e.fileversion)
          throw new ApiError(409,'UUID phiên đọc đã thuộc ngữ cảnh khác.',undefined,'READING_SESSION_CONFLICT');
        await saveProgress(c,e,userId,page);
        return {bytes,headers:{'Content-Type':'application/pdf','Cache-Control':'private, no-store','Pragma':'no-cache',
          'X-Ebook-Page':String(page),'X-Ebook-Total-Pages':String(e.totalpages),'X-Ebook-File-Version':String(e.fileversion),
          'X-Ebook-Preview-Pages':String(access.previewPages),'X-Reading-Session-Id':sessionId}};
      });
    },
    async progress(id,userId) {
      return transaction(pool,async c=>{
        await book(c,id);
        const e=await current(c,id),access=await rights(userId,e);
        const p=(await c.query(`SELECT ${progressFields} FROM readingprogress WHERE userid=$1 AND ebookfileid=$2`,[userId,e.id])).rows[0];
        const needsRestart=!!p&&p.fileVersion!==e.fileversion;
        const resumePage=access.previewPages===0?null:needsRestart||!p?1:Math.min(p.currentPage,access.previewPages);
        return p?{...p,resumePage,needsRestart}:{data:null,resumePage,needsRestart:false};
      });
    },
    async putProgress(id,userId,input) {
      return transaction(pool,async c=>{
        await book(c,id);
        const e=await current(c,id),access=await rights(userId,e);
        if(input.fileVersion!==e.fileversion)throw new ApiError(409,'File Ebook đã thay đổi.',undefined,'EBOOK_VERSION_CHANGED');
        allowed(e,access,input.currentPage);
        return saveProgress(c,e,userId,input.currentPage);
      });
    },
    async history(userId,q) {
      const total=(await pool.query('SELECT count(*)::int AS n FROM readingprogress WHERE userid=$1',[userId])).rows[0].n;
      const data=(await pool.query(`SELECT b.id AS "bookId",b.title,b.status,e.accesslevel AS "accessLevel",p.currentpage AS "currentPage",
        p.maxpageread AS "maxPageRead",p.fileversion AS "fileVersion",p.lastreadat AS "lastReadAt",(p.fileversion<>e.fileversion) AS "needsRestart"
        FROM readingprogress p JOIN ebookfiles e ON e.id=p.ebookfileid JOIN books b ON b.id=e.bookid
        WHERE p.userid=$1 ORDER BY p.lastreadat DESC,p.id DESC LIMIT $2 OFFSET $3`,[userId,q.limit,(q.page-1)*q.limit])).rows;
      return {data,pagination:{page:q.page,limit:q.limit,total}};
    }
  };
}
