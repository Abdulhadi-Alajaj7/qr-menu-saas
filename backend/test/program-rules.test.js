import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupValue,programInput,applyOperation,operationInput,cardDto,code,token,digest} from '../src/program/rules.js';
test('card identifiers: manual leading zeros and strict QR payload validation',()=>{
 assert.deepEqual(lookupValue('0000 0123'),{code:'00000123'});
 const t=token();assert.deepEqual(lookupValue('vefa:card:'+t),{scanToken:t});assert.match(code(),/^\d{8}$/);
 for(const v of ['https://example.com/'+t,'1234567','123456789',{},'vefa:card:short'])assert.throws(()=>lookupValue(v));
 assert.equal(digest('test').length,64);
});
test('program settings reject bad colors, image types, non-integer thresholds or unknown fields',()=>{
 const v={name:'Cafe',reward:'Coffee',target:6,color:'#123456',logo:'',enabled:true,revision:0};
 assert.deepEqual(programInput(v),v);
 for(const patch of [{target:1},{target:31},{target:2.5},{logo:'data:image/svg+xml;base64,AAAA'},{logo:'data:image/png;base64,AAAAAAAAAAAAAAAA'},{color:'url(x)'},{ownerId:'x'},{revision:-1},{enabled:'yes'}])assert.throws(()=>programInput({...v,...patch}));
});
test('reward state machine records exact one stamp, blocks early redemption and full card',()=>{
 const start={stamps:0,target:2,revision:0,visits:0,redeemed:0};
 assert.throws(()=>applyOperation(start,'redeem'),e=>e.code==='REWARD_NOT_READY');
 let card={...start,...applyOperation(start,'stamp')};assert.equal(card.stamps,1);assert.equal(card.visits,1);
 card={...card,...applyOperation(card,'stamp')};assert.equal(card.stamps,2);
 assert.throws(()=>applyOperation(card,'stamp'),e=>e.code==='REWARD_READY');
 card={...card,...applyOperation(card,'redeem')};assert.equal(card.stamps,0);assert.equal(card.redeemed,1);assert.equal(card.visits,2);assert.equal(card.revision,3);
 assert.throws(()=>applyOperation(card,'redeem'),e=>e.code==='REWARD_NOT_READY');
});
test('operation input validates revision and UUID; DTO never discloses private access secret',()=>{
 const input={kind:'stamp',revision:0,requestId:'b3333333-2222-4222-a333-aaaaaaaaaaaa'};
 assert.deepEqual(operationInput(input),input);
 assert.throws(()=>operationInput({...input,requestId:'x'}));assert.throws(()=>operationInput({...input,stamps:20}));
 const card={_id:'id',code:'00000000',scanToken:token(),secretHash:digest('PRIVATE'),target:3,stamps:2};
 assert.equal(cardDto(card).qr,undefined);assert.ok(cardDto(card,{customer:true}).qr.startsWith('vefa:card:'));assert.equal(cardDto(card,{customer:true}).secretHash,undefined);
});
