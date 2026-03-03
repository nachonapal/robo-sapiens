import { useState, useEffect, useRef } from "react";

// Fonts
const _fl = document.createElement("link");
_fl.rel = "stylesheet";
_fl.href = "https://fonts.googleapis.com/css2?family=Orbitron:wght@400;600;700;900&family=JetBrains+Mono:ital,wght@0,300;0,400;0,700;1,300&display=swap";
document.head.appendChild(_fl);

// ── CSS ─────────────────────────────────────────────────────
const STYLES = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  --black:#06080A; --deep:#0A0D10; --panel:#0D1117; --card:#111820;
  --border:#1A2535; --border2:#243040; --text:#8BA8C4; --text2:#C9D9E8; --muted:#3A5068;
  --acid:#F0FF44; --cyan:#00FFDD; --magenta:#FF2D78; --orange:#FF8C00;
  --purple:#9D4EDD; --red:#FF3355; --green:#39FF14;
  --fd:'Orbitron',monospace; --fm:'JetBrains Mono',monospace;
}
html,body,#root{height:100%;background:var(--black);color:var(--text2);font-family:var(--fm);overflow:hidden;}
::-webkit-scrollbar{width:3px;height:3px;}
::-webkit-scrollbar-thumb{background:var(--border2);}

.crt{position:fixed;inset:0;pointer-events:none;z-index:9999;
  background:repeating-linear-gradient(0deg,rgba(0,0,0,0.06) 0px,rgba(0,0,0,0.06) 1px,transparent 1px,transparent 3px);
  animation:flicker 10s ease-in-out infinite;}
@keyframes flicker{0%,100%{opacity:1}93%{opacity:1}94%{opacity:.96}95%{opacity:1}}

.gridbg{position:fixed;inset:0;pointer-events:none;z-index:0;
  background-image:linear-gradient(rgba(240,255,68,.022) 1px,transparent 1px),linear-gradient(90deg,rgba(240,255,68,.022) 1px,transparent 1px);
  background-size:48px 48px;}

.app{display:grid;grid-template-columns:60px 1fr;grid-template-rows:48px 1fr;height:100vh;position:relative;z-index:1;}

/* Topbar */
.topbar{grid-column:1/-1;background:rgba(10,13,16,.97);border-bottom:1px solid var(--acid);
  display:flex;align-items:center;padding:0 16px;gap:18px;position:relative;z-index:100;
  box-shadow:0 0 20px rgba(240,255,68,.12);}
.tlogo{font-family:var(--fd);font-size:12px;font-weight:900;color:var(--acid);letter-spacing:3px;
  text-shadow:0 0 20px rgba(240,255,68,.8),0 0 40px rgba(240,255,68,.4);}
.tdiv{width:1px;height:22px;background:var(--border2);}
.tstat{display:flex;flex-direction:column;gap:1px;}
.tstat-l{font-size:7px;color:var(--muted);letter-spacing:2px;text-transform:uppercase;}
.tstat-v{font-size:12px;color:var(--text2);font-weight:700;}
.tstat-v.live{color:var(--green);animation:blink 2s ease-in-out infinite;}
.tstat-v.warn{color:var(--acid);animation:blink 1.2s ease-in-out infinite;}
@keyframes blink{0%,100%{opacity:1}50%{opacity:.45}}
.tclock{margin-left:auto;font-size:11px;color:var(--muted);}
.odot{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 8px var(--green);animation:blink 2s ease-in-out infinite;}

/* Sidebar */
.sidebar{background:rgba(10,13,16,.98);border-right:1px solid var(--border);
  display:flex;flex-direction:column;align-items:center;padding:10px 0;gap:2px;}
.nb{width:50px;height:50px;border:1px solid transparent;background:none;cursor:pointer;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
  transition:all .2s;color:var(--muted);font-family:var(--fm);position:relative;}
.nb:hover{color:var(--acid);border-color:rgba(240,255,68,.2);background:rgba(240,255,68,.05);}
.nb.on{color:var(--acid);border-color:rgba(240,255,68,.4);background:rgba(240,255,68,.08);
  box-shadow:0 0 12px rgba(240,255,68,.15);}
.nb.on::before{content:'';position:absolute;left:-1px;top:20%;bottom:20%;width:2px;
  background:var(--acid);box-shadow:0 0 8px var(--acid);}
.ni{font-size:15px;}.nl{font-size:6px;letter-spacing:1px;text-transform:uppercase;}
.nbadge{position:absolute;top:3px;right:3px;width:13px;height:13px;border-radius:50%;
  background:var(--magenta);color:#fff;font-size:7px;display:flex;align-items:center;
  justify-content:center;font-weight:700;box-shadow:0 0 6px var(--magenta);}

/* Main */
.main{overflow:hidden;position:relative;}
.view{position:absolute;inset:0;overflow-y:auto;padding:18px;animation:vin .25s ease;}
@keyframes vin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}

/* Headers */
.sh{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:18px;}
.st{font-family:var(--fd);font-size:15px;font-weight:900;color:var(--acid);letter-spacing:2px;
  text-transform:uppercase;text-shadow:0 0 20px rgba(240,255,68,.5);}
.ss{font-size:10px;color:var(--muted);letter-spacing:.8px;margin-top:3px;}

/* Panel */
.panel{background:rgba(13,17,23,.9);border:1px solid var(--border);position:relative;overflow:hidden;}
.panel::before{content:'';position:absolute;top:0;left:0;right:0;height:1px;
  background:linear-gradient(90deg,transparent,var(--acid),transparent);opacity:.35;}
.ph{padding:10px 14px;border-bottom:1px solid var(--border);
  display:flex;align-items:center;justify-content:space-between;
  font-family:var(--fd);font-size:8px;letter-spacing:2px;color:var(--muted);text-transform:uppercase;}
.ph span{color:var(--text2);font-size:11px;letter-spacing:0;font-family:var(--fm);}

/* Stats */
.sgrid{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:16px;}
.sc{padding:12px 14px;border:1px solid var(--border);background:rgba(13,17,23,.8);position:relative;overflow:hidden;}
.sc::after{content:'';position:absolute;bottom:0;left:0;right:0;height:2px;}
.sc.acid::after{background:var(--acid);box-shadow:0 0 8px var(--acid);}
.sc.cyan::after{background:var(--cyan);box-shadow:0 0 8px var(--cyan);}
.sc.mag::after{background:var(--magenta);box-shadow:0 0 8px var(--magenta);}
.sc.org::after{background:var(--orange);box-shadow:0 0 8px var(--orange);}
.sc.grn::after{background:var(--green);box-shadow:0 0 8px var(--green);}
.sl{font-size:7px;color:var(--muted);letter-spacing:2px;text-transform:uppercase;margin-bottom:6px;}
.sv{font-family:var(--fd);font-size:26px;font-weight:900;color:#fff;line-height:1;margin-bottom:3px;}
.sd{font-size:9px;color:var(--muted);}

/* Buttons */
.btn{display:inline-flex;align-items:center;gap:5px;padding:7px 14px;font-family:var(--fm);
  font-size:10px;cursor:pointer;border:1px solid;transition:all .15s;letter-spacing:.5px;text-transform:uppercase;font-weight:700;}
.ba{background:var(--acid);color:var(--black);border-color:var(--acid);box-shadow:0 0 10px rgba(240,255,68,.4);}
.ba:hover{box-shadow:0 0 20px rgba(240,255,68,.7);background:#f5ff66;}
.bg{background:transparent;color:var(--text);border-color:var(--border2);}
.bg:hover{color:var(--acid);border-color:var(--acid);background:rgba(240,255,68,.05);}
.bc{background:rgba(0,255,221,.1);color:var(--cyan);border-color:rgba(0,255,221,.4);}
.bc:hover{background:rgba(0,255,221,.2);}
.bd{background:rgba(255,51,85,.1);color:var(--red);border-color:rgba(255,51,85,.4);}
.bd:hover{background:rgba(255,51,85,.2);}
.bsm{padding:4px 9px;font-size:9px;}

/* Badge */
.badge{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;font-size:8px;letter-spacing:1px;text-transform:uppercase;font-weight:700;border:1px solid;}
.brun{color:var(--green);border-color:rgba(57,255,20,.3);background:rgba(57,255,20,.07);}
.bgate{color:var(--acid);border-color:rgba(240,255,68,.3);background:rgba(240,255,68,.07);animation:blink 1.5s ease-in-out infinite;}
.bdone{color:var(--muted);border-color:var(--border);}
.berr{color:var(--red);border-color:rgba(255,51,85,.3);background:rgba(255,51,85,.07);}
.bidle{color:var(--cyan);border-color:rgba(0,255,221,.3);background:rgba(0,255,221,.05);}

/* Floor */
.floor-wrap{overflow-x:auto;padding-bottom:6px;}
.floor{display:flex;align-items:center;gap:0;padding:24px 16px;min-width:max-content;}
.beam{width:30px;height:2px;position:relative;flex-shrink:0;margin-bottom:28px;overflow:visible;}
.beam-line{position:absolute;inset:0;background:var(--border2);}
.beam-line.act{background:rgba(240,255,68,.25);}
.beam-pulse{position:absolute;top:0;height:100%;width:18px;
  background:linear-gradient(90deg,transparent,var(--acid),transparent);
  animation:bf 1.4s linear infinite;}
@keyframes bf{from{left:-18px}to{left:100%}}

.anw{display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;}
.an{width:58px;height:58px;position:relative;display:grid;place-items:center;
  clip-path:polygon(50% 0%,95% 25%,95% 75%,50% 100%,5% 75%,5% 25%);
  transition:all .3s;font-size:20px;}
.an.idle{background:rgba(26,37,53,.9);}
.an.done{background:rgba(57,255,20,.1);}
.an.act{background:rgba(240,255,68,.14);animation:nact 2s ease-in-out infinite;}
.an.gate{background:rgba(240,255,68,.2);animation:ngate 1s ease-in-out infinite;}
.an.err{background:rgba(255,51,85,.14);}
@keyframes nact{0%,100%{filter:brightness(1)}50%{filter:brightness(1.4)}}
@keyframes ngate{0%,100%{filter:brightness(1)}50%{filter:brightness(1.6)}}
.an::before{content:'';position:absolute;inset:-3px;
  clip-path:polygon(50% 0%,95% 25%,95% 75%,50% 100%,5% 75%,5% 25%);z-index:-1;}
.an.idle::before{background:var(--border);}
.an.done::before{background:var(--green);box-shadow:0 0 10px rgba(57,255,20,.5);}
.an.act::before{background:var(--acid);box-shadow:0 0 18px rgba(240,255,68,.6);}
.an.gate::before{background:var(--acid);box-shadow:0 0 16px rgba(240,255,68,.9);}
.an.err::before{background:var(--red);box-shadow:0 0 10px rgba(255,51,85,.5);}
.nl2{font-family:var(--fd);font-size:7px;letter-spacing:.8px;text-transform:uppercase;text-align:center;max-width:66px;line-height:1.4;}
.nl2.act{color:var(--acid);text-shadow:0 0 8px rgba(240,255,68,.8);}
.nl2.done{color:var(--green);}
.nl2.idle{color:var(--muted);}
.nl2.gate{color:var(--acid);}

/* Gate */
.gc{border:1px solid rgba(240,255,68,.4);background:rgba(240,255,68,.04);padding:18px;position:relative;overflow:hidden;margin-bottom:14px;}
.gc::before{content:'';position:absolute;top:0;left:0;right:0;height:2px;background:var(--acid);box-shadow:0 0 12px var(--acid);}
.gt{font-family:var(--fd);font-size:13px;font-weight:900;color:var(--acid);letter-spacing:2px;margin-bottom:5px;}
.gm{font-size:9px;color:var(--muted);margin-bottom:12px;letter-spacing:.5px;}
.gb{font-size:11px;color:var(--text2);line-height:1.7;background:rgba(0,0,0,.35);padding:12px;border-left:2px solid var(--acid);margin-bottom:14px;font-family:var(--fm);white-space:pre-wrap;}
.ga{display:flex;gap:8px;}

/* Terminal */
.term{background:#000;border:1px solid var(--border2);font-family:var(--fm);font-size:10px;padding:10px;overflow-y:auto;position:relative;}
.term::before{content:'// LIVE LOG STREAM';display:block;font-family:var(--fd);font-size:7px;color:var(--muted);letter-spacing:3px;margin-bottom:8px;padding-bottom:7px;border-bottom:1px solid var(--border);}
.ll{display:flex;gap:7px;line-height:1.7;padding:1px 0;}
.lts{color:#334455;min-width:65px;flex-shrink:0;}
.lag{min-width:95px;flex-shrink:0;}
.lm{flex:1;}
.linfo .lag{color:var(--cyan);}
.lsuccess .lag{color:var(--green);} .lsuccess .lm{color:var(--green);}
.lwarning .lag{color:var(--acid);}  .lwarning .lm{color:var(--acid);}
.lgate .lag{color:var(--magenta);} .lgate .lm{color:var(--magenta);font-weight:700;}
.lerror .lag{color:var(--red);}    .lerror .lm{color:var(--red);}
.cur{display:inline-block;width:7px;height:12px;background:var(--acid);animation:bc 1s step-end infinite;vertical-align:middle;}
@keyframes bc{0%,100%{opacity:1}50%{opacity:0}}

/* Artifacts */
.agrid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
.acard{padding:14px;border:1px solid var(--border);background:rgba(13,17,23,.8);cursor:pointer;transition:all .2s;position:relative;overflow:hidden;}
.acard:hover{border-color:var(--cyan);transform:translateY(-2px);background:rgba(0,255,221,.03);}
.acard::after{content:'';position:absolute;bottom:0;left:0;right:0;height:1px;background:var(--border2);transition:background .2s;}
.acard:hover::after{background:var(--cyan);box-shadow:0 0 6px var(--cyan);}
.aty{font-size:7px;color:var(--muted);letter-spacing:2px;text-transform:uppercase;margin-bottom:6px;}
.anm{font-family:var(--fd);font-size:10px;color:var(--text2);font-weight:700;letter-spacing:.8px;margin-bottom:5px;line-height:1.4;}
.aag{color:var(--cyan);font-size:9px;}
.apre{margin-top:8px;padding:8px;background:rgba(0,0,0,.4);font-size:9px;color:var(--muted);line-height:1.6;border-left:1px solid var(--border2);white-space:pre-wrap;max-height:70px;overflow:hidden;}
.amet{display:flex;justify-content:space-between;font-size:9px;color:var(--muted);margin-top:8px;}

/* Config */
.cgrid{display:grid;grid-template-columns:1fr 1fr;gap:16px;}
.pitem{display:flex;align-items:center;gap:10px;padding:9px 12px;border:1px solid var(--border);background:rgba(13,17,23,.8);cursor:grab;transition:all .2s;}
.pitem:hover{border-color:var(--border2);}
.pitem.drag-f{opacity:.3;cursor:grabbing;}
.pitem.drag-t{border-color:var(--cyan);background:rgba(0,255,221,.05);}
.pn{font-family:var(--fd);font-size:9px;letter-spacing:1px;flex:1;}
.pg{font-size:8px;color:var(--muted);text-transform:uppercase;letter-spacing:1px;}
.tog{width:30px;height:14px;position:relative;cursor:pointer;border:1px solid;transition:all .2s;}
.tog.on{background:rgba(240,255,68,.2);border-color:var(--acid);}
.tog.off{background:rgba(26,37,53,.5);border-color:var(--border2);}
.tog::after{content:'';position:absolute;top:2px;width:8px;height:8px;transition:left .2s;}
.tog.on::after{left:18px;background:var(--acid);}
.tog.off::after{left:2px;background:var(--muted);}

/* Submit */
.slayout{display:grid;grid-template-columns:1fr 280px;gap:16px;align-items:start;}
.ita{width:100%;min-height:130px;background:rgba(0,0,0,.5);border:1px solid var(--border2);
  color:var(--text2);padding:14px;font-family:var(--fm);font-size:12px;resize:vertical;outline:none;line-height:1.7;transition:border-color .2s;}
.ita:focus{border-color:var(--acid);box-shadow:0 0 0 1px rgba(240,255,68,.2);}
.ita::placeholder{color:var(--muted);}
.mgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px;}
.mopt{padding:9px;border:1px solid var(--border2);cursor:pointer;transition:all .15s;text-align:center;font-size:9px;text-transform:uppercase;letter-spacing:1px;}
.mopt:hover{border-color:var(--border);color:var(--text2);}
.mopt.sel{border-color:var(--acid);color:var(--acid);background:rgba(240,255,68,.06);}
.mopt-i{font-size:14px;display:block;margin-bottom:3px;}

/* Products */
.ptable{width:100%;}
.prow{display:grid;grid-template-columns:1fr 130px 110px 70px 80px;padding:12px 14px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .1s;align-items:center;}
.prow:hover{background:rgba(240,255,68,.03);}
.prow.head{font-size:7px;color:var(--muted);letter-spacing:2px;text-transform:uppercase;cursor:default;background:transparent!important;padding-top:7px;padding-bottom:7px;}
.pname{font-family:var(--fd);font-size:11px;color:var(--text2);font-weight:700;letter-spacing:.8px;margin-bottom:2px;}
.pidea{font-size:9px;color:var(--muted);}
.prog{height:2px;background:var(--border);margin-top:5px;}
.progf{height:100%;background:var(--acid);box-shadow:0 0 5px rgba(240,255,68,.5);transition:width .5s;}

/* Modal */
.moverlay{position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:1000;display:flex;align-items:center;justify-content:center;padding:40px;backdrop-filter:blur(4px);}
.modal{background:var(--panel);border:1px solid var(--acid);box-shadow:0 0 40px rgba(240,255,68,.2);max-width:780px;width:100%;max-height:80vh;display:flex;flex-direction:column;}
.mhead{padding:14px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;}
.mbody{overflow-y:auto;padding:18px;flex:1;}
.mcode{font-family:var(--fm);font-size:10px;color:var(--text2);line-height:1.8;white-space:pre-wrap;}
`;
const styleEl = document.createElement("style");
styleEl.textContent = STYLES;
document.head.appendChild(styleEl);

// ── Data ──────────────────────────────────────────────────────
const INIT_AGENTS = [
  {id:"visionary",     label:"Visionary",    icon:"🔭",group:"DISCOVERY", color:"#F0FF44",enabled:true},
  {id:"architect",     label:"Architect",    icon:"📐",group:"DESIGN",    color:"#00FFDD",enabled:true},
  {id:"backend_dev",   label:"Backend",      icon:"⚙️", group:"BUILD",     color:"#39FF14",enabled:true},
  {id:"frontend_dev",  label:"Frontend",     icon:"🖥", group:"BUILD",     color:"#39FF14",enabled:true},
  {id:"qa",            label:"QA",           icon:"🔬",group:"QUALITY",   color:"#FF8C00",enabled:true},
  {id:"security",      label:"Security",     icon:"🛡", group:"QUALITY",   color:"#FF8C00",enabled:true},
  {id:"devops",        label:"DevOps",       icon:"🚀",group:"DEPLOY",    color:"#FF2D78",enabled:true},
  {id:"product",       label:"Product",      icon:"📋",group:"PLANNING",  color:"#9D4EDD",enabled:true},
  {id:"copywriter",    label:"Copywriter",   icon:"✍️", group:"GTM",       color:"#00FFDD",enabled:true},
  {id:"marketing",     label:"Marketing",    icon:"📡",group:"GTM",       color:"#00FFDD",enabled:true},
  {id:"sales",         label:"Sales",        icon:"💰",group:"GTM",       color:"#00FFDD",enabled:true},
  {id:"budget_mgr",    label:"Budget",       icon:"📊",group:"OPS",       color:"#FF8C00",enabled:true},
  {id:"accountant",    label:"Accountant",   icon:"🧾",group:"OPS",       color:"#FF8C00",enabled:true},
  {id:"lawyer",        label:"Lawyer",       icon:"⚖️", group:"OPS",       color:"#FF8C00",enabled:true},
];
const PRODUCTS = [
  {id:"p1",name:"FitCoach AI", idea:"AI-powered personalized fitness coaching",status:"running",idx:8, prog:57,  t:"2h ago"},
  {id:"p2",name:"DeployKit",   idea:"One-click deployment platform for devs",  status:"gate",   idx:2, prog:21,  t:"Yesterday"},
  {id:"p3",name:"LegalEasy",   idea:"AI contract review for small businesses", status:"done",   idx:13,prog:100, t:"3 days ago"},
  {id:"p4",name:"SpendWise",   idea:"Automated expense tracking for freelancers",status:"idle",  idx:0, prog:0,   t:"Just now"},
];
const LOGS0 = [
  {ts:"09:41:02",agent:"orchestrator",level:"info",   msg:"Factory initialized. Pipeline: 14 agents loaded."},
  {ts:"09:41:03",agent:"visionary",   level:"info",   msg:"Analyzing idea: AI fitness coaching platform"},
  {ts:"09:41:14",agent:"visionary",   level:"success",msg:"PRD generated — 7 features, 4 must-have. TAM: $8.2B"},
  {ts:"09:41:15",agent:"orchestrator",level:"gate",   msg:"⏸ GATE: PRD_SIGNOFF — awaiting human approval"},
  {ts:"09:44:30",agent:"orchestrator",level:"success",msg:"Gate approved. Continuing pipeline..."},
  {ts:"09:44:31",agent:"architect",   level:"info",   msg:"Tech stack: Next.js 14 + Fastify + PostgreSQL + Redis"},
  {ts:"09:45:02",agent:"architect",   level:"success",msg:"Architecture spec complete — 5 services, 24 endpoints"},
  {ts:"09:45:03",agent:"backend_dev", level:"info",   msg:"Scaffolding Fastify project: auth, api, worker"},
  {ts:"09:48:44",agent:"backend_dev", level:"success",msg:"Backend complete — 3,241 lines across 31 files"},
  {ts:"09:49:44",agent:"qa",          level:"warning",msg:"4 tests failing — attempting auto-fix..."},
  {ts:"09:50:11",agent:"qa",          level:"success",msg:"All 63 tests passing ✓  Coverage: 87%"},
];
const ARTS = [
  {id:"a1",product:"FitCoach AI",type:"PRD",          agent:"visionary",  size:"9.1 KB",t:"2h ago",   preview:"# Product Requirements\n\nVision: AI fitness coaching that adapts to each user.\n\nMust-Have Features:\n1. Personalized workout generation\n2. Progress tracking & analytics\n3. Nutrition integration\n4. AI coaching chat\n\nTarget Users: Fitness enthusiasts (25-45), Personal trainers\n\nSuccess Metrics:\n- 10k MAU within 6 months\n- NPS > 55\n- 4.5★ App Store rating"},
  {id:"a2",product:"FitCoach AI",type:"Architecture", agent:"architect",  size:"15.4 KB",t:"1h ago",  preview:"# System Architecture — FitCoach AI\n\nServices:\n- api-gateway (Fastify, :3000)\n- ml-service (Python FastAPI, :8000)\n- notification-worker (Node.js)\n\nData Models: User, WorkoutPlan, Exercise, NutritionLog\n\nStack: Fastify + TypeScript + PostgreSQL + Redis + AWS ECS\n\nScaling: Horizontal ECS scaling, RDS read replicas"},
  {id:"a3",product:"FitCoach AI",type:"Backend Code", agent:"backend_dev",size:"3.2 MB",t:"45m ago",  preview:"// src/routes/workouts.ts\nimport { FastifyInstance } from 'fastify';\n\nexport async function workoutRoutes(app: FastifyInstance) {\n  app.post('/workouts/generate', {\n    preHandler: [app.authenticate],\n    handler: async (req, reply) => {\n      const plan = await WorkoutService.generate(\n        req.user.id, req.body\n      );\n      return reply.code(201).send(plan);\n    }\n  });\n}"},
  {id:"a4",product:"FitCoach AI",type:"Test Results", agent:"qa",         size:"4.2 KB",t:"12m ago",  preview:"# QA Report — FitCoach AI\n\n✓ 63/63 tests passing\n✓ Coverage: 87%\n✓ Quality Gate: PASSED\n\nSuites:\n- Unit: 41 passing\n- Integration: 18 passing\n- E2E: 4 passing\n\nCoverage by service:\n- api-gateway: 91%\n- workout-service: 84%\n- auth: 94%"},
  {id:"a5",product:"DeployKit",  type:"PRD",          agent:"visionary",  size:"7.3 KB",t:"Yesterday",preview:"# PRD — DeployKit\n\nVision: Make deployment as simple as a button press.\n\nMust-Have Features:\n1. One-click deploy from GitHub\n2. Auto-rollback on failure detection\n3. Deployment audit log\n4. Team access controls\n\nTarget: DevOps engineers at mid-market SaaS\n\nTAM: $4.5 billion"},
  {id:"a6",product:"LegalEasy",  type:"Budget Plan",  agent:"budget_mgr", size:"5.8 KB",t:"3d ago",   preview:"# Budget Plan — LegalEasy\n\nFunding required: $320,000\nMonthly burn (launch): $18,400\nBreak-even: Month 11 | Runway: 18 months\n\nInfrastructure (AWS):\n- ECS Fargate: $420/mo\n- RDS PostgreSQL: $180/mo\n- S3 + CloudFront: $85/mo\n\nPersonnel:\n- 2× Senior Engineers: $24,000/mo"},
  {id:"a7",product:"LegalEasy",  type:"Legal Review", agent:"lawyer",     size:"24.1 KB",t:"3d ago",  preview:"# Legal Risk Review — LegalEasy\n\n🟡 MEDIUM Risk\n\n🔴 BLOCKING:\n- AI output must disclaim it is not legal advice.\n  Action: Prominent disclaimer on all outputs.\n  Required before launch.\n\n🟠 REQUIRED:\n- Privacy Policy with GDPR compliance\n- Terms of Service with liability caps\n- Data Processing Agreement (B2B)"},
];

// ── Hooks ─────────────────────────────────────────────────────
function useClock(){
  const[t,setT]=useState(new Date());
  useEffect(()=>{const id=setInterval(()=>setT(new Date()),1000);return()=>clearInterval(id);},[]);
  return t.toLocaleTimeString("en-US",{hour12:false});
}
function useLogs(){
  const[logs,setLogs]=useState(LOGS0);
  const[live,setLive]=useState(true);
  useEffect(()=>{
    if(!live)return;
    const more=[
      {agent:"security",  level:"info",   msg:"Running static analysis on 31 source files..."},
      {agent:"security",  level:"warning",msg:"Medium: Missing rate limiting on /auth/login"},
      {agent:"security",  level:"success",msg:"Scan complete. 0 critical, 1 medium (auto-patched)"},
      {agent:"devops",    level:"info",   msg:"Generating Kubernetes manifests and Helm charts..."},
      {agent:"devops",    level:"success",msg:"K8s config complete. CI/CD pipeline configured."},
    ];
    let i=0;
    const id=setInterval(()=>{
      if(i>=more.length){clearInterval(id);setLive(false);return;}
      const now=new Date();
      const ts=`${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}:${String(now.getSeconds()).padStart(2,"0")}`;
      setLogs(l=>[...l,{...more[i],ts}]);i++;
    },3500);
    return()=>clearInterval(id);
  },[]);
  return{logs,live};
}

// ── Small components ─────────────────────────────────────────
function Beam({active}){
  return(
    <div className="beam">
      <div className={`beam-line${active?" act":""}`}/>
      {active&&<div className="beam-pulse"/>}
    </div>
  );
}
function HexNode({agent,state,onDragStart,onDragOver,onDrop,isDrag,isDrop,onClick}){
  return(
    <div style={{display:"flex",alignItems:"center"}}>
      <div className={`anw${isDrag?" drag-f":""}${isDrop?" drag-t":""}`}
        draggable onDragStart={onDragStart}
        onDragOver={e=>{e.preventDefault();onDragOver();}}
        onDrop={e=>{e.preventDefault();onDrop();}}
        onClick={onClick}>
        <div className={`an ${state}`}>{agent.icon}</div>
        <div className={`nl2 ${state}`}>{agent.label}</div>
      </div>
    </div>
  );
}
function Terminal({logs,live,height=260}){
  const ref=useRef(null);
  useEffect(()=>{if(ref.current)ref.current.scrollTop=ref.current.scrollHeight;},[logs]);
  return(
    <div className="term" style={{height}} ref={ref}>
      {logs.map((l,i)=>(
        <div key={i} className={`ll l${l.level}`}>
          <span className="lts">{l.ts}</span>
          <span className="lag">[{l.agent}]</span>
          <span className="lm">{l.msg}</span>
        </div>
      ))}
      {live&&<div className="ll linfo"><span className="lts">—</span><span className="lag">[security]</span><span className="lm">Scanning<span className="cur"/></span></div>}
    </div>
  );
}
function Badge({s}){
  const map={running:"brun ● Running",gate:"bgate ⏸ Gate",done:"bdone ✓ Done",idle:"bidle — Idle",error:"berr ✗ Error"};
  const[cls,lbl]=(map[s]||"bidle —").split(" ",2).concat([""]);
  const text=(map[s]||"bidle — Idle").replace(/^[\w]+\s/,"");
  return<span className={`badge ${cls}`}>{text}</span>;
}
function ArtModal({art,onClose}){
  if(!art)return null;
  return(
    <div className="moverlay" onClick={onClose}>
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="mhead">
          <div>
            <div style={{fontFamily:"var(--fd)",fontSize:11,color:"var(--acid)",letterSpacing:2,marginBottom:3}}>{art.type}</div>
            <div style={{fontSize:9,color:"var(--muted)"}}>{art.product} · {art.agent} · {art.size}</div>
          </div>
          <button className="btn bg bsm" onClick={onClose}>✕ Close</button>
        </div>
        <div className="mbody"><pre className="mcode">{art.preview}</pre></div>
      </div>
    </div>
  );
}

// ── Views ────────────────────────────────────────────────────
function Dashboard({agents,logs,live,onNav,setActiveProd}){
  const gates=PRODUCTS.filter(p=>p.status==="gate");
  const running=PRODUCTS.filter(p=>p.status==="running");
  const rp=running[0];
  return(
    <div className="view">
      <div className="sh">
        <div><div className="st">⬡ Factory Floor</div><div className="ss">Autonomous Software Factory — Mission Control</div></div>
        <button className="btn ba" onClick={()=>onNav("submit")}>⬡ New Product</button>
      </div>
      <div className="sgrid">
        {[["Products Built","47","+3 this week","acid"],["Running",running.length,"agents active","grn"],
          ["Gates Pending",gates.length,"need review","mag"],["Agents",agents.filter(a=>a.enabled).length,"online","cyan"],
          ["Artifacts","312","+28 today","org"]].map(([l,v,s,c])=>(
          <div key={l} className={`sc ${c}`}><div className="sl">{l}</div><div className="sv">{v}</div><div className="sd">{s}</div></div>
        ))}
      </div>
      {gates.map(p=>(
        <div key={p.id} className="gc" style={{cursor:"pointer"}} onClick={()=>{setActiveProd(p);onNav("pipeline");}}>
          <div className="gt">⏸ GATE — {p.name}</div>
          <div className="gm">Architecture Review · agent: architect · waiting 2h 14m</div>
          <div className="gb">{`5 services, 24 endpoints. Stack: Next.js 14 + Fastify + PostgreSQL + Redis.\nReview caching strategy and service boundaries before code generation.`}</div>
          <div className="ga">
            <button className="btn ba bsm" onClick={e=>e.stopPropagation()}>✓ APPROVE</button>
            <button className="btn bg bsm" onClick={e=>e.stopPropagation()}>✎ CHANGES</button>
            <button className="btn bd bsm" onClick={e=>e.stopPropagation()}>✗ REJECT</button>
          </div>
        </div>
      ))}
      {rp&&(
        <div className="panel" style={{marginBottom:14}}>
          <div className="ph">Factory Floor — {rp.name}<span><span className="badge brun">● Running</span></span></div>
          <div className="floor-wrap">
            <div className="floor">
              {agents.filter(a=>a.enabled).map((ag,i,arr)=>{
                const state=i<rp.idx?"done":i===rp.idx?"act":"idle";
                return(
                  <div key={ag.id} style={{display:"flex",alignItems:"center"}}>
                    <div className="anw" onClick={()=>{setActiveProd(rp);onNav("pipeline");}}>
                      <div className={`an ${state}`}>{ag.icon}</div>
                      <div className={`nl2 ${state}`}>{ag.label}</div>
                    </div>
                    {i<arr.length-1&&<Beam active={state==="done"}/>}
                  </div>
                );
              })}
            </div>
          </div>
          <div style={{padding:"0 16px 12px"}}><div className="prog"><div className="progf" style={{width:rp.prog+"%"}}/></div></div>
        </div>
      )}
      <div className="panel">
        <div className="ph">Live Log Stream<span style={{color:"var(--green)",fontSize:9}}>● STREAMING</span></div>
        <Terminal logs={logs.slice(-8)} live={live} height={200}/>
      </div>
    </div>
  );
}

function Pipeline({product,agents,logs,live}){
  const p=product||PRODUCTS[0];
  const ea=agents.filter(a=>a.enabled);
  const[dfrom,setDf]=useState(null);const[dover,setDv]=useState(null);
  return(
    <div className="view">
      <div className="sh">
        <div>
          <div className="st">⬡ {p.name}</div>
          <div style={{display:"flex",gap:10,alignItems:"center",marginTop:5}}>
            <Badge s={p.status}/>
            <span style={{fontSize:10,color:"var(--muted)"}}>{p.prog}% · {ea.length} agents</span>
          </div>
        </div>
        <div style={{display:"flex",gap:8}}>
          <button className="btn bg bsm">⏸ Pause</button>
          <button className="btn bd bsm">✗ Abort</button>
        </div>
      </div>
      {p.status==="gate"&&(
        <div className="gc" style={{marginBottom:16}}>
          <div className="gt">⏸ ARCHITECTURE REVIEW GATE</div>
          <div className="gm">Architect completed · approve to start code generation</div>
          <div className="gb">{`System Architecture — DeployKit\n\nServices: api-gateway, deploy-runner, webhook-listener\nEndpoints: 14 REST endpoints\nStack: Fastify + TypeScript + PostgreSQL + Redis + AWS ECS\n\n→ Webhook-first: all deployments triggered via GitHub webhook\n→ Redis queuing (sidekick) — handles 10k deploys/hr\n→ Append-only event store for audit log compliance`}</div>
          <div className="ga">
            <button className="btn ba">✓ APPROVE & CONTINUE</button>
            <button className="btn bg">✎ REQUEST CHANGES</button>
            <button className="btn bd">✗ STOP</button>
          </div>
        </div>
      )}
      <div className="panel" style={{marginBottom:14}}>
        <div className="ph">Pipeline — Factory Floor</div>
        <div className="floor-wrap">
          <div className="floor">
            {ea.map((ag,i,arr)=>{
              const state=i<p.idx?"done":i===p.idx?(p.status==="gate"?"gate":"act"):"idle";
              return(
                <div key={ag.id} style={{display:"flex",alignItems:"center"}}>
                  <HexNode agent={ag} state={state} isDrag={dfrom===i} isDrop={dover===i}
                    onDragStart={()=>setDf(i)} onDragOver={()=>setDv(i)}
                    onDrop={()=>{setDf(null);setDv(null);}} onClick={()=>{}}/>
                  {i<arr.length-1&&<Beam active={state==="done"}/>}
                </div>
              );
            })}
          </div>
        </div>
        <div style={{padding:"0 16px 12px"}}><div className="prog"><div className="progf" style={{width:p.prog+"%"}}/></div></div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
        <div className="panel">
          <div className="ph">Agent Logs<span style={{color:"var(--green)",fontSize:9}}>● LIVE</span></div>
          <Terminal logs={logs} live={live} height={280}/>
        </div>
        <div className="panel">
          <div className="ph">Artifacts<span>{ARTS.filter(a=>a.product===p.name).length}</span></div>
          <div style={{padding:10,display:"flex",flexDirection:"column",gap:6}}>
            {ARTS.filter(a=>a.product===p.name).map(a=>(
              <div key={a.id} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 9px",border:"1px solid var(--border)",background:"rgba(0,0,0,.2)"}}>
                <div style={{flex:1}}>
                  <div style={{fontFamily:"var(--fd)",fontSize:9,color:"var(--text2)",letterSpacing:.8}}>{a.type}</div>
                  <div style={{fontSize:8,color:"var(--muted)",marginTop:1}}>{a.agent} · {a.size}</div>
                </div>
                <button className="btn bc bsm">↓ View</button>
              </div>
            ))}
            {ARTS.filter(a=>a.product===p.name).length===0&&<div style={{padding:24,textAlign:"center",color:"var(--muted)",fontSize:10}}>No artifacts yet</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Submit({agents,onLaunch}){
  const[idea,setIdea]=useState("");const[mode,setMode]=useState("balanced");const[ok,setOk]=useState(false);
  const modes=[["speed","⚡","Speed"],["balanced","⬡","Balanced"],["quality","🔬","Quality"],["security","🛡","Secure"]];
  if(ok)return(
    <div className="view" style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"80vh",gap:20}}>
      <div style={{fontSize:56,animation:"nact 1s ease-in-out 3"}}>⬡</div>
      <div style={{fontFamily:"var(--fd)",fontSize:18,fontWeight:900,color:"var(--acid)",letterSpacing:4,textShadow:"0 0 30px rgba(240,255,68,.8)"}}>FACTORY INITIALIZED</div>
      <div style={{color:"var(--muted)",fontSize:11,textAlign:"center",maxWidth:380,lineHeight:1.8}}>Visionary agent is analyzing your idea.<br/>A gate notification will appear when the PRD is ready.</div>
      <div style={{display:"flex",gap:10}}>
        <button className="btn ba" onClick={onLaunch}>View Pipeline →</button>
        <button className="btn bg" onClick={()=>{setOk(false);setIdea("");}}>Submit Another</button>
      </div>
    </div>
  );
  return(
    <div className="view">
      <div className="sh">
        <div><div className="st">⬡ New Product</div><div className="ss">Describe your idea. 14 agents handle the rest.</div></div>
      </div>
      <div className="slayout">
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <div className="panel">
            <div className="ph">Idea Input</div>
            <div style={{padding:18}}>
              <textarea className="ita" value={idea} onChange={e=>setIdea(e.target.value)}
                placeholder={"Describe the product you want to build...\n\nBe as specific or vague as you like.\nThe Visionary agent will extract and structure everything.\n\ne.g. 'A platform that helps remote teams run better async standups with AI summaries and auto-generated action items.'"}/>
              <div style={{marginTop:10,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <span style={{fontSize:9,color:"var(--muted)"}}>{idea.length} chars</span>
                <button className="btn ba" disabled={idea.trim().length<10} style={idea.trim().length<10?{opacity:.3,cursor:"not-allowed"}:{}} onClick={()=>setOk(true)}>⬡ LAUNCH FACTORY</button>
              </div>
            </div>
          </div>
          <div className="panel">
            <div className="ph">Optimization Mode</div>
            <div style={{padding:14}}>
              <div className="mgrid">
                {modes.map(([id,icon,lbl])=>(
                  <div key={id} className={`mopt${mode===id?" sel":""}`} onClick={()=>setMode(id)}>
                    <span className="mopt-i">{icon}</span>{lbl}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          <div className="panel">
            <div className="ph">Pipeline Preview</div>
            <div style={{padding:"10px 14px",display:"flex",flexDirection:"column",gap:7}}>
              {agents.filter(a=>a.enabled).map((a,i)=>(
                <div key={a.id} style={{display:"flex",alignItems:"center",gap:8,opacity:.55+i*.02,maxOpacity:1}}>
                  <span style={{fontFamily:"var(--fd)",fontSize:8,color:"var(--muted)",minWidth:18}}>{String(i+1).padStart(2,"0")}</span>
                  <span style={{fontSize:12}}>{a.icon}</span>
                  <span style={{fontFamily:"var(--fd)",fontSize:8,color:i===0?"var(--acid)":"var(--text2)",letterSpacing:.8}}>{a.label}</span>
                  <span style={{marginLeft:"auto",fontSize:7,color:"var(--muted)",letterSpacing:.8}}>{a.group}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="panel" style={{padding:14}}>
            <div className="sl">Estimated Runtime</div>
            <div className="sv" style={{fontSize:20,marginTop:6}}>~{agents.filter(a=>a.enabled).length} min</div>
            <div className="sd">{agents.filter(a=>a.enabled).length} agents · {mode}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Products({agents,onSelect}){
  return(
    <div className="view">
      <div className="sh">
        <div><div className="st">⬡ Products</div><div className="ss">{PRODUCTS.length} total · {PRODUCTS.filter(p=>p.status==="running").length} running</div></div>
      </div>
      <div className="panel">
        <div className="ph">All Products</div>
        <div className="ptable">
          <div className="prow head"><span>Product</span><span>Agent</span><span>Status</span><span>%</span><span>Created</span></div>
          {PRODUCTS.map(p=>{
            const ag=agents[p.idx];
            return(
              <div key={p.id} className="prow" onClick={()=>onSelect(p)}>
                <div>
                  <div className="pname">{p.name}</div>
                  <div className="pidea">{p.idea}</div>
                  <div className="prog" style={{width:180,marginTop:5}}><div className="progf" style={{width:p.prog+"%"}}/></div>
                </div>
                <div style={{fontSize:10,color:"var(--muted)"}}>{p.status==="done"?"—":(ag?.label||"—")}</div>
                <div><Badge s={p.status}/></div>
                <div style={{fontFamily:"var(--fd)",fontSize:11,color:"var(--acid)"}}>{p.prog}%</div>
                <div style={{fontSize:9,color:"var(--muted)"}}>{p.t}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Vault(){
  const[filter,setFilter]=useState("all");
  const[art,setArt]=useState(null);
  const prods=[...new Set(ARTS.map(a=>a.product))];
  const shown=filter==="all"?ARTS:ARTS.filter(a=>a.product===filter);
  return(
    <div className="view">
      {art&&<ArtModal art={art} onClose={()=>setArt(null)}/>}
      <div className="sh">
        <div><div className="st">⬡ Artifact Vault</div><div className="ss">{ARTS.length} artifacts · click to preview</div></div>
        <div style={{display:"flex",gap:6}}>
          <button className={`btn bsm${filter==="all"?" ba":" bg"}`} onClick={()=>setFilter("all")}>All</button>
          {prods.map(p=><button key={p} className={`btn bsm${filter===p?" ba":" bg"}`} onClick={()=>setFilter(p)}>{p}</button>)}
        </div>
      </div>
      <div className="agrid">
        {shown.map(a=>(
          <div key={a.id} className="acard" onClick={()=>setArt(a)}>
            <div className="aty">{a.type}</div>
            <div className="anm">{a.product} / {a.type}</div>
            <div className="aag">↗ {a.agent}</div>
            <div className="apre">{a.preview}</div>
            <div className="amet"><span>{a.size}</span><span>{a.t}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Logs({logs,live}){
  return(
    <div className="view">
      <div className="sh">
        <div><div className="st">⬡ Log Terminal</div><div className="ss">Real-time agent output · all products</div></div>
        <div style={{display:"flex",gap:8,alignItems:"center"}}>
          <span style={{fontSize:9,color:"var(--green)",display:"flex",alignItems:"center",gap:5}}>
            <span style={{width:5,height:5,borderRadius:"50%",background:"var(--green)",boxShadow:"0 0 5px var(--green)",display:"inline-block",animation:"blink 2s ease-in-out infinite"}}/>Live
          </span>
          <button className="btn bg bsm">↓ Export</button>
        </div>
      </div>
      <Terminal logs={logs} live={live} height={560}/>
    </div>
  );
}

function Config({agents,setAgents}){
  const[df,setDf]=useState(null);const[dv,setDv]=useState(null);
  const[showAdd,setShowAdd]=useState(false);
  const[na,setNa]=useState({label:"",icon:"🤖",group:"CUSTOM"});
  const toggle=id=>setAgents(p=>p.map(a=>a.id===id?{...a,enabled:!a.enabled}:a));
  const drop=toIdx=>{
    if(df===null||df===toIdx){setDf(null);setDv(null);return;}
    setAgents(p=>{const n=[...p];const[m]=n.splice(df,1);n.splice(toIdx,0,m);return n;});
    setDf(null);setDv(null);
  };
  const add=()=>{
    if(!na.label.trim())return;
    setAgents(p=>[...p,{id:`c-${Date.now()}`,label:na.label,icon:na.icon,group:na.group,color:"#00FFDD",enabled:true}]);
    setNa({label:"",icon:"🤖",group:"CUSTOM"});setShowAdd(false);
  };
  const rm=id=>setAgents(p=>p.filter(a=>a.id!==id));
  const groups=[...new Set(agents.map(a=>a.group))];
  return(
    <div className="view">
      <div className="sh">
        <div><div className="st">⬡ Agent Config</div><div className="ss">Drag to reorder · toggle enable · add custom agents</div></div>
        <button className="btn ba bsm" onClick={()=>setShowAdd(!showAdd)}>+ Add Agent</button>
      </div>
      {showAdd&&(
        <div className="panel" style={{marginBottom:16,padding:16}}>
          <div style={{fontFamily:"var(--fd)",fontSize:9,color:"var(--acid)",letterSpacing:2,marginBottom:12}}>NEW AGENT</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 70px 130px auto",gap:8,alignItems:"end"}}>
            {[["Agent Name","text",na.label,v=>setNa(n=>({...n,label:v})),"e.g. Data Analyst"],
              ["Icon","text",na.icon,v=>setNa(n=>({...n,icon:v})),"🤖"],
              ["Group","text",na.group,v=>setNa(n=>({...n,group:v.toUpperCase()})),"CUSTOM"]].map(([lbl,type,val,fn,ph])=>(
              <div key={lbl}>
                <div style={{fontSize:7,color:"var(--muted)",marginBottom:5,letterSpacing:1}}>{lbl}</div>
                <input value={val} type={type} onChange={e=>fn(e.target.value)} placeholder={ph}
                  style={{width:"100%",background:"rgba(0,0,0,.5)",border:"1px solid var(--border2)",color:"var(--text2)",padding:"7px 10px",fontFamily:"var(--fm)",fontSize:11,outline:"none"}}/>
              </div>
            ))}
            <button className="btn ba bsm" onClick={add} style={{height:33}}>Add</button>
          </div>
        </div>
      )}
      <div className="cgrid">
        <div className="panel">
          <div className="ph">Pipeline Order — ⠿ drag to reorder</div>
          <div style={{padding:10,display:"flex",flexDirection:"column",gap:5}}>
            {agents.map((ag,i)=>(
              <div key={ag.id} className={`pitem${df===i?" drag-f":""}${dv===i?" drag-t":""}`}
                draggable onDragStart={()=>setDf(i)}
                onDragOver={e=>{e.preventDefault();setDv(i);}}
                onDrop={()=>drop(i)} onDragEnd={()=>{setDf(null);setDv(null);}}>
                <span style={{color:"var(--muted)",fontSize:12,cursor:"grab"}}>⠿</span>
                <span style={{fontFamily:"var(--fd)",fontSize:8,color:"var(--muted)",minWidth:22}}>{String(i+1).padStart(2,"0")}</span>
                <span style={{fontSize:16}}>{ag.icon}</span>
                <div style={{flex:1}}>
                  <div className="pn" style={{color:ag.enabled?"var(--text2)":"var(--muted)"}}>{ag.label}</div>
                  <div className="pg">{ag.group}</div>
                </div>
                <div className={`tog${ag.enabled?" on":" off"}`} onClick={()=>toggle(ag.id)}/>
                {ag.id.startsWith("c-")&&<button onClick={()=>rm(ag.id)} style={{background:"none",border:"none",color:"var(--red)",cursor:"pointer",fontSize:13,padding:"0 3px"}}>✕</button>}
              </div>
            ))}
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          <div className="panel">
            <div className="ph">By Group</div>
            <div style={{padding:14,display:"flex",flexDirection:"column",gap:10}}>
              {groups.map(g=>{
                const gas=agents.filter(a=>a.group===g);
                const en=gas.filter(a=>a.enabled).length;
                return(
                  <div key={g} style={{borderBottom:"1px solid var(--border)",paddingBottom:8}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
                      <span style={{fontFamily:"var(--fd)",fontSize:8,color:"var(--acid)",letterSpacing:2}}>{g}</span>
                      <span style={{fontSize:9,color:"var(--muted)"}}>{en}/{gas.length}</span>
                    </div>
                    <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                      {gas.map(a=>(
                        <div key={a.id} onClick={()=>toggle(a.id)}
                          style={{padding:"3px 8px",border:`1px solid ${a.enabled?"rgba(240,255,68,.3)":"var(--border)"}`,fontSize:9,cursor:"pointer",
                            color:a.enabled?"var(--acid)":"var(--muted)",background:a.enabled?"rgba(240,255,68,.06)":"transparent",transition:"all .15s",display:"flex",alignItems:"center",gap:4}}>
                          {a.icon} {a.label}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="panel" style={{padding:14}}>
            <div className="ph" style={{marginBottom:10,borderBottom:"1px solid var(--border)",paddingBottom:8}}>Pipeline Stats</div>
            {[["Total Agents",agents.length],["Enabled",agents.filter(a=>a.enabled).length],["Disabled",agents.filter(a=>!a.enabled).length],["Groups",groups.length],["Est. Runtime",`~${agents.filter(a=>a.enabled).length} min`]].map(([l,v])=>(
              <div key={l} style={{display:"flex",justifyContent:"space-between",fontSize:10,padding:"4px 0",borderBottom:"1px solid var(--border)"}}>
                <span style={{color:"var(--muted)"}}>{l}</span>
                <span style={{color:"var(--acid)",fontFamily:"var(--fd)",fontSize:11}}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── App ───────────────────────────────────────────────────────
const NAV=[
  {id:"dashboard",icon:"⬡",lbl:"Floor"},
  {id:"submit",   icon:"+",lbl:"New"},
  {id:"products", icon:"▦",lbl:"Prods"},
  {id:"pipeline", icon:"→",lbl:"Live"},
  {id:"vault",    icon:"◧",lbl:"Vault"},
  {id:"logs",     icon:"⌨",lbl:"Logs"},
  {id:"config",   icon:"⚙",lbl:"Config"},
];
export default function App(){
  const[view,setView]=useState("dashboard");
  const[agents,setAgents]=useState(INIT_AGENTS);
  const[ap,setAp]=useState(PRODUCTS[0]);
  const{logs,live}=useLogs();
  const clock=useClock();
  const gates=PRODUCTS.filter(p=>p.status==="gate").length;
  const nav=(v,p=null)=>{setView(v);if(p)setAp(p);};
  const views={
    dashboard:<Dashboard agents={agents} logs={logs} live={live} onNav={nav} setActiveProd={setAp}/>,
    submit:<Submit agents={agents} onLaunch={()=>nav("pipeline",PRODUCTS[0])}/>,
    products:<Products agents={agents} onSelect={p=>{setAp(p);setView("pipeline");}}/>,
    pipeline:<Pipeline product={ap} agents={agents} logs={logs} live={live}/>,
    vault:<Vault/>,logs:<Logs logs={logs} live={live}/>,
    config:<Config agents={agents} setAgents={setAgents}/>,
  };
  return(
    <>
      <div className="crt"/>
      <div className="gridbg"/>
      <div className="app">
        <div className="topbar">
          <div className="tlogo">AUTONOMOUS FACTORY</div>
          <div className="tdiv"/>
          <div className="tstat"><span className="tstat-l">Status</span><span className="tstat-v live">● ONLINE</span></div>
          <div className="tstat"><span className="tstat-l">Running</span><span className="tstat-v">{PRODUCTS.filter(p=>p.status==="running").length}</span></div>
          <div className="tstat"><span className="tstat-l">Gates</span><span className={`tstat-v${gates>0?" warn":""}`}>{gates}</span></div>
          <div className="tstat"><span className="tstat-l">Agents</span><span className="tstat-v">{agents.filter(a=>a.enabled).length}/{agents.length}</span></div>
          <span className="tclock">{clock}</span>
          <div className="odot"/>
        </div>
        <div className="sidebar">
          {NAV.map(n=>(
            <button key={n.id} className={`nb${view===n.id?" on":""}`} onClick={()=>setView(n.id)}>
              {n.id==="logs"&&live&&<span className="nbadge" style={{background:"var(--green)",fontSize:5}}>●</span>}
              {n.id==="pipeline"&&gates>0&&<span className="nbadge">{gates}</span>}
              <span className="ni">{n.icon}</span>
              <span className="nl">{n.lbl}</span>
            </button>
          ))}
        </div>
        <div className="main">{views[view]||views.dashboard}</div>
      </div>
    </>
  );
}
