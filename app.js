/* Nikan 3D Maps - fixed GitHub Pages build */
"use strict";
const $ = id => document.getElementById(id);
const statusEl = $("status"), resultsEl = $("search-results"), routeBtn = $("route-btn");
let destination = null, routeCoordinates = [], carPosition = null;
let animationFrame = 0, isFollowing = false, is3D = true, carLayer, homePosition = [51.389,35.689];

const map = new maplibregl.Map({
  container:"map",
  style:"https://tiles.openfreemap.org/styles/liberty",
  center:[51.389,35.689], zoom:14, pitch:60, bearing:-15,
  antialias:true, canvasContextAttributes:{antialias:true}
});
map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-left");
map.addControl(new maplibregl.AttributionControl({compact:true}),"bottom-right");

map.on("load",()=>{
  homePosition=map.getCenter().toArray();
  ensure3DBuildings();
  addCarLayer();
  statusEl.textContent="نقشه آماده است. مقصد را جست‌وجو کن یا روی نقشه بزن.";
});
map.on("error",e=>console.warn("MapLibre:",e.error||e));

function ensure3DBuildings(){
  // OpenFreeMap Liberty uses the OpenMapTiles vector source and building source-layer.
  const style=map.getStyle();
  const already=style.layers.some(l=>l.type==="fill-extrusion" && (l["source-layer"]==="building" || /building.*3d/i.test(l.id)));
  if(already) return;
  if(!style.sources.openmaptiles) {
    console.warn("OpenFreeMap building source was not found in this style.");
    return;
  }
  map.addLayer({
    id:"nikan-buildings-3d", type:"fill-extrusion",
    source:"openmaptiles", "source-layer":"building", minzoom:14,
    filter:["==",["geometry-type"],"Polygon"],
    paint:{
      "fill-extrusion-color":"#b9c8d8",
      "fill-extrusion-height":["coalesce",["get","render_height"],["get","height"],8],
      "fill-extrusion-base":["coalesce",["get","render_min_height"],["get","min_height"],0],
      "fill-extrusion-opacity":0.88
    }
  });
}

function addCarLayer(){
  carLayer={
    id:"nikan-3d-car",type:"custom",renderingMode:"3d",
    onAdd(mapInstance,gl){
      this.camera=new THREE.Camera();
      this.scene=new THREE.Scene();
      this.scene.add(new THREE.AmbientLight(0xffffff,1.5));
      const sun=new THREE.DirectionalLight(0xffffff,2);
      sun.position.set(-40,-60,100).normalize();this.scene.add(sun);
      const car=new THREE.Group();
      const blue=new THREE.MeshStandardMaterial({color:0x1687ff,metalness:.18,roughness:.38});
      const glass=new THREE.MeshStandardMaterial({color:0x172b43,metalness:.1,roughness:.2});
      const rubber=new THREE.MeshStandardMaterial({color:0x11151c,roughness:.9});
      const body=new THREE.Mesh(new THREE.BoxGeometry(2,0.72,4.2),blue);
      body.position.z=0.62;car.add(body);
      const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.58,0.72,2.05),glass);
      cabin.position.set(0,0.66,-0.05);car.add(cabin);
      for(const x of [-1,1]) for(const z of [-1.35,1.35]){
        const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.34,.34,.22,16),rubber);
        wheel.rotation.z=Math.PI/2;wheel.position.set(x*.92,.34,z);car.add(wheel);
      }
      this.scene.add(car);this.car=car;this.map=mapInstance;
      this.renderer=new THREE.WebGLRenderer({canvas:mapInstance.getCanvas(),context:gl,antialias:true});
      this.renderer.autoClear=false;
    },
    render(gl,matrix){
      if(carPosition){
        const mc=maplibregl.MercatorCoordinate.fromLngLat([carPosition.lng,carPosition.lat],0);
        const scale=mc.meterInMercatorCoordinateUnits();
        const yaw=THREE.MathUtils.degToRad(carPosition.bearing||0);
        const model=new THREE.Matrix4()
          .makeTranslation(mc.x,mc.y,mc.z)
          .scale(new THREE.Vector3(scale,-scale,scale))
          .multiply(new THREE.Matrix4().makeRotationZ(yaw))
          .multiply(new THREE.Matrix4().makeRotationX(Math.PI/2));
        this.camera.projectionMatrix=new THREE.Matrix4().fromArray(matrix).multiply(model);
      }
      this.renderer.resetState();
      this.renderer.render(this.scene,this.camera);
      this.map.triggerRepaint();
    },
    onRemove(){
      if(this.renderer)this.renderer.dispose();
    }
  };
  map.addLayer(carLayer);
}

async function searchPlaces(query){
  // Photon is used for browser-friendly OpenStreetMap geocoding.
  const url="https://photon.komoot.io/api/?limit=5&q="+encodeURIComponent(query);
  const response=await fetch(url);
  if(!response.ok)throw new Error("سرویس جست‌وجوی مکان پاسخ نداد.");
  const data=await response.json();
  return (data.features||[]).map(f=>({
    lng:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],
    label:[f.properties.name,f.properties.street,f.properties.city,f.properties.country].filter(Boolean).join("، ")
  }));
}
function chooseDestination(place){
  destination={lng:Number(place.lng),lat:Number(place.lat),name:place.label||"مقصد انتخاب‌شده"};
  routeCoordinates=[];stopAnimation();
  $("route-info").classList.add("hidden");
  routeBtn.textContent="محاسبه مسیر";routeBtn.disabled=false;
  $("destination").value=place.label||"مقصد انتخاب‌شده";
  resultsEl.classList.add("hidden");
  map.flyTo({center:[destination.lng,destination.lat],zoom:16,pitch:is3D?60:0,speed:1});
  statusEl.textContent="مقصد انتخاب شد. برای محاسبه مسیر دکمه را بزن.";
}
$("search-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const q=$("destination").value.trim();if(!q)return;
  statusEl.textContent="در حال جست‌وجوی مکان...";
  resultsEl.replaceChildren();resultsEl.classList.add("hidden");
  try{
    const places=await searchPlaces(q);
    if(!places.length){statusEl.textContent="مکانی پیدا نشد؛ نام دیگری امتحان کن.";return;}
    for(const place of places){
      const b=document.createElement("button");b.type="button";b.className="result";b.textContent=place.label||"مکان بدون نام";
      b.addEventListener("click",()=>chooseDestination(place));resultsEl.appendChild(b);
    }
    resultsEl.classList.remove("hidden");statusEl.textContent="یکی از نتیجه‌ها را انتخاب کن.";
  }catch(err){statusEl.textContent=err.message||"خطا در جست‌وجوی مکان.";}
});

$("locate-btn").addEventListener("click",()=>{
  if(!navigator.geolocation){statusEl.textContent="مرورگر از مکان‌یابی پشتیبانی نمی‌کند.";return;}
  statusEl.textContent="در حال دریافت موقعیت فعلی...";
  navigator.geolocation.getCurrentPosition(p=>{
    const lng=p.coords.longitude,lat=p.coords.latitude;
    carPosition={lng,lat,bearing:0};homePosition=[lng,lat];
    map.flyTo({center:[lng,lat],zoom:17,pitch:is3D?62:0});
    statusEl.textContent="موقعیت فعلی ثبت شد؛ حالا مقصد را جست‌وجو کن.";
  },err=>{
    statusEl.textContent=err.code===1?"اجازه مکان‌یابی داده نشد. دسترسی Location مرورگر را فعال کن.":"موقعیت فعلی دریافت نشد؛ GPS را بررسی کن.";
  },{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
});

routeBtn.addEventListener("click",async()=>{
  if(!destination)return;
  if(routeCoordinates.length){startCar();return;}
  routeBtn.disabled=true;statusEl.textContent="در حال محاسبه مسیر رانندگی...";
  try{
    const start=carPosition?[carPosition.lng,carPosition.lat]:await getStartPoint();
    const url="https://router.project-osrm.org/route/v1/driving/"+start.join(",")+";"+destination.lng+","+destination.lat+"?overview=full&geometries=geojson&steps=true";
    const response=await fetch(url);
    if(!response.ok)throw new Error("سرویس مسیریابی در دسترس نیست.");
    const data=await response.json();
    if(data.code!=="Ok"||!data.routes||!data.routes.length)throw new Error("مسیر رانندگی پیدا نشد.");
    routeCoordinates=data.routes[0].geometry.coordinates;
    drawRoute(routeCoordinates);
    $("route-info").textContent="مسافت تقریبی: "+(data.routes[0].distance/1000).toFixed(1)+" کیلومتر · زمان تخمینی: "+Math.round(data.routes[0].duration/60)+" دقیقه";
    $("route-info").classList.remove("hidden");
    carPosition={lng:start[0],lat:start[1],bearing:0};
    map.fitBounds(boundsOf(routeCoordinates),{padding:{top:105,bottom:225,left:55,right:55},duration:800});
    routeBtn.textContent="حرکت خودرو";routeBtn.disabled=false;
    statusEl.textContent="مسیر آماده است. برای حرکت نمایشی خودرو دکمه را بزن.";
  }catch(err){routeBtn.disabled=false;statusEl.textContent=err.message||"محاسبه مسیر ناموفق بود.";}
});
function getStartPoint(){
  return new Promise(resolve=>{
    if(!navigator.geolocation){resolve(homePosition);return;}
    navigator.geolocation.getCurrentPosition(p=>{
      homePosition=[p.coords.longitude,p.coords.latitude];
      resolve(homePosition);
    },()=>resolve(homePosition),{enableHighAccuracy:true,timeout:6000});
  });
}
function boundsOf(coords){
  const b=new maplibregl.LngLatBounds(coords[0],coords[0]);coords.forEach(c=>b.extend(c));return b;
}
function drawRoute(coords){
  if(map.getLayer("route-line"))map.removeLayer("route-line");
  if(map.getSource("route-source"))map.removeSource("route-source");
  map.addSource("route-source",{type:"geojson",data:{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:coords}}});
  map.addLayer({id:"route-line",type:"line",source:"route-source",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#20c9a5","line-width":6,"line-opacity":.95}});
}
function stopAnimation(){if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;}}
function startCar(){
  if(routeCoordinates.length<2)return;
  stopAnimation();routeBtn.textContent="حرکت دوباره";
  let i=0,t=0,last=performance.now();
  const step=now=>{
    const dt=Math.min(60,now-last);last=now;t+=dt*0.000035;
    while(t>=1&&i<routeCoordinates.length-2){t-=1;i++;}
    const a=routeCoordinates[i],b=routeCoordinates[Math.min(i+1,routeCoordinates.length-1)];
    const lng=a[0]+(b[0]-a[0])*t,lat=a[1]+(b[1]-a[1])*t;
    const bearing=(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360;
    carPosition={lng,lat,bearing};
    if(isFollowing)map.jumpTo({center:[lng,lat],bearing:-bearing,pitch:is3D?65:0,zoom:17});
    if(i>=routeCoordinates.length-2&&t>=.99){statusEl.textContent="به مقصد رسیدی!";routeBtn.textContent="رسیدی";animationFrame=0;return;}
    animationFrame=requestAnimationFrame(step);
  };
  animationFrame=requestAnimationFrame(step);
  statusEl.textContent="خودرو در حال حرکت نمایشی روی مسیر است.";
}
$("tilt-btn").addEventListener("click",()=>{
  is3D=!is3D;map.easeTo({pitch:is3D?60:0,duration:600});$("tilt-btn").textContent=is3D?"3D":"2D";
});
$("follow-btn").addEventListener("click",()=>{
  isFollowing=!isFollowing;$("follow-btn").style.color=isFollowing?"#6ce3c6":"#fff";
  if(isFollowing&&carPosition)map.easeTo({center:[carPosition.lng,carPosition.lat],zoom:17,pitch:is3D?65:0});
});
$("zoom-in").addEventListener("click",()=>map.zoomTo(map.getZoom()+1,{duration:250}));
$("zoom-out").addEventListener("click",()=>map.zoomTo(map.getZoom()-1,{duration:250}));
map.on("click",e=>{
  if(!e.originalEvent.target.closest(".maplibregl-canvas"))return;
  chooseDestination({lng:e.lngLat.lng,lat:e.lngLat.lat,label:"نقطه انتخاب‌شده روی نقشه"});
});
document.addEventListener("click",e=>{
  if(!e.target.closest(".topbar"))resultsEl.classList.add("hidden");
});