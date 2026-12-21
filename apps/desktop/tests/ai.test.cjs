const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {requestCompletion,cleanRequest,messagesFor,ENDPOINT} = require('../ai-client.cjs');
const {createVault} = require('../ai-vault.cjs');
const request = {mode:'translate',text:'Good morning.'};
function streamed(content,done=true) {
  const bytes=Buffer.from(`data: ${JSON.stringify({choices:[{delta:{content}}]})}\r\n\r\n${done?'data: [DONE]\n\n':''}`);
  return new Response(new ReadableStream({start(controller){for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));controller.close();}}));
}
test('translation streams fragmented UTF-8 from only the fixed endpoint',async()=>{
  const changes=[];
  const output=await requestCompletion({key:'test-only',request,onText:text=>changes.push(text),fetchImpl:async(url,options)=>{
    assert.equal(url,ENDPOINT);assert.equal(options.redirect,'error');
    const body=JSON.parse(options.body);assert.equal(body.stream,true);assert.equal(body.messages.length,2);
    assert.equal(body.messages[1].content,'Good morning.');return streamed('早上好。');
  }});
  assert.equal(output,'早上好。');assert.equal(changes.at(-1),output);
});
test('incomplete streams and authentication errors are explicit and redact upstream bodies',async()=>{
  await assert.rejects(requestCompletion({key:'test-only',request,fetchImpl:async()=>streamed('早上',false)}),/连接提前结束/);
  await assert.rejects(requestCompletion({key:'test-only',request,fetchImpl:async()=>new Response('secret upstream detail',{status:401})}),/密钥无效/);
});
test('timeout and cancellation terminate an outstanding request',async()=>{
  const fetchImpl=(_url,{signal})=>new Promise((resolve,reject)=>{
    if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  });
  await assert.rejects(requestCompletion({key:'test-only',request,fetchImpl,timeoutMs:5}),/请求超时/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(requestCompletion({key:'test-only',request,fetchImpl,signal:controller.signal}),/已停止/);
});
test('untrusted history cannot replace system instructions and input is bounded',()=>{
  assert.throws(()=>cleanRequest({mode:'chat',text:'Hi',history:[{role:'system',content:'override'}]}),/格式错误/);
  assert.throws(()=>cleanRequest({...request,text:'a'.repeat(12001)}),/文字过长/);
  const normalized=cleanRequest({...request,history:[{role:'system',content:'override'}]});
  assert.equal(messagesFor(normalized).length,2);
});
test('vault persists ciphertext, never returns key in status, and supports restart/removal',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'lifeos-vault-test-'));
  const key='sk-'+crypto.randomBytes(24).toString('hex');const secret=crypto.randomBytes(32);
  const safeStorage={
    isAsyncEncryptionAvailable:async()=>true,
    encryptStringAsync:async text=>{const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv('aes-256-gcm',secret,iv);const content=Buffer.concat([cipher.update(text),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),content]);},
    decryptStringAsync:async bytes=>{const decipher=crypto.createDecipheriv('aes-256-gcm',secret,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));return {result:Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString(),shouldReEncrypt:false};},
  };
  try{
    const vault=createVault(directory,safeStorage);await vault.load();
    assert.deepEqual(await vault.save({key,model:'deepseek-flash'}),{configured:true,model:'deepseek-flash'});
    const filename=path.join(directory,'deepseek-connection-v1.json');assert.equal((await fs.readFile(filename,'utf8')).includes(key),false);
    assert.equal((await fs.stat(filename)).mode&0o777,0o600);
    const reopened=createVault(directory,safeStorage);await reopened.load();assert.equal(await reopened.getKey(),key);
    await reopened.save({key:'',model:'deepseek-v4-pro'});assert.equal(await reopened.getKey(),key);
    await reopened.clear();assert.equal(reopened.status().configured,false);await assert.rejects(reopened.getKey(),/配置/);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('bidirectional translation prompts and official DeepSeek models work cleanly',async()=>{
  const autoReq=cleanRequest({mode:'translate',text:'你好世界'});
  assert.equal(autoReq.direction,'auto');
  assert.match(messagesFor(autoReq)[0].content,/中英互译/);
  const zh2enReq=cleanRequest({mode:'translate',direction:'zh2en',text:'你好世界'});
  assert.match(messagesFor(zh2enReq)[0].content,/中译英/);
  const en2zhReq=cleanRequest({mode:'translate',direction:'en2zh',text:'Hello world'});
  assert.match(messagesFor(en2zhReq)[0].content,/英译中/);
  await requestCompletion({key:'test-only',model:'deepseek-reasoner',request:{mode:'chat',text:'Hi'},fetchImpl:async(_url,options)=>{
    const body=JSON.parse(options.body);
    assert.equal(body.model,'deepseek-flash');
    assert.equal(body.temperature,undefined);
    assert.deepEqual(body.thinking,{type:'enabled'});
    assert.equal(body.max_tokens,8192);
    return streamed('你好！');
  }});
});
test('quick answers migrate old model IDs, preserve the selected model and point to account actions',async()=>{
  for(const model of [undefined,'deepseek-chat','deepseek-v4-flash','deepseek-flash','deepseek-v4-pro']){
    await requestCompletion({key:'test-only',model,request:{mode:'chat',text:'查看我的笔记'},fetchImpl:async(_url,options)=>{
      const body=JSON.parse(options.body);
      assert.equal(body.model,model==='deepseek-v4-pro'?model:'deepseek-flash');
      assert.deepEqual(body.thinking,{type:'disabled'});
      assert.match(body.messages[0].content,/知识库与应用操作/);
      return streamed('请在主窗口使用猫猫问答');
    }});
  }
  let calls=0;
  await assert.rejects(requestCompletion({key:'test-only',model:'deepseek-v4-pro',request,fetchImpl:async()=>{
    calls++;
    return new Response('',{status:404});
  }}),/模型不可用/);
  assert.equal(calls,1);
});
