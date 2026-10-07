const path=require('node:path');
const source=process.argv[2] || 'outputs/gridlock/src';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({console});
vm.runInContext('let seed=731;Math.random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296)',context);
for(const f of ['net','ped','veh','ctl','sim'])vm.runInContext(fs.readFileSync(path.join(source,f+'.js'),'utf8'),context,{filename:f+'.js'});
const {GridlockSim:S,GridlockNet:N,GridlockCtl:C,GridlockVeh:V,GridlockPed:P}=context;
let passed=0;function test(name,fn){fn();passed++;console.log('PASS',name);}
const sim=S.createSim({rows:4,cols:4,density:1,demand:.8,pedTraffic:.4});
test('protected turns change actual stages and persist through rebuilding',()=>{
 const n=sim.net.nodes.find(n=>n.vehStages===4);assert(n);S.setNodeProtected(sim,n,false);assert.equal(n.vehStages,2);S.setNodeProtected(sim,n,true);assert.equal(n.vehStages,4);
 S.setProtected(sim,false);S.setMode(sim,'coordinated');S.rebuild(sim);assert(sim.net.nodes.every(n=>!n.protectedTurns&&n.vehStages<=2&&n.mode==='coordinated'));assert.equal(sim.mode,'coordinated');
});
test('fixed signals hold green until their configured duration',()=>{
 S.setMode(sim,'fixed');const n=sim.net.nodes[0];n.pedCalls=0;n.lastPed=sim.time;n.stage=0;n.sKind='veh';n.tKind='grn';n.pT=8;n.demand.fill(0);const max=Math.max(8,Math.round(sim.cycle/n.vehStages-C.YELLOW-C.ALLRED));
 C.stepSignals(sim,0.1);assert.equal(n.tKind,'grn');n.pT=max;C.stepSignals(sim,0.1);assert.equal(n.tKind,'yel');
});
test('ambulance spawn has valid map coordinates and obeys conflicts',()=>{
 const v=S.sendAmbulance(sim);assert(v&&v.em);for(const key of ['x','y','rx','ry','v','s'])assert(Number.isFinite(v[key]));assert(v.leg.target);const n=v.leg.target;v.s=v.leg.exitS-40;V.sample(v);C.stepSignals(sim,.1);assert(n.preempt);assert(n.pSoft>0);n.pSoft=0;assert.equal(C.movementState(n,v.mvId),'g');assert(n.movements.filter(m=>m.ring!==n.pRing||m.axis!==n.pAxis).every(m=>C.movementState(n,m.id)==='r'));sim.cfg.preemption=false;C.stepSignals(sim,0);assert.equal(n.preempt,0);sim.cfg.preemption=true;
});
test('turn on red requires a complete stop and yields to the pedestrian phase',()=>{
 const n=sim.net.nodes.find(n=>n.movements.some(m=>m.m==='R'));const mv=n.movements.find(m=>m.m==='R');const leg={target:n,arriveArm:mv.arm,exitS:100};const v={leg,mvId:mv.id,s:95,v:20,stoppedT:0};const old=sim.vehicles;sim.vehicles=[v];n.preempt=0;n.sKind='veh';n.stage=(n.stageOf[mv.id]+1)%n.vehStages;n.tKind='grn';sim.pedCells={};assert.equal(C.exitState(sim,v),'r');v.v=0;v.stoppedT=1;assert.equal(C.exitState(sim,v),'g');n.sKind='ped';assert.equal(C.exitState(sim,v),'r');sim.vehicles=old;
});
test('yellow lights brake distant vehicles and let committed vehicles clear',()=>{
 const s=S.createSim({rows:3,cols:3,density:1,pedTraffic:0,rtor:false,preemption:false});const leg=s.gateLegs[0].leg;
 function scenario(gap,speed){s.vehicles=[];const v=V.newVehicle(s,leg,{s:leg.exitS-gap,v:speed,vmax:200});V.assignNext(s,v);s.vehicles=[v];const n=leg.target;n.stage=n.stageOf[v.mvId];n.tKind='yel';n.sKind='veh';V.stepVehicles(s,1/30);return v;}
 assert(scenario(60,15).v<15);assert(scenario(10,60).v>=60);
});
test('red lights stop overshoots, including ambulances with priority off',()=>{
 const s=S.createSim({rows:3,cols:3,density:1,pedTraffic:0,rtor:false,preemption:false});const leg=s.gateLegs[0].leg;
 for(const em of [false,true]){const v=V.newVehicle(s,leg,{s:leg.exitS-2,v:120,vmax:140,em});V.assignNext(s,v);s.vehicles=[v];leg.target.tKind='clr';leg.target.sKind='veh';V.stepVehicles(s,1/30);assert.equal(v.leg,leg);assert(v.s<leg.exitS);assert.equal(v.v,0);}
});
test('lane incidents are distinct and clearing restores every vehicle',()=>{
 S.warmup(sim,15);const count=sim.vehicles.length;assert(count>1);const a=S.dropIncident(sim),b=S.dropIncident(sim);assert(a&&b&&a.id!==b.id&&!a.em&&!b.em);assert.equal(S.clearIncidents(sim),2);assert(sim.vehicles.every(v=>v.incident===0));
});
test('changing a road class keeps unaffected traffic and closes/reopens cleanly',()=>{
 const e=[...sim.net.edges.values()][0],a=sim.net.nodeMap.get(e.a),b=sim.net.nodeMap.get(e.b);const before=sim.vehicles.length;S.setRoadClass(sim,a,b,3);assert.equal(sim.net.edges.get(N.ekey(a,b)).lanes,3);assert(sim.vehicles.length>0&&sim.vehicles.length<=before);
 S.setRoadOpen(sim,a,b,false);assert(!sim.net.edges.has(N.ekey(a,b)));for(let i=0;i<120;i++)S.step(sim,1/30);
 S.setRoadOpen(sim,a,b,true,2);assert.equal(sim.net.edges.get(N.ekey(a,b)).lanes,2);assert(sim.net.nodes.every(n=>n.mode===sim.mode));
});
test('closing a road keeps adjacent streets and does not create entry lanes on the closure',()=>{
 const s=S.createSim({rows:3,cols:3,density:1,pedTraffic:0});const a=s.net.nodeMap.get('0,0'),b=s.net.nodeMap.get('0,1');S.setRoadOpen(s,a,b,false);assert.equal(s.net.nodes.length,9);assert(!a.app.E);assert(!b.app.W);assert(!s.net.gates.some(g=>(g.node===a&&g.arm==='E')||(g.node===b&&g.arm==='W')));assert(a.movements.length>0);S.setRoadOpen(s,a,b,true,2);assert.equal(s.net.nodes.length,9);
 const mid=s.net.nodeMap.get('1,1'),north=s.net.nodeMap.get('0,1'),south=s.net.nodeMap.get('2,1'),east=s.net.nodeMap.get('1,2');S.setRoadOpen(s,mid,north,false);S.setRoadOpen(s,mid,south,false);S.setRoadOpen(s,mid,east,false);assert(mid.active);assert(mid.movements.some(m=>m.m==='U'));for(let i=0;i<300;i++)S.step(s,1/30);
});
test('empty gate occupancy is cleared after a vehicle leaves',()=>{
 const g=sim.gateLegs[0];g.leg.cars=[{s:0}];const old=sim.vehicles;sim.vehicles=[];V.groupCars(sim);assert.equal(g.leg.cars.length,0);sim.vehicles=old;
});
test('path transitions stay in the selected lane',()=>{
 const n=sim.net.nodes.find(n=>n.movements.some(m=>m.m==='T'&&n.app[m.arm].lanes>1));assert(n);const mv=n.movements.find(m=>m.m==='T'&&n.app[m.arm].lanes>1);const expected=N.arrivePt(n,mv.arm,0,n.rad),leg=V.outboundLeg(sim,n,mv,0);assert.equal(leg.pts[0].x,expected.x);assert.equal(leg.pts[0].y,expected.y);
});
test('pedestrians wait for crossing phase and population respects the cap',()=>{
 const n=sim.net.nodes[0],arm=n.arms.find(a=>!n.app[a].virtual);const p=P.spawnAt(sim,n,arm);n.sKind='veh';n.tKind='grn';P.stepPeds(sim,.1);assert.equal(p.phase,'wait');n.sKind='ped';n.tKind='grn';n.preempt=0;P.stepPeds(sim,.1);assert.equal(p.phase,'walk');sim.cfg.pedMax=sim.peds.length;const max=sim.peds.length;for(let i=0;i<60;i++)P.stepPeds(sim,1/30);assert(sim.peds.length<=max);
});
test('all network sizes, modes and density limits remain finite over time',()=>{
 for(const [rows,cols] of [[3,3],[4,4],[5,6],[6,8],[7,9]])for(const density of [.55,1]){
  const s=S.createSim({rows,cols,density,demand:1.5,pedTraffic:1.5,pedMax:35});
  for(const mode of ['fixed','actuated','coordinated']){S.setMode(s,mode);for(let i=0;i<450;i++)S.step(s,1/30);for(const n of s.net.nodes)assert(n.stages[n.stage]);for(const v of s.vehicles)for(const k of ['s','x','y','rx','ry','v'])assert(Number.isFinite(v[k]),`${rows}x${cols} ${mode} ${k}`);assert(s.peds.length<=35);}
  assert(s.time>44);assert(S.metrics(s).speed>=0);
 }
});
console.log(`${passed} regression checks passed`);
