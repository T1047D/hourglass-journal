import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, getDocs, getDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = id => document.getElementById(id);
const STORE_KEY = "hourglass-journal-v1";
const DEFAULT_CATEGORIES = [
  {id:"study",name:"Study",color:"#3b82f6"},
  {id:"work",name:"Work",color:"#22c55e"},
  {id:"personal",name:"Personal",color:"#f59e0b"},
  {id:"exercise",name:"Exercise",color:"#a855f7"},
  {id:"sleep",name:"Sleep",color:"#64748b"}
];
const today = new Date();
const dateKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const parseDate = key => { const [y,m,d]=key.split("-").map(Number); return new Date(y,m-1,d); };
const clone = x => JSON.parse(JSON.stringify(x));
let state = loadState();
let currentUser = null;
let isRegisterMode = false;
let currentView = "daily";
let selectedDate = new Date(today.getFullYear(),today.getMonth(),today.getDate());
let editingHour = 0;
let draftEntries = [];

function loadState(){
  try { const s=JSON.parse(localStorage.getItem(STORE_KEY)); if(s && s.days && s.categories) return s; } catch(e){}
  return {days:{},categories:clone(DEFAULT_CATEGORIES)};
}
function saveState(){ localStorage.setItem(STORE_KEY,JSON.stringify(state)); }
async function saveDayToCloud(key){
  if(!currentUser) return;
  try {
    await setDoc(doc(db,"users",currentUser.uid,"journalDays",key), {
      slots: state.days[key] || Array.from({length:24},()=>[]),
      updatedAt: serverTimestamp()
    });
  } catch(error) { console.error(error); toast("Cloud save failed. Check your connection."); }
}
async function saveCategoriesToCloud(){
  if(!currentUser) return;
  try {
    await setDoc(doc(db,"users",currentUser.uid,"settings","main"), {
      categories: state.categories,
      updatedAt: serverTimestamp()
    }, {merge:true});
  } catch(error) { console.error(error); toast("Could not sync activity colors."); }
}
async function loadCloudData(){
  if(!currentUser) return;
  try {
    const [daysSnap,settingsSnap] = await Promise.all([
      getDocs(collection(db,"users",currentUser.uid,"journalDays")),
      getDoc(doc(db,"users",currentUser.uid,"settings","main"))
    ]);
    const cloudDays = {};
    daysSnap.forEach(item => {
      const data = item.data();
      if(Array.isArray(data.slots) && data.slots.length === 24) cloudDays[item.id] = data.slots;
    });
    // First login migration: copy any existing LocalStorage journal to the cloud
    // only when this Firebase account has no saved days yet.
    if(daysSnap.empty && Object.keys(state.days).length) {
      for(const [key,slots] of Object.entries(state.days)) {
        await setDoc(doc(db,"users",currentUser.uid,"journalDays",key), {
          slots, updatedAt: serverTimestamp()
        });
        cloudDays[key] = slots;
      }
    }
    state.days = cloudDays;
    if(settingsSnap.exists() && Array.isArray(settingsSnap.data().categories) && settingsSnap.data().categories.length) {
      state.categories = settingsSnap.data().categories;
    } else {
      await saveCategoriesToCloud();
    }
    saveState();
    render();
    toast("Journal synced from cloud.");
  } catch(error) {
    console.error(error);
    toast("Could not load cloud journal. Check Firestore setup.");
  }
}
function dayData(key){ if(!state.days[key]) state.days[key]=Array.from({length:24},()=>[]); return state.days[key]; }
function allEntriesForDay(key){ return dayData(key).flat(); }
function fmtHour(h){ return `${String(h).padStart(2,"0")}:00`; }
function monthName(d,year=true){return d.toLocaleDateString("en-US",{month:"long",...(year?{year:"numeric"}:{})});}
function category(id){return state.categories.find(c=>c.id===id)||{name:"Other",color:"#94a3b8"};}
function hexSafe(color){return /^#[0-9a-f]{6}$/i.test(color)?color:"#94a3b8";}
function setView(view){
  currentView=view;
  document.querySelectorAll(".view-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  document.querySelectorAll(".nav-item[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  $("dailyView").classList.toggle("hidden",view!=="daily");
  $("monthlyView").classList.toggle("hidden",view!=="monthly");
  $("yearlyView").classList.toggle("hidden",view!=="yearly");
  $("activitySummary").classList.toggle("hidden",view==="yearly");
  render();
}
function render(){
  const d=selectedDate;
  $("pageTitle").textContent=currentView==="daily"?"Daily Journal":currentView==="monthly"?"Monthly Overview":"Yearly Overview";
  $("pageSubtitle").textContent=currentView==="daily"?"A little picture of how your day went.":currentView==="monthly"?"Your month, told only through colors.":"Twelve months of your time, at a glance.";
  $("dateLabel").textContent=currentView==="daily"?d.toLocaleDateString("en-US",{weekday:"long",day:"numeric",month:"long",year:"numeric"}):currentView==="monthly"?monthName(d):String(d.getFullYear());
  $("prevBtn").style.visibility=currentView==="daily"?"visible":"visible";
  $("nextBtn").style.visibility="visible";
  if(currentView==="daily") renderDaily();
  if(currentView==="monthly") renderMonthly();
  if(currentView==="yearly") renderYearly();
  renderTotals();
}
function hourColors(entries){
  const total=entries.reduce((n,e)=>n+Number(e.minutes||0),0);
  if(!entries.length||!total)return [];
  return entries.map(e=>({color:hexSafe(e.color||category(e.categoryId).color),width:Number(e.minutes||0)/total*100}));
}
function renderDaily(){
  const key=dateKey(selectedDate), slots=dayData(key);
  const filled=slots.filter(s=>s.length).length, count=slots.reduce((n,s)=>n+s.length,0);
  $("filledHours").textContent=filled;$("activityCount").textContent=count;$("freeHours").textContent=24-filled;
  $("hourGrid").innerHTML="";
  slots.forEach((entries,h)=>{
    const card=document.createElement("button");card.className="hour-card";
    const colors=hourColors(entries);
    const bar=colors.length?colors.map(x=>`<span style="width:${x.width}%;background:${x.color}"></span>`).join(""):"";
    const desc=entries.length?entries.map(e=>e.title||category(e.categoryId).name).join(" · "):"Tap to add activity";
    card.innerHTML=`<div class="hour-top"><span class="hour-time">${fmtHour(h)}</span><span class="hour-status">${entries.length?entries.reduce((n,e)=>n+Number(e.minutes||0),0)+" min":"EMPTY"}</span></div><div class="hour-bar">${bar}</div><div class="hour-desc">${escapeHtml(desc)}</div>`;
    card.addEventListener("click",()=>openHour(h));$("hourGrid").appendChild(card);
  });
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function miniHoursHTML(key){
  const slots=dayData(key);let html="";
  slots.forEach(entries=>{
    const colors=hourColors(entries);
    if(!colors.length) html+='<i style="background:#edf0f4"></i>';
    else {
      let cursor=0;
      const stops=colors.map(x=>{const start=cursor;cursor+=x.width;return `${x.color} ${start}% ${cursor}%`;}).join(",");
      html+=`<i style="background:linear-gradient(90deg,${stops})"></i>`;
    }
  });
  return html;
}
function renderLegend(id){
  $(id).innerHTML=state.categories.map(c=>`<span class="legend-item"><i class="swatch" style="background:${hexSafe(c.color)}"></i>${escapeHtml(c.name)}</span>`).join("");
}
function renderMonthly(){
  renderLegend("monthLegend");
  const y=selectedDate.getFullYear(),m=selectedDate.getMonth(),first=new Date(y,m,1),days=new Date(y,m+1,0).getDate();
  let html="";
  for(let i=0;i<first.getDay();i++)html+='<div class="day-cell outside"></div>';
  for(let day=1;day<=days;day++){
    const d=new Date(y,m,day),key=dateKey(d),isToday=key===dateKey(today);
    html+=`<button class="day-cell" data-date="${key}"><span class="day-number ${isToday?"today":""}">${day}</span><span class="mini-hours">${miniHoursHTML(key)}</span></button>`;
  }
  $("monthCalendar").innerHTML=html;
  $("monthCalendar").querySelectorAll("[data-date]").forEach(b=>b.addEventListener("click",()=>{selectedDate=parseDate(b.dataset.date);setView("daily");}));
}
function miniMonthHTML(y,m){
  const first=new Date(y,m,1),days=new Date(y,m+1,0).getDate();let html="";
  for(let i=0;i<first.getDay();i++)html+='<span class="mini-day blank"></span>';
  for(let day=1;day<=days;day++){
    const key=dateKey(new Date(y,m,day)),slots=dayData(key);
    let cells="";
    slots.forEach(entries=>{
      const colors=hourColors(entries);
      if(!colors.length)cells+='<i style="background:#edf0f4"></i>';
      else {
        let cursor=0;
        const stops=colors.map(x=>{const start=cursor;cursor+=x.width;return `${x.color} ${start}% ${cursor}%`;}).join(",");
        cells+=`<i style="background:linear-gradient(90deg,${stops})"></i>`;
      }
    });
    html+=`<span class="mini-day" title="${key}">${cells}</span>`;
  }
  return html;
}
function renderYearly(){
  renderLegend("yearLegend");
  const y=selectedDate.getFullYear();
  $("yearGrid").innerHTML=Array.from({length:12},(_,m)=>`<button class="year-month" data-month="${m}"><h3>${new Date(y,m,1).toLocaleDateString("en-US",{month:"long"})}</h3><span class="mini-calendar">${miniMonthHTML(y,m)}</span></button>`).join("");
  $("yearGrid").querySelectorAll("[data-month]").forEach(b=>b.addEventListener("click",()=>{selectedDate=new Date(y,Number(b.dataset.month),1);setView("monthly");}));
}
function renderTotals(){
  const keys=[];
  if(currentView==="daily") keys.push(dateKey(selectedDate));
  else if(currentView==="monthly"){const y=selectedDate.getFullYear(),m=selectedDate.getMonth(),n=new Date(y,m+1,0).getDate();for(let d=1;d<=n;d++)keys.push(dateKey(new Date(y,m,d)));}
  else {const y=selectedDate.getFullYear();for(let m=0;m<12;m++){const n=new Date(y,m+1,0).getDate();for(let d=1;d<=n;d++)keys.push(dateKey(new Date(y,m,d)));}}
  const totals={};
  keys.forEach(k=>{if(!state.days[k])return;state.days[k].forEach(slot=>slot.forEach(e=>{const id=e.categoryId||"other";totals[id]=(totals[id]||0)+Number(e.minutes||0);}));});
  const period=currentView==="daily"?"Selected day":currentView==="monthly"?monthName(selectedDate):String(selectedDate.getFullYear());
  $("summaryPeriod").textContent=period;
  const items=state.categories.filter(c=>totals[c.id]).map(c=>({...c,minutes:totals[c.id]})).sort((a,b)=>b.minutes-a.minutes);
  $("activityTotals").innerHTML=items.length?items.map(c=>`<div class="total-row"><i class="total-color" style="background:${hexSafe(c.color)}"></i><span class="total-name">${escapeHtml(c.name)}</span><span class="total-hours">${(c.minutes/60).toFixed(1)} h</span></div>`).join(""):'<p class="muted small">No activities logged in this period yet.</p>';
}
function openHour(h){
  editingHour=h;draftEntries=clone(dayData(dateKey(selectedDate))[h]||[]);
  $("dialogTitle").textContent=draftEntries.length?"Edit activity":"Add activity";
  $("dialogTime").textContent=`${selectedDate.toLocaleDateString("en-US",{month:"short",day:"numeric"})} · ${fmtHour(h)} – ${fmtHour((h+1)%24)}`;
  renderEntryForms();$("activityDialog").showModal();
}
function renderEntryForms(){
  $("entriesContainer").innerHTML="";
  if(!draftEntries.length) draftEntries.push({id:crypto.randomUUID(),categoryId:state.categories[0]?.id||"other",title:"",notes:"",minutes:60,color:state.categories[0]?.color||"#3b82f6"});
  draftEntries.forEach((e,i)=>{
    const div=document.createElement("div");div.className="entry-card";
    div.innerHTML=`<div class="entry-fields"><input type="text" maxlength="50" placeholder="Activity name" value="${escapeHtml(e.title||"")}" data-field="title" data-index="${i}"><input type="number" min="1" max="60" value="${Number(e.minutes)||60}" data-field="minutes" data-index="${i}" aria-label="Minutes"><button type="button" class="remove-entry" data-remove="${i}" title="Remove">×</button></div><textarea class="entry-notes" rows="2" placeholder="Write a short note or comment..." data-field="notes" data-index="${i}">${escapeHtml(e.notes||"")}</textarea><div class="entry-fields" style="grid-template-columns:1fr 44px;margin-top:7px"><select data-field="categoryId" data-index="${i}">${state.categories.map(c=>`<option value="${c.id}" ${c.id===e.categoryId?"selected":""}>${escapeHtml(c.name)}</option>`).join("")}</select><input type="color" value="${hexSafe(e.color||category(e.categoryId).color)}" data-field="color" data-index="${i}" aria-label="Activity color"></div>`;
    $("entriesContainer").appendChild(div);
  });
  $("entriesContainer").querySelectorAll("[data-field]").forEach(el=>el.addEventListener("input",()=>{const i=Number(el.dataset.index),field=el.dataset.field;draftEntries[i][field]=field==="minutes"?Number(el.value):el.value;if(field==="categoryId"){draftEntries[i].color=category(el.value).color;renderEntryForms();}}));
  $("entriesContainer").querySelectorAll("[data-remove]").forEach(el=>el.addEventListener("click",()=>{draftEntries.splice(Number(el.dataset.remove),1);renderEntryForms();}));
}
function saveHour(){
  const clean=draftEntries.filter(e=>(e.title||"").trim()|| (e.notes||"").trim());
  const total=clean.reduce((n,e)=>n+Number(e.minutes||0),0);
  if(clean.some(e=>!Number.isFinite(e.minutes)||e.minutes<1)||total>60){toast("Activity minutes must add up to 60 or less.");return false;}
  clean.forEach(e=>{e.title=(e.title||category(e.categoryId).name).trim();e.color=hexSafe(e.color||category(e.categoryId).color);});
  dayData(dateKey(selectedDate))[editingHour]=clean;
  saveState();saveDayToCloud(dateKey(selectedDate));$("activityDialog").close();render();toast("Hour saved.");return true;
}
function openCategories(){
  renderCategoryList();$("categoryDialog").showModal();
}
function renderCategoryList(){
  $("categoryList").innerHTML=state.categories.map((c,i)=>`<div class="category-row"><input type="color" value="${hexSafe(c.color)}" data-cat-color="${i}"><input type="text" maxlength="24" value="${escapeHtml(c.name)}" data-cat-name="${i}"><button type="button" data-cat-delete="${i}">Delete</button></div>`).join("");
  $("categoryList").querySelectorAll("[data-cat-color],[data-cat-name]").forEach(el=>el.addEventListener("input",()=>{const i=Number(el.dataset.catColor??el.dataset.catName);if(el.dataset.catColor!==undefined)state.categories[i].color=el.value;else state.categories[i].name=el.value;saveState();saveCategoriesToCloud();}));
  $("categoryList").querySelectorAll("[data-cat-delete]").forEach(el=>el.addEventListener("click",()=>{if(state.categories.length<=1){toast("Keep at least one activity color.");return;}state.categories.splice(Number(el.dataset.catDelete),1);saveState();saveCategoriesToCloud();renderCategoryList();}));
}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove("show"),2200);}
function moveDate(delta){
  if(currentView==="daily")selectedDate.setDate(selectedDate.getDate()+delta);
  else if(currentView==="monthly")selectedDate.setMonth(selectedDate.getMonth()+delta);
  else selectedDate.setFullYear(selectedDate.getFullYear()+delta);
  selectedDate=new Date(selectedDate);render();
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));
$("prevBtn").addEventListener("click",()=>moveDate(-1));$("nextBtn").addEventListener("click",()=>moveDate(1));
$("todayBtn").addEventListener("click",()=>{selectedDate=new Date(today.getFullYear(),today.getMonth(),today.getDate());setView("daily");});
$("closeDialog").addEventListener("click",()=>$("activityDialog").close());
$("activityForm").addEventListener("submit",e=>{e.preventDefault();saveHour();});
$("addEntryBtn").addEventListener("click",()=>{const total=draftEntries.reduce((n,e)=>n+Number(e.minutes||0),0);if(total>=60){toast("No minutes left in this hour.");return;}draftEntries.push({id:crypto.randomUUID(),categoryId:state.categories[0]?.id||"other",title:"",notes:"",minutes:60-total,color:state.categories[0]?.color||"#3b82f6"});renderEntryForms();});
$("clearHourBtn").addEventListener("click",()=>{dayData(dateKey(selectedDate))[editingHour]=[];saveState();saveDayToCloud(dateKey(selectedDate));$("activityDialog").close();render();toast("Hour cleared.");});
$("manageCategoriesBtn").addEventListener("click",openCategories);
$("closeCategoryDialog").addEventListener("click",()=>$("categoryDialog").close());
$("doneCategoriesBtn").addEventListener("click",()=>{$("categoryDialog").close();saveState();saveCategoriesToCloud();render();});
$("addCategoryBtn").addEventListener("click",()=>{const name=$("newCategoryName").value.trim();if(!name){toast("Enter an activity name.");return;}state.categories.push({id:"cat-"+Date.now(),name,color:$("newCategoryColor").value});$("newCategoryName").value="";saveState();saveCategoriesToCloud();renderCategoryList();render();});
// Authentication: the app is available only after signing in.
function showSignedInUI(user){
  $("authPanel").hidden = !!user;
  $("appContent").hidden = !user;
  $("logoutBtn").hidden = !user;
  $("userEmail").textContent = user ? user.email : "";
}
$("authToggle").addEventListener("click",()=>{
  isRegisterMode=!isRegisterMode;
  $("authHeading").textContent=isRegisterMode?"Create your account":"Welcome back";
  $("authHint").textContent=isRegisterMode?"Create an account to keep your journal safe in the cloud.":"Log in to sync your journal across devices.";
  $("authSubmit").textContent=isRegisterMode?"Create account":"Log in";
  $("authToggle").textContent=isRegisterMode?"I already have an account":"Create a new account";
  $("authPassword").autocomplete=isRegisterMode?"new-password":"current-password";
  $("authError").textContent="";
});
$("authForm").addEventListener("submit",async e=>{
  e.preventDefault();
  $("authError").textContent="";
  $("authSubmit").disabled=true;
  $("authSubmit").textContent="Please wait…";
  try {
    const email=$("authEmail").value.trim(),password=$("authPassword").value;
    if(isRegisterMode) await createUserWithEmailAndPassword(auth,email,password);
    else await signInWithEmailAndPassword(auth,email,password);
  } catch(error) {
    const messages={
      "auth/email-already-in-use":"This email already has an account. Please log in.",
      "auth/invalid-email":"Please enter a valid email address.",
      "auth/weak-password":"Password must be at least 6 characters.",
      "auth/invalid-credential":"Email or password is incorrect.",
      "auth/user-not-found":"No account found. Create an account first.",
      "auth/network-request-failed":"Network error. Check your internet connection."
    };
    $("authError").textContent=messages[error.code]||error.message;
  } finally {
    $("authSubmit").disabled=false;
    $("authSubmit").textContent=isRegisterMode?"Create account":"Log in";
  }
});
$("logoutBtn").addEventListener("click",()=>signOut(auth));
onAuthStateChanged(auth,async user=>{
  currentUser=user;
  showSignedInUI(user);
  if(user) await loadCloudData();
});
