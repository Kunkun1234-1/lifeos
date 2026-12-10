const {BrowserWindow,ipcMain,globalShortcut,clipboard,shell,systemPreferences,safeStorage,app} = require('electron');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {createVault} = require('./ai-vault.cjs');
const {requestCompletion,cleanRequest} = require('./ai-client.cjs');
const runFile=promisify(execFile);
const SHORTCUT='CommandOrControl+Alt+T';
function createDesktopAI({bounds}) {
  const vault=createVault(app.getPath('userData'),safeStorage);
  const ready=vault.load();
  const url=pathToFileURL(path.join(__dirname,'renderer/assistant.html')).href;
  let panel=null,controller=null,generation=0,publishHandle=null,shortcutRegistered=false;
  const state={mode:'translate',draft:'',source:'',output:'',messages:[],busy:false,error:'',hint:'选中英文后按 ⌘⌥T；也可以在下方粘贴原文。'};
  function trusted(event){return panel&&!panel.isDestroyed()&&event.sender===panel.webContents&&event.senderFrame===panel.webContents.mainFrame&&event.senderFrame.url===url;}
  function requirePanel(event){if(!trusted(event))throw new Error('Untrusted AI window');}
  function snapshot(){return {...state,connection:vault.status(),shortcutRegistered,shortcut:process.platform==='darwin'?'⌘⌥T':'Ctrl+Alt+T',selectionSupported:process.platform==='darwin',accessibility:process.platform==='darwin'&&systemPreferences.isTrustedAccessibilityClient(false)};}
  function publish(){clearTimeout(publishHandle);publishHandle=null;if(panel&&!panel.isDestroyed())panel.webContents.send('ai:state',snapshot());}
  function schedulePublish(){if(!publishHandle)publishHandle=setTimeout(publish,40);}
  function open(mode){
    if(['translate','chat'].includes(mode)&&!state.busy)state.mode=mode;
    if(panel&&!panel.isDestroyed()){panel.setBounds(bounds());panel.show();panel.focus();publish();return;}
    panel=new BrowserWindow({...bounds(),title:'LifeOS 翻译与问答',backgroundColor:'#fff7eb',resizable:false,maximizable:false,fullscreenable:false,show:false,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:!app.isPackaged}});
    panel.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    panel.webContents.on('will-navigate',event=>event.preventDefault());
    panel.once('ready-to-show',()=>{panel.show();panel.focus();});
    panel.on('closed',()=>{panel=null;cancel();});
    panel.on('focus',()=>publish());
    panel.loadFile(path.join(__dirname,'renderer/assistant.html'));
  }
  function cancel(){
    if(controller){controller.abort();controller=null;generation++;state.busy=false;state.error='已停止生成。';publish();}
  }
  async function send(input){
    if(state.busy)throw new Error('正在生成，请先停止当前请求。');
    await ready;
    const completedMessages=state.messages.filter((m,index,all)=>!m.pending&&!(m.role==='user'&&all[index+1]?.pending));
    const request=cleanRequest({...input,history:input?.mode==='chat'?completedMessages.map(({role,content})=>({role,content})):[]});
    if(!vault.status().configured)throw new Error('请先在连接设置中保存 DeepSeek 密钥。');
    state.mode=request.mode;state.draft=request.text;state.error='';state.busy=true;
    if(request.mode==='translate'){state.source=request.text;state.output='';}
    else {state.messages=completedMessages.slice(-10);state.messages.push({role:'user',content:request.text},{role:'assistant',content:'',pending:true});}
    const id=++generation;controller=new AbortController();const activeController=controller;
    publish();
    try{
      const key=await vault.getKey();
      if(id!==generation)return;
      await requestCompletion({key,model:vault.status().model,request,signal:activeController.signal,onText:text=>{
        if(id!==generation)return;
        if(request.mode==='translate')state.output=text;
        else state.messages[state.messages.length-1].content=text;
        schedulePublish();
      }});
      if(id!==generation)return;
      if(request.mode==='chat')state.messages[state.messages.length-1].pending=false;
    }catch(error){if(id===generation)state.error=error.message;}
    finally{if(id===generation){state.busy=false;controller=null;publish();}}
  }
  async function translateSelection(){
    if(state.busy){open();return;}
    let selection;
    if(process.platform==='darwin'){
      const helper=app.isPackaged?path.join(process.resourcesPath,'selection-reader'):path.join(__dirname,'native/bin/selection-reader');
      try{const {stdout}=await runFile(helper,[],{timeout:3000,maxBuffer:100000,encoding:'utf8'});selection=JSON.parse(stdout);}
      catch{selection={status:'unavailable'};}
    }else selection={status:'unsupported'};
    if(selection.status==='ok'&&typeof selection.text==='string'){
      state.mode='translate';state.draft=selection.text;state.hint='已读取你主动选中的文字。';open('translate');
      try{await send({mode:'translate',text:selection.text});}catch(error){state.error=error.message;publish();}
    }else{
      state.mode='translate';state.error='';
      state.hint=selection.status==='permission-required'?'划词需要辅助功能授权。你也可以先复制英文，再点击「粘贴原文」。':selection.status==='too-long'?'选中的文字超过 12,000 字符，请分段选择。':selection.status==='protected-field'?'不会读取密码输入框。请在普通文本中选择英文。':'没有读到选中文字。请先选中英文再按快捷键，或复制后点击「粘贴原文」。';
      state.error=state.hint;
      open('translate');
    }
  }
  ipcMain.handle('ai:read',async event=>{requirePanel(event);await ready;return snapshot();});
  ipcMain.handle('ai:save',async(event,input)=>{requirePanel(event);if(state.busy)throw new Error('请先停止当前请求。');await ready;await vault.save({key:input?.key,model:input?.model});publish();return vault.status();});
  ipcMain.handle('ai:forget',async event=>{requirePanel(event);cancel();await ready;await vault.clear();publish();return vault.status();});
  ipcMain.handle('ai:send',async(event,input)=>{requirePanel(event);return send(input);});
  ipcMain.handle('ai:cancel',event=>{requirePanel(event);cancel();});
  ipcMain.handle('ai:clear',event=>{requirePanel(event);cancel();state.messages=[];state.output='';state.source='';state.draft='';state.error='';publish();});
  ipcMain.handle('ai:mode',(event,mode)=>{requirePanel(event);if(state.busy)throw new Error('请先停止当前请求。');if(!['translate','chat'].includes(mode))throw new Error('Invalid mode');state.mode=mode;state.error='';state.draft='';publish();});
  ipcMain.handle('ai:clipboard',event=>{
    requirePanel(event);const text=clipboard.readText();
    if(!text.trim())throw new Error('剪贴板中没有文字，请先复制英文。');
    if(text.length>12000)throw new Error('剪贴板文字过长，请分段复制。');
    return text;
  });
  ipcMain.handle('ai:copy',(event,text)=>{requirePanel(event);if(typeof text!=='string'||text.length>40000)throw new Error('内容格式错误。');clipboard.writeText(text);});
  ipcMain.handle('ai:permission',async event=>{
    requirePanel(event);if(process.platform!=='darwin')return;
    systemPreferences.isTrustedAccessibilityClient(true);
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    publish();
  });
  ipcMain.handle('ai:test',async event=>{
    requirePanel(event);if(state.busy)throw new Error('请先停止当前请求。');await ready;
    const id=++generation;controller=new AbortController();const activeController=controller;state.busy=true;state.error='';publish();
    try{
      const key=await vault.getKey();
      if(id!==generation)throw new Error('已停止生成。');
      await requestCompletion({key,model:vault.status().model,signal:activeController.signal,request:{mode:'chat',text:'请只回复 OK。'}});
      return {ok:true,message:'连接成功，可以开始翻译和问答。'};
    }finally{if(id===generation){state.busy=false;controller=null;publish();}}
  });
  shortcutRegistered=globalShortcut.register(SHORTCUT,()=>{translateSelection().catch(()=>{state.error='无法读取所选文字，请复制后粘贴。';open('translate');});});
  return {
    open,translateSelection,
    menuItems:()=>[
      {label:'翻译选中英文',accelerator:SHORTCUT,registerAccelerator:false,click:()=>translateSelection().catch(()=>{})},
      {label:'AI 问答…',click:()=>open('chat')},
      {type:'separator'},
    ],
    reposition:()=>{if(panel&&!panel.isDestroyed())panel.setBounds(bounds());},
    dispose:()=>{cancel();clearTimeout(publishHandle);globalShortcut.unregister(SHORTCUT);},
  };
}
module.exports={createDesktopAI};
