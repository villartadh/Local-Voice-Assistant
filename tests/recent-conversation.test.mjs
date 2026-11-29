import test from 'node:test';
import assert from 'node:assert/strict';
import {RECENT_EXCHANGE_LIMIT,recentConversationSnapshot} from '../src/contracts.ts';

const pair={user:'Kumusta?',assistant:'Maayong buntag! 🖐'};
test('recent snapshot is bounded, chronological and projects only text',()=>{
 const exchanges=Array.from({length:RECENT_EXCHANGE_LIMIT},(_,i)=>({...pair,user:String(i),images:['raw'],tool_calls:[{}]}));
 const result=recentConversationSnapshot({turn:3,exchanges,raw:'private'},3);
 assert.deepEqual(result,{turn:3,exchanges:exchanges.map(({user,assistant})=>({user,assistant}))});
 assert.equal(recentConversationSnapshot({turn:3,exchanges:[...exchanges,pair]},3),null);
 assert.deepEqual(recentConversationSnapshot({turn:0,exchanges:[]},0),{turn:0,exchanges:[]});
});
test('recent snapshot rejects stale or malformed transport data',()=>{
 for(const invalid of [null,[],{}, {turn:2,exchanges:[pair]},{turn:'3',exchanges:[pair]},
  {turn:3,exchanges:null},{turn:3,exchanges:[null]},{turn:3,exchanges:[{user:'',assistant:'a'}]},
  {turn:3,exchanges:[{user:'a',assistant:4}]}])assert.equal(recentConversationSnapshot(invalid,3),null);
});
test('recent snapshot enforces UTF-8 byte limits rather than UTF-16 character counts',()=>{
 const valid={user:'é'.repeat(6000),assistant:'🖐'.repeat(8000)};
 assert.deepEqual(recentConversationSnapshot({turn:3,exchanges:[valid]},3)?.exchanges,[valid]);
 for(const invalid of [{...valid,user:valid.user+'x'},{...valid,assistant:valid.assistant+'x'}])
  assert.equal(recentConversationSnapshot({turn:3,exchanges:[invalid]},3),null);
});
