const STORE_KEY = "daily-habits-v1";
const SUPABASE_URL = "https://ivautlkeolujppwctxxc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_MRuqa5ENJBfyn4dfVtRdfA_eyHXaFgr";
const $ = (id) => document.getElementById(id);
const today = () => { const d = new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"); };
const dateText = (value) => new Date(value + "T12:00:00").toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric",weekday:"long"});
const initial = {habits:[{id:"run",name:"跑步",emoji:"🏃"},{id:"read",name:"读书 5 min",emoji:"📖"},{id:"water",name:"喝水",emoji:"💧"}],records:{}};
let state;
try { state = JSON.parse(localStorage.getItem(STORE_KEY)) || structuredClone(initial); } catch { state = structuredClone(initial); }
let supabaseClient = null;
let currentUser = null;
let editingId = null;
let authMode = "login";
let busy = false;
let activeSessionUserId = null;
let draggingId = null;
let dragMoved = false;

function setStatus(message, kind=""){ $("syncStatus").textContent=message; $("syncStatus").className="sync-status "+kind; }
function setMessage(message, kind=""){ $("authMessage").textContent=message; $("authMessage").className="auth-message "+kind; }
function saveLocal(){ localStorage.setItem(STORE_KEY,JSON.stringify(state)); }
function completed(id,day=today()){ return Boolean(state.records[day]?.includes(id)); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function render(){
  $("todayLabel").textContent=dateText(today());
  const done=state.habits.filter(h=>completed(h.id)).length,total=state.habits.length;
  $("progressText").textContent=`${done} / ${total}`;
  $("progressBar").style.width=total?`${done/total*100}%`:"0%";
  $("habitList").innerHTML=total?state.habits.map(h=>`<article class="habit-row ${draggingId===h.id?"is-dragging":""}" data-habit-id="${escapeHtml(h.id)}"><div class="habit-main"><button class="drag-handle" type="button" data-drag-handle="${escapeHtml(h.id)}" aria-label="拖动调整顺序" title="按住拖动排序">⠿</button><div class="habit-emoji">${escapeHtml(h.emoji)}</div><div><div class="habit-name">${escapeHtml(h.name)}</div><div class="habit-meta">${completed(h.id)?"今日已完成":"今日待完成"}</div></div></div><div class="habit-actions"><button class="icon-btn" data-edit="${escapeHtml(h.id)}" aria-label="编辑">编辑</button><button class="check ${completed(h.id)?"done":""}" data-toggle="${escapeHtml(h.id)}" aria-label="标记完成">${completed(h.id)?"✓":""}</button></div></article>`).join(""):'<div class="empty">还没有习惯，点击「添加习惯」开始建立日常。</div>';
  const days=Object.keys(state.records).sort().reverse().slice(0,7);
  $("historyList").innerHTML=days.length?days.map(day=>`<div class="history-item"><span>${dateText(day)}</span><strong>${(state.records[day]||[]).length} 项完成</strong></div>`).join(""):'<div class="history-item muted">完成习惯后，这里会显示记录。</div>';
}
function updateAuthUI(){
  const loggedIn=Boolean(currentUser);
  $("authTitle").textContent=loggedIn?"已登录并启用云同步":"登录以同步数据";
  $("authHint").textContent=loggedIn?`当前账号：${currentUser.email||"已登录"}`:"使用同一个邮箱账号，即可在 iPhone 和 Mac 之间同步习惯。";
  $("authEmail").hidden=loggedIn; $("authPassword").hidden=loggedIn;
  $("authForm").querySelectorAll("label").forEach(el=>el.hidden=loggedIn);
  $("authSubmit").hidden=loggedIn; $("authSwitch").hidden=loggedIn; $("signOutBtn").hidden=!loggedIn;
  $("footerText").textContent=loggedIn?"数据已连接 Supabase 云端；请定期导出 JSON 备份。":"未登录时数据保存在当前浏览器；登录后同步到云端。";
}
async function cloudLoad(){
  if(!currentUser||!supabaseClient)return;
  setStatus("正在同步…");
  const {data:habits,error:habitsError}=await supabaseClient.from("habits").select("id,name,emoji,sort_order,is_active").eq("user_id",currentUser.id).eq("is_active",true).order("sort_order");
  if(habitsError)throw habitsError;
  if(!habits.length){
    await migrateLocalData();
    return;
  }
  const {data:logs,error:logsError}=await supabaseClient.from("habit_logs").select("habit_id,log_date,completed").eq("user_id",currentUser.id).order("log_date",{ascending:false}).limit(5000);
  if(logsError)throw logsError;
  state={habits:habits.map(h=>({id:h.id,name:h.name,emoji:h.emoji})),records:{}};
  for(const log of logs||[]){if(log.completed){state.records[log.log_date] ||= [];state.records[log.log_date].push(log.habit_id);}}
  saveLocal();render();setStatus("云端已同步","online");
}
async function migrateLocalData(){
  const old=state;
  if(!old.habits.length){state={habits:[],records:{}};saveLocal();render();setStatus("云端已同步","online");return;}
  const rows=old.habits.map((h,index)=>({user_id:currentUser.id,name:h.name,emoji:h.emoji||"✨",sort_order:index,is_active:true}));
  const {data:newHabits,error}=await supabaseClient.from("habits").insert(rows).select("id,name,emoji");
  if(error)throw error;
  const idMap=new Map(old.habits.map((h,i)=>[h.id,newHabits[i].id]));
  const logRows=[];
  for(const [day,ids] of Object.entries(old.records||{}))for(const id of ids){const habitId=idMap.get(id);if(habitId)logRows.push({user_id:currentUser.id,habit_id:habitId,log_date:day,completed:true});}
  if(logRows.length){const {error:logError}=await supabaseClient.from("habit_logs").upsert(logRows,{onConflict:"user_id,habit_id,log_date"});if(logError)throw logError;}
  state={habits:newHabits.map(h=>({id:h.id,name:h.name,emoji:h.emoji})),records:{}};
  for(const row of logRows){state.records[row.log_date] ||= [];state.records[row.log_date].push(row.habit_id);}
  saveLocal();render();setStatus("历史数据已迁移","online");
  setMessage("本设备原有习惯和打卡记录已导入云端。","success");
}
async function handleSession(session){
  const nextUser=session?.user||null;
  if(!nextUser){currentUser=null;activeSessionUserId=null;updateAuthUI();setStatus("本地模式");render();return;}
  currentUser=nextUser;updateAuthUI();
  if(activeSessionUserId===nextUser.id)return;
  activeSessionUserId=nextUser.id;
  try{await cloudLoad();}catch(error){activeSessionUserId=null;setStatus("同步失败","error");setMessage("云端同步失败："+(error.message||"请检查数据库表和 RLS 策略"),"error");}
}
async function persistHabit(habit){
  if(!currentUser)return;
  const sort_order=state.habits.findIndex(h=>h.id===habit.id);
  const {error}=await supabaseClient.from("habits").upsert({id:habit.id,user_id:currentUser.id,name:habit.name,emoji:habit.emoji,sort_order,is_active:true},{onConflict:"id"});
  if(error)throw error;
}
async function persistHabitOrder(){
  if(!currentUser||!supabaseClient)return;
  const updates=state.habits.map((habit,index)=>supabaseClient.from("habits").update({sort_order:index}).eq("id",habit.id).eq("user_id",currentUser.id));
  const results=await Promise.all(updates);
  const failed=results.find(result=>result.error);
  if(failed)throw failed.error;
  setStatus("排序已同步","online");
}
function moveHabit(draggedId,targetId){
  if(!draggedId||!targetId||draggedId===targetId)return false;
  const from=state.habits.findIndex(h=>h.id===draggedId);
  const to=state.habits.findIndex(h=>h.id===targetId);
  if(from<0||to<0||from===to)return false;
  const [moved]=state.habits.splice(from,1);
  state.habits.splice(to,0,moved);
  saveLocal();
  render();
  return true;
}
async function toggleHabit(id){
  const day=today();state.records[day] ||= [];
  const wasDone=state.records[day].includes(id);
  state.records[day]=wasDone?state.records[day].filter(x=>x!==id):[...state.records[day],id];
  saveLocal();render();
  if(!currentUser)return;
  const habit=state.habits.find(h=>h.id===id);
  const result=wasDone
    ? await supabaseClient.from("habit_logs").delete().eq("user_id",currentUser.id).eq("habit_id",id).eq("log_date",day)
    : await supabaseClient.from("habit_logs").upsert({user_id:currentUser.id,habit_id:id,log_date:day,completed:true},{onConflict:"user_id,habit_id,log_date"});
  if(result.error){setMessage("打卡已暂存在本机，但云端保存失败："+result.error.message,"error");setStatus("同步失败","error");}
  else setStatus("已同步","online");
}
function openDialog(habit=null){editingId=habit?.id||null;$("dialogTitle").textContent=habit?"编辑习惯":"添加习惯";$("habitName").value=habit?.name||"";$("habitEmoji").value=habit?.emoji||"✨";$("habitDialog").showModal();$("habitName").focus();}
$("addHabitBtn").addEventListener("click",()=>openDialog());
$("cancelDialog").addEventListener("click",()=>$("habitDialog").close());
$("habitForm").addEventListener("submit",async e=>{
  e.preventDefault();const name=$("habitName").value.trim();const emoji=$("habitEmoji").value.trim()||"✨";if(!name)return;
  let habit;
  if(editingId){habit=state.habits.find(x=>x.id===editingId);if(habit){habit.name=name;habit.emoji=emoji;}}
  else{habit={id:crypto.randomUUID(),name,emoji};state.habits.push(habit);}
  $("habitDialog").close();saveLocal();render();
  if(currentUser){try{await persistHabit(habit);setStatus("已同步","online");}catch(error){setMessage("习惯已保存在本机，但云端保存失败："+error.message,"error");setStatus("同步失败","error");}}
});
$("habitList").addEventListener("click",async e=>{
  if(e.target.closest("[data-drag-handle]"))return;
  const toggle=e.target.closest("[data-toggle]");if(toggle){await toggleHabit(toggle.dataset.toggle);return;}
  const edit=e.target.closest("[data-edit]");if(edit){const h=state.habits.find(x=>x.id===edit.dataset.edit);if(h)openDialog(h);}
});
$("habitList").addEventListener("pointerdown",e=>{
  const handle=e.target.closest("[data-drag-handle]");
  if(!handle)return;
  draggingId=handle.dataset.dragHandle;
  dragMoved=false;
  handle.setPointerCapture?.(e.pointerId);
  render();
  e.preventDefault();
});
$("habitList").addEventListener("pointermove",e=>{
  if(!draggingId)return;
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-habit-id]");
  if(target&&moveHabit(draggingId,target.dataset.habitId))dragMoved=true;
  e.preventDefault();
});
const finishHabitDrag=async()=>{
  if(!draggingId)return;
  const didMove=dragMoved;
  draggingId=null;dragMoved=false;render();
  if(didMove&&currentUser){
    try{await persistHabitOrder();}
    catch(error){setStatus("排序同步失败","error");setMessage("顺序已保存在本机，但云端保存失败："+error.message,"error");}
  }
};
$("habitList").addEventListener("pointerup",finishHabitDrag);
$("habitList").addEventListener("pointercancel",finishHabitDrag);
$("exportBtn").addEventListener("click",()=>{
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`daily-habits-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$("authSwitch").addEventListener("click",()=>{
  authMode=authMode==="login"?"signup":"login";
  $("authTitle").textContent=authMode==="login"?"登录以同步数据":"创建 Daily-Habits 账号";
  $("authSubmit").textContent=authMode==="login"?"登录":"注册";
  $("authSwitch").textContent=authMode==="login"?"注册账号":"返回登录";
  $("authPassword").autocomplete=authMode==="login"?"current-password":"new-password";
  setMessage("");
});
$("authForm").addEventListener("submit",async e=>{
  e.preventDefault();if(busy||!supabaseClient)return;
  const email=$("authEmail").value.trim(),password=$("authPassword").value;
  busy=true;$("authSubmit").disabled=true;setMessage(authMode==="login"?"正在登录…":"正在创建账号…");
  try{
    if(authMode==="signup"){
      const {data,error}=await supabaseClient.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
      if(error)throw error;
      if(data.session){await handleSession(data.session);setMessage("注册成功，已登录。","success");}
      else setMessage("注册请求已提交。请查收验证邮件，点击邮件中的链接后返回本网站登录。","success");
    }else{
      const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
      if(error)throw error;
      await handleSession(data.session);setMessage("登录成功，云端同步已启动。","success");
    }
  }catch(error){setMessage(error.message||"认证失败，请稍后重试。","error");}
  finally{busy=false;$("authSubmit").disabled=false;}
});
$("signOutBtn").addEventListener("click",async()=>{
  const {error}=await supabaseClient.auth.signOut();
  if(error){setMessage(error.message,"error");return;}
  currentUser=null;activeSessionUserId=null;updateAuthUI();setStatus("本地模式");setMessage("已退出登录。本机缓存仍保留。","success");
});
async function init(){
  render();
  if(!window.supabase?.createClient){setStatus("连接组件加载失败","error");setMessage("Supabase 客户端加载失败，请刷新页面。","error");return;}
  supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  supabaseClient.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_IN"||event==="TOKEN_REFRESHED"||event==="INITIAL_SESSION")setTimeout(()=>handleSession(session),0);});
  const {data,error}=await supabaseClient.auth.getSession();
  if(error){setMessage(error.message,"error");return;}
  await handleSession(data.session);
}
init();
