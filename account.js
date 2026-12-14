/* Optional account. Guest play never waits on this file: if the server is
   missing, every call fails quietly and the game stays on localStorage. */
(function(){
"use strict";
var me=null,historyRows=[],syncing=false,pending=null;

function $(id){return document.getElementById(id)}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}

function api(path,opt){
  opt=opt||{};
  opt.credentials="include";
  opt.cache="no-store";
  opt.headers=Object.assign({"accept":"application/json"},opt.headers||{});
  return fetch(path,opt).then(function(res){
    return res.json().catch(function(){return {}}).then(function(body){
      if(!res.ok)throw new Error(body.error||body.message||"Could not reach your account.");
      return body;
    });
  });
}

function paintChip(){
  var b=$("bAccount");if(!b)return;
  if(me){
    b.textContent="You";
    b.setAttribute("aria-label","Your account, "+(me.email||me.name||"signed in"));
  }else{
    b.textContent="Sign in";
    b.setAttribute("aria-label","Sign in to save your streak");
  }
}

function paintStats(){
  var note=$("saveNote"),line=$("acctLine"),block=$("historyBlock"),list=$("historyList");
  if(!note)return;
  if(!me){
    note.textContent="Daily looks only (practice doesn't count). Saved on this device.";
    if(line)line.hidden=true;
    if(block)block.hidden=true;
    return;
  }
  note.textContent="Daily looks only (practice doesn't count). Saved to your account.";
  if(line){
    var snap=window.glamSnapshot?window.glamSnapshot():null;
    var played=snap&&snap.stats?snap.stats.played:0;
    var wins=0;
    if(snap&&snap.stats&&snap.stats.dist)snap.stats.dist.forEach(function(n,i){if(i>0)wins+=n});
    var rate=played?Math.round(wins/played*100):0;
    line.hidden=false;
    line.textContent=me.email+" · win rate "+rate+"% ("+wins+" of "+played+" looks kept the streak).";
  }
  if(block&&list){
    if(!historyRows.length){block.hidden=true;return}
    block.hidden=false;
    list.innerHTML=historyRows.slice(0,12).map(function(row){
      return '<div class="try"><span class="k">'+row.day+'</span><span class="sw" aria-hidden="true"></span><span class="pct">'+row.stars+' ★</span></div>';
    }).join("");
  }
}

function paintEnd(){
  var card=$("endCard");if(!card||card.hidden)return;
  var old=card.querySelector(".saveprompt");if(old)old.remove();
  if(me){
    var saved=document.createElement("p");
    saved.className="fine saveprompt";
    saved.textContent="Saved to your account.";
    card.appendChild(saved);
    return;
  }
  var box=document.createElement("div");
  box.className="bonusbox saveprompt";
  box.innerHTML='<b>Save your streak</b><span>Sign in and it follows you to your other devices. You can keep playing without an account.</span><button class="ghost" id="openAccount" type="button">Save your streak</button>';
  card.appendChild(box);
}

function showErr(msg){
  var el=$("acctErr");if(!el)return;
  el.hidden=!msg;el.textContent=msg||"";
}

function openAccount(){
  var card=$("accountCard");if(!card)return;
  card.hidden=false;
  $("bAccount").setAttribute("aria-pressed","true");
  var signed=!!me;
  $("acctForm").hidden=signed;
  $("acctSigned").hidden=!signed;
  $("acctTitle").textContent=signed?"Your account":"Save your streak";
  if(signed)$("acctWho").textContent=me.email||me.name;
  showErr("");
  if(!signed){try{$("acctEmail").focus()}catch(e){}}
}

function closeAccount(){
  $("accountCard").hidden=true;
  $("bAccount").setAttribute("aria-pressed","false");
}

function apply(rec){
  if(rec&&rec.history)historyRows=rec.history;
  if(rec&&rec.user)me=rec.user;
  if(window.glamApplyServer)window.glamApplyServer(rec);
  paintChip();paintStats();paintEnd();
}

function sync(snap){
  if(!me||!snap)return Promise.resolve();
  if(syncing){pending=snap;return Promise.resolve()}
  syncing=true;
  return api("/api/sync",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    today:snap.today,
    legacy:{importId:snap.importId,stats:snap.stats,badges:snap.badges||{}},
    result:snap.result
  })}).then(function(rec){
    apply(rec);
  }).catch(function(){}).then(function(){
    syncing=false;
    var next=pending;pending=null;
    if(next)return sync(next);
  });
}

function sign(path,email,password){
  showErr("");
  return api(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    email:email,password:password,name:email.split("@")[0]||"Player",callbackURL:"/"
  })}).then(function(body){
    me={id:body.user&&body.user.id,email:body.user&&body.user.email,name:body.user&&body.user.name};
    var snap=window.glamSnapshot?window.glamSnapshot():null;
    return sync(snap).then(function(){closeAccount()});
  }).catch(function(err){
    showErr(err.message||"Could not sign in.");
  });
}

window.glamAccount={
  onLocalSave:function(snap){if(me&&snap&&snap.result)sync(snap)},
  onStats:paintStats,
  onEnd:paintEnd
};

document.addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b)return;
  if(b.id==="bAccount"||b.id==="openAccount"){openAccount();return}
  if(b.id==="acctClose"){closeAccount();return}
  if(b.id==="acctUp"){
    e.preventDefault();
    sign("/api/auth/sign-up/email",$("acctEmail").value.trim(),$("acctPassword").value);
    return;
  }
  if(b.id==="acctOut"){
    api("/api/auth/sign-out",{method:"POST"}).catch(function(){}).then(function(){
      me=null;historyRows=[];paintChip();paintStats();paintEnd();closeAccount();
    });
  }
  if(b.dataset&&b.dataset.broker){
    api("/api/auth/sign-in/oauth2",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
      providerId:b.dataset.broker,callbackURL:location.pathname||"/"
    })}).then(function(body){if(body.url)location.href=body.url}).catch(function(err){showErr(err.message)});
  }
});
$("accountCard").addEventListener("click",function(e){if(e.target===this)closeAccount()});
$("acctForm").addEventListener("submit",function(e){
  e.preventDefault();
  sign("/api/auth/sign-in/email",$("acctEmail").value.trim(),$("acctPassword").value);
});

paintChip();
paintEnd();
api("/api/me").then(function(body){
  var brokers=$("acctBrokers");
  (body.providers||[]).forEach(function(p){
    if(p.id==="email"||!brokers)return;
    var row=document.createElement("div");
    row.className="row";
    row.innerHTML='<button class="ghost" type="button" data-broker="'+esc(p.id)+'">Continue with '+esc(p.label)+'</button>';
    brokers.appendChild(row);
  });
  if(body.user){
    me=body.user;
    paintChip();
    var snap=window.glamSnapshot?window.glamSnapshot():null;
    return sync(snap);
  }
}).catch(function(){});
})();
