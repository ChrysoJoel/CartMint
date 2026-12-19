// Run once at a time through an authorized loopback connection.
const {request}=require('@playwright/test')
const fs=require('node:fs')
async function install(){
 const api=await request.newContext({baseURL:'http://127.0.0.1:8080/api/',maxRedirects:0})
 async function call(path,options={}){
 const r=await api.fetch(path,options)
 if(!r.ok())throw Error(path+' '+r.status())
 return r.json()
 }
 try{
 const csrf=async()=>({'X-CSRF-TOKEN':(await call('session')).csrf})
 await api.post('login',{headers:await csrf(),form:{username:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD}})
 const headers=await csrf()
 const post=(path,data)=>call('admin/'+path,{method:'POST',headers,data})
 const sku='STUDIO-DEMO-01'
 const existing=(await call('admin/products')).find(p=>p.sku===sku||p.name==='Studio H1')
 if(existing){
 if(existing.sku!==sku||existing.name!=='Studio H1'||!existing.modelId)throw Error('Product conflict')
 console.log('Already installed',existing.id);return
 }
 const category=(await call('admin/categories')).find(c=>!c.parentId&&c.name.toLowerCase()==='headphones')||await post('categories',{name:'Headphones',enabled:true,definitions:[]})
 if(!category.enabled||category.archived)throw Error('Category hidden')
 async function asset(path,list,name,mimeType){
 const buffer=fs.readFileSync(__dirname+'/../frontend/demo/'+name)
 const found=(await call('admin/'+list)).filter(x=>x.filename===name)
 if(found.length>1)throw Error('Ambiguous asset')
 if(found.length){
 const file=await api.get('media/'+(list==='models'?'models/':'')+found[0].id)
 if(!file.ok()||!buffer.equals(await file.body()))throw Error('Check existing asset before resuming')
 return found[0].id
 }
 return (await call('admin/'+path,{method:'POST',headers,multipart:{file:{name,mimeType,buffer}}})).id
 }
 const modelId=await asset('models','models','Studio.glb','model/gltf-binary')
 const imageKey=await asset('library','media','studio.jpg','image/jpeg')
 const item=await post('products',{sku,name:'Studio H1',categoryId:category.id,price:12990,stock:7,description:'Over-ear headphones with a graphite finish and cushioned ear cups.',modelId,imageKey,gallery:[imageKey],specs:{},featured:true,studio:{hero:true,live:true,headline:'Sound in focus',eyebrow:'The audio edit',position:0,angle:0,zoom:100,tint:true}})
 console.log('Installed',item.id)
 }finally{await api.dispose()}
}
install().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1})
