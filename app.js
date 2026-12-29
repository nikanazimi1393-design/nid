/* Nikan 3D Maps - Persian navigation build */
import * as maplibregl from "https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl.mjs";


const $ = id => document.getElementById(id);
const statusEl = $("status");
const resultsEl = $("search-results");
const routeBtn = $("route-btn");
const faNumber = new Intl.NumberFormat("fa-IR", {maximumFractionDigits:1});

let destination = null;
let routeCoordinates = [];
let routeDistances = [];
let totalRouteDistance = 0;
let routeSteps = [];
let guidanceIndex = 0;
let carPosition = null;
let carMarker = null;
let animationFrame = 0;
let animationDistance = 0;
let currentSegment = 0;
let isRunning = false;
let isFollowing = false;
let is3D = true;
let voiceEnabled = false;
let homePosition = [51.389,35.689];

const map = new maplibregl.Map({
  container:"map",
  style:"https://tiles.openfreemap.org/styles/liberty",
  center:homePosition,
  zoom:14,
  pitch:60,
  bearing:-15,
  antialias:true,
  cooperativeGestures:false
});

// NavigationControl پیش‌فرض حذف شده تا دکمه‌های بزرگ‌نمایی تکراری نباشند.
map.addControl(new maplibregl.AttributionControl({compact:true}),"bottom-right");

map.on("load",()=>{
  homePosition=map.getCenter().toArray();
  applyPersianMapLabels();
  ensure3DBuildings();
  createCarMarker();
  statusEl.textContent="نقشه آماده است. مقصد را جست‌وجو کن یا روی نقشه انتخاب کن.";
});
map.on("error",event=>{
  console.warn("MapLibre error:",event.error||event);
});
map.on("styleimagemissing",event=>console.debug("Missing map image:",event.id));

function applyPersianMapLabels(){
  // MapLibre 6.23 includes built-in Arabic-script shaping and bidi ordering.
  // Prefer Persian/non-Latin names where the tile has them.
  const layers=map.getStyle().layers||[];
  for(const layer of layers){
    if(layer.type!=="symbol"||!layer.layout||!layer.layout["text-field"])continue;
    const field=layer.layout["text-field"];
    const encoded=JSON.stringify(field);
    const isRefOnly=/["']ref["']/.test(encoded)&&!/name/.test(encoded);
    const isShield=/shield|road[_-]?ref|road[_-]?number/i.test(layer.id);
    if(isRefOnly||isShield){
      try{map.setLayoutProperty(layer.id,"visibility","none");}catch(_){}
      continue;
    }
    try{
      map.setLayoutProperty(layer.id,"text-field",[
        "coalesce",
        ["get","name:fa"],
        ["get","name:nonlatin"],
        ["get","name"],
        ["get","name:latin"]
      ]);
      map.setLayoutProperty(layer.id,"text-allow-overlap",false);
    }catch(error){console.debug("Could not localize label layer:",layer.id,error);}
  }
}

function ensure3DBuildings(){
  const style=map.getStyle();
  const exists=style.layers.some(layer=>
    layer.type==="fill-extrusion" &&
    (layer["source-layer"]==="building"||/building.*3d/i.test(layer.id))
  );
  if(exists)return;
  const sourceName=Object.keys(style.sources||{}).find(name=>
    style.sources[name].type==="vector"&&
    (style.sources[name].url||"").includes("openmaptiles")
  )||"openmaptiles";
  if(!style.sources[sourceName]){
    console.warn("Building vector source missing from map style.");
    return;
  }
  map.addLayer({
    id:"nikan-buildings-3d",
    type:"fill-extrusion",
    source:sourceName,
    "source-layer":"building",
    minzoom:14,
    filter:["==",["geometry-type"],"Polygon"],
    paint:{
      "fill-extrusion-color":"#b9c8d8",
      "fill-extrusion-height":["coalesce",["get","render_height"],["get","height"],8],
      "fill-extrusion-base":["coalesce",["get","render_min_height"],["get","min_height"],0],
      "fill-extrusion-opacity":0.86
    }
  });
}

function createCarMarker(){
  const element=document.createElement("div");
  element.className="vehicle-marker";
  element.setAttribute("role","img");
  element.setAttribute("aria-label","خودروی شما روی مسیر");
  element.innerHTML=`
    <svg viewBox="0 0 64 88" aria-hidden="true">
      <defs>
        <linearGradient id="carPaint" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stop-color="#75e8ff"/><stop offset=".42" stop-color="#1687ff"/><stop offset="1" stop-color="#0750b5"/>
        </linearGradient>
        <linearGradient id="carGlass" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#bdefff"/><stop offset=".24" stop-color="#345a78"/><stop offset="1" stop-color="#10283e"/>
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="47" rx="26" ry="38" fill="#06101d" opacity=".35"/>
      <rect x="7" y="20" width="7" height="19" rx="3" fill="#111923"/>
      <rect x="50" y="20" width="7" height="19" rx="3" fill="#111923"/>
      <rect x="7" y="55" width="7" height="17" rx="3" fill="#111923"/>
      <rect x="50" y="55" width="7" height="17" rx="3" fill="#111923"/>
      <path d="M18 10 Q20 4 27 3 L37 3 Q44 4 46 10 L54 26 Q58 36 57 53 L53 75 Q51 83 44 84 L20 84 Q13 83 11 75 L7 53 Q6 36 10 26 Z" fill="url(#carPaint)" stroke="#d8f6ff" stroke-width="1.7"/>
      <path d="M19 18 Q21 12 27 11 L37 11 Q43 12 45 18 L48 31 L16 31 Z" fill="url(#carGlass)" stroke="#c3efff" stroke-width="1.2"/>
      <path d="M15 37 Q32 33 49 37 L48 55 Q32 59 16 55 Z" fill="#0c3156" stroke="#91d9f4" stroke-width="1.2"/>
      <path d="M17 61 L47 61 L44 74 Q42 78 37 78 L27 78 Q21 78 20 74 Z" fill="url(#carGlass)" stroke="#c3efff" stroke-width="1.2"/>
      <path d="M13 18 L18 12 L21 22 L15 27 Z" fill="#d7fbff"/>
      <path d="M51 18 L46 12 L43 22 L49 27 Z" fill="#d7fbff"/>
      <rect x="12" y="7" width="9" height="4" rx="2" fill="#efffff"/>
      <rect x="43" y="7" width="9" height="4" rx="2" fill="#efffff"/>
      <path d="M23 4 L41 4" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>
    </svg>`;
  carMarker=new maplibregl.Marker({
    element,
    anchor:"center",
    rotationAlignment:"map",
    pitchAlignment:"map"
  }).setLngLat(homePosition).addTo(map);
  carMarker.getElement().style.display="none";
}

function setCarPosition(lng,lat,bearing=0){
  carPosition={lng:Number(lng),lat:Number(lat),bearing:Number(bearing)||0};
  if(carMarker){
    carMarker.setLngLat([carPosition.lng,carPosition.lat]);
    carMarker.setRotation(carPosition.bearing);
    carMarker.getElement().style.display="grid";
  }
}

async function searchPlaces(query){
  const url="https://photon.komoot.io/api/?limit=6&q="+encodeURIComponent(query);
  const response=await fetch(url);
  if(!response.ok)throw new Error("سرویس جست‌وجوی مکان پاسخ نداد.");
  const data=await response.json();
  return (data.features||[]).map(feature=>{
    const p=feature.properties||{};
    return {
      lng:feature.geometry.coordinates[0],
      lat:feature.geometry.coordinates[1],
      label:[p.name,p.street,p.housenumber,p.district,p.city,p.state,p.country].filter(Boolean).join("، ")
    };
  });
}

function chooseDestination(place){
  destination={lng:Number(place.lng),lat:Number(place.lat),name:place.label||"مقصد انتخاب‌شده"};
  clearRoute();
  $("destination").value=place.label||"مقصد انتخاب‌شده";
  resultsEl.classList.add("hidden");
  map.flyTo({center:[destination.lng,destination.lat],zoom:16,pitch:is3D?60:0,speed:1});
  routeBtn.disabled=false;
  statusEl.textContent="مقصد انتخاب شد. برای محاسبه مسیر دکمه را بزن.";
  $("route-state").textContent="مقصد ثبت شد";
}

$("search-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const query=$("destination").value.trim();
  if(!query)return;
  statusEl.textContent="در حال جست‌وجوی مکان...";
  resultsEl.replaceChildren();
  resultsEl.classList.add("hidden");
  try{
    const places=await searchPlaces(query);
    if(!places.length){statusEl.textContent="مکانی پیدا نشد؛ نام دیگری امتحان کن.";return;}
    for(const place of places){
      const button=document.createElement("button");
      button.type="button";
      button.className="result";
      button.setAttribute("role","option");
      button.textContent=place.label||"مکان بدون نام";
      button.addEventListener("click",()=>chooseDestination(place));
      resultsEl.appendChild(button);
    }
    resultsEl.classList.remove("hidden");
    statusEl.textContent="یکی از نتیجه‌ها را انتخاب کن.";
  }catch(error){
    statusEl.textContent=error.message||"خطا در جست‌وجوی مکان.";
  }
});

$("locate-btn").addEventListener("click",()=>{
  if(!navigator.geolocation){
    statusEl.textContent="مرورگر از مکان‌یابی پشتیبانی نمی‌کند.";
    return;
  }
  statusEl.textContent="در حال دریافت موقعیت فعلی...";
  navigator.geolocation.getCurrentPosition(position=>{
    const lng=position.coords.longitude,lat=position.coords.latitude;
    homePosition=[lng,lat];
    setCarPosition(lng,lat,0);
    map.flyTo({center:[lng,lat],zoom:17,pitch:is3D?62:0});
    statusEl.textContent="موقعیت فعلی پیدا شد. حالا مقصد را جست‌وجو کن.";
  },error=>{
    statusEl.textContent=error.code===1
      ?"اجازه مکان‌یابی داده نشد؛ Location مرورگر را فعال کن."
      :"موقعیت فعلی دریافت نشد؛ GPS و مجوز مکان را بررسی کن.";
  },{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
});

routeBtn.addEventListener("click",async()=>{
  if(!destination)return;
  if(routeCoordinates.length){
    if(isRunning)pauseCar();
    else startCar();
    return;
  }
  routeBtn.disabled=true;
  statusEl.textContent="در حال محاسبه مسیر رانندگی...";
  $("route-state").textContent="در حال محاسبه";
  try{
    const start=carPosition?[carPosition.lng,carPosition.lat]:await getStartPoint();
    const url="https://router.project-osrm.org/route/v1/driving/"+
      start[0]+","+start[1]+";"+destination.lng+","+destination.lat+
      "?overview=full&geometries=geojson&steps=true&alternatives=false";
    const response=await fetch(url);
    if(!response.ok)throw new Error("سرویس مسیریابی در دسترس نیست.");
    const data=await response.json();
    if(data.code!=="Ok"||!data.routes||!data.routes.length)throw new Error("مسیر رانندگی پیدا نشد.");
    const route=data.routes[0];
    routeCoordinates=route.geometry.coordinates;
    buildRouteDistances();
    routeSteps=extractGuidanceSteps(route);
    guidanceIndex=0;
    animationDistance=0;
    currentSegment=0;
    drawRoute(routeCoordinates);
    setCarPosition(start[0],start[1],0);
    $("route-info").textContent=
      "مسافت تقریبی: "+faNumber.format(route.distance/1000)+" کیلومتر · زمان تخمینی: "+faNumber.format(Math.round(route.duration/60))+" دقیقه";
    $("route-info").classList.remove("hidden");
    $("guidance-panel").classList.remove("hidden");
    updateGuidanceDisplay();
    map.fitBounds(boundsOf(routeCoordinates),{
      padding:{top:105,bottom:260,left:65,right:65},
      duration:850,
      maxZoom:17
    });
    routeBtn.textContent="شروع حرکت";
    routeBtn.disabled=false;
    $("route-state").textContent="مسیر آماده";
    statusEl.textContent="مسیر آماده است. خودرو روی نقطه شروع قرار گرفت.";
  }catch(error){
    routeBtn.disabled=false;
    $("route-state").textContent="خطا";
    statusEl.textContent=error.message||"محاسبه مسیر ناموفق بود.";
  }
});

function getStartPoint(){
  return new Promise(resolve=>{
    if(!navigator.geolocation){resolve(homePosition);return;}
    navigator.geolocation.getCurrentPosition(position=>{
      homePosition=[position.coords.longitude,position.coords.latitude];
      resolve(homePosition);
    },()=>resolve(homePosition),{enableHighAccuracy:true,timeout:6000,maximumAge:10000});
  });
}

function clearRoute(){
  pauseCar();
  routeCoordinates=[];
  routeDistances=[];
  totalRouteDistance=0;
  routeSteps=[];
  guidanceIndex=0;
  animationDistance=0;
  currentSegment=0;
  $("route-info").classList.add("hidden");
  $("guidance-panel").classList.add("hidden");
  if(map.getLayer("route-line"))map.removeLayer("route-line");
  if(map.getSource("route-source"))map.removeSource("route-source");
  routeBtn.textContent="محاسبه مسیر";
  $("route-state").textContent="آماده";
}

function boundsOf(coordinates){
  const bounds=new maplibregl.LngLatBounds(coordinates[0],coordinates[0]);
  coordinates.forEach(point=>bounds.extend(point));
  return bounds;
}

function drawRoute(coordinates){
  if(map.getLayer("route-line"))map.removeLayer("route-line");
  if(map.getSource("route-source"))map.removeSource("route-source");
  map.addSource("route-source",{
    type:"geojson",
    data:{type:"Feature",properties:{},geometry:{type:"LineString",coordinates}}
  });
  map.addLayer({
    id:"route-line",
    type:"line",
    source:"route-source",
    layout:{"line-cap":"round","line-join":"round"},
    paint:{"line-color":"#17bfa0","line-width":["interpolate",["linear"],["zoom"],12,4,17,8],"line-opacity":0.96}
  });
}

function haversine(a,b){
  const rad=value=>value*Math.PI/180;
  const dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]);
  const lat1=rad(a[1]),lat2=rad(b[1]);
  const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}

function buildRouteDistances(){
  routeDistances=[0];
  totalRouteDistance=0;
  for(let i=1;i<routeCoordinates.length;i++){
    totalRouteDistance+=haversine(routeCoordinates[i-1],routeCoordinates[i]);
    routeDistances.push(totalRouteDistance);
  }
}

function extractGuidanceSteps(route){
  const steps=(route.legs||[]).flatMap(leg=>leg.steps||[]);
  const result=steps
    .filter(step=>step.maneuver&&step.maneuver.type!=="depart")
    .map(step=>({
      location:step.maneuver.location,
      type:step.maneuver.type,
      modifier:step.maneuver.modifier||"",
      name:step.name||"",
      distance:step.distance||0,
      announced:false
    }))
    .filter(step=>Array.isArray(step.location)&&step.location.length===2);
  if(!result.length){
    result.push({location:routeCoordinates[routeCoordinates.length-1],type:"arrive",modifier:"",name:"",announced:false});
  }
  return result;
}

function directionPhrase(step){
  if(step.type==="arrive")return "به مقصد رسیدی.";
  if(step.type==="roundabout"||step.type==="rotary")return "وارد میدان شو و طبق مسیر خارج شو.";
  if(step.type==="merge")return "به مسیر اصلی ملحق شو.";
  if(step.type==="fork")return "در دوراهی مسیر درست را انتخاب کن.";
  const dictionary={
    "left":"به چپ بپیچ",
    "slight left":"کمی به چپ بپیچ",
    "sharp left":"به‌شدت به چپ بپیچ",
    "right":"به راست بپیچ",
    "slight right":"کمی به راست بپیچ",
    "sharp right":"به‌شدت به راست بپیچ",
    "straight":"مستقیم ادامه بده",
    "uturn":"دور بزن و مسیر را برگرد"
  };
  let phrase=dictionary[step.modifier]||"در مسیر ادامه بده";
  if(step.type==="end of road"&&step.modifier)phrase="در انتهای خیابان، "+phrase;
  if(step.name)phrase+="؛ وارد "+step.name+" شو";
  return phrase+".";
}

function formatDistance(meters){
  if(!Number.isFinite(meters))return "";
  if(meters<1000)return faNumber.format(Math.max(0,Math.round(meters/10)*10))+" متر";
  return faNumber.format(meters/1000)+" کیلومتر";
}

function updateGuidanceDisplay(){
  const main=$("guidance-main"),sub=$("guidance-sub"),icon=$("guidance-icon");
  const next=routeSteps[guidanceIndex];
  if(!next){
    main.textContent="مسیر تمام شد";
    sub.textContent="به مقصد رسیدی.";
    icon.textContent="✓";
    return;
  }
  const phrase=directionPhrase(next);
  const distance=carPosition?haversine([carPosition.lng,carPosition.lat],next.location):haversine(routeCoordinates[0],next.location);
  main.textContent=distance<45?phrase:"پس از "+formatDistance(distance)+"، "+phrase;
  sub.textContent=next.name?"خیابان بعدی: "+next.name:"دستیار مسیر · "+(voiceEnabled?"راهنمای صوتی روشن":"راهنمای صوتی خاموش");
  const m=next.modifier;
  icon.textContent=m.includes("left")?"↰":m.includes("right")?"↱":next.type==="arrive"?"✓":"↑";
}

let selectedSpeechVoice=null;
let speechQueueTimer=0;

function loadSpeechVoice(){
  if(!("speechSynthesis" in window))return [];
  const voices=window.speechSynthesis.getVoices()||[];
  selectedSpeechVoice=
    voices.find(voice=>/^fa([-_]|$)/i.test(voice.lang||""))||
    voices.find(voice=>voice.default)||
    voices[0]||null;
  return voices;
}

if("speechSynthesis" in window){
  loadSpeechVoice();
  window.speechSynthesis.onvoiceschanged=loadSpeechVoice;
}

function speak(text){
  if(!voiceEnabled||!("speechSynthesis" in window))return;
  if(speechQueueTimer)clearTimeout(speechQueueTimer);
  const synth=window.speechSynthesis;
  synth.cancel();
  // Android Chrome sometimes needs a short pause after cancel() before speak().
  speechQueueTimer=setTimeout(()=>{
    const utterance=new SpeechSynthesisUtterance(String(text));
    utterance.lang=selectedSpeechVoice?.lang||"fa-IR";
    utterance.rate=0.88;
    utterance.pitch=1;
    utterance.volume=1;
    if(selectedSpeechVoice)utterance.voice=selectedSpeechVoice;
    utterance.onstart=()=>{statusEl.textContent="راهنمای صوتی فعال است.";};
    utterance.onerror=event=>{
      console.warn("Speech synthesis error:",event.error);
      statusEl.textContent="پخش صدا انجام نشد. صدای متن‌خوان فارسی دستگاه و صدای رسانه را بررسی کن.";
    };
    synth.resume();
    synth.speak(utterance);
  },180);
}

$("voice-toggle").addEventListener("click",()=>{
  if(!("speechSynthesis" in window)||!("SpeechSynthesisUtterance" in window)){
    statusEl.textContent="این مرورگر قابلیت خواندن متن را ندارد.";
    return;
  }
  voiceEnabled=!voiceEnabled;
  const button=$("voice-toggle");
  button.classList.toggle("active",voiceEnabled);
  button.setAttribute("aria-pressed",String(voiceEnabled));
  button.textContent=voiceEnabled?"🔊":"🔇";
  button.title=voiceEnabled?"خاموش کردن راهنمای صوتی":"روشن کردن راهنمای صوتی";
  if(voiceEnabled){
    const voices=loadSpeechVoice();
    $("guidance-sub").textContent=voices.some(v=>/^fa([-_]|$)/i.test(v.lang||""))
      ?"صدای فارسی پیدا شد؛ در حال آزمایش صدا"
      :"صدای فارسی دستگاه پیدا نشد؛ صدای پیش‌فرض برای آزمایش استفاده می‌شود";
    speak("سلام. راهنمای صوتی نیکان مپس فعال شد.");
  }else{
    if(speechQueueTimer)clearTimeout(speechQueueTimer);
    window.speechSynthesis.cancel();
    $("guidance-sub").textContent="راهنمای صوتی خاموش است";
    statusEl.textContent="راهنمای صوتی خاموش شد.";
  }
});

function pauseCar(){
  isRunning=false;
  if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;}
  if(routeCoordinates.length)routeBtn.textContent="ادامه حرکت";
  $("route-state").textContent="متوقف";
}
function startCar(){
  if(routeCoordinates.length<2)return;
  if(animationDistance>=totalRouteDistance){
    animationDistance=0;
    currentSegment=0;
    guidanceIndex=0;
    routeSteps.forEach(step=>step.announced=false);
  }
  isRunning=true;
  routeBtn.textContent="توقف";
  $("route-state").textContent="در حال حرکت";
  statusEl.textContent="خودرو روی مسیر حرکت می‌کند؛ راهنمای پیچ‌ها به‌صورت خودکار فعال است.";
  if(guidanceIndex===0)speak("حرکت آغاز شد. "+directionPhrase(routeSteps[guidanceIndex]||{type:"continue"}));
  let last=performance.now();
  function frame(now){
    if(!isRunning)return;
    const delta=Math.min(100,now-last);last=now;
    // حرکت نمایشی با سرعت حدود ۵۰ کیلومتر بر ساعت؛ این GPS زنده نیست.
    animationDistance=Math.min(totalRouteDistance,animationDistance+(delta/1000)*13.9);
    const point=positionOnRoute(animationDistance);
    if(!point){pauseCar();return;}
    setCarPosition(point.lng,point.lat,point.bearing);
    updateTurnGuidance();
    if(isFollowing){
      map.jumpTo({center:[point.lng,point.lat],bearing:-point.bearing,pitch:is3D?65:0,zoom:17});
    }
    if(animationDistance>=totalRouteDistance){
      isRunning=false;
      animationFrame=0;
      routeBtn.textContent="شروع دوباره";
      $("route-state").textContent="رسیدی";
      statusEl.textContent="به مقصد رسیدی!";
      const finalText="به مقصد رسیدی.";
      $("guidance-main").textContent=finalText;
      $("guidance-sub").textContent="پایان مسیر";
      $("guidance-icon").textContent="✓";
      speak(finalText);
      return;
    }
    animationFrame=requestAnimationFrame(frame);
  }
  animationFrame=requestAnimationFrame(frame);
}

function positionOnRoute(distance){
  if(routeCoordinates.length<2)return null;
  while(currentSegment<routeCoordinates.length-2&&routeDistances[currentSegment+1]<distance)currentSegment++;
  const a=routeCoordinates[currentSegment];
  const b=routeCoordinates[Math.min(currentSegment+1,routeCoordinates.length-1)];
  const segmentLength=Math.max(0.01,routeDistances[currentSegment+1]-routeDistances[currentSegment]);
  const t=Math.max(0,Math.min(1,(distance-routeDistances[currentSegment])/segmentLength));
  const lng=a[0]+(b[0]-a[0])*t;
  const lat=a[1]+(b[1]-a[1])*t;
  const bearing=(Math.atan2(
    (b[0]-a[0])*Math.cos(lat*Math.PI/180),
    b[1]-a[1]
  )*180/Math.PI+360)%360;
  return {lng,lat,bearing};
}

function updateTurnGuidance(){
  const next=routeSteps[guidanceIndex];
  if(!next)return;
  const distance=haversine([carPosition.lng,carPosition.lat],next.location);
  updateGuidanceDisplay();
  if(distance<=55&&!next.announced){
    next.announced=true;
    const phrase=directionPhrase(next);
    speak(phrase);
    guidanceIndex++;
    updateGuidanceDisplay();
  }
}

$("tilt-btn").addEventListener("click",()=>{
  is3D=!is3D;
  map.easeTo({pitch:is3D?60:0,duration:550});
  $("tilt-btn").textContent=is3D?"3D":"2D";
});
$("follow-btn").addEventListener("click",()=>{
  isFollowing=!isFollowing;
  $("follow-btn").classList.toggle("active",isFollowing);
  $("follow-btn").style.color=isFollowing?"#6ce3c6":"#fff";
  if(isFollowing&&carPosition){
    map.easeTo({center:[carPosition.lng,carPosition.lat],zoom:17,pitch:is3D?65:0});
  }
});
$("north-btn").addEventListener("click",()=>map.easeTo({bearing:0,pitch:is3D?60:0,duration:450}));
$("zoom-in").addEventListener("click",()=>map.zoomTo(map.getZoom()+1,{duration:220}));
$("zoom-out").addEventListener("click",()=>map.zoomTo(map.getZoom()-1,{duration:220}));

map.on("click",event=>{
  chooseDestination({lng:event.lngLat.lng,lat:event.lngLat.lat,label:"نقطه انتخاب‌شده روی نقشه"});
});
document.addEventListener("click",event=>{
  if(!event.target.closest(".topbar"))resultsEl.classList.add("hidden");
});