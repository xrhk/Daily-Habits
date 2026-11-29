const STORE_KEY = "daily-habits-v1";
const $ = (id) => document.getElementById(id);
const today = () => new Date().toLocaleDateString("en-CA");
const dateText = (value) => new Date(value + "T12:00:00").toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric",weekday:"long"});
const initial = {habits:[{id:"run",name:"跑步",emoji:"🏃"},{id:"read",name:"读书 5 min",emoji:"📖"},{id:"water",name:"喝水",emoji:"💧"}],records:{}};
let state;
try { state = JSON.parse(localStorage.getItem(STORE_KEY)) || initial; } catch { state = initial; }
function save(){localStorage.setItem(STORE_KEY,JSON.stringify(state));render();}
function completed(id,day=today()){return Boolean(state.records[day]?.includes(id));}
function toggle(id){const day=today();state.records[day] ||= [];const list=state.records[day];state.records[day]=list.includes(id)?list.filter(x=>x!==id):[...list,id];save();}
function render(){
  $("todayLabel").textContent=dateText(today());
  const done=state.habits.filter(h=>completed(h.id)).length,total=state.habits.length;
  $("progressText").textContent=`${done} / ${total}`;
  $("progressBar").style.width=total?`${done/total*100}%`:"0%";
  $("habitList").innerHTML=total?state.habits.map(h=>`<article class="habit-row"><div class="habit-main"><div class="habit-emoji">${escapeHtml(h.emoji)}</div><div><div class="habit-name">${escapeHtml(h.name)}</div><div class="habit-meta">${completed(h.id)?"今日已完成":"今日待完成"}</div></div></div><div class="habit-actions"><button class="icon-btn" data-edit="${h.id}" aria-label="编辑">编辑</button><button class="check ${completed(h.id)?"done":""}" data-toggle="${h.id}" aria-label="标记完成">${completed(h.id)?"✓":""}</button></div></article>`).join(""):'<div class="empty">还没有习惯，点击「添加习惯」开始建立日常。</div>';
  const days=Object.keys(state.records).sort().reverse().slice(0,7);
  $("historyList").innerHTML=days.length?days.map(day=>{const n=(state.records[day]||[]).length;return `<div class="history-item"><span>${dateText(day)}</span><strong>${n} 项完成</strong></div>`;}).join(""):'<div class="history-item muted">完成习惯后，这里会显示记录。</div>';
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
let editingId=null;
function openDialog(habit=null){editingId=habit?.id||null;$("dialogTitle").textContent=habit?"编辑习惯":"添加习惯";$("habitName").value=habit?.name||"";$("habitEmoji").value=habit?.emoji||"✨";$("habitDialog").showModal();$("habitName").focus();}
$("addHabitBtn").addEventListener("click",()=>openDialog());
$("cancelDialog").addEventListener("click",()=>$("habitDialog").close());
$("habitForm").addEventListener("submit",e=>{e.preventDefault();const name=$("habitName").value.trim();const emoji=$("habitEmoji").value.trim()||"✨";if(!name)return;if(editingId){const h=state.habits.find(x=>x.id===editingId);if(h){h.name=name;h.emoji=emoji;}}else state.habits.push({id:crypto.randomUUID(),name,emoji});$("habitDialog").close();save();});
$("habitList").addEventListener("click",e=>{const toggle=e.target.closest("[data-toggle]");if(toggle){toggleHabit(toggle.dataset.toggle);return;}const edit=e.target.closest("[data-edit]");if(edit){const h=state.habits.find(x=>x.id===edit.dataset.edit);if(h&&confirm("编辑这个习惯？\n选择“取消”可保留当前设置。"))openDialog(h);}});
function toggleHabit(id){toggle(id);}
$("exportBtn").addEventListener("click",()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`daily-habits-${today()}.json`;a.click();URL.revokeObjectURL(url);});
render();