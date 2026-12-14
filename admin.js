// Painel administrativo separado. Usa as mesmas credenciais públicas do app.js.
const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
const RADIUS_DEFAULT = 1000;
let map, marker, radiusCircle, selectedLat = null, selectedLng = null, attendanceCache = [];

function message(text, type="") {
  const el = $("adminMessage");
  el.textContent = text;
  el.className = "message " + type;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function setMapPoint(lat, lng) {
  selectedLat = lat; selectedLng = lng;
  $("latValue").textContent = lat.toFixed(6);
  $("lngValue").textContent = lng.toFixed(6);
  if (marker) marker.setLatLng([lat,lng]); else marker = L.marker([lat,lng]).addTo(map);
  const radius = Number($("eventRadius").value) || RADIUS_DEFAULT;
  if (radiusCircle) radiusCircle.setLatLng([lat,lng]).setRadius(radius);
  else radiusCircle = L.circle([lat,lng], {radius, color:"#176b50", fillOpacity:.10}).addTo(map);
}
function initMap() {
  map = L.map("map").setView([-15.6014,-56.0979], 13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom:19, attribution:"&copy; OpenStreetMap"
  }).addTo(map);
  map.on("click", e => setMapPoint(e.latlng.lat, e.latlng.lng));
  setTimeout(() => map.invalidateSize(), 200);
}
async function loadEvents() {
  const {data,error} = await db.from("events")
    .select("id,name,event_date,radius_m,active")
    .order("created_at", {ascending:false});
  if (error) { message("Erro ao carregar eventos: " + error.message, "error"); return; }
  $("eventCount").textContent = data.length;
  $("eventsList").innerHTML = data.map(ev => `
    <div class="event-row">
      <div><strong>${escapeHtml(ev.name)}</strong><small>${ev.event_date} · raio ${ev.radius_m} m · ${ev.active ? "Ativo" : "Inativo"}</small></div>
      <div class="event-actions">
        <button class="button button-outline" data-view="${ev.id}" type="button">Ver presenças</button>
        <button class="button button-outline" data-toggle="${ev.id}" data-active="${ev.active}" type="button">${ev.active ? "Desativar" : "Ativar"}</button>
        <button class="button button-outline" data-delete="${ev.id}" type="button">Excluir</button>
      </div>
    </div>`).join("") || '<p class="muted small">Nenhum evento cadastrado.</p>';
  document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => loadAttendance(b.dataset.view)));
  document.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", async () => {
    const {error} = await db.from("events").update({active:b.dataset.active !== "true"}).eq("id",b.dataset.toggle);
    if (error) message("Erro: " + error.message, "error"); else { message("Situação do evento atualizada.", "success"); loadEvents(); }
  }));
  document.querySelectorAll("[data-delete]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("Excluir este evento e todas as presenças vinculadas?")) return;
    const {error} = await db.from("events").delete().eq("id",b.dataset.delete);
    if (error) message("Erro ao excluir: " + error.message, "error");
    else { message("Evento excluído.", "success"); $("attendanceSection").classList.add("hidden"); $("attendanceCount").textContent="0"; loadEvents(); }
  }));
}
async function loadAttendance(eventId) {
  const [{data:ev,error:evError},{data,error}] = await Promise.all([
    db.from("events").select("name").eq("id",eventId).single(),
    db.from("attendance").select("*").eq("event_id",eventId).order("created_at",{ascending:false})
  ]);
  if (evError || error) { message("Erro ao consultar presenças: " + (error || evError).message, "error"); return; }
  attendanceCache = data || [];
  $("attendanceCount").textContent = attendanceCache.length;
  $("selectedEventLabel").textContent = ev?.name || "";
  $("attendanceRows").innerHTML = attendanceCache.map(a => `
    <tr><td>${escapeHtml(a.full_name)}</td><td>${new Date(a.created_at).toLocaleString("pt-BR")}</td>
    <td>${Math.round(a.distance_m)} m</td><td>${a.latitude}</td><td>${a.longitude}</td><td>${a.accuracy_m ?? "—"} m</td></tr>
  `).join("") || '<tr><td colspan="6">Nenhuma presença registrada.</td></tr>';
  $("attendanceSection").classList.remove("hidden");
}
$("eventRadius").addEventListener("input", () => {
  if (radiusCircle) radiusCircle.setRadius(Number($("eventRadius").value) || RADIUS_DEFAULT);
});
$("eventForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (selectedLat === null || selectedLng === null) { message("Clique no mapa para marcar o local do evento.", "error"); return; }
  const payload = {
    name:$("eventName").value.trim(),
    event_date:$("eventDate").value,
    radius_m:Number($("eventRadius").value) || RADIUS_DEFAULT,
    latitude:selectedLat,
    longitude:selectedLng,
    active:true
  };
  const {error} = await db.from("events").insert(payload);
  if (error) { message("Não foi possível criar o evento: " + error.message, "error"); return; }
  message("Evento criado com sucesso! Ele já poderá ser selecionado na página de presença.", "success");
  $("eventForm").reset(); $("eventRadius").value = RADIUS_DEFAULT;
  selectedLat = selectedLng = null;
  if (marker) { map.removeLayer(marker); marker = null; }
  if (radiusCircle) { map.removeLayer(radiusCircle); radiusCircle = null; }
  $("latValue").textContent = $("lngValue").textContent = "não definida";
  await loadEvents();
});
$("exportButton").addEventListener("click", () => {
  if (!attendanceCache.length) { message("Não há presenças para exportar.", "error"); return; }
  const rows = attendanceCache.map(a => ({
    "Nome completo":a.full_name,
    "Data/hora":new Date(a.created_at).toLocaleString("pt-BR"),
    "Latitude":a.latitude, "Longitude":a.longitude,
    "Precisão GPS (m)":a.accuracy_m, "Distância do local (m)":a.distance_m
  }));
  const ws = XLSX.utils.json_to_sheet(rows), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Presenças");
  XLSX.writeFile(wb, "lista_de_presenca.xlsx");
});
initMap();
loadEvents();
