const fs = require('node:fs/promises');
const path = require('node:path');
const {MODELS,DEFAULT_MODEL} = require('./ai-client.cjs');
function createVault(directory,safeStorage) {
  const filename=path.join(directory,'deepseek-connection-v1.json');
  let record={version:1,model:DEFAULT_MODEL,ciphertext:null};
  async function load(){
    try{const saved=JSON.parse(await fs.readFile(filename,'utf8'));if(saved && MODELS.includes(saved.model))record.model=saved.model;if(typeof saved?.ciphertext==='string'&&saved.ciphertext.length<20000)record.ciphertext=saved.ciphertext;}catch{/* No valid saved connection. */}
  }
  async function persist(next){
    await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(filename+'.tmp',JSON.stringify(next),{mode:0o600});
    await fs.rename(filename+'.tmp',filename);record=next;
  }
  function status(){return {configured:!!record.ciphertext,model:record.model};}
  async function save({key,model}){
    if(!MODELS.includes(model))throw new Error('请选择支持的模型。');
    let ciphertext=record.ciphertext;
    if(key !== undefined && key !== ''){
      if(typeof key!=='string'||!/^sk-[A-Za-z0-9_-]{16,200}$/.test(key.trim()))throw new Error('密钥格式不正确，请粘贴完整的 DeepSeek API Key。');
      if(!await safeStorage.isAsyncEncryptionAvailable())throw new Error('本机安全存储不可用，密钥未保存。');
      ciphertext=(await safeStorage.encryptStringAsync(key.trim())).toString('base64');
    }
    if(!ciphertext)throw new Error('请先输入 DeepSeek 密钥。');
    await persist({version:1,model,ciphertext});return status();
  }
  async function getKey(){
    if(!record.ciphertext)throw new Error('请先配置 DeepSeek 密钥。');
    try{
      const decrypted=await safeStorage.decryptStringAsync(Buffer.from(record.ciphertext,'base64'));
      if(decrypted.shouldReEncrypt)await persist({...record,ciphertext:(await safeStorage.encryptStringAsync(decrypted.result)).toString('base64')});
      return decrypted.result;
    }catch{throw new Error('无法读取本机密钥，请在连接设置中重新保存。');}
  }
  async function clear(){await persist({version:1,model:record.model,ciphertext:null});return status();}
  return {load,status,save,getKey,clear};
}
module.exports={createVault};
