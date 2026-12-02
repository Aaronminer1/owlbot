/* Responses adapter. OAuth tokens never cross the native bridge. */
(function(root){
  'use strict';
  const NAMESPACE='owlbot';
  function requestBody(chat){
    if(!chat.model)throw Error('Choose an OpenAI model');
    const input=[];
    for(const message of chat.messages||[]){
      if(message.role==='tool'){
        input.push({type:'function_call_output',call_id:message.tool_call_id,output:typeof message.content==='string'?message.content:JSON.stringify(message.content)});
        continue;
      }
      const role=message.role==='system'?'developer':message.role;
      if(!['user','assistant','developer'].includes(role))throw Error('Unsupported OpenAI message role');
      if(typeof message.content==='string'&&message.content)input.push({role,content:message.content});
      else if(Array.isArray(message.content)){
        const content=message.content.map(part=>{
          if(part.type==='text')return {type:role==='assistant'?'output_text':'input_text',text:part.text};
          if(part.type==='image_url'&&role==='user')return {type:'input_image',image_url:part.image_url.url,detail:part.image_url.detail||'auto'};
          throw Error('Unsupported OpenAI input content');
        });
        if(content.length)input.push({role,content});
      }
      for(const call of message.tool_calls||[])input.push({type:'function_call',call_id:call.id,name:call.function.name,namespace:NAMESPACE,arguments:call.function.arguments});
    }
    const body={model:chat.model,input,store:false,stream:true};
    // Explicit Responses-only setting. Legacy chat reasoning_effort may be
    // unsupported by the selected model and is deliberately not forwarded.
    if(chat.openai_reasoning_effort!==undefined){
      if(!['none','minimal','low','medium','high','xhigh','max'].includes(chat.openai_reasoning_effort))throw Error('Invalid OpenAI reasoning effort');
      body.reasoning={effort:chat.openai_reasoning_effort};
    }
    if(chat.tools?.length){
      const forced=chat.tool_choice?.type==='function'?chat.tool_choice.function?.name:null;
      const tools=forced?chat.tools.filter(t=>t.function?.name===forced):chat.tools;
      if(!tools.length)throw Error('Required OpenAI tool is not available');
      body.tools=[{type:'namespace',name:NAMESPACE,description:'OwlBot companion tools. Existing owner permissions and movement checks always apply.',tools:tools.map(t=>{
        if(t.type!=='function'||!t.function?.name)throw Error('Unsupported OpenAI tool');
        return {type:'function',name:t.function.name,description:t.function.description||'',parameters:t.function.parameters||{type:'object',properties:{}},strict:false};
      })}];
      body.parallel_tool_calls=false;
      if(['auto','none','required'].includes(chat.tool_choice))body.tool_choice=chat.tool_choice;
      if(forced)body.tool_choice='required';
    }
    return body;
  }
  function chatResponse(response){
    if(response.status!=='completed')throw Error('OpenAI response did not complete');
    const message={role:'assistant',content:''},calls=[];
    for(const item of response.output||[]){
      if(item.type==='message'&&item.role==='assistant'){
        for(const part of item.content||[])if(part.type==='output_text')message.content+=part.text;else if(part.type==='refusal')message.content+=part.refusal;
      }else if(item.type==='function_call'){
        if(item.namespace&&item.namespace!==NAMESPACE)throw Error('Unexpected OpenAI tool namespace');
        if(!item.call_id||!item.name||typeof item.arguments!=='string')throw Error('Incomplete OpenAI tool call');
        calls.push({id:item.call_id,type:'function',function:{name:item.name,arguments:item.arguments}});
      }
    }
    if(calls.length)message.tool_calls=calls;
    return {id:response.id,choices:[{index:0,message,finish_reason:calls.length?'tool_calls':'stop'}],usage:response.usage};
  }
  function catalog(data,oauth){
    return oauth?(data.models||[]).filter(m=>m.visibility==='list'&&m.slug).map(m=>({id:m.slug,label:m.display_name||m.slug}))
      :(data.data||[]).filter(m=>m.id).map(m=>({id:m.id,label:m.id}));
  }
  function shouldDiscover(state,provider,hidden,modelCount,busy){
    return provider==='openai-chatgpt'&&!hidden&&state.signedIn&&state.usage&&modelCount<=1&&!busy;
  }
  root.OwlOpenAI={requestBody,chatResponse,catalog,shouldDiscover};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.OwlOpenAI;
})(typeof window==='undefined'?globalThis:window);

if(typeof window!=='undefined'){
  window.OPENAI_STATE={};
  const pending=new Map();let sequence=0;
  window.openAiSelected=()=>['openai-chatgpt','openai-api'].includes($('#mProvider').value);
  window.openAiCredentialName=id=>id==='openai-api'?'openai_api':id==='ollama-cloud'?'ollama_api':id==='custom'?'custom_api':null;
  window.openAiReadStatus=()=>{
    try{window.OPENAI_STATE=JSON.parse(NATIVE?.openAiStatus?.()||'{}');}catch(e){window.OPENAI_STATE={notice:'OpenAI account status unavailable'};}
    return window.OPENAI_STATE;
  };
  window.openAiNativeRequest=(operation,body,signal)=>new Promise((resolve,reject)=>{
    if(!NATIVE?.openAiRequest){reject(Error('Install the updated OwlBot Android app for OpenAI'));return;}
    if(signal?.aborted){reject(new DOMException('Cancelled','AbortError'));return;}
    const id='openai_'+Date.now()+'_'+(++sequence),mode=$('#mProvider').value==='openai-chatgpt'?'oauth':'key';
    const cleanup=()=>{pending.delete(id);clearTimeout(timer);signal?.removeEventListener('abort',abort);};
    const abort=()=>{cleanup();NATIVE.openAiCancel(id);reject(new DOMException('OpenAI request cancelled','AbortError'));};
    const timer=setTimeout(abort,125000);
    pending.set(id,{abort,resolve:data=>{cleanup();resolve(data);},reject:error=>{cleanup();reject(error);}});
    signal?.addEventListener('abort',abort,{once:true});
    try{
      if(mode==='key'&&!NATIVE.saveSecret('openai_api',$('#mKey').value.trim()))throw Error('Could not save OpenAI key securely');
      NATIVE.openAiRequest(id,mode,operation,JSON.stringify(body||{}));
    }catch(e){cleanup();reject(e);}
  });
  window.onOpenAiResult=value=>{
    let result;try{result=JSON.parse(value);}catch(e){return;}
    const waiter=pending.get(result.id);if(!waiter)return;
    if(result.ok)waiter.resolve(result.data);
    else waiter.reject(Object.assign(Error(result.error||'OpenAI request failed'),{status:result.status,code:result.code,requestId:result.requestId}));
  };
  window.openAiFetch=async(options)=>{
    const data=await openAiNativeRequest('responses',OwlOpenAI.requestBody(JSON.parse(options.body||'{}')),options.signal);
    return new Response(JSON.stringify(OwlOpenAI.chatResponse(data)),{status:200,headers:{'Content-Type':'application/json'}});
  };
  window.openAiListModels=async(signal)=>{
    const data=await openAiNativeRequest('models',null,signal);
    return OwlOpenAI.catalog(data,$('#mProvider').value==='openai-chatgpt');
  };
  window.openAiClearModels=()=>{
    openAiCancelRequests();
    MODEL_DISCOVERY?.abort();MODEL_TEST?.abort();MIND.abort?.abort();PERCEPTION.abort?.abort();
    populateModels([]);$('#mModels').textContent='Refresh models for the selected account.';prefsSave();
  };
  window.openAiCancelRequests=()=>{for(const request of [...pending.values()])request.abort();};
  let discoveryTimer=null;
  window.openAiScheduleModels=()=>{
    clearTimeout(discoveryTimer);
    discoveryTimer=setTimeout(()=>{
      const state=openAiReadStatus();
      if(OwlOpenAI.shouldDiscover(state,$('#mProvider').value,document.hidden,$('#mModel').options.length,!!MODEL_DISCOVERY))listModels();
    },150);
  };
  window.openAiRender=()=>{
    const oauth=$('#mProvider').value==='openai-chatgpt',openai=openAiSelected(),state=window.OPENAI_STATE;
    $('#openAiAccountPanel').hidden=!oauth;
    $('#mBase').readOnly=openai;
    $('#mKey').disabled=oauth;
    if(oauth){$('#pKey').textContent='ChatGPT sign-in';$('#mProviderNote').textContent='Uses your selected ChatGPT account and plan. Conversation, memory, sensor data and enabled-camera images may be sent to OpenAI.';}
    else if(openai)$('#mProviderNote').textContent='OpenAI API billing. Uses only your separately saved OpenAI API key. Conversation, memory, sensor data and enabled-camera images may be sent to OpenAI.';
    const select=$('#openAiAccount');select.options.length=0;
    select.add(new Option('Add a ChatGPT account',''));
    for(const a of state.accounts||[])select.add(new Option(a.label+(a.signedIn?'':' · reconnect'),a.id));
    select.value=state.active||'';
    $('#openAiStatus').textContent=state.notice||(state.signedIn?(state.usage?'Using ChatGPT plan':'ChatGPT plan use is not enabled'):'Sign in to load your available models.');
    $('#openAiPlan').textContent=oauth&&state.signedIn&&state.usage?'Using ChatGPT plan':'';
    $('#openAiWelcome').hidden=!(oauth&&state.welcome);
    $('#openAiSignIn').disabled=!!state.signingIn||!state.available||!NATIVE?.openAiSignIn;
    $('#openAiAdd').disabled=$('#openAiSignIn').disabled;
    $('#openAiCancel').hidden=!state.signingIn;
    $('#openAiSignOut').disabled=!state.signedIn;
  };
  window.onOpenAiStatus=value=>{
    const old=window.OPENAI_STATE;try{window.OPENAI_STATE=JSON.parse(value);}catch(e){return;}
    if($('#mProvider').value==='openai-chatgpt'&&(old.active!==OPENAI_STATE.active||old.signedIn!==OPENAI_STATE.signedIn))openAiClearModels();
    openAiRender();
    openAiScheduleModels();
  };
  window.openAiInitialize=()=>{
    // Migrate the one legacy key only to the provider it was saved for.
    const name=openAiCredentialName($('#mProvider').value);
    if(NATIVE?.loadSecret&&name){
      let stored=NATIVE.loadSecret(name);
      if(!stored&&!localStorage.getItem('owlbot_provider_keys_v1')&&$('#mProvider').value!=='openai-api'){
        stored=$('#mKey').value;if(stored&&!NATIVE.saveSecret(name,stored))throw Error('Provider key migration failed');
      }
      $('#mKey').value=stored||'';
    }
    localStorage.setItem('owlbot_provider_keys_v1','1');
    window.providerKeyOwner=$('#mProvider').value;
    $('#openAiSignIn').onclick=()=>NATIVE.openAiSignIn($('#openAiAccount').value);
    $('#openAiAdd').onclick=()=>NATIVE.openAiSignIn('');
    $('#openAiCancel').onclick=()=>{NATIVE.openAiCancelSignIn();openAiReadStatus();openAiRender();};
    $('#openAiSignOut').onclick=()=>{openAiClearModels();NATIVE.openAiSignOut();};
    $('#openAiAccount').onchange=()=>{if($('#openAiAccount').value){openAiClearModels();NATIVE.openAiSelect($('#openAiAccount').value);}};
    $('#openAiUsage').onclick=()=>NATIVE?.openAiUsage?.();
    $('#openAiWelcomeDone').onclick=()=>NATIVE.openAiWelcomeSeen();
    openAiReadStatus();openAiRender();
    openAiScheduleModels();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){openAiReadStatus();openAiRender();openAiScheduleModels();}});
  };
}
