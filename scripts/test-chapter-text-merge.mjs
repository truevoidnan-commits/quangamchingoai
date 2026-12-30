import test from 'node:test';
import assert from 'node:assert/strict';
import { combineText, validateResolution } from '../src/lib/sync/chapterTextMerge.js';

const base = { id:'c', title:'Chương 11', content:'Mở\n\nGiữa\n\nKết', order:10 };
const a = { ...base, content:'Đầu\n\nGiữa\n\nKết' };
const b = { ...base, content:'Mở\n\nGiữa\n\nCuối' };
test('independent paragraph edits commute, replay is stable', () => {
  const merged = combineText(base,a,b);
  assert.equal(merged.content,'Đầu\n\nGiữa\n\nCuối');
  assert.deepEqual(merged,combineText(base,b,a));
  assert.deepEqual(combineText(base,merged,merged),merged);
  assert.equal(a.content,'Đầu\n\nGiữa\n\nKết');
  assert.deepEqual(combineText(base,{...a,content:a.content.replaceAll('\n','\r\n')},b),merged);
});
test('title and body merge independently',()=>{
  const title={ ...base,title:'Đổi tên' };
  assert.deepEqual(combineText(base,title,b),{ ...b,title:title.title });
  assert.equal(combineText(base,title,{...b,title:'Khác'}),null);
});
test('overlap, missing base, structural edits and mismatched identities stay manual',()=>{
  assert.equal(combineText(null,a,b),null);
  for (const change of [{content:'Khác\n\nGiữa\n\nKết'}, {id:'z'}, {isExtra:true}, {order:0},
      {content:'Mở\n\nGiữa'}, {content:b.content+'\nPhụ'}]) {
    assert.equal(combineText(base,a,{...b,...change}),null);
  }
});
const plan={userId:'u',novelId:'n',basePath:'p',cloudPath:'q',rows:[{id:'c',local:a,cloud:b,side:'local'}]};
const check=(p,local=a,cloud=b,reason='edit')=>validateResolution(p,'u','n','p','q',[local],new Map([['c',cloud]]),new Map([['c',reason]]));
test('all choices are explicit and bound to exact snapshots, account and novel',()=>{
  assert.equal(check(plan).get('c'),'local');
  for(const key of ['userId','novelId','basePath','cloudPath']) assert.throws(()=>check({...plan,[key]:'other'}));
  for(const rows of [[],[...plan.rows,...plan.rows],[{...plan.rows[0],side:undefined}]]) assert.throws(()=>check({...plan,rows}));
  assert.throws(()=>check(plan,base));
  assert.throws(()=>check(plan,a,base));
  for(const reason of ['unknown','delete','identity']) assert.throws(()=>check(plan,a,b,reason));
});
