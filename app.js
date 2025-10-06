import { initializeApp } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-app.js";
import { getFirestore, collection, getDocs, addDoc, doc, deleteDoc } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAw8Dx1jNLOQwPlNRIPWPI6scpD-DF8CkE",
  authDomain: "shelter-locator-ee43c.firebaseapp.com",
  projectId: "shelter-locator-ee43c",
  storageBucket: "shelter-locator-ee43c.firebasestorage.app",
  messagingSenderId: "662533102169",
  appId: "1:662533102169:web:a6c621c1f5d368676a6f48",
  measurementId: "G-MQY5TQ2GQG"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const ADMIN_USER="admin", ADMIN_PASS="1234";
let isAdmin=false;
let shelters=[];
let userMarker, accuracyCircle, routingControl=null, routeLine=null;
let shelterMarkers=[];

const map=L.map("map").setView([16.8827,121.5945],14);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19}).addTo(map);

// ✅ Accuracy circle color
function getAccuracyColor(acc) {
  if (acc <= 20) return "green";     
  if (acc <= 100) return "orange";   
  return "red";                      
}

// ✅ Render shelters
function renderShelters(){
  shelterMarkers.forEach(m=>map.removeLayer(m));
  shelterMarkers=[];
  const sel=document.getElementById("shelterSelect");
  sel.innerHTML="<option value=''>-- Select Shelter --</option>";
  shelters.forEach(s=>{
    if (!s.coords) return;
    let lat, lng;
    if (Array.isArray(s.coords)) { lat=parseFloat(s.coords[0]); lng=parseFloat(s.coords[1]); }
    else if (typeof s.coords==="object") { lat=parseFloat(s.coords.lat); lng=parseFloat(s.coords.lng); }
    else if (typeof s.coords==="string") { const p=s.coords.split(","); lat=parseFloat(p[0]); lng=parseFloat(p[1]); }
    if(isNaN(lat)||isNaN(lng)) return;
    const marker=L.circleMarker([lat,lng],{radius:8,color:"red",fillOpacity:.8})
      .addTo(map).bindPopup(`<b>${s.name}</b><br>Capacity: ${s.capacity||"N/A"}<br><button onclick="routeTo('${s.name}')">Route Here</button>`);
    shelterMarkers.push(marker);
    const opt=document.createElement("option"); opt.value=s.name; opt.textContent=s.name; sel.appendChild(opt);
  });
  updateDeleteSelect();
}

async function loadShelters(){
  shelters=[];
  try {
    const snapshot=await getDocs(collection(db,"shelters"));
    snapshot.forEach(doc=>{ shelters.push(doc.data()); });
  } catch(e){ console.error("Firestore load error:",e); }
  renderShelters();
}

function updateDeleteSelect() {
  const sel = document.getElementById("deleteShelterSelect");
  sel.innerHTML = "<option value=''>-- Select Shelter to Delete --</option>";
  shelters.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s.name;
    opt.textContent = s.name;
    sel.appendChild(opt);
  });
}

// ✅ Delete shelter
document.getElementById("deleteShelter").onclick = async () => {
  if (!isAdmin) return;
  const shelterName = document.getElementById("deleteShelterSelect").value;
  if (!shelterName) return alert("⚠️ Please select a shelter to delete");
  if (confirm(`Are you sure you want to delete "${shelterName}"?`)) {
    try {
      const snapshot = await getDocs(collection(db, "shelters"));
      for (const d of snapshot.docs) {
        if (d.data().name === shelterName) {
          await deleteDoc(doc(db, "shelters", d.id));
        }
      }
      shelters = shelters.filter(s => s.name !== shelterName);
      renderShelters();
      alert(`✅ Shelter "${shelterName}" deleted`);
    } catch (e) { console.error("Delete error:", e); }
  }
};

// ✅ Route to shelter
window.routeTo=function(name){
  const s=shelters.find(x=>x.name===name); if(!s||!userMarker) return alert("Shelter or location missing");
  const [lat,lng]=Array.isArray(s.coords)?s.coords:[s.coords[0],s.coords[1]];
  if(navigator.onLine){
    if(routingControl) map.removeControl(routingControl);
    routingControl=L.Routing.control({
      waypoints:[userMarker.getLatLng(),L.latLng([lat,lng])],
      addWaypoints:false,draggableWaypoints:false,
      lineOptions:{styles:[{color:"blue",opacity:0.7,weight:5}]}
    }).addTo(map);
  } else {
    if(routingControl){ map.removeControl(routingControl); routingControl=null; }
    if(routeLine) map.removeLayer(routeLine);
    routeLine=L.polyline([userMarker.getLatLng(),[lat,lng]],{color:"blue",dashArray:"5,5"}).addTo(map);
  }
  map.setView([lat, lng], 16);
};

// ✅ Cancel route
document.getElementById("cancelButton").onclick = () => {
  if (routingControl) { map.removeControl(routingControl); routingControl = null; }
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  alert("❌ Route cancelled. You can now choose another shelter.");
};

// ✅ Nearest shelter
document.getElementById("nearestButton").onclick = async () => {
  if (!userMarker) return alert("📍 User location not found yet");
  const userPos = userMarker.getLatLng();
  let nearest = null, minDist = Infinity;
  async function getRouteDistance(start, end) {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end[1]},${end[0]}?overview=false`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data.routes && data.routes.length > 0) return data.routes[0].distance;
    } catch (err) { console.error("OSRM error:", err); }
    return Infinity;
  }
  for (let s of shelters) {
    const d = await getRouteDistance(userPos, s.coords);
    if (d < minDist) { minDist = d; nearest = s; }
  }
  if (nearest) {
    alert(`🧭 Nearest shelter: ${nearest.name} (${(minDist/1000).toFixed(2)} km by road)`);
    routeTo(nearest.name);
  } else alert("⚠️ No shelters available");
};

// ✅ Admin login/logout
document.addEventListener("keydown",e=>{ if(e.ctrlKey&&e.shiftKey&&e.code==="KeyA"){ const p=document.getElementById("adminPanel"); p.style.display=(p.style.display==="none"||p.style.display==="")?"block":"none"; }});
document.getElementById("adminLogin").onclick=()=>{ const u=document.getElementById("adminUser").value,p=document.getElementById("adminPass").value; if(u===ADMIN_USER&&p===ADMIN_PASS){ isAdmin=true; document.getElementById("loginForm").style.display="none"; document.getElementById("shelterForm").style.display="block"; } else alert("❌ Invalid login"); };
document.getElementById("adminLogout").onclick=()=>{ isAdmin=false; document.getElementById("loginForm").style.display="block"; document.getElementById("shelterForm").style.display="none"; };
document.getElementById("saveShelter").onclick=async()=>{ if(!isAdmin) return; const name=document.getElementById("shelterName").value.trim(); const lat=parseFloat(document.getElementById("shelterLat").value); const lng=parseFloat(document.getElementById("shelterLng").value); const cap=parseInt(document.getElementById("shelterCap").value)||0; if(!name||isNaN(lat)||isNaN(lng)) return alert("Fill all fields"); try{ await addDoc(collection(db,"shelters"),{name,coords:[lat,lng],capacity:cap}); shelters.push({name,coords:[lat,lng],capacity:cap}); renderShelters(); }catch(e){console.error("Save error:",e);} };

// ✅ Geolocation
if (navigator.geolocation) {
  navigator.geolocation.getCurrentPosition(
    pos => { map.setView([pos.coords.latitude, pos.coords.longitude], 15); },
    err => console.warn("First fix error:", err.message),
    { enableHighAccuracy: false, timeout: 5000 }
  );
  navigator.geolocation.watchPosition(
    pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude, acc = pos.coords.accuracy;
      if (userMarker) userMarker.setLatLng([lat, lng]);
      else userMarker = L.marker([lat, lng], {icon:new L.Icon({iconUrl:"https://maps.gstatic.com/intl/en_us/mapfiles/markers2/measle_blue.png",iconSize:[12,12],iconAnchor:[6,6]})}).addTo(map).bindPopup("📍 You are here").openPopup();
      if (accuracyCircle) {
        accuracyCircle.setLatLng([lat, lng]);
        accuracyCircle.setRadius(acc);
        accuracyCircle.setStyle({ color: getAccuracyColor(acc) });
      } else {
        accuracyCircle=L.circle([lat,lng],{radius:acc,color:getAccuracyColor(acc),fillOpacity:0.1}).addTo(map);
      }
    },
    err => console.error("Watch error:", err),
    { enableHighAccuracy: true }
  );
}

// ✅ Shelter dropdown auto-route
document.getElementById("shelterSelect").onchange = e => {
  const name = e.target.value;
  if (name) routeTo(name);
};

// ✅ Menu toggle
document.getElementById("menuButton").onclick=()=>document.getElementById("menuDrawer").classList.toggle("show");

// ✅ PWA install
let deferredPrompt=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault(); deferredPrompt=e; document.getElementById("installButton").style.display="block";});
document.getElementById("installButton").onclick=async()=>{ if(deferredPrompt){ deferredPrompt.prompt(); const {outcome}=await deferredPrompt.userChoice; if(outcome==="accepted"){console.log("PWA installed"); document.getElementById("installButton").style.display="none";} } };

// ✅ Init
loadShelters();
