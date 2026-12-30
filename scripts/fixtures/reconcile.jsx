import { createRoot } from 'react-dom/client';
import '../../src/styles/globals.css';
import NovelSyncDiagnostic from '../../src/pages/NovelSyncDiagnostic.jsx';
import { saveNovel, saveChaptersBulk, saveChapter, getChapters } from '../../src/lib/db.js';
import { getLatestSyncLedger, saveSyncLedger, markNovelDirty } from '../../src/lib/sync/syncLedger.js';
import { compressChapters } from '../../src/lib/sync/syncEngine.js';
import { mockPublishNovelContent } from './novel-content-rpc.mjs';

async function preview() {
  if (location.origin !== 'http://127.0.0.1:41905') throw new Error('Chỉ chạy trên preview 41905.');
  const userId = 'fixture-40', novelId = 'fixture-40-book', title = 'Vân Hải Ký';
  const objects = new Map();
  const now = Date.now();
  const base = ['Qua ải', 'Hẹn dưới trăng'].map((name, order) => ({
    id: novelId+'-'+order, novelId, order, title: 'Chương '+(order+1)+': '+name,
    content: order ? 'Dưới ánh trăng, nàng đặt ngọc bội xuống.\n\nHẹn gặp lại vào mùa thu.' :
      'Trước cửa ải, sương trắng phủ non cao.\n\nTiếng chuông từ xa vọng lại.\n\nChàng đợi đến bình minh.',
  }));
  const local = [{ ...base[0], content:base[0].content.replace('trắng','bạc').replace('bình minh','canh ba') },
    { ...base[1], title:'Chương 2: Lời hẹn', content:base[1].content.replace('thu','xuân') }];
  const cloud = [{ ...base[0], content:base[0].content.replace('trắng','xanh').replace('bình minh','hoàng hôn') },
    { ...base[1], title:'Chương 2: Trăng khuyết', content:base[1].content.replace('thu','đông') }];
  async function store(chapters) {
    const {blob,ext}=await compressChapters(JSON.stringify(chapters));
    const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    const path=userId+'/'+novelId+'.'+crypto.randomUUID()+'.'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')+ext;
    objects.set(path,blob);
    return path;
  }
  let row={id:novelId,user_id:userId,title,chapter_count:2,content_path:await store(cloud),content_updated_at:now};
  const client={
    auth:{getUser:()=>({data:{user:{id:userId}}})},
    storage:{from:()=>({download:path=>({data:objects.get(path)}),upload:(path,blob)=>{objects.set(path,blob);return {}}})},
    from:()=>({select:()=>({eq:()=>({eq:()=>({data:[row]})})})}),
    rpc:(_,params)=>mockPublishNovelContent(params,{actor:userId,find:()=>row,save:(_,value)=>{row=value},hasObject:key=>objects.has(key)}),
  };
  await saveNovel({id:novelId,title,chapterCount:2},{skipDirty:true});
  await saveChaptersBulk(local,{skipDirty:true});
  const ledger=await getLatestSyncLedger(userId);
  ledger.novels[novelId]={lastPulledContentAt:now,lastSyncedContentPath:await store(base)};
  await saveSyncLedger(ledger,userId);
  markNovelDirty(novelId,now,'chapter_edit');
  document.querySelector('#reset').onclick=()=>location.reload();
  document.querySelector('#change').onclick=async()=>{
    const [chapter]=await getChapters(novelId);
    await saveChapter({...chapter,content:chapter.content+'\nMột thay đổi mới.'});
    document.querySelector('#note').textContent='Đã sửa bản máy này. Lựa chọn trước đó sẽ bị từ chối.';
  };
  const root=document.querySelector('#fixture');
  const observer=new MutationObserver(()=>{
    const button=root.querySelector('button[aria-expanded=false]');
    if(button){observer.disconnect();button.click()}
  });
  observer.observe(root,{childList:true,subtree:true});
  createRoot(root).render(<NovelSyncDiagnostic {...{client,userId,novelId,title}} />);
}
preview().catch(error=>{document.querySelector('#note').textContent=error.message});
