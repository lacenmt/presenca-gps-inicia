/* Presença GPS — configure as credenciais públicas do seu projeto Supabase abaixo.
   Use somente a chave anon/publishable. Nunca coloque service_role no navegador. */
const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";
const RADIUS_DEFAULT = 1000;

const $ = (id) => document.getElementById(id);
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_ANON_KEY.startsWith("COLE_");
const db = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
let map, marker, radiusCircle, selectedLat = null, selectedLng = null, selectedEvent = null, attendanceCache = [];

function message(id, text, type="") { const el=$(id); el.textContent=text; el.className="message "+type; }
function setMapPoint(lat,lng) {
  selectedLat=lat; selectedLng=lng;
  $("latValue").textContent=lat.toFixed(6); $("lngValue").textContent=lng.toFixed(6);
  if(marker) marker.setLatLng([lat,lng]); else marker=L.marker([lat,lng]).addTo(map);
  if(radiusCircle) radiusCircle.setLatLng([lat,lng]); else radiusCircle=L.circle([lat,lng],{radius:Number($("eventRadius").value)||RADIUS_DEFAULT,color:"#176b50",fillOpacity:.10}).addTo(map);
  radiusCircle.setRadius(Number($("eventRadius").value)||RADIUS_DEFAULT);
}
function initMap() {
  if(map) return;
  map=L.map("map").setView([-15.6014,-56.0979],13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);
  map.on("click",e=>setMapPoint(e.latlng.lat,e.latlng.lng));
  setTimeout(()=>map.invalidateSize(),150);
}
function distanceMeters(lat1,lon1,lat2,lon2) {
  const R=6371000, rad=x=>x*Math.PI/180;
  const dLat=rad(lat2-lat1),dLon=rad(lon2-lon1);
  const a=Math.sin(dLat/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dLon/2)**2;
  return 2*R*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
async function loadPublicEvents() {
  if(!db){$("eventSelect").innerHTML='<option value="">Configure o Supabase para começar</option>';message("participantMessage","O sistema está montado, mas ainda precisa ser conectado ao Supabase.");return;}
  const {data,error}=await db.from("events").select("id,name,event_date,radius_m").eq("active",true).order("event_date",{ascending:false});
  if(error){message("participantMessage","Não foi possível carregar os eventos: "+error.message,"error");return;}
  $("eventSelect").innerHTML='<option value="">Selecione um evento</option>'+data.map(e=>`<option value="${e.id}">${escapeHtml(e.name)} — ${e.event_date}</option>`).join("");
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
$("attendanceForm").addEventListener("submit",async e=>{
  e.preventDefault(); message("participantMessage","");
  if(!db){message("participantMessage","Configure primeiro a conexão com o Supabase.","error");return;}
  const eventId=$("eventSelect").value, name=$("fullName").value.trim();
  if(!eventId||name.length<5){message("participantMessage","Selecione o evento e informe seu nome completo.","error");return;}
  if(!navigator.geolocation){message("participantMessage","Este navegador não oferece geolocalização.","error");return;}
  $("submitAttendance").disabled=true; $("locationStatus").textContent="Obtendo localização...";
  navigator.geolocation.getCurrentPosition(async pos=>{
    const {latitude,longitude,accuracy}=pos.coords;
    $("locationStatus").textContent=`Localização obtida (precisão aproximada de ${Math.round(accuracy)} m).`;
    const {data,error}=await db.rpc("register_attendance",{p_event_id:eventId,p_full_name:name,p_latitude:latitude,p_longitude:longitude,p_accuracy_m:accuracy});
    $("submitAttendance").disabled=false;
    if(error){message("participantMessage","Não foi possível registrar: "+error.message,"error");return;}
    if(!data?.ok){message("participantMessage",data?.message||"Presença não autorizada.","error");return;}
    message("participantMessage",`Presença confirmada! Distância do local: ${Math.round(data.distance_m)} metros.`,"success");
    $("attendanceForm").reset(); $("locationStatus").textContent="Sua localização será solicitada ao confirmar.";
  },err=>{
    $("submitAttendance").disabled=false;
    const msg=err.code===1?"Você precisa permitir o acesso à localização para registrar presença.":"Não foi possível obter sua localização. Verifique o GPS e tente novamente.";
    $("locationStatus").textContent="Localização não obtida.";message("participantMessage",msg,"error");
  },{enableHighAccuracy:true,timeout:20000,maximumAge:0});
});
$("adminToggle").addEventListener("click",()=>{
  $("participantView").classList.toggle("hidden");$("adminView").classList.toggle("hidden");
  if(!$("adminView").classList.contains("hidden")){initMap();if(db) checkSession();}
});
$("eventRadius").addEventListener("input",()=>{if(radiusCircle)radiusCircle.setRadius(Number($("eventRadius").value)||RADIUS_DEFAULT);});
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();if(!db){message("adminMessage","Configure o Supabase antes de entrar.","error");return;}
  const {error}=await db.auth.signInWithPassword({email:$("email").value,password:$("password").value});
  if(error){message("adminMessage",error.message,"error");return;} await checkSession();
});
async function checkSession(){
  const {data}=await db.auth.getSession();
  const logged=!!data.session;
  $("loginPanel").classList.toggle("hidden",logged);$("adminPanel").classList.toggle("hidden",!logged);$("logoutButton").classList.toggle("hidden",!logged);
  if(logged) await loadAdminEvents();
}
$("logoutButton").addEventListener("click",async()=>{await db.auth.signOut();checkSession();});
$("eventForm").addEventListener("submit",async e=>{
  e.preventDefault();if(selectedLat===null){message("adminMessage","Clique no mapa para marcar o local do evento.","error");return;}
  const {data:{user}}=await db.auth.getUser();
  const payload={name:$("eventName").value.trim(),event_date:$("eventDate").value,radius_m:Number($("eventRadius").value),latitude:selectedLat,longitude:selectedLng,created_by:user.id};
  const {error}=await db.from("events").insert(payload);
  if(error){message("adminMessage",error.message,"error");return;}
  message("adminMessage","Evento criado com sucesso.","success");$("eventForm").reset();$("eventRadius").value=RADIUS_DEFAULT;selectedLat=null;selectedLng=null;if(marker){map.removeLayer(marker);marker=null;}if(radiusCircle){map.removeLayer(radiusCircle);radiusCircle=null;}
  await loadAdminEvents();await loadPublicEvents();
});
async function loadAdminEvents(){
  const {data,error}=await db.from("events").select("*").order("created_at",{ascending:false});
  if(error){message("adminMessage",error.message,"error");return;}
  $("eventCount").textContent=data.length;
  $("eventsList").innerHTML=data.map(ev=>`<div class="event-row"><div><strong>${escapeHtml(ev.name)}</strong><small>${ev.event_date} · raio ${ev.radius_m} m</small></div><div class="event-actions"><button class="button button-outline" data-view="${ev.id}">Ver presenças</button><button class="button button-outline" data-toggle="${ev.id}" data-active="${ev.active}">${ev.active?"Desativar":"Ativar"}</button></div></div>`).join("")||'<p class="muted small">Nenhum evento cadastrado.</p>';
  $("eventsList").querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>loadAttendance(b.dataset.view)));
  $("eventsList").querySelectorAll("[data-toggle]").forEach(b=>b.addEventListener("click",async()=>{const {error}=await db.from("events").update({active:b.dataset.active!=="true"}).eq("id",b.dataset.toggle);if(error)message("adminMessage",error.message,"error");else loadAdminEvents();}));
}
async function loadAttendance(eventId){
  selectedEvent=eventId;const evResult=await db.from("events").select("name").eq("id",eventId).single();
  const {data,error}=await db.from("attendance").select("*").eq("event_id",eventId).order("created_at",{ascending:false});
  if(error){message("adminMessage",error.message,"error");return;}
  attendanceCache=data||[];$("attendanceCount").textContent=attendanceCache.length;$("selectedEventLabel").textContent=evResult.data?.name||"";
  $("attendanceRows").innerHTML=attendanceCache.map(a=>`<tr><td>${escapeHtml(a.full_name)}</td><td>${new Date(a.created_at).toLocaleString("pt-BR")}</td><td>${Math.round(a.distance_m)} m</td><td>${a.latitude}</td><td>${a.longitude}</td><td>${a.accuracy_m??"—"} m</td></tr>`).join("")||'<tr><td colspan="6">Nenhuma presença registrada.</td></tr>';
  $("attendanceSection").classList.remove("hidden");
}
$("exportButton").addEventListener("click",()=>{
  if(!attendanceCache.length){message("adminMessage","Não há presenças para exportar.","error");return;}
  const rows=attendanceCache.map(a=>({"Nome completo":a.full_name,"Data/hora":new Date(a.created_at).toLocaleString("pt-BR"),"Latitude":a.latitude,"Longitude":a.longitude,"Precisão GPS (m)":a.accuracy_m,"Distância do local (m)":a.distance_m}));
  const ws=XLSX.utils.json_to_sheet(rows),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Presenças");XLSX.writeFile(wb,"lista_de_presenca.xlsx");
});
loadPublicEvents();
