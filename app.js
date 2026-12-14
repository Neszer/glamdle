/* Glamdle — the daily makeup colour-matching puzzle.
   Plain JavaScript, no build step. Everything a player sees comes from this file, index.html and styles.css. */

/* ============ CONFIG: sponsors and ads (the only part most edits need) ============
   SPONSORS.always shows on every daily look unless a day has its own entry in SPONSORS.days, keyed by look number.
   Examples:  always:{name:"Rose & Co",url:"https://example.com"}   days:{12:{name:"Brand",url:"https://..."}}
   Leave both empty and no sponsor line appears. ADS.on:true shows the reserved ad space on the end screen. */
var SPONSORS = {always:null, days:{}};
var ADS = {on:false};
/* "Get this look" (products in looks.js). Shop looks start on this live look number: No. 4 is Fri 20 Nov 2026.
   Days before it keep their face, recipe and name. AFFILIATE is added to every product link as ?tag=... or &tag=...;
   put the real tag in when an affiliate programme is live. */
var LOOKS_START_DAY = 4;
var AFFILIATE = {param:"tag", tag:"AFFILIATE_TAG"};

(function(){
"use strict";

/* ============ game settings ============ */
var KEY = "glamdle.v1";           /* localStorage key. Changing it wipes every player's streak unless you migrate it. */
var OLDKEY = "glamhalf.v1";       /* the key from when the game was called Glam Half; copied over once on first load */
var TRIES = 4;                    /* checks per zone */
var PASS = 95;                    /* match % for a pass (2 stars) */
var STAR = 90;                    /* match % for 1 star, which keeps the streak */
var BADGES = [3, 7, 14, 30];      /* streak lengths that earn a badge */
var BONUS_EVERY = 7;              /* every 7th streak day unlocks a skippable bonus look */
var EPOCH = [2026, 10, 17];       /* look No. 1 is Tuesday 17 November 2026 (month is 0-based) */

/* Each zone: five bases and how many drops a recipe uses. dropsFor gets the weekday (0 = Sunday).
   Tune a base's rgb to change how it mixes; tune dropsFor to change difficulty. */
var ZONES = [
  {key:"lips", name:"Lips", icon:"💄", kind:"lipstick",
   bases:[{name:"Red",rgb:[190,36,54]},{name:"Pink",rgb:[224,100,138]},{name:"Nude",rgb:[198,136,116]},{name:"Berry",rgb:[132,36,76]},{name:"Brown",rgb:[122,64,52]}],
   dropsFor:function(w){return w===1||w===2?4:(w===0||w===6)?6:5}},
  {key:"blush", name:"Blush", icon:"🌸", kind:"powder",
   bases:[{name:"Coral",rgb:[248,108,84]},{name:"Rose",rgb:[220,88,132]},{name:"Peach",rgb:[252,188,142]},{name:"Mauve",rgb:[152,94,140]},{name:"Bronze",rgb:[160,94,50]}],
   dropsFor:function(){return 4}},
  {key:"shadow", name:"Eyes", icon:"👁️", kind:"pan",
   bases:[{name:"Gold",rgb:[212,168,76]},{name:"Taupe",rgb:[140,118,100]},{name:"Plum",rgb:[96,44,92]},{name:"Champagne",rgb:[238,214,180]},{name:"Espresso",rgb:[60,38,30]}],
   dropsFor:function(w){return w===1||w===2?4:(w===0||w===6)?6:5}}
];

/* Look names and the seeded picks below. The faces themselves are photos in faces.js; these lists only keep each
   day's random sequence, and so its name, the same as before the photo faces. */
var SKINS = [
  {name:"Porcelain, cool",rgb:[250,224,210]},{name:"Fair, warm",rgb:[247,216,186]},{name:"Light, neutral",rgb:[238,200,172]},
  {name:"Light, warm",rgb:[232,190,150]},{name:"Medium, cool",rgb:[208,160,134]},{name:"Medium, warm",rgb:[200,150,104]},
  {name:"Tan, golden",rgb:[178,124,84]},{name:"Deep, warm",rgb:[142,92,60]},{name:"Deep, neutral",rgb:[112,74,52]},{name:"Rich, cool",rgb:[86,57,46]}
];
var HAIRCOLS = [[30,22,24],[56,36,30],[92,58,40],[132,82,50],[186,138,82],[226,196,140],[160,70,40],[104,38,46]];
var IRISES = [[92,58,34],[60,40,28],[120,98,52],[76,112,74],[70,110,150],[96,104,112]];
var TOPS = [[214,150,150],[240,230,214],[40,34,38],[150,170,140],[50,64,94],[192,150,104],[184,160,200],[160,40,60]];
var NAMES_A = ["Sunset","Velvet","Rosewater","Champagne","Midnight","Peony","Golden","Cashmere","Silk","Honey","Cherry","Satin","Coral","Moonlit","Berry","Petal","Amber","Blossom","Copper","Pearl"];
var NAMES_B = ["Brunch","Night","Gala","Soirée","Date","Picnic","Hour","Getaway","Garden Party","Debut","Premiere","Rooftop","Weekend","Toast","Matinee","Escape","Wedding Guest","Dinner"];

/* ============ helpers ============ */
var $=function(id){return document.getElementById(id)};
var css=function(c){return "rgb("+c[0]+","+c[1]+","+c[2]+")"};
var sum=function(a){return a.reduce(function(x,y){return x+y},0)};
var same=function(a,b){return a.every(function(v,i){return v===b[i]})};
var esc=function(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var calm=function(){return window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches};
var framed=function(){try{return window.self!==window.top}catch(e){return true}};
function lerp(a,b,t){return [0,1,2].map(function(i){return Math.round(a[i]+(b[i]-a[i])*t)})}
function mul(a,k){return a.map(function(v){return Math.max(0,Math.min(255,Math.round(v*k)))})}
function buzz(p){try{if(navigator.vibrate)navigator.vibrate(p)}catch(e){}}

/* mulberry32: the same seed always gives the same sequence, so every player gets the same day. */
function rng(seed){var a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;var t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function pick(r,list){return list[Math.floor(r()*list.length)]}

/* ============ colour: mixing and scoring ============ */
/* Paint-like mixing: per-channel weighted geometric mean of the drops. */
function mix(counts,bases){
  var t=sum(counts);if(!t)return null;
  return [0,1,2].map(function(ch){
    var s=0;counts.forEach(function(n,i){if(n)s+=(n/t)*Math.log(Math.max(1,bases[i].rgb[ch])/255)});
    return Math.round(Math.exp(s)*255);
  });
}
/* sRGB -> XYZ (D65) -> CIELAB */
function lab(c){
  var r=c.map(function(v){v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)});
  var x=(r[0]*.4124564+r[1]*.3575761+r[2]*.1804375)/.95047,y=r[0]*.2126729+r[1]*.7151522+r[2]*.072175,z=(r[0]*.0193339+r[1]*.119192+r[2]*.9503041)/1.08883;
  var f=function(t){return t>216/24389?Math.cbrt(t):(24389/27*t+16)/116};
  return [116*f(y)-16,500*(f(x)-f(y)),200*(f(y)-f(z))];
}
function score(g,t,bases){
  if(same(g,t))return 100;
  var a=lab(mix(g,bases)),b=lab(mix(t,bases));
  var d=Math.sqrt(Math.pow(a[0]-b[0],2)+Math.pow(a[1]-b[1],2)+Math.pow(a[2]-b[2],2));
  return Math.max(0,Math.min(99,Math.round(100-d*.6)));
}
function starsFor(best){return best===100?3:best>=PASS?2:best>=STAR?1:0}
function verdict(p){return p===100?"Exact match!":p>=PASS?"Match!":p>=STAR?"So close":p>=75?"Getting warmer":"Keep mixing"}
function tile(p){return p===100?"🎯":p>=PASS?"🟩":p>=STAR?"🟨":p>=75?"🟧":"🟥"}
function starStr(n,of){return "★".repeat(n)+"☆".repeat(of-n)}

/* ============ puzzles ============ */
function dayNo(){var d=new Date();return Math.max(1,Math.floor((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(EPOCH[0],EPOCH[1],EPOCH[2]))/864e5)+1)}
function weekday(day){return new Date(EPOCH[0],EPOCH[1],EPOCH[2]+day-1).getDay()}
/* Every recipe of n drops that uses 2 to 4 of the 5 bases, shuffled once with a fixed seed. */
var decks={};
function deckFor(zi,n){
  var k=zi+":"+n;if(decks[k])return decks[k];
  var out=[];(function go(i,left,cur){
    if(i===4){var r=cur.concat([left]),used=r.filter(Boolean).length;if(used>=2&&used<=4)out.push(r);return}
    for(var x=0;x<=left;x++)go(i+1,left-x,cur.concat([x]));
  })(0,n,[]);
  var r=rng(911+zi*1000+n);for(var i=out.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),t=out[i];out[i]=out[j];out[j]=t}
  return decks[k]=out;
}
/* A zone deals from its own deck and only advances on days that use the same drop count,
   so no recipe repeats until that deck is used up. */
function dailyRecipe(zi,day){
  var n=ZONES[zi].dropsFor(weekday(day)),c=0;
  for(var d=1;d<=day;d++)if(ZONES[zi].dropsFor(weekday(d))===n)c++;
  var deck=deckFor(zi,n);return deck[(c-1)%deck.length];
}
/* ============ shop the look ============ */
/* On a shop day the look, its face and its target colours come from looks.js. Each product colour becomes the
   nearest legal recipe of that day's drop count, so the day plays exactly like any other: 100% is still that
   exact recipe. A zone keeps its normal daily recipe if the product has no measured colour or nothing mixes
   within SHOP_MAX_DE of it; the card still shows the product. */
var SHOP_MAX_DE = 11;
var SHOPZONE = {lips:"lips", blush:"blush", eyeshadow:"shadow"};
var DEEP = {"deep":1, "very-deep":1};
function hexRGB(h){return /^#[0-9a-f]{6}$/i.test(h||"")?[1,3,5].map(function(i){return parseInt(h.slice(i,i+2),16)}):null}
function labDist(a,b){var p=lab(a),q=lab(b);return Math.sqrt(Math.pow(p[0]-q[0],2)+Math.pow(p[1]-q[1],2)+Math.pow(p[2]-q[2],2))}
var shopCache={};
function shopFor(day){
  if(day in shopCache)return shopCache[day];
  var P=window.LOOKS_PACK,res=null;
  if(P&&P.looks&&P.rotation&&day>=LOOKS_START_DAY){
    var cyc=null;
    (P.rotation.cycles||[]).forEach(function(c){var f=c.fromDay==="start"?LOOKS_START_DAY:c.fromDay;
      if(typeof f==="number"&&f<=day&&c.days&&c.days.length&&(!cyc||f>=cyc.f))cyc={c:c,f:f}});
    if(cyc){
      var k=day-cyc.f;if(!cyc.c.repeat&&k>=cyc.c.days.length){shopCache[day]=null;return null}
      var e=cyc.c.days[k%cyc.c.days.length],look=null;
      P.looks.forEach(function(L){if(L.day===e.look)look=L});
      if(look){
        var fi=e.face>=1&&e.face<=FACES.length?e.face-1:(day-1)%FACES.length,deep=!!DEEP[FACES[fi].depth];
        var items=ZONES.map(function(Z){
          var it=null;(look.items||[]).forEach(function(x){if(SHOPZONE[x.zone]===Z.key)it=x});
          if(it&&deep){/* deeper-skin alternative: on the item, or on the look for this zone */
            if(it.deeperAlt)it=it.deeperAlt;
            else if(look.deeperAlt&&SHOPZONE[look.deeperAlt.zone]===Z.key)it=look.deeperAlt;
          }
          return it;
        });
        res={look:look,face:fi,items:items};
      }
    }
  }
  return shopCache[day]=res;
}
function shopRecipe(zi,day){
  var s=shopFor(day),it=s&&s.items[zi],rgb=hexRGB(it&&it.hex);if(!rgb)return null;
  var deck=deckFor(zi,ZONES[zi].dropsFor(weekday(day))),best=null;
  deck.forEach(function(r){var d=labDist(mix(r,ZONES[zi].bases),rgb);if(!best||d<best.d)best={d:d,r:r}});
  return best&&best.d<=SHOP_MAX_DE?best.r:null;
}
function makeLook(seed){
  var r=rng(seed*2654435761%4294967296+7),skin=pick(r,SKINS).rgb,hair=pick(r,HAIRCOLS);
  return {skin:skin,hair:hair,style:Math.floor(r()*4),iris:pick(r,IRISES),top:pick(r,TOPS),
    brow:lerp(mul(hair,.8),[70,52,44],hair[0]>150?.45:.1),
    name:pick(r,NAMES_A)+" "+pick(r,NAMES_B)};
}
function newGame(day,seed,practice){
  var r=rng(seed+31),look=makeLook(seed),shop=!practice&&shopFor(day);
  if(shop)look.name=shop.look.lookName;
  return {day:day,seed:seed,practice:!!practice,look:look,zi:0,done:false,guided:false,
    z:ZONES.map(function(Z,zi){
      var t;
      if(practice){/* any of the zone's daily drop counts, picked at random */
        var counts=[0,1,2,3,4,5,6].map(Z.dropsFor).filter(function(n,i,a){return a.indexOf(n)===i});
        var deck=deckFor(zi,pick(r,counts));t=deck[Math.floor(r()*deck.length)]}
      else t=shopRecipe(zi,day)||dailyRecipe(zi,day);
      return {t:t.slice(),d:sum(t),g:[],cur:[0,0,0,0,0],done:false,won:false};
    })};
}

/* ============ the face ============ */
/* A photo face from faces.js on a canvas, with the makeup painted onto its pixels. Each zone recolours the skin
   under a soft mask: the colour comes from the shade, the light and texture come from the photo, so lips keep their
   lines and shine, blush stays sheer and eyeshadow fades from the lashes up to the brow. */
var SPARK="M0,-9 C1,-2 2,-1 9,0 C2,1 1,2 0,9 C-1,2 -2,1 -9,0 C-2,-1 -1,-2 0,-9 Z";
var SC=2,VW=560*SC,VH=616*SC;     /* every face's view is 560 x 616 photo pixels, painted at twice that for sharp phones */
/* How each zone sits on the skin. op: strength at full colour. tone: how much the skin's own lightness carries
   through (0 = the shade as it is in the pan, 1 = the skin's lightness, which keeps blush a sheer flush that turns
   richer, not chalky, on deeper skin); up is the same for shades lighter than the skin, which never cover it fully.
   tex: how much light and texture show. gloss: extra shine on the lip's own highlights. */
var PAINT={lips:{op:.9,tone:0,up:.3,tex:.9,gloss:.22},blush:{op:.30,lab:"tint"},
  shadow:{op:.95,lab:"cover",tex:.45},liner:{op:.5,tone:0,up:0,tex:1,gloss:0},shimmer:{op:.4}};
/* Blush and eyeshadow blend in CIELAB, which keeps lightness apart from hue:
   tint (blush): the skin keeps its own lightness and texture; only its hue and chroma move toward the shade, and a
     little of the shade's lightness. Strength eases off on lighter skin (about 0.25 effective on fair) so faces don't get a hot spot; deeper skin stays near 1.13× so the flush stays visible.
   cover (eyeshadow): mostly the shade itself (in Lab, keeping some lid texture) and partly the shade multiplied into the
     skin like a sheer pigment, so the skin's warmth stays underneath and a rosy brown reads rosy brown rather than
     a pale, cool wash over warm skin. Lighter-than-skin shades go on sheerer. */
function linLab(r,g,b){
  var X=(.4124564*r+.3575761*g+.1804375*b)/.95047,Y=.2126729*r+.7151522*g+.072175*b,Z=(.0193339*r+.119192*g+.9503041*b)/1.08883;
  function f(t){return t>.008856?Math.cbrt(t):(903.3*t+16)/116}
  var fx=f(X),fy=f(Y),fz=f(Z);return [116*fy-16,500*(fx-fy),200*(fy-fz)];
}
function labLin(L,a,b){
  var fy=(L+16)/116,fx=fy+a/500,fz=fy-b/200;
  function g(f){var c=f*f*f;return c>.008856?c:(116*f-16)/903.3}
  var X=g(fx)*.95047,Y=g(fy),Z=g(fz)*1.08883;
  return [3.2404542*X-1.5371385*Y-.4985314*Z,-.969266*X+1.8760108*Y+.041556*Z,.0556434*X-.2040259*Y+1.0572252*Z];
}
function meanLabL(base,M){
  if(M.meanL!==undefined)return M.meanL;var s=0,n=0;
  for(var yy=0;yy<M.h;yy+=2)for(var xx=0;xx<M.w;xx+=2){var m=M.a[yy*M.w+xx];if(m>.05){var i=((M.y+yy)*VW+M.x+xx)*4;s+=m*linLab(TOLIN[base[i]],TOLIN[base[i+1]],TOLIN[base[i+2]])[0];n+=m}}
  return M.meanL=n?s/n:60;
}
/* Colour work happens in linear light, like real pigment over skin. */
var TOLIN=new Float32Array(256),TOSRGB=new Uint8ClampedArray(4097);
(function(){for(var i=0;i<256;i++){var v=i/255;TOLIN[i]=v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}
  for(i=0;i<=4096;i++){v=i/4096;TOSRGB[i]=Math.round(255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055))}})();
function toS(v){return TOSRGB[Math.round((v<0?0:v>1?1:v)*4096)]}

/* Daily faces take turns by look number; practice faces come from the random seed. */
function faceIndex(g){if(g.practice)return g.seed%FACES.length;var s=shopFor(g.day);return s?s.face:(g.day-1)%FACES.length}

function lum(r,g,b){return .2126*r+.7152*g+.0722*b}
function clamp01(v){return v<0?0:v>1?1:v}
function smooth(e0,e1,v){var t=clamp01((v-e0)/(e1-e0));return t*t*(3-2*t)}
/* Box blur a mask in place, twice, for a soft gaussian-like edge. */
function blurMask(M,rad){
  rad=Math.round(rad);if(rad<1)return;var w=M.w,h=M.h,a=M.a,t=new Float32Array(a.length),k,x,y,s,n=2*rad+1;
  for(k=0;k<2;k++){
    for(y=0;y<h;y++){s=0;for(x=-rad;x<=rad;x++)s+=a[y*w+Math.min(w-1,Math.max(0,x))];
      for(x=0;x<w;x++){t[y*w+x]=s/n;s+=a[y*w+Math.min(w-1,x+rad+1)]-a[y*w+Math.max(0,x-rad)]}}
    for(x=0;x<w;x++){s=0;for(y=-rad;y<=rad;y++)s+=t[Math.min(h-1,Math.max(0,y))*w+x];
      for(y=0;y<h;y++){a[y*w+x]=s/n;s+=t[Math.min(h-1,y+rad+1)*w+x]-t[Math.max(0,y-rad)*w+x]}}
  }
}
/* Masks are worked out in view pixels (u) and stored at canvas resolution. */
function newMask(x0,y0,x1,y1){x0=Math.max(0,Math.floor(x0*SC));y0=Math.max(0,Math.floor(y0*SC));x1=Math.min(VW,Math.ceil(x1*SC));y1=Math.min(VH,Math.ceil(y1*SC));
  return {x:x0,y:y0,w:x1-x0,h:y1-y0,a:new Float32Array((x1-x0)*(y1-y0))}}
/* calls f(index, x, y) for every mask pixel, with x and y in view pixels */
function eachPx(M,f){for(var yy=0;yy<M.h;yy++){var Y=(M.y+yy+.5)/SC;for(var xx=0;xx<M.w;xx++)f(yy*M.w+xx,(M.x+xx+.5)/SC,Y)}}
function inView(F,P){return P.map(function(p){return [p[0]-F.view[0],p[1]-F.view[1]]})}
/* y on a polyline at x (points in any x order), or null outside it */
function lineY(P,x){for(var i=0;i<P.length-1;i++){var a=P[i],b=P[i+1],lo=Math.min(a[0],b[0]),hi=Math.max(a[0],b[0]);
  if(x>=lo&&x<=hi&&hi>lo)return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])}return null}
function halfCut(F,side,X,soft){var mid=F.mid-F.view[0];return clamp01(((side==="L"?mid-X:X-mid)+soft/2)/soft)}

function lipMask(F,side){
  var P=inView(F,F.lips),xs=P.map(function(p){return p[0]}),ys=P.map(function(p){return p[1]});
  var M=newMask(Math.min.apply(0,xs)-4,Math.min.apply(0,ys)-4,Math.max.apply(0,xs)+4,Math.max.apply(0,ys)+4);
  var c=document.createElement("canvas");c.width=M.w;c.height=M.h;var x=c.getContext("2d");
  x.beginPath();P.forEach(function(p,i){x[i?"lineTo":"moveTo"](p[0]*SC-M.x,p[1]*SC-M.y)});x.closePath();x.fill();
  var d=x.getImageData(0,0,M.w,M.h).data;for(var i=0;i<M.a.length;i++)M.a[i]=d[i*4+3]/255;
  blurMask(M,SC);
  eachPx(M,function(i,X){M.a[i]*=halfCut(F,side,X,1)});
  return M;
}
/* A soft oval on the cheekbone, starting about level with the bottom of the nose and sweeping up and out toward
   the temple: the faces.js ellipse moved up and out, lengthened and tilted, with a loose gaussian fade that
   covers more of the apple and dies out toward the temple. Softened with the same light blur as the lip mask.
   (v18: taller oval, exp(-1.0*d2) falloff, lip-style blur. Do not tighten these without checking all 8 faces.) */
function blushMask(F,side){
  var b=F[side].blush,out=side==="L"?-1:1,rx=b[2]*1.35,ry=b[3]*.78,cx=b[0]-F.view[0]+out*b[2]*.28,cy=b[1]-F.view[1]-b[3]*.42,
    t=(b[4]+(b[4]>0?12:-12))*Math.PI/180,co=Math.cos(t),si=Math.sin(t),R=Math.max(rx,ry)*3.2;
  var M=newMask(cx-R,cy-R,cx+R,cy+R);
  eachPx(M,function(i,X,Y){var dx=X-cx,dy=Y-cy,u=(dx*co+dy*si)/rx,v=(-dx*si+dy*co)/ry,d2=u*u+v*v;
    M.a[i]=d2>8?0:Math.exp(-1.0*d2)*smooth(8,5,d2)});
  blurMask(M,SC);
  eachPx(M,function(i,X){M.a[i]*=halfCut(F,side,X,6)});
  return M;
}
/* One eye's geometry in view pixels: the lash line (with a gentle upward flick past the outer corner) and how far
   up toward the brow the shadow reaches. */
function eyeGeo(F,side){
  var L=inView(F,F[side].lash),B=inView(F,F[side].brow),out=L[0],inn=L[L.length-1],dir=out[0]<inn[0]?-1:1;
  return {L:L,B:B,out:out,inn:inn,dir:dir,width:Math.abs(out[0]-inn[0]),
    lash:function(x,rise){var y=lineY(L,x);if(y!==null)return y;var past=(x-out[0])*dir;return past>0?out[1]-past*(rise||.7):null},
    brow:function(x){var y=lineY(B,x);if(y!==null)return y;var e=(x-B[0][0])*dir>0?B[0]:B[B.length-1];return e[1]}};
}
/* Strongest at the lashes, fading smoothly up through the crease to about three quarters of the way to the brow,
   with no top edge; the outer corner diffuses up and out. Nothing below the lash line. */
function shadowMask(F,side){
  var E=eyeGeo(F,side),wing=18,xs=E.L.concat(E.B).map(function(p){return p[0]}),ys=E.B.map(function(p){return p[1]});
  var M=newMask(Math.min.apply(0,xs)-wing-8,Math.min.apply(0,ys)-4,Math.max.apply(0,xs)+wing+8,Math.max(E.out[1],E.inn[1])+6),cut=new Float32Array(M.a.length);
  eachPx(M,function(i,X,Y){
    var ly=E.lash(X,.9);if(ly===null)return;
    var past=(X-E.out[0])*E.dir,fin=(X-E.inn[0])*E.dir,reach=.92*Math.max(8,ly-E.brow(X))*(past>0?1.1:1);
    var hx=smooth(0,9,fin)*(past>0?Math.pow(clamp01(1-past/wing),1.4):1);
    cut[i]=clamp01((ly-Y+1.2)/2.2);
    var t=(ly-Y)/reach;if(t<-.2||t>1)return;
    M.a[i]=(.72+.28*smooth(0,.25,t))*Math.pow(1-smooth(.12,1,t),1.15)*hx;
  });
  blurMask(M,3*SC);
  for(var i=0;i<M.a.length;i++)M.a[i]*=cut[i];
  return M;
}
/* A faint highlight in the middle of the lid, for a little shimmer. */
function shimmerMask(F,side){
  var E=eyeGeo(F,side),cx=(E.out[0]+E.inn[0])/2+E.dir*E.width*.04,ly=E.lash(cx),h=ly-E.brow(cx),cy=ly-h*.24,rx=E.width*.24,ry=Math.max(3,h*.16);
  var M=newMask(cx-rx*2,cy-ry*3,cx+rx*2,ly+2);
  eachPx(M,function(i,X,Y){var u=(X-cx)/rx,v=(Y-cy)/ry,d2=u*u+v*v,l=E.lash(X);
    M.a[i]=l===null?0:Math.exp(-1.6*d2)*clamp01((l-Y-1)/2.5)});
  return M;
}
/* A thin line tight to the upper lashes in a deeper version of the shade, with a small flick. */
function linerMask(F,side){
  var E=eyeGeo(F,side),wing=6,xs=E.L.map(function(p){return p[0]}),ys=E.L.map(function(p){return p[1]});
  var M=newMask(Math.min.apply(0,xs)-wing-4,Math.min.apply(0,ys)-wing,Math.max.apply(0,xs)+wing+4,Math.max.apply(0,ys)+3);
  eachPx(M,function(i,X,Y){
    var past=(X-E.out[0])*E.dir,fin=(X-E.inn[0])*E.dir,ly=lineY(E.L,X),th;
    if(ly===null){if(past<=0||past>wing)return;ly=E.out[1]-past*.8;th=1.3*(1-past/wing)}
    else th=.5+.8*clamp01((fin/E.width)*1.6-.3)*smooth(0,12,fin);
    var d=ly-Y;if(d>-.6&&d<th+.6)M.a[i]=clamp01((d+.6)/.6)*clamp01((th+.6-d)/.6);
  });
  blurMask(M,1);
  return M;
}
function meanLum(base,M){var s=0,n=0;for(var yy=0;yy<M.h;yy++)for(var xx=0;xx<M.w;xx++){var m=M.a[yy*M.w+xx];if(m>.05){var i=((M.y+yy)*VW+M.x+xx)*4;s+=m*lum(TOLIN[base[i]],TOLIN[base[i+1]],TOLIN[base[i+2]]);n+=m}}return n?s/n:.2}

/* Loads a face once and works out its masks. Resolves to {img, base pixels, masks}. */
var faceCache={};
function prepFace(i){
  if(faceCache[i])return faceCache[i];
  var F=FACES[i];
  return faceCache[i]=new Promise(function(res,rej){
    var im=new Image();im.decoding="async";
    im.onload=function(){try{
      var c=document.createElement("canvas");c.width=VW;c.height=VH;var x=c.getContext("2d");
      x.imageSmoothingQuality="high";x.drawImage(im,F.view[0],F.view[1],F.view[2],F.view[3],0,0,VW,VH);
      var base=x.getImageData(0,0,VW,VH).data,m={};
      ["L","R"].forEach(function(s){
        m[s]={lips:lipMask(F,s),blush:blushMask(F,s),shadow:shadowMask(F,s),liner:linerMask(F,s),shimmer:shimmerMask(F,s)};
        for(var k in m[s])m[s][k].mean=meanLum(base,m[s][k]);
      });
      /* both halves share one lightness reference, so the same shade matches across the centre line */
      for(var k in m.L){var a=(m.L[k].mean+m.R[k].mean)/2;m.L[k].mean=m.R[k].mean=a}
      /* the area any makeup can touch: only this part is repainted on each change */
      var u=[VW,VH,0,0];["L","R"].forEach(function(s){for(var k in m[s]){var M=m[s][k];u[0]=Math.min(u[0],M.x);u[1]=Math.min(u[1],M.y);u[2]=Math.max(u[2],M.x+M.w);u[3]=Math.max(u[3],M.y+M.h)}});
      res({F:F,base:base,masks:m,box:u});
    }catch(e){delete faceCache[i];rej(e)}};
    im.onerror=function(){delete faceCache[i];rej(new Error("face image"))};
    im.src=F.src;
  });
}
/* st: {L:{lips:{c,a},blush:{c,a},shadow:{c,a}}, R:{...}}. c is the shade, a its strength from 0 to 1. */
function paintFace(cv,P,st){
  var x=cv.getContext("2d"),base=P.base,u=P.box,first=cv._face!==P,img;
  if(first){img=cv._img||x.createImageData(VW,VH);cv._img=img;cv._face=P}else img=cv._img;
  var o=img.data;
  if(first)o.set(base);else for(var row=u[1];row<u[3];row++){var a0=(row*VW+u[0])*4;o.set(base.subarray(a0,(row*VW+u[2])*4),a0)}
  ["L","R"].forEach(function(s){["shadow","liner","shimmer","blush","lips"].forEach(function(k){
    var z=k==="liner"||k==="shimmer"?st[s].shadow:st[s][k];if(!z||!z.c||z.a<=0)return;
    if(k==="liner")z={c:mul(z.c,.5),a:z.a,k:z.k};
    var M=P.masks[s][k],Q=PAINT[k],T=[TOLIN[z.c[0]],TOLIN[z.c[1]],TOLIN[z.c[2]]],lt=Math.max(.004,lum(T[0],T[1],T[2])),mean=M.mean;
    if(k==="shimmer"){/* screen a pale, shade-tinted light over the lid centre */
      var hi=[.3+.7*T[0],.3+.7*T[1],.3+.7*T[2]],A0=Math.min(1,Q.op*z.a*(z.k||1));
      for(var j=0;j<M.a.length;j++){var mm=M.a[j];if(mm<.003)continue;var q=((M.y+Math.floor(j/M.w))*VW+M.x+j%M.w)*4,ww=A0*mm;
        for(var c=0;c<3;c++)o[q+c]=toS(1-(1-TOLIN[o[q+c]])*(1-ww*hi[c]))}
      return;
    }
    if(Q.lab){
      var TL=linLab(T[0],T[1],T[2]),mL=meanLabL(base,M),A1=Q.op*z.a*(z.k||1),lighter=TL[0]>mL+4;
      if(Q.lab==="tint")A1*=Math.min(1.15,Math.max(.80,.83+(70-mL)/100)); /* v19: ~0.25 effective on fair, ~0.34 on deep */
      for(var yy1=0;yy1<M.h;yy1++)for(var xx1=0;xx1<M.w;xx1++){
        var m1=M.a[yy1*M.w+xx1];if(m1<.003)continue;
        var i1=((M.y+yy1)*VW+M.x+xx1)*4,p=linLab(TOLIN[o[i1]],TOLIN[o[i1+1]],TOLIN[o[i1+2]]),w1=Math.min(1,A1*m1),Lo,cw;
        if(Q.lab==="tint"){Lo=p[0]+(TL[0]-p[0])*w1*(lighter?.1:.25);cw=w1}
        else{/* mostly the shade as it is (Lab, with some lid texture), partly the shade multiplied into the skin like a
               sheer pigment (capped so pale shades can't blow out on deep skin), which keeps the skin's warmth
               underneath; then laid on at the mask's own strength so its soft edges stay soft */
          var cl=labLin(TL[0]+(p[0]-mL)*Q.tex,TL[1],TL[2]),pr=TOLIN[o[i1]],pg=TOLIN[o[i1+1]],pb=TOLIN[o[i1+2]],
            fm=1/Math.max(mean,lt/1.6),full=[.65*cl[0]+.35*pr*T[0]*fm,.65*cl[1]+.35*pg*T[1]*fm,.65*cl[2]+.35*pb*T[2]*fm],ww=Math.min(1,w1*1.08)*(TL[0]>p[0]+4?.6:1);
          o[i1]=toS(pr+(full[0]-pr)*ww);o[i1+1]=toS(pg+(full[1]-pg)*ww);o[i1+2]=toS(pb+(full[2]-pb)*ww);continue}
        var q=labLin(Lo,p[1]+(TL[1]-p[1])*cw,p[2]+(TL[2]-p[2])*cw);
        o[i1]=toS(q[0]);o[i1+1]=toS(q[1]);o[i1+2]=toS(q[2]);
      }
      return;
    }
    var tone=Math.pow(mean/lt,lt>mean?Q.up:Q.tone),A=Math.min(1,Q.op*z.a*(z.k||1));
    for(var yy=0;yy<M.h;yy++)for(var xx=0;xx<M.w;xx++){
      var m=M.a[yy*M.w+xx];if(m<.003)continue;
      var i=((M.y+yy)*VW+M.x+xx)*4,r=TOLIN[o[i]],g=TOLIN[o[i+1]],b=TOLIN[o[i+2]],rel=lum(TOLIN[base[i]],TOLIN[base[i+1]],TOLIN[base[i+2]])/mean;
      var f=tone*Math.pow(Math.max(.05,rel),Q.tex),w=A*m;
      var R=clamp01(T[0]*f),G2=clamp01(T[1]*f),B=clamp01(T[2]*f);
      if(Q.gloss){var gl=Q.gloss*z.a*m*clamp01((rel-1.25)*2.5);R+=(1-R)*gl;G2+=(1-G2)*gl;B+=(1-B)*gl}
      o[i]=toS(r+(R-r)*w);o[i+1]=toS(g+(G2-g)*w);o[i+2]=toS(b+(B-b)*w);
    }
  })});
  if(first)x.putImageData(img,0,0);else x.putImageData(img,0,0,u[0],u[1],u[2]-u[0],u[3]-u[1]);
}
/* The canvas plus a light overlay: the centre divider. */
function faceStage(g,label,plain){
  var F=FACES[faceIndex(g)],mx=F.mid-F.view[0],w=VW/SC,h=VH/SC;
  return '<div class="photo"><div class="zoom"><canvas width="'+VW+'" height="'+VH+'" role="img" aria-label="'+esc(label)+'"></canvas>'+
    '<svg viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><defs><linearGradient id="rg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="'+h+'">'+
    '<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff" stop-opacity=".75"/><stop offset=".88" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>'+
    '<line x1="'+mx+'" y1="0" x2="'+mx+'" y2="'+h+'" stroke="url(#rg)" stroke-width="1.6" stroke-dasharray="1 6" stroke-linecap="round"/>'+
    '</svg></div>'+(plain?'':'<span class="sidetag l" aria-hidden="true">Target</span><span class="sidetag r" aria-hidden="true">Yours</span>')+'</div>';
}
/* The finished look on both halves, or the bare face. */
function sideState(g,mode){
  var o={};ZONES.forEach(function(Z,zi){var c=mode==="bare"?null:mix(g.z[zi].t,Z.bases);o[Z.key]={c:c,a:c?1:0}});return o;
}
/* The right half as the player has it now: finished zones show the true colour, the live zone builds up with each drop. */
function rightState(g){
  var o={};
  ZONES.forEach(function(Z,zi){
    var z=g.z[zi];
    if(z.done)o[Z.key]={c:mix(z.t,Z.bases),a:1,done:true};
    else if(zi===g.zi&&sum(z.cur))o[Z.key]={c:mix(z.cur,Z.bases),a:Math.min(1,.15+.85*sum(z.cur)/z.d)};
    else o[Z.key]={c:null,a:0};
  });
  return o;
}
/* Paints a face into every canvas in el once the photo is ready. */
function fillFaces(el,g,st){
  prepFace(faceIndex(g)).then(function(P){[].forEach.call(el.querySelectorAll("canvas"),function(cv,i){paintFace(cv,P,st[i])})}).catch(function(){});
}
/* Close-ups: each zone in play (lips, then cheeks, then eyes), the face zooms in on it and both halves show that zone
   stronger, so the colour is easy to judge. It eases back to the natural look when the zone is done; the end
   card and share picture always show the natural look. */
var CLOSE={lips:{k:1,s:1.6},blush:{k:1.1,s:1.75},shadow:{k:1.25,s:1.9}};
function closeView(g){
  var key=g.done?null:ZONES[g.zi].key,C=CLOSE[key];if(!C)return null;
  var F=FACES[faceIndex(g)],x,y;
  if(key==="lips"){x=F.mid;y=F.lips.reduce(function(n,p){return n+p[1]},0)/F.lips.length-18}
  else if(key==="blush"){x=F.mid;y=(F.L.blush[1]-F.L.blush[3]*.34+F.R.blush[1]-F.R.blush[3]*.34)/2}
  else{var ls=F.L.lash.concat(F.R.lash);x=F.mid;y=ls.reduce(function(n,p){return n+p[1]},0)/ls.length-10}
  return {key:key,k:C.k,s:C.s,x:(x-F.view[0])/F.view[2],y:(y-F.view[1])/F.view[3]};
}
function zoomTo(el,cv){
  var z=el.querySelector(".zoom");if(!z)return;
  if(!cv){z.style.transform="";return}
  var h=50/cv.s,px=Math.min(100-h,Math.max(h,cv.x*100)),py=Math.min(100-h,Math.max(h,cv.y*100));
  z.style.transform="translate(50%,50%) scale("+cv.s+") translate("+(-px)+"%,"+(-py)+"%)";
}
function withBoost(side,key,k){var o={};for(var n in side){o[n]={c:side[n].c,a:side[n].a,done:side[n].done,k:n===key?k:1}}return o}
var faceFor=null,shown=null,tick=0;
/* The guided flow: a fresh game shows the whole face for a moment once the face is on screen, then glides into the
   first close-up; the face glides from zone to zone and pulls back to the full look when the day is done. A tap on
   the face pulls back for a peek. Reduced-motion players skip the pause and the glide. */
var introT=null,peekT=null,peeking=false;
function fresh(g){return !g.done&&g.zi===0&&!g.z[0].g.length&&!sum(g.z[0].cur)}
function drawFace(){
  var el=$("face"),g=G;
  if(faceFor!==g){faceFor=g;shown=null;el.innerHTML=faceStage(g,"Today's face. The left half is made up; the right half shows your mix.")}
  if(g._intro===undefined)g._intro=!fresh(g)||calm();
  if(!g._intro&&!introT&&$("splash").hidden){introT=setTimeout(function(){introT=null;g._intro=true;if(g===G)drawFace()},1100)}
  var cl=g._intro&&!peeking?closeView(g):null;zoomTo(el,cl);
  if(cl&&cl.key==="blush"&&!S.blushTip&&view!=="challenge"){S.blushTip=true;save();blushTipT=setTimeout(function(){if(!G||G.done||($("endCard")&&!$("endCard").hidden))return;toast("Blush tip: judge the colour, not how strong it looks.")},700)}
  var to={L:withBoost(sideState(g,"full"),cl&&cl.key,cl&&cl.k),R:withBoost(rightState(g),cl&&cl.key,cl&&cl.k)},cv=el.querySelector("canvas"),me=++tick;
  prepFace(faceIndex(g)).then(function(P){
    if(me!==tick)return;
    var from=shown||to,reveal=ZONES.some(function(Z){return to.R[Z.key].done&&!(from.R[Z.key].done)||(to.L[Z.key].k||1)!==(from.L[Z.key].k||1)}),
      dur=calm()||from===to?0:reveal?1100:420,t0=performance.now();
    function frame(now){
      if(me!==tick)return;
      var k=dur?Math.min(1,(now-t0)/dur):1,e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2,st={L:{},R:{}};
      ZONES.forEach(function(Z){var a=from.R[Z.key],b=to.R[Z.key],ca=a.c||b.c,cb=b.c||a.c,la=from.L[Z.key],lb=to.L[Z.key];
        st.R[Z.key]={c:ca&&cb?lerp(ca,cb,e):null,a:a.a+(b.a-a.a)*e,done:b.done,k:(a.k||1)+((b.k||1)-(a.k||1))*e};
        st.L[Z.key]={c:lb.c,a:lb.a,k:(la.k||1)+((lb.k||1)-(la.k||1))*e}});
      paintFace(cv,P,st);shown=k<1?st:to;
      if(k<1)requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }).catch(function(){});
}

/* ============ product swatches ============ */
/* The shade buttons, drawn as the real thing: a lipstick bullet in a gold tube, a pressed blush compact and an
   eyeshadow pan. Gradient ids are numbered so many swatches can share a page. */
var pid=0;
function productSVG(kind,c){
  var p="pd"+(++pid),C=css(c),hi=css(lerp(c,[255,255,255],.42)),lo=css(mul(c,.62)),mid=css(lerp(c,[255,255,255],.14));
  var gold='<linearGradient id="'+p+'g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9c6b3c"/><stop offset=".28" stop-color="#f3d39b"/><stop offset=".45" stop-color="#fff1d0"/><stop offset=".7" stop-color="#c8955b"/><stop offset="1" stop-color="#8a5a30"/></linearGradient>';
  function u(k){return 'url(#'+p+k+')'}
  if(kind==="lipstick")return '<svg viewBox="0 0 64 64" aria-hidden="true"><defs>'+gold+
    '<linearGradient id="'+p+'b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="'+lo+'"/><stop offset=".3" stop-color="'+hi+'"/><stop offset=".55" stop-color="'+C+'"/><stop offset="1" stop-color="'+lo+'"/></linearGradient>'+
    '<linearGradient id="'+p+'s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6e4526"/><stop offset=".35" stop-color="#d9b07a"/><stop offset="1" stop-color="#6e4526"/></linearGradient></defs>'+
    '<rect x="19" y="41" width="26" height="20" rx="2.5" fill="'+u("g")+'"/><rect x="19" y="44" width="26" height="1.2" fill="#000" opacity=".18"/>'+
    '<rect x="22" y="33" width="20" height="9" rx="1" fill="'+u("s")+'"/>'+
    '<path d="M24.5,34 L24.5,15 C24.5,12.5 26,10.6 28.4,9.6 L39.5,4.6 L39.5,34 Z" fill="'+u("b")+'"/>'+
    '<path d="M24.5,15 C24.5,12.5 26,10.6 28.4,9.6 L39.5,4.6 L39.5,8.4 L28.6,13.4 C26.8,14.3 25.6,15.4 24.5,17 Z" fill="'+hi+'" opacity=".55"/>'+
    '<rect x="27.2" y="15" width="2.2" height="18" rx="1.1" fill="#fff" opacity=".45"/></svg>';
  if(kind==="powder")return '<svg viewBox="0 0 64 64" aria-hidden="true"><defs>'+gold+
    '<radialGradient id="'+p+'p" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="'+hi+'"/><stop offset=".45" stop-color="'+mid+'"/><stop offset="1" stop-color="'+lo+'"/></radialGradient></defs>'+
    '<circle cx="32" cy="32" r="30" fill="'+u("g")+'"/><circle cx="32" cy="32" r="25.5" fill="#5a3a24" opacity=".55"/>'+
    '<circle cx="32" cy="32" r="24" fill="'+u("p")+'"/>'+
    /* embossed petals */
    [0,72,144,216,288].map(function(a){return '<ellipse cx="32" cy="22" rx="5.5" ry="9" transform="rotate('+a+' 32 32)" fill="none" stroke="'+hi+'" stroke-width="1" opacity=".55"/>'}).join("")+
    '<circle cx="32" cy="32" r="3" fill="'+lo+'" opacity=".35"/>'+
    '<path d="M18,40 C24,46 38,47 46,40" fill="none" stroke="'+lo+'" stroke-width="4" stroke-linecap="round" opacity=".22"/>'+
    '<ellipse cx="23" cy="19" rx="8" ry="3.6" transform="rotate(-35 23 19)" fill="#fff" opacity=".3"/></svg>';
  var sp="",r=rng(c[0]*65536+c[1]*256+c[2]);for(var k=0;k<14;k++)sp+='<circle cx="'+(12+r()*40).toFixed(1)+'" cy="'+(12+r()*40).toFixed(1)+'" r="'+(.5+r()*.7).toFixed(2)+'" fill="#fff" opacity="'+(.25+r()*.45).toFixed(2)+'"/>';
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><defs>'+
    '<linearGradient id="'+p+'m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f0ec"/><stop offset=".5" stop-color="#b9b2ad"/><stop offset="1" stop-color="#e8e3df"/></linearGradient>'+
    '<radialGradient id="'+p+'p" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="'+hi+'"/><stop offset=".5" stop-color="'+C+'"/><stop offset="1" stop-color="'+lo+'"/></radialGradient></defs>'+
    '<rect x="4" y="4" width="56" height="56" rx="9" fill="#2d2326"/>'+
    '<rect x="8" y="8" width="48" height="48" rx="6" fill="'+u("m")+'"/>'+
    '<rect x="10.5" y="10.5" width="43" height="43" rx="4.5" fill="'+u("p")+'"/>'+sp+
    '<ellipse cx="36" cy="37" rx="10" ry="7" fill="'+lo+'" opacity=".22"/>'+
    '<path d="M14,20 C22,14 40,13 50,18" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".28"/></svg>';
}
/* The logo: a pair of drawn lips, half made up. */
var LIPS="M158,302 C168,293 183,285 193,288 C196,289 198,291 200,291 C202,291 204,289 207,288 C217,285 232,293 242,302 C233,320 216,330 200,330 C184,330 167,320 158,302 Z";
function markSVG(){
  return '<svg viewBox="150 268 100 76" role="img" aria-label="Glamdle"><defs><clipPath id="mkL"><rect x="150" y="260" width="50" height="90"/></clipPath><clipPath id="mkR"><rect x="200" y="260" width="50" height="90"/></clipPath></defs>'+
    '<path d="'+LIPS+'" fill="#c03a4e" clip-path="url(#mkL)"/><path d="'+LIPS+'" fill="#efd3c8" clip-path="url(#mkR)"/>'+
    '<path d="'+LIPS+'" fill="none" stroke="#b9776b" stroke-width="1.2" clip-path="url(#mkR)"/><path d="M164,300 C182,304 218,304 236,300" fill="none" stroke="#7a2632" stroke-width="1.2" opacity=".5" clip-path="url(#mkL)"/><path d="M164,300 C182,304 218,304 236,300" fill="none" stroke="#b9776b" stroke-width="1" opacity=".7" clip-path="url(#mkR)"/><ellipse cx="190" cy="312" rx="7" ry="2.4" fill="#fff" opacity=".35"/>'+
    '<line x1="200" y1="272" x2="200" y2="340" stroke="#c98a7a" stroke-width="1" stroke-dasharray="1 3.5" stroke-linecap="round"/><path d="'+SPARK+'" transform="translate(200 282) scale(.7)" fill="#d9a28f"/></svg>';
}

/* ============ state ============ */
var S={guide:false,seenHow:false,tapped:false,faceTip:false,badges:{},bonusReady:false,daily:null,stats:{played:0,starsSum:0,streak:0,best:0,lastDay:0,dist:[0,0,0,0,0,0,0,0,0,0]}};
try{if(!localStorage.getItem(KEY)&&localStorage.getItem(OLDKEY))localStorage.setItem(KEY,localStorage.getItem(OLDKEY))}catch(e){}
try{var raw=JSON.parse(localStorage.getItem(KEY));if(raw&&raw.stats&&raw.stats.dist)S=raw}catch(e){}
var TODAY=dayNo();
if(!S.daily||S.daily.day!==TODAY)S.daily=newGame(TODAY,TODAY*7919+17,false);
if(!S.badges)S.badges={};
/* Players from before this build: no first-tap pulse or face tip for them, and badges already earned are not announced again. */
if(S.stats.played>0||S.daily.z.some(function(z){return z.g.length||sum(z.cur)})){S.tapped=true;S.faceTip=true}
BADGES.forEach(function(n){if(S.stats.best>=n&&!S.badges[n])S.badges[n]=1});
var practice=null,bonus=null,view="daily",G=S.daily,advanceT=null;
/* Beat-my-score links: #vs-<look No.>-<stars out of 9>-<total best % over the three zones>. The link opens that day's
   face and recipes. Today's look is played as normal; an earlier one is a side game that never touches streaks or stats. */
function readChallenge(){
  var m=/^#vs-(\d{1,5})-(\d)-(\d{1,3})$/.exec(location.hash||"");if(!m)return null;
  var d=+m[1],st=+m[2],p=+m[3];return d>=1&&d<=TODAY&&st<=9&&p<=300?{day:d,stars:st,pct:p}:null;
}
var VS=readChallenge();
if(VS&&VS.day!==TODAY){
  if(!S.vs||S.vs.day!==VS.day)S.vs={day:VS.day,g:newGame(VS.day,VS.day*7919+17,false)};
  settle(S.vs.g);view="challenge";
}
function vsOn(){return VS&&(view==="challenge"||(view==="daily"&&VS.day===TODAY))}
function pctSum(g){return g.z.reduce(function(n,z,zi){return n+bestOf(z,zi)},0)}
/* A zone that finished just before the page closed moves straight on. */
function settle(g){if(!g.done&&g.z[g.zi].done&&g.zi<ZONES.length-1)g.zi++}
settle(S.daily);
function ensureImportId(){
  if(!S.importId)S.importId="d"+Math.random().toString(36).slice(2,12)+Date.now().toString(36);
  return S.importId;
}
function accountSnapshot(forceId){
  var g=S.daily,result=null;
  if(g&&g.done&&!g.practice)result={day:g.day,stars:dayStars(g),guided:!!g.guided,zones:g.z.map(function(z,zi){return starsFor(bestOf(z,zi))})};
  if(forceId)ensureImportId();
  return {today:TODAY,importId:S.importId||"",stats:S.stats,badges:S.badges||{},result:result};
}
var syncing=false;
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}
  if(!syncing&&window.glamAccount)window.glamAccount.onLocalSave(accountSnapshot(false));
}
window.glamApplyServer=function(rec){
  if(!rec||!rec.stats)return;
  var s=S.stats,n=rec.stats;
  s.played=n.played;s.starsSum=n.starsSum;s.streak=n.streak;s.best=Math.max(n.best||0,n.streak||0);s.lastDay=n.lastDay;
  s.dist=(n.dist||[]).slice(0,10);while(s.dist.length<10)s.dist.push(0);
  if(rec.badges)S.badges=rec.badges;
  if(rec.user&&rec.user.id)S.syncedFor=rec.user.id;
  syncing=true;try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}syncing=false;
  render();
  var st=liveStreak(),sp=$("spStreak");
  if(sp)sp.textContent=st>0?"🔥 "+st+"-day streak":"";
};
window.glamSnapshot=function(){return accountSnapshot(true)};
function liveStreak(){var s=S.stats;return(s.lastDay===TODAY||s.lastDay===TODAY-1)?s.streak:0}
function bestOf(z,zi){return z.g.reduce(function(m,x){return Math.max(m,score(x,z.t,ZONES[zi].bases))},0)}
function dayStars(g){return g.z.reduce(function(n,z,zi){return n+starsFor(bestOf(z,zi))},0)}

/* ============ render ============ */
function render(){
  G=view==="daily"?S.daily:view==="challenge"?S.vs.g:view==="bonus"?bonus:practice;
  var Z=ZONES[G.zi],z=G.z[G.zi],used=sum(z.cur),last=z.g[z.g.length-1],m=mix(z.cur,Z.bases),d=new Date();
  var mp=$("mPractice");mp.textContent=view==="daily"?"Practice":"Today";mp.setAttribute("aria-label",view==="daily"?"Practice with a random face":"Back to today's look");
  $("sub").textContent=view==="daily"?"No. "+G.day+" · "+d.toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"}):view==="challenge"?"Challenge · look No. "+G.day:view==="bonus"?"Bonus look · streak is safe":"Practice · doesn't affect your streak";
  var fl=$("flame"),ls0=liveStreak();fl.hidden=ls0<1;fl.textContent="🔥 "+ls0;fl.setAttribute("aria-label",ls0+" day streak");
  var vb=$("vsBar");vb.hidden=!vsOn();
  if(vsOn())vb.innerHTML='<b>Beat your friend:</b> '+VS.stars+' of 9 stars<span aria-hidden="true"> '+starStr(VS.stars,9)+'</span>'+(view==="challenge"?'<small>A past look, so your streak isn\'t affected.</small>':'');
  $("lookName").textContent=G.look.name;$("lookHint").hidden=G.done||S.faceTip;
  drawFace();

  $("tabs").innerHTML=ZONES.map(function(X,zi){
    var q=G.z[zi],st=zi===G.zi&&!G.done?"on":q.done?"done":"",info;
    if(q.done){var s=starsFor(bestOf(q,zi));info='<b class="ts" aria-hidden="true">'+starStr(s,3)+'</b>';}
    else if(zi===G.zi)info='<b>· now</b>';
    else info='<b>· next</b>';
    var lab=X.name+(q.done?", "+starsFor(bestOf(q,zi))+" of 3 stars":zi===G.zi?", in progress":", up next");
    return '<div class="tab '+st+'" role="listitem" aria-label="'+lab+'"'+(st==="on"?' aria-current="step"':'')+'>'+X.icon+' '+X.name+info+'</div>';
  }).join("");

  $("playPanel").hidden=G.done;
  var end=$("endCard");end.hidden=!G.done;
  $("adSlot").hidden=!(ADS.on&&G.done);
  if(G.done){renderEnd();renderStats();return}

  var st=$("status"),mf=$("mbarFill"),ms=$("matchSub"),fillPct=0,fillCls="";
  if(z.done){
    var b=bestOf(z,G.zi);
    fillPct=b;fillCls=b>=PASS?"pass":b>=STAR?"star":"warm";
    st.innerHTML=b===100?'<span class="badge pass">★★★</span> <b>Exact match!</b>':b>=PASS?'<span class="badge pass">Pass · ★★☆</span> <b>Match! ('+b+'%)</b>':b>=STAR?'<span class="badge star">★☆☆</span> <b>Close ('+b+'%)</b>':'<b>'+Z.name+' done · '+b+'%</b>';
    ms.textContent=b===100?"Exact match.":b>=PASS?"Match! Close enough to the real product.":b>=STAR?"1 star.":"Not a pass.";
  }else if(last){
    var p=score(last,z.t,Z.bases);
    fillPct=p;fillCls=p>=PASS?"pass":p>=STAR?"star":"warm";
    st.innerHTML=(p>=PASS?'<span class="badge pass">Pass · ★★</span> ':p>=STAR?'<span class="badge star">★☆☆</span> ':'')+'<b>'+verdict(p)+' · '+p+'%</b>';
    ms.textContent=p>=PASS?"Match! Close enough to the real product.":p>=STAR?"1 star. Get to "+PASS+"% to pass.":"Not yet. Get to "+PASS+"% to pass.";
  }else{
    st.innerHTML='<span>Tap a shade to add it to your mix. Use <b>'+z.d+' taps</b>, then Check.</span>';
    ms.textContent=PASS+"% or more looks close enough to the real product.";
  }
  mf.style.width=fillPct+"%";mf.className="mbar-fill"+(fillCls?" "+fillCls:"");

  var pd=$("puddle");pd.classList.toggle("wet",!!m);pd.style.background=m?css(m):"";
  var order=z.order&&z.order.length===used?z.order:[];
  if(order.length!==used){order=[];z.cur.forEach(function(n,i){for(var k=0;k<n;k++)order.push(i)})}
  var dots="";for(var i=0;i<z.d;i++)dots+=i<order.length?'<span class="drop on" style="background:'+css(Z.bases[order[i]].rgb)+'"></span>':'<span class="drop"></span>';
  $("meter").innerHTML=dots;
  $("mixCount").innerHTML=used===0?'0 of '+z.d+' taps <small>· none yet</small>':used<z.d?used+' of '+z.d+' taps <small>· '+(z.d-used)+' left</small>':used+' of '+z.d+' taps <small>· ready to check</small>';

  var locked=z.done,showHints=S.guide||z.done;
  $("bases").innerHTML=Z.bases.map(function(B,i){
    var h='<div class="hint"></div>';
    if(last&&z.cur[i]===last[i]&&(S.guide||last[i]===z.t[i])){var c=last[i]===z.t[i]?"right":last[i]<z.t[i]?"more":"less";
      h='<div class="hint '+c+'" aria-hidden="true">'+(c==="right"?"✓":c==="more"?"▲":"▼")+'</div>'}
    var first=!S.tapped&&i===0&&!locked;
    return '<div class="base">'+h+'<button class="prod'+(first?' pulse':'')+'" data-add="'+i+'" aria-label="Add '+B.name+' to your mix. '+z.cur[i]+' so far."'+(locked||used>=z.d?" disabled":"")+'>'+productSVG(Z.kind,B.rgb)+
      '<span class="n'+(z.cur[i]?'':(S.tapped?' zero':' zero off'))+'" aria-hidden="true">'+z.cur[i]+'</span></button><div class="bname">'+B.name+'</div>'+
      '<button class="minus" data-sub="'+i+'" aria-label="Take '+B.name+' out of your mix"'+(locked||!z.cur[i]?" disabled":"")+'>&minus;</button></div>';
  }).join("");

  var repeat=z.g.some(function(g){return same(g,z.cur)});
  $("undo").disabled=locked||!used;
  $("clear").disabled=locked||!used;
  var ck=$("check");ck.disabled=locked||used!==z.d||repeat;
  ck.textContent=locked?"Done":used!==z.d?"Tap "+(z.d-used)+" more shade"+(z.d-used===1?"":"s"):repeat?"Already checked · change your mix":"Check mix ("+(z.g.length+1)+" of "+TRIES+")";
  $("guide").textContent=S.guide?"Guide arrows are on · Turn off":"Stuck? Turn on guide arrows";

  var rows=z.g.map(function(g,n){
    var p=score(g,z.t,Z.bases),stCls=p===100?" s3":p>=PASS?" s2":p>=STAR?" s1":"";
    return '<div class="try" aria-label="Check '+(n+1)+', '+p+'%"><span class="k">'+(n+1)+'</span><span class="sw" style="background:'+css(mix(g,Z.bases))+'" aria-hidden="true"></span><span class="pct'+stCls+'">'+p+'%</span></div>';
  }).join("");
  if(!z.done&&z.g.length)for(var k=z.g.length;k<TRIES;k++)rows+='<div class="try ghostrow" aria-hidden="true"><span class="k">'+(k+1)+'</span></div>';
  $("hist").innerHTML=rows;
  renderStats();
}
function recipeText(t,Z){return t.map(function(n,i){return n?n+" "+Z.bases[i].name:""}).filter(Boolean).join(" · ")}
function untilMidnight(){var n=new Date(),m=new Date(n.getFullYear(),n.getMonth(),n.getDate()+1),mins=Math.max(1,Math.round((m-n)/6e4));return(mins>=60?Math.floor(mins/60)+"h ":"")+(mins%60)+"m"}
function sponsorHTML(){
  if(view!=="daily")return "";
  var sp=(SPONSORS.days&&SPONSORS.days[G.day])||SPONSORS.always;if(!sp||!sp.name)return "";
  var url=/^https?:\/\//i.test(sp.url||"")?sp.url:"";
  return '<div class="sponsor">Today\'s look is brought to you by '+(url?'<a href="'+esc(url)+'" target="_blank" rel="sponsored noopener">'+esc(sp.name)+'</a>':'<b>'+esc(sp.name)+'</b>')+'</div>';
}
/* The "Get this look" card: one product per zone in play order, with a cheaper pick where the pack has one. */
function shopLink(url,text){
  if(!/^https:\/\//i.test(url||""))return text;
  var u=url+(url.indexOf("?")<0?"?":"&")+AFFILIATE.param+"="+encodeURIComponent(AFFILIATE.tag);
  return '<a href="'+esc(u)+'" target="_blank" rel="sponsored noopener">'+text+'</a>';
}
function shopHTML(){
  if(G.practice)return "";var s=shopFor(G.day);if(!s)return "";
  var rows=ZONES.map(function(Z,zi){
    var it=s.items[zi];if(!it)return "";var rgb=hexRGB(it.hex),d=it.dupe;
    return '<li><span class="dot'+(rgb?'':' none')+'"'+(rgb?' style="background:'+css(rgb)+'"':' title="No measured colour"')+' aria-hidden="true"></span>'+
      '<div><small>'+Z.name+'</small><b>'+esc(it.brand)+'</b> '+shopLink(it.url,esc(it.product))+
      '<span class="shade">'+esc(it.shade)+(it.priceUSD?' · about $'+esc(it.priceUSD):'')+'</span>'+
      (d?'<span class="dupe">Cheaper pick: '+esc(d.brand)+' '+shopLink(d.url,esc(d.product))+', '+esc(d.shade)+(d.priceUSD?' · about $'+esc(d.priceUSD):'')+'</span>':'')+
      '</div></li>';
  }).join("");
  return '<section class="shop" aria-labelledby="shopH"><h3 id="shopH">Get this look</h3><ul>'+rows+'</ul>'+
    '<p class="note">Shades like this. Contains affiliate links.</p>'+
    '<p class="fine">Screen colour, skin tone and how you apply it all change how a shade looks.</p></section>';
}
/* "Tomorrow: <look name>": a reason to come back. Names only, never colours or products. */
function teaserHTML(){
  var d=G.day+1,s=shopFor(d),name=s?s.look.lookName:makeLook(d*7919+17).name;
  return name?'<p class="teaser">Tomorrow: <i>'+esc(name)+'</i></p>':'';
}
function renderEnd(){
  var tot=dayStars(G),ls=liveStreak();
  var head=tot===9?"Flawless.":tot>=7?"Gorgeous work.":tot>=4?"Looking good.":"Bold choices.";
  var rows=ZONES.map(function(Z,zi){var z=G.z[zi],b=bestOf(z,zi),s=starsFor(b);
    return '<div class="zr"><span class="ic" style="background:'+css(mix(z.t,Z.bases))+'" aria-hidden="true"></span><div><b>'+Z.icon+' '+Z.name+'</b><small>'+recipeText(z.t,Z)+'</small></div>'+
      '<div class="st" aria-label="'+s+' of 3 stars, best match '+b+'%">'+"★".repeat(s)+'<span>'+"★".repeat(3-s)+'</span><em>'+(z.won?"Exact match":b>=PASS?"Pass · "+b+"%":b>=STAR?"1 star · "+b+"%":"Best "+b+"%")+'</em></div></div>'}).join("");
  var line=view==="daily"?(tot?"🔥 Streak: "+ls+" day"+(ls===1?"":"s")+". ":"")+"Next look in "+untilMidnight()+".":view==="challenge"?"Challenges never touch your streak.":view==="bonus"?"Bonus looks never touch your streak.":"Practice faces never touch your streak.";
  var btn=view==="daily"?'<button class="big" id="share">'+(siteURL()?"Share and challenge":"Share")+'</button>':(view==="challenge"||view==="bonus")?'<button class="big" id="toToday">Play today\'s look</button>':'<button class="big" id="again">New face</button>';
  var vs="";
  if(vsOn()){var me=pctSum(G),res=tot>VS.stars||(tot===VS.stars&&me>VS.pct)?"You win":tot===VS.stars&&me===VS.pct?"It's a tie":"Your friend wins";
    vs='<div class="vsres"><b>'+res+'.</b> You '+tot+' stars ('+me+' match points), your friend '+VS.stars+' stars ('+VS.pct+').</div>'}
  $("endCard").innerHTML='<h2>'+head+'</h2><p>'+esc(G.look.name)+'</p>'+vs+
    '<div class="ba" id="ba"><figure>'+faceStage(G,"Before: the bare face",true)+'<figcaption>Before</figcaption></figure>'+
    '<figure>'+faceStage(G,"After: the full look",true)+'<figcaption>After</figcaption></figure></div>'+
    '<div class="total" aria-label="'+tot+' of 9 stars">'+"★".repeat(tot)+'<span>'+"★".repeat(9-tot)+'</span></div>'+
    '<div class="zrows">'+rows+'</div><p class="pass-note">A pass (★★ or ★★★) is '+PASS+'% or more: close enough to the real product. '+STAR+'% or more earns ★ and keeps your streak going.</p><p>'+line+'</p>'+(view==="daily"?teaserHTML():'')+'<div class="row">'+btn+'</div>'+shopHTML()+
    (view==="daily"&&S.bonusReady?'<div class="bonusbox"><b>🎁 Bonus look unlocked</b><span>A reward for your streak. Play it now or skip it: your streak is safe either way.</span><button class="ghost" id="toBonus">Play the bonus look</button></div>':'')+
    (view==="daily"?'<div class="row"><button class="ghost" id="toPractice">Practise another face</button></div>':'')+sponsorHTML();
  var bare=sideState(G,"bare"),full=sideState(G,"full");
  fillFaces($("ba"),G,[{L:bare,R:bare},{L:full,R:full}]);
  if(window.glamAccount)window.glamAccount.onEnd();
}
function renderStats(){
  var s=S.stats,max=Math.max.apply(null,s.dist.concat([1]));
  $("statNums").innerHTML='<div><b>'+s.played+'</b><span>Played</span></div><div><b>'+(s.played?(s.starsSum/s.played).toFixed(1):"0")+'</b><span>Avg stars</span></div><div><b>'+liveStreak()+'</b><span>Streak</span></div><div><b>'+s.best+'</b><span>Best streak</span></div>';
  var rows="";for(var i=9;i>=0;i--)rows+='<div><span>'+i+'</span><i style="width:'+Math.max(8,Math.round(s.dist[i]/max*100))+'%">'+s.dist[i]+'</i></div>';
  $("dist").innerHTML=rows;
  $("badgeRow").innerHTML=BADGES.map(function(n){var on=s.best>=n;
    return '<div class="bdg'+(on?' on':'')+'" aria-label="'+n+'-day streak badge, '+(on?'earned':'locked')+'"><i aria-hidden="true">'+(on?"🏅":"🔒")+'</i><b>'+n+'</b><span>days</span></div>'}).join("");
  var nx=BADGES.filter(function(n){return liveStreak()<n})[0];
  $("badgeNote").textContent=nx?(nx-liveStreak())+" more day"+(nx-liveStreak()===1?"":"s")+" in a row for the "+nx+"-day badge. Every "+BONUS_EVERY+"th day also unlocks a bonus look.":"Every "+BONUS_EVERY+"th day in a row unlocks a bonus look.";
  if(window.glamAccount)window.glamAccount.onStats();
}

/* ============ play ============ */
function addDrop(i){
  var z=G.z[G.zi];if(G.done||z.done||sum(z.cur)>=z.d)return;
  z.cur[i]++;if(!z.order)z.order=[];z.order.push(i);S.tapped=true;buzz(8);save();render();
}
function undoDrop(){
  var z=G.z[G.zi];if(G.done||z.done||!sum(z.cur))return;
  var i=-1;
  if(z.order&&z.order.length){while(z.order.length){var c=z.order.pop();if(z.cur[c]>0){i=c;break}}}
  if(i<0){for(var k=z.cur.length-1;k>=0;k--)if(z.cur[k]>0){i=k;break}}
  if(i>=0){z.cur[i]--;buzz(5);save();render()}
}
function check(){
  var Z=ZONES[G.zi],z=G.z[G.zi];
  if(G.done||z.done||sum(z.cur)!==z.d||z.g.some(function(g){return same(g,z.cur)}))return;
  z.g.push(z.cur.slice());if(S.guide)G.guided=true;
  seeFaceTip();
  if(!S.seenHow){S.seenHow=true;$("howCard").hidden=true;$("bHow").setAttribute("aria-pressed",false)}
  if(same(z.cur,z.t)){z.done=z.won=true;buzz([30,60,30,60,90])}
  else{buzz(20);if(z.g.length>=TRIES)z.done=true}
  if(z.done){
    z.cur=z.t.slice();z.order=[];
    if(G.zi===ZONES.length-1)finishDay();
    else{clearTimeout(advanceT);var g=G;advanceT=setTimeout(function(){settle(g);save();if(g===G)render()},calm()?1200:1700)}
  }
  save();render();
}
function finishDay(){
  G.done=true;
  hideToast();
  if(view==="bonus"){S.bonusReady=false;save();return}   /* a bonus look never touches the streak or the stats */
  if(view!=="daily")return;
  var s=S.stats,t=dayStars(G);s.played++;s.starsSum+=t;s.dist[t]++;
  if(t>0){s.streak=s.lastDay===G.day-1?s.streak+1:1;s.lastDay=G.day;s.best=Math.max(s.best,s.streak)}else s.streak=0;
  var won=[];BADGES.forEach(function(n){if(s.streak>=n&&!S.badges[n]){S.badges[n]=G.day;won.push(n)}});
  if(s.streak>0&&s.streak%BONUS_EVERY===0){S.bonusReady=true;bonus=null}
  if(won.length)setTimeout(function(){toast("🏅 "+won[won.length-1]+"-day streak badge earned!")},900);
  setTimeout(function(){window.scrollTo({top:0,behavior:calm()?"auto":"smooth"})},60);
}

/* ============ sharing ============ */
var toastT,blushTipT;
function hideToast(){var t=$("toast");if(t)t.classList.remove("on");clearTimeout(toastT);clearTimeout(blushTipT)}
function toast(msg){var t=$("toast");t.textContent=msg;t.classList.add("on");clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove("on")},3400)}
function siteURL(){return /^https?:$/.test(location.protocol)&&!framed()?location.origin+location.pathname.replace(/index\.html$/,""):""}
function shareText(){
  var parts=ZONES.map(function(Z,zi){return Z.icon+G.z[zi].g.map(function(g){return tile(score(g,G.z[zi].t,Z.bases))}).join("")});
  var u=siteURL();if(u)u="Beat my score: "+u+"#vs-"+G.day+"-"+dayStars(G)+"-"+pctSum(G);
  return "Glamdle No. "+G.day+"  "+parts.join("  ")+"  "+starStr(dayStars(G),9)+(G.guided?" (guided)":"")+(u?"\n"+u:"");
}
function copyText(txt,ok){
  try{navigator.clipboard.writeText(txt).then(function(){toast(ok)},function(){toast("Copy was blocked here. Press and hold to select instead.")})}
  catch(e){toast("Copy isn't available here.")}
}
/* A 1080 x 1350 picture: the finished face and the day's scores, no recipes. */
function resultCard(){
  var W=1080,H=1350,cv=document.createElement("canvas");cv.width=W;cv.height=H;var x=cv.getContext("2d");
  var fonts=document.fonts?Promise.all(['italic 120px "Cardo"','400 60px "Cardo"','600 40px "DM Sans"'].map(function(f){return document.fonts.load(f).catch(function(){})})):Promise.resolve();
  var game=G;
  return fonts.then(function(){return prepFace(faceIndex(game))}).then(function(P){
    var im=document.createElement("canvas"),full=sideState(game,"full");im.width=VW;im.height=VH;paintFace(im,P,{L:full,R:full});
    var g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,"#f6e3dc");g.addColorStop(1,"#fbf1ec");x.fillStyle=g;x.fillRect(0,0,W,H);
    /* the wordmark: "Glam" upright, "dle" in rose italic, centred together */
    var f1='400 96px "Cardo", Georgia, serif',f2='italic 400 96px "Cardo", Georgia, serif';
    x.font=f1;var w1=x.measureText("Glam").width;x.font=f2;var w2=x.measureText("dle").width,x0=W/2-(w1+w2)/2;
    x.textAlign="left";x.fillStyle="#3b2a2f";x.font=f1;x.fillText("Glam",x0,150);
    x.fillStyle="#b86f6a";x.font=f2;x.fillText("dle",x0+w1,150);x.textAlign="center";
    x.fillStyle="#80676d";x.font='500 36px "DM Sans", system-ui, sans-serif';
    x.fillText((view==="daily"?"No. "+G.day+"  ·  ":"Practice  ·  ")+G.look.name,W/2,212);
    /* the made-up face in a rounded frame, with the centre divider */
    var fx=W/2-310,fy=250,fw=620,fh=682,rr=36,mx=fx+(P.F.mid-P.F.view[0])/P.F.view[2]*fw;
    x.save();x.beginPath();x.moveTo(fx+rr,fy);x.arcTo(fx+fw,fy,fx+fw,fy+fh,rr);x.arcTo(fx+fw,fy+fh,fx,fy+fh,rr);x.arcTo(fx,fy+fh,fx,fy,rr);x.arcTo(fx,fy,fx+fw,fy,rr);x.closePath();x.clip();
    x.imageSmoothingQuality="high";x.drawImage(im,fx,fy,fw,fh);
    x.strokeStyle="rgba(255,255,255,.7)";x.lineWidth=2;x.setLineDash([2,10]);x.lineCap="round";x.beginPath();x.moveTo(mx,fy+40);x.lineTo(mx,fy+fh-40);x.stroke();x.restore();
    var y=1000;ZONES.forEach(function(Z,zi){
      var z=G.z[zi],b=bestOf(z,zi),s=starsFor(b),cx=200+zi*340;
      x.fillStyle=css(mix(z.t,Z.bases));x.beginPath();x.arc(cx-90,y+26,30,0,6.283);x.fill();
      x.textAlign="left";x.fillStyle="#3b2a2f";x.font='600 40px "DM Sans", system-ui, sans-serif';x.fillText(Z.name,cx-46,y+16);
      x.fillStyle="#b86f6a";x.font='400 34px "DM Sans", system-ui, sans-serif';x.fillText(starStr(s,3),cx-46,y+62);
      x.fillStyle="#80676d";x.font='500 28px "DM Sans", system-ui, sans-serif';x.fillText(z.won?"Exact":"best "+b+"%",cx-46,y+102);
    });
    x.textAlign="center";x.fillStyle="#b86f6a";x.font='400 64px "DM Sans", system-ui, sans-serif';x.fillText(starStr(dayStars(G),9),W/2,1200);
    x.fillStyle="#80676d";x.font='500 30px "DM Sans", system-ui, sans-serif';x.fillText("The daily makeup colour match"+(G.guided?"  ·  guided":""),W/2,1290);
    return cv;
  });
}
var sheetCv=null,sheetTxt="";
function openShare(){
  sheetTxt=shareText();
  resultCard().then(function(cv){
    sheetCv=cv;try{$("sheetImg").src=cv.toDataURL("image/png")}catch(e){}
    $("sheet").hidden=false;$("shPic").focus();
  }).catch(function(){sheetCv=null;copyText(sheetTxt,"Result copied. Paste it anywhere.")});
}
function sharePicture(){
  var hint=function(){toast("Press and hold the picture to save it, or tap Download.")};
  if(!sheetCv||!sheetCv.toBlob||framed()||!navigator.canShare){hint();return}
  sheetCv.toBlob(function(blob){
    try{var f=new File([blob],"glamdle-"+G.day+".png",{type:"image/png"});
      if(!navigator.canShare({files:[f]})){hint();return}
      navigator.share({files:[f],text:sheetTxt}).catch(function(err){if(!err||err.name!=="AbortError")hint()});
    }catch(e){hint()}
  },"image/png");
}
function downloadPicture(){
  if(!sheetCv)return;
  try{var a=document.createElement("a");a.href=sheetCv.toDataURL("image/png");a.download="glamdle-"+(G.day||"practice")+".png";document.body.appendChild(a);a.click();a.remove();
    if(framed())toast("If nothing downloaded, press and hold the picture to save it.")}
  catch(e){toast("Press and hold the picture to save it.")}
}

/* ============ input ============ */
function seeFaceTip(){if(!S.faceTip){S.faceTip=true;save();$("lookHint").hidden=true}}
function peek(){
  if(!G||!G._intro||G.done)return;seeFaceTip();peeking=true;drawFace();clearTimeout(peekT);
  peekT=setTimeout(function(){peeking=false;drawFace()},1600);
}
document.addEventListener("click",function(e){if(e.target.closest("#face"))peek()});
function setView(v){
  view=v;if(v==="practice"&&!practice)practice=newGame(0,Math.floor(Math.random()*2e9)+1,true);
  if(v==="bonus"&&!bonus)bonus=newGame(0,S.daily.day*104729+7,true);
  render();window.scrollTo(0,0);
}
document.addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b)return;
  if(b.dataset.add!==undefined)addDrop(+b.dataset.add);
  else if(b.dataset.sub!==undefined){var z=G.z[G.zi],i=+b.dataset.sub;if(!z.done&&z.cur[i]>0){z.cur[i]--;if(z.order){var idx=z.order.lastIndexOf(i);if(idx>=0)z.order.splice(idx,1)}buzz(5);save();render()}}
  else if(b.id==="undo")undoDrop();
  else if(b.id==="clear"){var q=G.z[G.zi];if(!q.done){q.cur=[0,0,0,0,0];q.order=[];save();render()}}
  else if(b.id==="check")check();
  else if(b.id==="play"){var sp=$("splash");sp.classList.add("gone");$("app").inert=false;setTimeout(function(){sp.hidden=true;drawFace()},380);if(!S.seenHow)openHow()}
  else if(b.id==="guide"){S.guide=!S.guide;var c=G.z[G.zi];if(S.guide&&c.g.length&&!c.done)G.guided=true;save();render()}
  else if(b.id==="share")openShare();
  else if(b.id==="again"){practice=newGame(0,Math.floor(Math.random()*2e9)+1,true);render();window.scrollTo(0,0)}
  else if(b.id==="toPractice")setView("practice");
  else if(b.id==="toBonus")setView("bonus");
  else if(b.id==="toToday")setView("daily");
  else if(b.id==="shPic")sharePicture();
  else if(b.id==="shSave")downloadPicture();
  else if(b.id==="shText")copyText(sheetTxt,"Result copied. Paste it anywhere.");
  else if(b.id==="shClose")$("sheet").hidden=true;
  else if(b.id==="mPractice")setView(view==="daily"?"practice":"daily");
  else if(b.id==="bStats"||b.id==="bHow"||b.id==="howOk"||b.id==="howClose"){
    var isStats=b.id==="bStats",p=$(isStats?"statsPanel":"howCard");
    if(isStats){p.hidden=!p.hidden;if(!p.hidden)window.scrollTo({top:0,behavior:calm()?"auto":"smooth"})}
    else if(b.id==="bHow")openHow();
    else closeHow();
    $("bStats").setAttribute("aria-pressed",!$("statsPanel").hidden);
  }
});
/* The how-to is a pop-up over the face: it never pushes the board down. */
function openHow(){
  var n=S.daily.z[0].d;$("howTaps").textContent=n+" taps";
  $("statsPanel").hidden=true;$("bStats").setAttribute("aria-pressed",false);
  $("howCard").hidden=false;$("bHow").setAttribute("aria-pressed",true);
  try{$("howOk").focus({preventScroll:true})}catch(e){}
}
function closeHow(){
  $("howCard").hidden=true;$("bHow").setAttribute("aria-pressed",false);
  if(!S.seenHow){S.seenHow=true;save()}
}
$("howCard").addEventListener("click",function(e){if(e.target===this)closeHow()});
$("sheet").addEventListener("click",function(e){if(e.target===this)this.hidden=true});
document.addEventListener("keydown",function(e){if(e.key==="Escape"){$("sheet").hidden=true;if(!$("howCard").hidden)closeHow()}});

if(/[?&]test\b/.test(location.search))window.__glam={VS:function(){return VS},shopFor:shopFor,shopHTML:function(){return shopHTML()},shareText:function(){return shareText()},pctSum:pctSum,FACES:FACES,prepFace:prepFace,paintFace:paintFace,faceIndex:faceIndex,rightState:rightState,makeLook:makeLook,sideState:sideState,newGame:newGame,S:function(){return S},SKINS:SKINS,ZONES:ZONES,mix:mix,score:score,deckFor:deckFor,dailyRecipe:dailyRecipe};
/* ============ start ============ */
render();
(function(){
  var dg=S.daily,st=liveStreak(),started=dg.z.some(function(z){return z.g.length});
  $("spMark").innerHTML=markSVG();
  $("spMeta").textContent="No. "+dg.day+" · "+new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"});
  $("play").textContent=dg.done?"See today's look":started?"Keep going":"Play";
  $("spStreak").textContent=st>0?"🔥 "+st+"-day streak":"";
  $("app").inert=true;
  /* a challenge link for a past look goes straight to the challenge */
  if(view==="challenge"){$("splash").hidden=true;$("app").inert=false;if(!S.seenHow)openHow()}
})();
/* Offline play once hosted on https. Skipped quietly inside previews. */
try{if("serviceWorker" in navigator&&(location.protocol==="https:"||window.isSecureContext)&&!framed())navigator.serviceWorker.register("sw.js").catch(function(){})}catch(e){}
})();
