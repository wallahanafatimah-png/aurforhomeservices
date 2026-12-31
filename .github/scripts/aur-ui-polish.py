from pathlib import Path
import re

ROOT = Path("Aur-Stitch-Mobile")
CSS = r'''/* AUR responsive layout and calm iOS-style movement */
:root{--aur-gutter:clamp(14px,4.8vw,24px);--aur-ease:cubic-bezier(.22,.61,.36,1);-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
html{width:100%;min-width:0;min-height:100%;overflow-x:hidden;scroll-behavior:smooth;overscroll-behavior-y:none}
body{width:100%;min-width:0;min-height:100vh;min-height:100dvh;height:auto!important;margin:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:contain;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
*,*::before,*::after{box-sizing:border-box}
img,svg,video,canvas{max-width:100%}
input,select,textarea,button{max-width:100%;font:inherit}
input,select,textarea{min-width:0}
main,#orScreensHost,.or-screen,[data-or-screen]{width:100%;max-width:100%;min-height:100vh!important;min-height:100dvh!important;height:auto}
[class~="min-h-[884px]"]{min-height:100vh!important;min-height:100dvh!important}
.max-w-md{width:min(100%,28rem);max-width:100%}
.px-page-margin{padding-inline:var(--aur-gutter)!important}
.px-gutter-lg{padding-inline:clamp(16px,5vw,24px)!important}
.px-gutter-md{padding-inline:clamp(12px,4vw,16px)!important}
.p-gutter-lg{padding:clamp(16px,5vw,24px)!important}
.p-gutter-md{padding:clamp(12px,4vw,16px)!important}
.gap-gutter-lg{gap:clamp(16px,4.6vw,24px)!important}
.gap-gutter-xl{gap:clamp(22px,5.5vw,32px)!important}
.pb-gutter-xl{padding-bottom:calc(32px + env(safe-area-inset-bottom))!important}
button,a,[role=button]{-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition-property:transform,opacity,background-color,border-color,box-shadow,color;transition-duration:180ms;transition-timing-function:var(--aur-ease)}
button:active,a:active,[role=button]:active{transform:scale(.985)!important}
button:focus-visible,a:focus-visible,[role=button]:focus-visible{outline:2px solid rgba(0,87,255,.55);outline-offset:3px}
@keyframes aurScreenReveal{from{opacity:.94;transform:translate3d(8px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}
@keyframes aurStepForward{from{opacity:.92;transform:translate3d(10px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}
@keyframes aurStepBack{from{opacity:.92;transform:translate3d(-10px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}
.step-enter-forward{animation:aurStepForward 260ms var(--aur-ease) both!important}
.step-enter-back{animation:aurStepBack 240ms var(--aur-ease) both!important}
.step-enter-forward>*,.step-enter-back>*{animation:none!important}
.or-screen:not([hidden]){animation:aurScreenReveal 250ms var(--aur-ease) both}
main>div.relative{animation:none!important}
@media(max-width:380px){
.px-page-margin{padding-inline:14px!important}.px-gutter-lg{padding-inline:16px!important}.px-gutter-md{padding-inline:12px!important}
.p-gutter-lg{padding:16px!important}.gap-gutter-lg{gap:16px!important}.gap-gutter-xl{gap:22px!important}
[class~="text-display-lg"]{font-size:clamp(25px,7.1vw,29px)!important;line-height:1.28!important}
[class~="text-display-lg-mobile"]{font-size:clamp(23px,6.8vw,27px)!important;line-height:1.3!important}
[class~="text-headline-lg"]{font-size:clamp(20px,5.8vw,23px)!important;line-height:1.34!important}
[class~="text-headline-md"]{font-size:clamp(18px,5.2vw,21px)!important;line-height:1.38!important}
[class~="text-title-lg"]{font-size:clamp(16px,4.6vw,18px)!important;line-height:1.42!important}
}
@media(max-height:740px){.py-gutter-lg{padding-block:14px!important}.gap-gutter-lg{gap:14px!important}.gap-gutter-xl{gap:18px!important}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;scroll-behavior:auto!important;transition-duration:.01ms!important}}
'''
(ROOT / "public" / "aur-responsive.css").write_text(CSS, encoding="utf-8")
pages = sorted((ROOT / "public" / "screens").rglob("*.html"))
if len(pages) != 54:
    raise SystemExit(f"Expected 54 screens, found {len(pages)}")
for path in pages:
    h = path.read_text(encoding="utf-8")
    h = re.sub(r'\s*<link[^>]+href=["\']/aur-responsive\.css["\'][^>]*>', "", h, flags=re.I)
    vp = '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">'
    if re.search(r'<meta\s+name=["\']viewport["\']', h, flags=re.I):
        h = re.sub(r'<meta\s+name=["\']viewport["\'][^>]*>', vp, h, count=1, flags=re.I)
    else:
        h = h.replace("<head>", "<head>" + vp, 1)
    h = re.sub(r'\s*<style\s+id=["\']or-iphone-motion["\'][^>]*>.*?</style>', "", h, count=1, flags=re.I|re.S)
    h = h.replace("</head>", '<link rel="stylesheet" href="/aur-responsive.css">\n</head>', 1)
    path.write_text(h, encoding="utf-8")

# The forgotten-password overlay must only appear when the user explicitly opens it.
portal = ROOT / "public" / "screens" / "technician" / "portal.html"
portal_html = portal.read_text(encoding="utf-8")
overlay_old = '<div id="t9__forgotModalOverlay" role="dialog"'
overlay_new = '<div id="t9__forgotModalOverlay" hidden role="dialog"'
if overlay_old in portal_html and overlay_new not in portal_html:
    portal_html = portal_html.replace(overlay_old, overlay_new, 1)
portal.write_text(portal_html, encoding="utf-8")

p = ROOT / "src" / "main.js"
s = p.read_text(encoding="utf-8")
old = "const toast=document.getElementById('toast');\n"
new = """const toast=document.getElementById('toast');
const AUR_DEMO_PHONE='78348265726';
const AUR_DEMO_CODE='000000';
const onlyDigits=value=>String(value||'').replace(/\\D/g,'');
const isDemoPhone=value=>onlyDigits(value)===AUR_DEMO_PHONE;
const demoRole=()=>localStorage.getItem('aur_demo_mode')||'';
function denyDemoWrite(){notify('أنت في وضع المعاينة؛ العمليات الحقيقية متوقفة.',false);}
"""
if old not in s: raise SystemExit("Could not find toast initialization")
s = s.replace(old, new, 1)

old = """ if(id==='sendCodeBtn'){
   const phone=val('#phoneInput');const country=val('#countryCode')||'+964';
   return run('customerSendOtp',()=>aurAPI.customerSendOtp(phone,country)).then(d=>{const label=doc.querySelector('#displayPhone');if(label)label.textContent=country+' '+phone;postStep('otp');});
 }
"""
new = """ if(id==='sendCodeBtn'){
   const phone=val('#phoneInput');const country=val('#countryCode')||'+964';
   if(isDemoPhone(phone)){
     localStorage.setItem('aur_demo_pending','customer');
     const label=doc.querySelector('#displayPhone');if(label)label.textContent=country+' '+phone;
     doc.querySelectorAll('.otp-box').forEach(box=>box.value='');
     const hint=doc.querySelector('#resendHint');if(hint)hint.textContent='رمز المعاينة التجريبية: 000000';
     postStep('otp');notify('حساب معاينة الزبون جاهز. رمز الدخول: 000000',true);return;
   }
   localStorage.removeItem('aur_demo_mode');localStorage.removeItem('aur_demo_pending');
   return run('customerSendOtp',()=>aurAPI.customerSendOtp(phone,country)).then(d=>{const label=doc.querySelector('#displayPhone');if(label)label.textContent=country+' '+phone;postStep('otp');});
 }
"""
if old not in s: raise SystemExit("Could not find customer OTP sender")
s = s.replace(old, new, 1)

old = """ if(id==='verifyBtn'){
   const code=[...doc.querySelectorAll('.otp-box')].map(x=>x.value).join('');
   if(code.length!==6){const e=doc.querySelector('#otpError');if(e)e.hidden=false;throw new Error('أدخل رمز التحقق المكوّن من 6 أرقام');}
   return run('customerVerifyOtp',()=>aurAPI.customerVerifyOtp(code)).then(()=>postStep('profile')).catch(e=>{const el=doc.querySelector('#otpError');if(el){el.hidden=false;el.textContent=e.message;}throw e;});
 }
"""
new = """ if(id==='verifyBtn'){
   const code=[...doc.querySelectorAll('.otp-box')].map(x=>x.value).join('');
   if(code.length!==6){const e=doc.querySelector('#otpError');if(e)e.hidden=false;throw new Error('أدخل رمز التحقق المكوّن من 6 أرقام');}
   if(localStorage.getItem('aur_demo_pending')==='customer'){
     if(code!==AUR_DEMO_CODE)throw new Error('رمز المعاينة غير صحيح');
     localStorage.removeItem('aur_demo_pending');localStorage.setItem('aur_demo_mode','customer');localStorage.setItem('aur_demo_phone',AUR_DEMO_PHONE);
     notify('تم الدخول إلى معاينة الزبون — بدون OTP أو بيانات حقيقية',true);load('customer','home.html','',false);return;
   }
   return run('customerVerifyOtp',()=>aurAPI.customerVerifyOtp(code)).then(()=>postStep('profile')).catch(e=>{const el=doc.querySelector('#otpError');if(el){el.hidden=false;el.textContent=e.message;}throw e;});
 }
"""
if old not in s: raise SystemExit("Could not find customer OTP verifier")
s = s.replace(old, new, 1)

old = """ if(id==='t1__continueBtn'){const entered=val('#t1__techPhoneInput');const loginMode=new URLSearchParams(frame.contentWindow.__orQuery||'').get('mode')==='login';if(loginMode)return run('rememberTechPhone',()=>aurAPI.rememberTechPhone(entered)).then(()=>goTech('tech-forgot-password'));return run('techStart',()=>aurAPI.techStart(entered)).then(()=>goTech('tech-personal'));}
"""
new = """ if(id==='t1__continueBtn'){const entered=val('#t1__techPhoneInput');if(isDemoPhone(entered)){localStorage.setItem('aur_demo_pending','technician');localStorage.setItem('aur_demo_phone',AUR_DEMO_PHONE);goTech('tech-forgot-password');notify('حساب معاينة الفني جاهز. كلمة الدخول: 000000',true);return;}localStorage.removeItem('aur_demo_mode');localStorage.removeItem('aur_demo_pending');const loginMode=new URLSearchParams(frame.contentWindow.__orQuery||'').get('mode')==='login';if(loginMode)return run('rememberTechPhone',()=>aurAPI.rememberTechPhone(entered)).then(()=>goTech('tech-forgot-password'));return run('techStart',()=>aurAPI.techStart(entered)).then(()=>goTech('tech-personal'));}
"""
if old not in s: raise SystemExit("Could not find technician phone handler")
s = s.replace(old, new, 1)

old = """ if(d.type==='TEXT_BUTTON'&&d.action==='TECH_LOGIN'){const doc=frame.contentDocument;const phone=pageValue(doc,'#t1__techPhoneInput')||aurAPI.state.techPhone||'';const password=pageValue(doc,'#t9__techPasswordInput');try{await run('techLogin',()=>aurAPI.techLogin(phone,password));goTech('tech-dashboard');}catch{}return;}
"""
new = """ if(d.type==='TEXT_BUTTON'&&d.action==='TECH_LOGIN'){const doc=frame.contentDocument;const phone=pageValue(doc,'#t1__techPhoneInput')||aurAPI.state.techPhone||localStorage.getItem('aur_demo_phone')||'';const password=pageValue(doc,'#t9__techPasswordInput');if(localStorage.getItem('aur_demo_pending')==='technician'&&isDemoPhone(phone)&&password===AUR_DEMO_CODE){localStorage.removeItem('aur_demo_pending');localStorage.setItem('aur_demo_mode','technician');notify('تم الدخول إلى معاينة الفني — العمليات الحقيقية متوقفة',true);goTech('tech-dashboard');return;}try{await run('techLogin',()=>aurAPI.techLogin(phone,password));goTech('tech-dashboard');}catch{}return;}
"""
if old not in s: raise SystemExit("Could not find technician login handler")
s = s.replace(old, new, 1)

# Keep all demo previews read-only: no OTP/API requests, writes or private-data hydration.
old = "async function run(action,fn){try{notify('جارٍ تنفيذ العملية…');"
new = "async function run(action,fn){if(demoRole()){denyDemoWrite();throw new Error('وضع المعاينة لا يسمح بتنفيذ عمليات حقيقية');}try{notify('جارٍ تنفيذ العملية…');"
if old not in s: raise SystemExit("Could not find action wrapper")
s = s.replace(old, new, 1)
old = "async function hydrateScreen(){try{if(activeFile==='order-offers.html')"
new = "async function hydrateScreen(){if(demoRole())return;try{if(activeFile==='order-offers.html')"
if old not in s: raise SystemExit("Could not find screen hydration function")
s = s.replace(old, new, 1)

# Make top-level navigation feel like a restrained native push transition.
s = s.replace("frame.src='/screens/'+role+'/'+file+query;", "frame.classList.remove('screen-enter');frame.src='/screens/'+role+'/'+file+query;", 1)
old = "if(frame)frame.addEventListener('load',()=>{document.body.classList.add('ready');setTimeout(()=>hydrateScreen(),80);"
new = "if(frame)frame.addEventListener('load',()=>{document.body.classList.add('ready');void frame.offsetWidth;frame.classList.add('screen-enter');setTimeout(()=>hydrateScreen(),80);"
if old not in s: raise SystemExit("Could not find screen frame load handler")
s = s.replace(old, new, 1)
p.write_text(s, encoding="utf-8")

idx = ROOT / "index.html"
ih = idx.read_text(encoding="utf-8")
ih = ih.replace("width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no", "width=device-width,initial-scale=1,viewport-fit=cover")
idx.write_text(ih, encoding="utf-8")

style = ROOT / "src" / "style.css"
st = style.read_text(encoding="utf-8")
if "aurFrameEnter" not in st:
    st += """
/* Native-feeling transition between the original HTML screens. */
@keyframes aurFrameEnter { from {opacity:.94;transform:translate3d(10px,0,0)} to {opacity:1;transform:translate3d(0,0,0)} }
#screenFrame.screen-enter {animation:aurFrameEnter 260ms cubic-bezier(.22,.61,.36,1) both;will-change:transform,opacity}
@media (prefers-reduced-motion:reduce) {#screenFrame.screen-enter {animation:none!important}}
"""
style.write_text(st, encoding="utf-8")
print(f"Updated {len(pages)} original Stitch screens, responsive sizing, transitions and demo-only access.")
