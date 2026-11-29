const fs=require('node:fs'),path=require('node:path'),fonts=require('./registry.cjs'),assets=require('./assets.cjs');
function asset(pathname,host=process.platform){
 if(host!=='win32'||!pathname.startsWith('/_opentake/fonts/'))return undefined;
 const name=decodeURIComponent(pathname.slice('/_opentake/fonts/'.length));
 if(name==='runtime.js')return {body:Buffer.from(fonts.bootstrap()),contentType:'text/javascript; charset=utf-8'};
 if(name==='manifest.json')return {body:Buffer.from(JSON.stringify(fonts.manifest)),contentType:'application/json'};
 const row=fonts.manifest.files.find(f=>f.file===name);if(!row)throw Error('未登记字体资源');
 assets.verify(assets.root(),[row]);return {body:fs.readFileSync(path.join(assets.root(),row.file)),contentType:'font/ttf'};
}
function transform(body,type,host=process.platform){if(host!=='win32')return body;if(type.includes('text/html'))return Buffer.from(fonts.html(String(body),host));if(type.includes('text/css'))return Buffer.from(fonts.css(String(body),host));return body}
module.exports={asset,transform};
