/* Gardeshchi - 3D tourism guide */
import * as maplibregl from "https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl.mjs";
const $=id=>document.getElementById(id);
const setInfo=t=>{$("area-description").textContent=t;};
let is3D=true,voiceEnabled=false,lastAreaKey="",reverseTimer=0,requestId=0,speechVoice=null,currentTarget=null,currentSuburb="",carMarker=null,routeFrame=0,routeCoords=[];
const map=new maplibregl.Map({container:"map",style:"https://tiles.openfreemap.org/styles/liberty",center:[51.389,35.689],zoom:11,pitch:58,bearing:-12,antialias:true,cooperativeGestures:false});
map.addControl(new maplibregl.AttributionControl({compact:true}),"bottom-right");
map.on("load",()=>{localizeLabels();addBuildings();addBoundaries();initRouteLayers();$("area-name").textContent="تهران";$("area-kind").textContent="شهر";setInfo("مقصد را جست‌وجو و انتخاب کن؛ خودرو از مرکز فعلی نقشه حرکت می‌کند.");identifyArea();});
map.on("error",e=>console.warn("Map error",e.error||e));
function localizeLabels(){for(const l of map.getStyle().layers||[]){if(l.type==="symbol"&&l.layout?.["text-field"]){try{map.setLayoutProperty(l.id,"text-field",["coalesce",["get","name:fa"],["get","name:nonlatin"],["get","name"],["get","name:latin"]]);}catch(e){}}}}
function vectorSource(){const s=map.getStyle().sources||{};return Object.keys(s).find(k=>s[k].type==="vector"&&((s[k].url||"").includes("openmaptiles")||(s[k].url||"").includes("tiles")))||Object.keys(s).find(k=>s[k].type==="vector");}
function addBuildings(){const src=vectorSource();if(!src)return;if((map.getStyle().layers||[]).some(l=>l.type==="fill-extrusion"&&l["source-layer"]==="building"))return;try{map.addLayer({id:"gardeshchi-buildings-3d",type:"fill-extrusion",source:src,"source-layer":"building",minzoom:14,filter:["==",["geometry-type"],"Polygon"],paint:{"fill-extrusion-color":"#b9c8d8","fill-extrusion-height":["coalesce",["get","render_height"],["get","height"],8],"fill-extrusion-base":["coalesce",["get","render_min_height"],["get","min_height"],0],"fill-extrusion-opacity":.84}});}catch(e){console.warn("3D buildings unavailable",e);}}
function addBoundaries(){
 const sources=map.getStyle().sources||{};
 // OpenFreeMap Liberty exposes its OpenMapTiles vector source under this exact id.
 const src=sources.openmaptiles?"openmaptiles":Object.keys(sources).find(k=>sources[k].type==="vector");
 if(!src){console.error("Gardeshchi: no vector tile source found for boundaries");return;}
 // Do not skip merely because the base style has its own subtle boundary layers.
 // These overlays are intentionally added last so they remain visible above the basemap.
 const defs=[
  {id:"gc-country-boundary-overlay",minzoom:2,levels:[2],color:"#e43d59",width:[2,1.5,5,2.4]},
  {id:"gc-national-admin-overlay",minzoom:4,levels:[3,4],color:"#f39a28",width:[4,1.2,9,2.1]},
  {id:"gc-city-admin-overlay",minzoom:6,levels:[5,6],color:"#2588f5",width:[6,1.1,11,2.0]},
  {id:"gc-local-admin-overlay",minzoom:9,levels:[7,8,9,10,11],color:"#12b995",width:[9,1.2,14,2.2]}
 ];
 for(const item of defs){
  if(map.getLayer(item.id))continue;
  try{
   map.addLayer({
    id:item.id,type:"line",source:src,"source-layer":"boundary",minzoom:item.minzoom,
    filter:["all",["in",["get","admin_level"],["literal",item.levels]],["!=",["get","maritime"],1]],
    layout:{"line-cap":"round","line-join":"round","visibility":"visible"},
    paint:{
     "line-color":item.color,
     "line-width":["interpolate",["linear"],["zoom"],item.width[0],item.width[1],item.width[2],item.width[3]],
     "line-opacity":0.98,
     "line-blur":0
    }
   });
  }catch(error){console.error("Gardeshchi boundary overlay failed:",item.id,error);}
 }
 console.info("Gardeshchi administrative boundary overlays added from",src);
}
async function identifyArea(){const id=++requestId,c=map.getCenter();try{const r=await fetch("https://photon.komoot.io/reverse?lon="+c.lng+"&lat="+c.lat);if(!r.ok)throw Error("reverse lookup failed");const d=await r.json();if(id!==requestId)return;const p=d.features?.[0]?.properties||{},country=p.country||"",state=p.state||"",city=p.city||p.town||p.village||p.county||"منطقه نامشخص",suburb=p.suburb||p.district||p.neighbourhood||p.locality||"",key=[country,state,city,suburb].join("|");$("area-name").textContent=[suburb,city].filter(Boolean).join("، ")||"منطقه نامشخص";$("area-kind").textContent=suburb?"محله / شهر":state?"شهر / استان":"منطقه";const target=targetCity(city);currentTarget=target;currentSuburb=suburb;if(target){const desc=description(target,suburb);setInfo(desc);if(key!==lastAreaKey&&voiceEnabled)speak(desc);}else{setInfo([suburb?"این محدوده در "+suburb+" قرار دارد. ":"",city!=="منطقه نامشخص"?"شهر یا محدوده: "+city+". ":"",state?"استان: "+state+". ":"",country?"کشور: "+country+". ":"","در این منطقه فقط مرزهای نقشه نمایش داده می‌شوند و راهنمای صوتی فعال نیست."].join(""));}lastAreaKey=key;}catch(e){if(id!==requestId)return;$("area-name").textContent="شناسایی منطقه";$("area-kind").textContent="اتصال ناموفق";setInfo("برای شناسایی شهر و محله، اتصال اینترنت و سرویس مکان‌یابی نقشه لازم است. از GPS دستگاه استفاده نمی‌شود.");}}
function targetCity(city){const t=(city||"").toLowerCase();if(/tehran|تهران/.test(t))return"tehran";if(/qom|قم/.test(t))return"qom";if(/isfahan|esfahan|اصفهان/.test(t))return"isfahan";return null;}
function description(target,suburb){const names={tehran:"تهران",qom:"قم",isfahan:"اصفهان"};const facts={tehran:"تهران پایتخت ایران و یکی از مهم‌ترین مراکز فرهنگی، تاریخی و اقتصادی کشور است. از کاخ‌ها و موزه‌ها تا پارک‌ها و محله‌های قدیمی، دیدنی‌های متنوعی در این شهر قرار دارد.",qom:"قم یکی از شهرهای مهم مذهبی و تاریخی ایران است. حرم حضرت معصومه و مجموعه‌های تاریخی پیرامون شهر از شناخته‌شده‌ترین مقصدهای بازدید آن هستند.",isfahan:"اصفهان از شهرهای تاریخی برجسته ایران و مشهور به معماری صفوی، پل‌های تاریخی و میدان نقش‌جهان است. بافت تاریخی و چهارباغ از بخش‌های شاخص گردشگری این شهر هستند."};return(suburb?"اکنون محدوده "+suburb+" در شهر "+names[target]+" را می‌بینی. ":"اکنون در محدوده شهر "+names[target]+" هستی. ")+facts[target];}
function loadVoices(){if(!("speechSynthesis"in window))return[];const vs=speechSynthesis.getVoices()||[];speechVoice=vs.find(v=>/^fa([-_]|$)/i.test(v.lang||""))||null;return vs;}
if("speechSynthesis"in window){loadVoices();speechSynthesis.onvoiceschanged=loadVoices;}
function speak(text){if(!voiceEnabled||!("speechSynthesis"in window))return;const s=speechSynthesis;s.cancel();setTimeout(()=>{const u=new SpeechSynthesisUtterance(text);u.lang=speechVoice?.lang||"fa-IR";u.rate=.9;u.pitch=1;u.volume=1;if(speechVoice)u.voice=speechVoice;u.onerror=e=>{console.warn("TTS error",e.error);setInfo("پخش صدا ناموفق بود؛ موتور گفتار فارسی دستگاه را بررسی کن.");};s.resume();s.speak(u);},160);}
$("voice-toggle").addEventListener("click",()=>{if(!("speechSynthesis"in window)){setInfo("مرورگر از راهنمای صوتی پشتیبانی نمی‌کند.");return;}voiceEnabled=!voiceEnabled;const b=$("voice-toggle");b.classList.toggle("active",voiceEnabled);b.setAttribute("aria-pressed",String(voiceEnabled));b.textContent=voiceEnabled?"🔊 راهنمای صوتی روشن است":"🔊 فعال‌کردن راهنمای صوتی";if(voiceEnabled){loadVoices();if(currentTarget){speak(description(currentTarget,currentSuburb));}else{setInfo("راهنمای صوتی فقط برای شهرهای تهران، قم و اصفهان فعال است. در این منطقه فقط مرزها نمایش داده می‌شوند.");}}else speechSynthesis.cancel();});
async function searchPlaces(q){const r=await fetch("https://photon.komoot.io/api/?limit=7&q="+encodeURIComponent(q));if(!r.ok)throw Error("جست‌وجوی مکان در دسترس نیست.");return(await r.json()).features||[];}
function initRouteLayers(){
 const empty={type:"FeatureCollection",features:[]};
 map.addSource("gc-route-plan",{type:"geojson",data:empty});
 map.addSource("gc-route-progress",{type:"geojson",data:empty});
 map.addLayer({id:"gc-route-plan-line",type:"line",source:"gc-route-plan",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#8ab4ff","line-width":6,"line-opacity":.48}});
 map.addLayer({id:"gc-route-progress-line",type:"line",source:"gc-route-progress",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#20d6aa","line-width":7,"line-opacity":1}});
}
function setRouteData(sourceId,coords){
 const source=map.getSource(sourceId);if(!source)return;
 source.setData(coords.length>1?{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:coords}}:{type:"FeatureCollection",features:[]});
}
function distanceMeters(a,b){const rad=x=>x*Math.PI/180,R=6371000,dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]),v=Math.sin(dLat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dLon/2)**2;return 2*R*Math.atan2(Math.sqrt(v),Math.sqrt(1-v));}
function routePoint(coords,cumulative,distance){
 let i=1;while(i<cumulative.length-1&&cumulative[i]<distance)i++;
 const span=cumulative[i]-cumulative[i-1],t=span?(distance-cumulative[i-1])/span:0,a=coords[i-1],b=coords[i];
 return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
}
function bearingBetween(a,b){const r=x=>x*Math.PI/180,y=x=>x*180/Math.PI,dl=r(b[0]-a[0]),p1=r(a[1]),p2=r(b[1]);return(y(Math.atan2(Math.sin(dl)*Math.cos(p2),Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(dl)))+360)%360;}
async function startDrive(destination,label){
 cancelAnimationFrame(routeFrame);if(carMarker){carMarker.remove();carMarker=null;}
 setRouteData("gc-route-plan",[]);setRouteData("gc-route-progress",[]);
 const start=map.getCenter(),origin=[start.lng,start.lat];
 setInfo("در حال محاسبه مسیر رانندگی تا "+label+" ...");
 try{
  const url="https://router.project-osrm.org/route/v1/driving/"+origin.join(",")+";"+destination.join(",")+"?overview=full&geometries=geojson&steps=false";
  const response=await fetch(url);if(!response.ok)throw Error("سرویس مسیر‌یابی پاسخ نداد.");
  const data=await response.json();if(data.code!=="Ok"||!data.routes?.length)throw Error("برای این دو نقطه مسیر رانندگی پیدا نشد.");
  routeCoords=data.routes[0].geometry.coordinates;
  if(routeCoords.length<2)throw Error("مسیر به‌اندازه کافی اطلاعات ندارد.");
  setRouteData("gc-route-plan",routeCoords);
  const bounds=routeCoords.reduce((b,p)=>b.extend(p),new maplibregl.LngLatBounds(routeCoords[0],routeCoords[0]));
  map.fitBounds(bounds,{padding:{top:100,bottom:190,left:70,right:70},duration:900});
  const el=document.createElement("div");el.className="moving-car";el.setAttribute("aria-label","خودروی در حال حرکت");
  el.textContent="🚙";
  carMarker=new maplibregl.Marker({element:el,anchor:"center",rotationAlignment:"map"}).setLngLat(origin).addTo(map);
  const cumulative=[0];for(let i=1;i<routeCoords.length;i++)cumulative.push(cumulative[i-1]+distanceMeters(routeCoords[i-1],routeCoords[i]));
  const total=cumulative[cumulative.length-1],duration=Math.min(45000,Math.max(12000,total*5)),began=performance.now();
  setInfo("خودرو به سمت "+label+" حرکت کرد؛ خط سبز مسیر طی‌شده را نشان می‌دهد.");
  function frame(now){
   const t=Math.min(1,(now-began)/duration),d=total*t,p=routePoint(routeCoords,cumulative,d),next=routePoint(routeCoords,cumulative,Math.min(total,d+8));
   carMarker.setLngLat(p).setRotation(bearingBetween(p,next));
   let idx=1;while(idx<cumulative.length-1&&cumulative[idx]<d)idx++;
   const progress=routeCoords.slice(0,idx);progress.push(p);setRouteData("gc-route-progress",progress);
   if(t<1)routeFrame=requestAnimationFrame(frame);
   else setInfo("به مقصد رسیدی: "+label+". برای انتخاب مقصد بعدی، دوباره جست‌وجو کن.");
  }
  routeFrame=requestAnimationFrame(frame);
 }catch(err){setInfo((err.message||"محاسبه مسیر ناموفق بود.")+" می‌توانی مقصد دیگری انتخاب کنی.");}
}
$("search-form").addEventListener("submit",async e=>{e.preventDefault();const q=$("destination").value.trim();if(!q)return;$("search-results").replaceChildren();$("search-results").classList.add("hidden");setInfo("در حال جست‌وجوی مکان...");try{const features=await searchPlaces(q);if(!features.length){setInfo("مکانی پیدا نشد؛ نام دیگری جست‌وجو کن.");return;}for(const f of features){const p=f.properties||{},coords=f.geometry.coordinates,label=[p.name,p.street,p.district,p.city,p.state,p.country].filter(Boolean).join("، "),b=document.createElement("button");b.type="button";b.className="result";b.textContent=label||"مکان انتخاب‌شده";b.addEventListener("click",()=>{$("destination").value=label;$("search-results").classList.add("hidden");startDrive(coords,label||"مقصد انتخاب‌شده");});$("search-results").appendChild(b);}$("search-results").classList.remove("hidden");setInfo("یکی از مکان‌ها را انتخاب کن؛ توضیحات منطقه پس از جابه‌جایی نقشه به‌روزرسانی می‌شود.");}catch(err){setInfo(err.message||"خطا در جست‌وجو.");}});
map.on("moveend",()=>{clearTimeout(reverseTimer);reverseTimer=setTimeout(identifyArea,550);});
$("tilt-btn").addEventListener("click",()=>{is3D=!is3D;map.easeTo({pitch:is3D?58:0,duration:500});$("tilt-btn").textContent=is3D?"3D":"2D";});
$("north-btn").addEventListener("click",()=>map.easeTo({bearing:0,pitch:is3D?58:0,duration:450}));
$("zoom-in").addEventListener("click",()=>map.zoomTo(map.getZoom()+1,{duration:220}));
$("zoom-out").addEventListener("click",()=>map.zoomTo(map.getZoom()-1,{duration:220}));
$("home-btn").addEventListener("click",()=>map.flyTo({center:[51.389,35.689],zoom:10,pitch:is3D?58:0,duration:900}));
document.addEventListener("click",e=>{if(!e.target.closest(".topbar"))$("search-results").classList.add("hidden");});