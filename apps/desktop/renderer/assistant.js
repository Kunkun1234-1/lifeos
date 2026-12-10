const api=window.petAI;
const $=selector=>document.querySelector(selector);
let current=null,lastMode=null,lastDraft=null,lastOutput=null,connectionBusy=false;
function errorMessage(error){return String(error?.message||'操作未完成，请重试。').replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');}
function showError(error){$('#status-line').textContent=errorMessage(error);$('#status-line').dataset.error='true';}
function updateCount(){$('#count').textContent=`${$('#prompt').value.length} / 12000`;}
function copyButton(text){const button=document.createElement('button');button.type='button';button.className='text-button';button.textContent='复制';button.onclick=()=>api.copy(text).then(()=>{button.textContent='已复制';}).catch(showError);return button;}
function render(state){
  current=state;const translation=state.mode==='translate';
  const modeChanged=lastMode!==state.mode;
  if(modeChanged){$('#prompt').value=translation?state.draft:'';lastMode=state.mode;lastOutput=null;}
  if(translation&&lastDraft!==state.draft){$('#prompt').value=state.draft;lastDraft=state.draft;}
  $('#translate-tab').setAttribute('aria-pressed',String(translation));$('#chat-tab').setAttribute('aria-pressed',String(!translation));
  $('#input-label').textContent=translation?'英文原文':'想问点什么？';
  $('#prompt').placeholder=translation?'粘贴要翻译的英文…':'比如：帮我解释一下这段话。';
  $('#paste').textContent=translation?'粘贴原文':'粘贴';$('#submit').textContent=translation?'翻译':'发送';
  $('#selection-help').hidden=!translation;$('#selection-hint').textContent=state.hint;
  $('#permission').hidden=!state.selectionSupported||state.accessibility;
  $('#shortcut-status').textContent=state.shortcutRegistered?'':`快捷键 ${state.shortcut} 被其他应用占用；可使用粘贴翻译。`;
  $('#connection-status').textContent=state.connection.configured?'已配置':'未配置';$('#connection-status').dataset.ready=String(state.connection.configured);
  if(!connectionBusy)$('#model').value=state.connection.model;
  if(!state.connection.configured)$('#connection').open=true;
  $('#api-key').placeholder=state.connection.configured?'已加密保存；留空保留现有密钥':'粘贴 DeepSeek API Key';
  $('#translation').hidden=!translation||!state.output;$('#chat-messages').hidden=translation;
  $('#empty').hidden=translation?!!state.output:state.messages.length>0;
  $('#empty-title').textContent=translation?'选中英文，按 ⌘⌥T 翻译':'输入问题，开始对话';
  $('#empty-description').textContent='';
  if(translation)$('#translation-text').textContent=state.output;
  else{
    const fragment=document.createDocumentFragment();
    for(const message of state.messages){
      const item=document.createElement('article');item.className='chat-message';item.dataset.role=message.role;
      const heading=document.createElement('header');heading.textContent=message.role==='user'?'你':'小伴';
      if(message.role==='assistant'&&message.content)heading.append(copyButton(message.content));
      const prose=document.createElement('div');prose.className='prose';prose.textContent=message.content||(message.pending?'正在想一想…':'');
      item.append(heading,prose);fragment.append(item);
    }
    $('#chat-messages').replaceChildren(fragment);
  }
  const output=translation?state.output:state.messages.at(-1)?.content;
  if(lastOutput!==output){$('#answers').scrollTop=$('#answers').scrollHeight;lastOutput=output;}
  $('#status-line').textContent=state.error||(state.busy?'正在生成…':'');$('#status-line').dataset.error=String(!!state.error);
  for(const selector of ['#translate-tab','#chat-tab','#prompt','#submit','#paste','#clear'])$(selector).disabled=state.busy;
  $('#cancel').hidden=!state.busy;$('#submit').hidden=state.busy;
  if(!connectionBusy)for(const selector of ['#save-key','#test-key','#forget-key'])$(selector).disabled=state.busy;
  updateCount();
}
api.onState(render);api.read().then(render).catch(showError);
$('#prompt').oninput=updateCount;
$('#composer').onsubmit=async event=>{
  event.preventDefault();if(!current||current.busy)return;
  const text=$('#prompt').value.trim();if(!text){$('#prompt').focus();return;}
  try{await api.send({mode:current.mode,text});if(current.mode==='chat'&&!current.error)$('#prompt').value='';updateCount();}catch(error){showError(error);}
};
$('#prompt').onkeydown=event=>{if((event.metaKey||event.ctrlKey)&&event.key==='Enter'){event.preventDefault();$('#composer').requestSubmit();}};
$('#cancel').onclick=()=>api.cancel().catch(showError);
$('#clear').onclick=()=>api.clear().then(()=>{$('#prompt').value='';updateCount();}).catch(showError);
$('#paste').onclick=()=>api.paste().then(text=>{$('#prompt').value=text;updateCount();$('#prompt').focus();}).catch(showError);
$('#copy-translation').onclick=()=>api.copy(current.output).then(()=>{$('#copy-translation').textContent='已复制';}).catch(showError);
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>api.mode(button.dataset.mode).catch(showError);
$('#permission').onclick=()=>api.permission().catch(showError);
function lockConnection(value){connectionBusy=value;for(const selector of ['#save-key','#test-key','#forget-key'])$(selector).disabled=value;}
$('#connection-form').onsubmit=async event=>{
  event.preventDefault();lockConnection(true);$('#connection-message').textContent='正在加密保存…';
  const key=$('#api-key').value;$('#api-key').value='';
  try{await api.saveConnection({key,model:$('#model').value});$('#connection-message').textContent='已加密保存。可以点击「测试连接」。';$('#connection').open=false;}
  catch(error){$('#connection-message').textContent=errorMessage(error);}
  finally{lockConnection(false);}
};
$('#test-key').onclick=async()=>{lockConnection(true);$('#connection-message').textContent='正在测试连接…';try{const result=await api.testConnection();$('#connection-message').textContent=result.message;}catch(error){$('#connection-message').textContent=errorMessage(error);}finally{lockConnection(false);}};
$('#forget-key').onclick=async()=>{if(!confirm('移除这台电脑保存的 DeepSeek 密钥？'))return;lockConnection(true);try{await api.forgetKey();$('#connection-message').textContent='本机密钥已移除。';}catch(error){$('#connection-message').textContent=errorMessage(error);}finally{lockConnection(false);}};
