// Scope every rule, including sheets, to the new authenticated Agent root.
export const css=String.raw`
.app.agent.aw-app.sw-workspace[data-agent-role=agent]{
 --aw-navy:#181827;--aw-ink:#14142b;--aw-accent:#0097c3;--aw-muted:#a0a3bd;--aw-drawer:min(79vw,320px);
 color:var(--aw-ink);background:#f7f7fc!important;font-family:AgentReferenceRoboto,Roboto,sans-serif;
 & .aw-header{background:#f7f7fc}
 & .aw-toolbar-extra .sr-range{display:flex;align-items:center;gap:8px;width:100%;min-height:38px;padding:8px 12px;border-radius:6px;background:#f1f1f8;color:#4e4b66;font-size:14px}
 & .sr-range>svg{fill:none;stroke:currentColor;stroke-width:1.5;color:#a0a3bd;width:20px;height:20px}
 & .aw-toolbar-extra .sr-range>span{white-space:nowrap}
 & .aw-table th button>svg{margin-left:6px;color:#a0a3bd}
 & .aw-table .aw-expand-cell{color:#a0a3bd;text-align:center}
 & .aw-rail nav .aw-rail-group{gap:12px}
 & .aw-rail nav .aw-rail-child{font-weight:400}
 & .aw-rail nav .aw-rail-child.selected{font-weight:500}
 & .aw-header-actions .aw-avatar{background:white}
 & .aw-tools button[aria-label="Find Player"]{display:none}
 & .aw-rail nav .aw-rail-group.selected{font-weight:500}
 & .aw-table .aw-copy{visibility:hidden}
 & .aw-table :is(td:hover,td:focus-within) .aw-copy{visibility:visible}
 @media(hover:none){& .aw-table .aw-copy{visibility:visible}}
 & .aw-header-actions .aw-create-trigger{height:38px;min-height:38px;background:#dff0f6;color:#0097c3;border:0;gap:4px;padding:0 14px;font-size:14px;font-weight:500}
 & .sw-notify{position:relative}
 & .sw-notify sup{position:absolute;top:0;left:15px;min-width:15px;height:15px;padding:1px 3px;border-radius:10px;background:#f30d61;color:#fff;font-size:10px}
 & .aw-totals>button{height:48px;min-height:48px;gap:8px;font-weight:500;color:#4e4b66}
 & .aw-totals>button[aria-expanded=true]{background:rgba(0,151,195,.04)}
 & .aw-tools .aw-icon-button{background:#eff0f7;border-radius:7px;color:#a0a3bd}
 & .aw-tools button[aria-label^="Refresh "],& .aw-tools button[aria-label^="Export "]:not([aria-label="Export History"],[aria-label="Export Payment Requests"]){display:none}
 & .sw-figures{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:0;border:1px solid #eff0f7;border-radius:8px;margin:12px 16px 16px;overflow:hidden}
 & .sw-figures :is(dt,dd){padding:0 16px;margin:0;line-height:40px;overflow-wrap:anywhere}
 & .sw-figures dt{font-size:12px;line-height:36px;font-weight:500;background:#f9faff;color:#a0a3bd;border-bottom:1px solid #eff0f7}
 & .sw-figures dd{font-size:14px;color:#14142b}
 & .sw-fly{position:fixed;left:60px;z-index:80;width:max-content;min-width:144px;max-height:calc(100dvh - 16px);overflow:auto;padding:8px 0;border-radius:7px;background:#222230;color:#dcdcdf;box-shadow:0 4px 12px #0002;animation:sw-show .15s ease-out}
 & .sw-fly button{display:block;text-align:left;padding:0 16px;width:100%;height:32px;min-height:32px;border-radius:0;color:inherit;font-size:14px;font-weight:400;background:transparent}
 & .sw-fly button:is(:hover,:focus-visible){background:#ffffff14}
 & .sw-fly button.selected{font-weight:500;color:white}
 & .sw-money{left:auto;top:51px;width:174px;background:white;color:#181827;padding:5px 0}
 & .sw-money button:is(:hover,:focus-visible){background:#f7f7fc}
 & .sw-targets{display:grid;grid-template-columns:repeat(2,minmax(0,138px));gap:16px;justify-content:center;padding:0}
 & .sw-targets button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;min-height:104px;background:white;border:1px solid #dedde8;border-radius:6px;font-size:14px;color:#181827;font-weight:500}
 & .sw-targets button:only-child,& .sw-targets button:nth-child(3){grid-column:1/-1}
 & .sw-targets button:is(:hover,:focus-visible){background:#f7f7fc;border-color:#0097c3}
 & .sw-cancel{display:flex;justify-content:flex-end;padding-top:24px}
 & .sw-cancel button{min-height:38px;padding:0 24px;background:none;color:#4e4b66;font-weight:500;font-size:14px}
 & .aw-filter-form.sw-directory{display:flex;flex-direction:column;gap:16px;padding:0}
 & .sw-directory :is(label,legend){display:flex;flex-direction:column;gap:8px;font-size:12px;font-weight:500;color:#4e4b66;line-height:14px}
 & .sw-directory fieldset{padding:0;margin:0;border:none;min-width:0}
 & .sw-directory legend{padding:0;margin:0 0 8px}
 & .sw-directory :is(input:not([type=checkbox]),select){min-width:0;width:100%;height:38px;min-height:38px;background:#f7f7fc;border:0;border-radius:6px;padding:0 16px;color:#181827;font-size:14px;font-weight:400}
 & .sw-period{display:flex;align-items:center;background:#f7f7fc;border-radius:6px}
 & .sw-period input[type=date]{padding:0 8px}
 & .sw-directory label.sw-check{display:flex;flex-direction:row;align-items:center;font-size:14px}
 & .sw-directory .sw-check input{width:18px;height:18px;min-height:18px;padding:0;margin:0;accent-color:#0097c3}
 & .sw-directory footer{display:flex;gap:8px;margin-top:auto;padding:12px 0 0}
 & .sw-directory footer button{width:50%;height:38px;min-height:38px}
 & .sw-directory footer button:disabled{color:#a0a3bd!important;background:#eff0f7!important;opacity:1}
 & .sw-staff-sheet .teal:not(:disabled){background:#0097c3;color:white}
 & .sw-staff-sheet>header h2{font-size:16px;font-weight:500;color:#181827}
 & .aw-rail .aw-superwin-wordmark{object-fit:contain}
 & .aw-rail nav .aw-rail-group.selected:before{background:#0097c3}
 & .aw-rail nav .aw-rail-group small>svg{transition:transform .15s}
 & .sw-staff-sheet[aria-label="Transfer To Player"] .sw-staff-error{color:#c52242;font-size:12px}
 @media(min-width:700px){
  & .aw-header-actions .aw-balance{min-width:102px}
  & .aw-toolbar .aw-select-player{display:none}
  & .aw-header-actions .aw-avatar{background:transparent}
  & .aw-tools button[aria-label="Find Player"]:not(:disabled){display:block}
  & .aw-rail .aw-brand img{margin-top:36px}
  & .aw-rail nav .aw-rail-child{min-height:32px;height:32px}
  & .aw-rail footer button{display:grid;place-items:center}
  & .sw-staff-sheet[aria-label="Filters"]::backdrop{background:rgb(0 0 0 / 45%)}
  & .sw-staff-sheet[aria-label="Filters"]>header h2{font-size:14px}
  & .sw-staff-sheet[aria-label="Transfer To Player"] .simple-form .field>span{font-size:12px;font-weight:500}
  & .aw-brand{height:112px;min-height:112px;flex:0 0 112px;padding:0 0 24px!important;align-items:center;justify-content:center}
  & .aw-rail nav .aw-rail-group{min-height:44px;height:44px}
  &:not(.aw-wide) .aw-rail nav .aw-rail-group{padding:0;justify-content:center}
  &:not(.aw-wide) .aw-rail .aw-superwin-wordmark{width:42px;height:auto}
  & .aw-rail .aw-permission-icon{width:28px;height:28px}
  & .aw-search{width:320px;flex:0 1 320px}
  & .aw-table th{height:36px;color:#a0a3bd;background:#f9faff;font-size:12px;font-weight:600}
  & .aw-table td{height:40px;font-size:14px;color:#14142b}
  & .sw-staff-sheet[aria-label="Filters"]{inset:0 0 0 auto;width:420px;height:100dvh;max-height:100dvh;margin:0;border-radius:0;animation:sw-push .22s ease-out}
  & .sw-staff-sheet[aria-label="Filters"]>header{min-height:46px;height:46px;padding:0 16px}
  & .sw-staff-sheet[aria-label="Filters"]>header>button{visibility:visible;left:auto;right:4px;top:1px}
  & .sw-staff-sheet[aria-label="Filters"]>.sw-staff-sheet-body{padding:24px 16px;height:calc(100dvh - 46px);overflow:auto}
  & .sw-directory{min-height:100%}
  & .sw-staff-sheet:has(.sw-targets){width:360px}
  & .sw-staff-sheet:has(.sw-targets)>header button{visibility:hidden}
  & .sw-staff-sheet[aria-label="Transfer To Player"]{width:500px}
  & .sw-staff-sheet[aria-label="Transfer To Player"]>header{height:55px;min-height:55px}
  & .sw-staff-sheet[aria-label="Transfer To Player"]>header button{visibility:hidden}
  & .sw-staff-sheet[aria-label="Transfer To Player"] .simple-form :is(input,select){height:38px;min-height:38px;background:#f7f7fc;border-radius:6px}
 }
 @media(max-width:699px){
  & .aw-header{height:54px!important;min-height:54px;background:#181827;padding:0 12px 0 4px}
  & .aw-header-actions{display:flex;align-items:center;gap:0}
  & .aw-header-actions>button{width:38px;min-width:38px;height:42px;min-height:42px;padding:0;justify-content:center}
  & .aw-header-actions .aw-account-menu{width:38px;min-width:38px;margin-left:5px}
  & .aw-header-actions .aw-balance{width:38px;min-width:38px;background:transparent;padding:0;margin:0}
  & .aw-header-actions .aw-balance>svg:only-child{display:block!important;width:23px;height:23px}
  & .aw-header-actions .aw-create-trigger{margin-right:8px;width:105px;min-width:0;padding:0 10px;background:#152638;color:#0097c3;border-radius:8px;font:500 14px/20px AgentReferenceRoboto,sans-serif}
  & .aw-tools{gap:8px}
  & .aw-toolbar:has(.aw-search-open) .aw-search-open{flex:1 0 100%;order:6;margin-bottom:10px}
  & .aw-toolbar .aw-mobile-title{min-width:0;overflow-wrap:break-word;white-space:normal}
  & .aw-tools:has(.aw-select-player){gap:6px}
  & .aw-tools .aw-select-player{padding:0 4px}
  & .aw-toolbar:has(.aw-toolbar-extra) .aw-toolbar-extra{width:100%;min-width:0}
  & .aw-table td[data-column]::before{font-weight:400!important;color:#a0a3bd!important}
  & .aw-rail nav .aw-rail-child{height:34px;min-height:34px}
  & .sw-staff-sheet[aria-label="Transfer To Player"] .simple-form .field>span{font-size:12px;font-weight:500}
  & .sw-staff-sheet .simple-form .sheet-footer{padding-bottom:max(8px,env(safe-area-inset-bottom))}
  & .aw-tools .aw-icon-button{height:38px;min-height:38px;width:38px;min-width:38px;padding:8px}
  & .aw-mobile-title{font:700 18px/24px AgentReferenceRoboto,sans-serif!important}
  & .aw-toolbar{min-height:54px;padding-right:12px;padding-left:16px}
  & .aw-toolbar .aw-tools{flex-shrink:0}
  & .aw-totals{position:sticky;top:54px;background:white;z-index:4}
  & .aw-totals>button{background:#fafaff;font-size:16px}
  & .sw-figures{grid-template-columns:repeat(2,minmax(0,1fr));padding:12px 0;gap:14px 16px;border:0;margin:0}
  & .sw-figures :is(dt,dd){background:transparent;padding:0;border:0;line-height:20px}
  & .sw-figures dt{font-size:14px;font-weight:400}
  & .sw-figures dd{font-size:16px;font-weight:500;margin-top:2px}
  &.aw-wide .aw-rail .aw-brand{flex:0 0 clamp(130px,25dvh,224px);height:auto;padding:clamp(40px,9dvh,76px) 0 0 40px!important}
  & .aw-rail nav{overscroll-behavior:contain}
  & .aw-rail[aria-hidden=true]{visibility:hidden}
  & .aw-rail .aw-brand .aw-superwin-wordmark{width:145px;height:auto}
  & .aw-table td[data-column]{font:500 16px/20px AgentReferenceRoboto,sans-serif}
  & .aw-table td[data-column]::before{font:400 14px/20px AgentReferenceRoboto,sans-serif;color:#a0a3bd}
  & .sw-staff-sheet[open]{max-height:calc(100dvh - 12px);border-radius:20px 20px 0 0;overflow:auto}
  & .sw-staff-sheet>header{min-height:54px}
  & .sw-staff-sheet .simple-form :is(input,select){background:#f7f7fc;border-radius:6px;min-height:40px}
  & .sw-staff-sheet .simple-form .sheet-footer>button{min-height:38px;border-radius:6px}
  & .sw-directory footer{position:sticky;bottom:0;background:white;padding-bottom:max(8px,env(safe-area-inset-bottom))}
 }
 & .sw-wallet-card{background:#f7f7fc;border-radius:6px;padding:12px;color:#14142b}
 & .sw-wallet-card>strong{display:block;color:#0097bc;font:600 16px/18px AgentReferenceRoboto,sans-serif}
 & .sw-wallet-values{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:8px 0 0;gap:4px}
 & .sw-wallet-values>div:nth-child(2){text-align:center}
 & .sw-wallet-values>div:last-child{text-align:right}
 & .sw-wallet-values dt{font:400 12px/14px AgentReferenceRoboto,sans-serif;color:#85879c}
 & .sw-wallet-values dd{font:700 14px/18px AgentReferenceRoboto,sans-serif;margin:0;overflow-wrap:anywhere}
 & .sw-debit{color:#e52d80}
 & .aw-totals .sr-field,& .aw-transfer-target .sr-field{display:flex!important;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:2px;min-width:0}
 & :is(.aw-totals,.aw-transfer-target) .sr-field>span{font:400 14px/20px AgentReferenceRoboto,sans-serif;color:#a0a3bd}
 & :is(.aw-totals,.aw-transfer-target) .sr-field>strong{font:500 16px/20px AgentReferenceRoboto,sans-serif;color:#14142b;overflow-wrap:anywhere}
 @media(max-width:699px){
  & .aw-header-actions .aw-create-trigger{height:38px!important;min-height:38px!important;margin-right:9px}
  & .aw-header-actions>button:not(.aw-create-trigger){width:40px;min-width:40px}
  & .aw-header-actions .aw-account-menu{width:34px!important;min-width:34px!important;margin-left:8px}
  & .aw-header-actions .aw-avatar b{font-size:18px;font-weight:500}
  & .aw-mobile-menu svg{width:24px;height:24px}
  & .aw-mobile-title{font-size:18px!important;font-weight:700!important}
  &.aw-wide .aw-rail .aw-brand{flex:0 0 clamp(125px,33dvh,240px);padding:clamp(32px,10dvh,74px) 0 0 44px!important}
  & .aw-rail nav button.aw-rail-group{min-height:50px;height:50px;font-size:14px;padding-left:18px;gap:10px}
  & .aw-rail nav button.aw-rail-child{height:32px;min-height:32px;font-size:14px;background:transparent}
  & .aw-rail nav button.aw-rail-group svg{width:20px;height:20px}
  & .aw-rail footer time{font-size:14px}
  & .aw-totals>button{font-size:14px!important}
  & .aw-totals .sr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 0;padding:12px 16px 18px;background:#fafaff}
  & .aw-table tbody>tr:not(.aw-expanded){column-gap:0!important;row-gap:4px!important}
  & .aw-table td[data-column]:not(.aw-open-cell){font-size:16px!important;font-weight:500!important;padding-right:5px}
  & .aw-table td[data-column]::before{font-size:14px!important}
  & .aw-table td .aw-user-link{color:#8690f5!important;font:500 16px/20px AgentReferenceRoboto,sans-serif}
  & .aw-table .aw-state{padding:2px 8px;border-radius:4px;font:500 16px/20px AgentReferenceRoboto,sans-serif}
  & .aw-table .aw-open-cell{gap:0!important}
  & .aw-table .aw-open-cell button{height:32px;min-height:32px}
  & .aw-table .aw-participants{background:#d8eff6;color:#14142b;width:106px;min-height:28px;height:28px;padding:0 8px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;font:500 16px/28px AgentReferenceRoboto,sans-serif}
  & .sw-staff-sheet>header h2{font:600 16px/20px AgentReferenceRoboto,sans-serif}
  & .sw-staff-sheet:has(.sw-targets)>header button{visibility:hidden}
  & .sw-staff-sheet-body:has(>.sw-wallet-card){padding:8px 16px 23px}
  & .sw-staff-sheet-body:has(.sw-targets){padding:8px 16px 0}
  & .sw-targets{grid-template-columns:repeat(2,minmax(0,106px));padding-bottom:8px}
  & .sw-targets button{padding:0;gap:20px}
  & .sw-targets button svg{width:42px!important;height:42px!important;max-width:none}
  & .sw-cancel{margin:0 -16px;min-height:54px;align-items:center;border-top:1px solid #eff0f7;padding:7px 16px max(8px,env(safe-area-inset-bottom))}
  & .sw-staff-sheet-body:has(.sw-agent-money){padding:16px 16px 33px}
  & .aw-action-menu.sw-agent-money{padding:0;gap:0}
  & .aw-action-menu.sw-agent-money button{height:40px;min-height:40px;line-height:20px;font-size:14px!important;font-weight:400!important;color:#14142b}
  & .sw-staff-sheet-body:has(.aw-agent-profile-menu){padding:8px 16px 21px}
  & .aw-agent-profile-menu .aw-profile-row{min-height:40px;height:40px;font-size:14px}
  & .sw-staff-sheet:is([aria-label="Transfer To Agent"],[aria-label="Withdraw From Agent"],[aria-label="Pay Commission"])>header button{visibility:hidden}
  & .sw-staff-sheet:is([aria-label="Transfer To Player"],[aria-label="Transfer To Agent"],[aria-label="Withdraw From Agent"],[aria-label="Pay Commission"]){
   & .sw-staff-sheet-body:has(.simple-form){padding:8px 16px 0}
   & .simple-form{gap:12px;padding:0;margin:0;display:flex;flex-direction:column}
   & .simple-form .field{gap:8px}
   & .simple-form .field>span{line-height:14px;min-height:14px}
   & .simple-form .field:has(select)>span{font:400 14px/18px AgentReferenceRoboto,sans-serif;color:#14142b}
   & .simple-form :is(input:not([type=radio],[type=checkbox]),select,textarea){height:40px!important;min-height:40px!important;padding:0 14px;font:400 14px/20px AgentReferenceRoboto,sans-serif;border:0;background:#f7f7fc;color:#14142b}
   & .simple-form :is(input,textarea)::placeholder{color:#a0a3bd}
   & .simple-form select{appearance:none;background:#f7f7fc url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14'%3E%3Cpath d='M3 5L7 9L11 5' stroke='%23a0a3bd' stroke-linecap='round' stroke-width='2' fill='none'/%3E%3C/svg%3E") no-repeat right 14px center;padding-right:34px;box-shadow:none}
   & .simple-form select:not(:focus-visible){outline:none}
   & .simple-form:has(select) .sheet-footer{margin-top:-5px}
   & .simple-form:has(fieldset) .field:has(select)>span{font:500 12px/14px AgentReferenceRoboto,sans-serif;color:#4e4b66}
   & .simple-form:has(fieldset) select:invalid{color:#a0a3bd}
   & .simple-form .sheet-footer{height:54px;min-height:54px;width:calc(100% + 32px);margin:-4px -16px 0;padding:7px 16px 8px;justify-content:flex-end;border-top:1px solid #eff0f7}
   & .simple-form .sheet-footer>button{min-width:75px;height:38px;font:500 14px/20px AgentReferenceRoboto,sans-serif;background:#0097bc}
   & .simple-form .cancel-link{position:absolute!important;bottom:8px;right:91px;min-width:92px;height:38px;min-height:38px;color:#4e4b66;font:500 14px/20px AgentReferenceRoboto,sans-serif}
   & .simple-form:has(.aw-transfer-target,fieldset) .sheet-footer>button{width:101px}
   & .simple-form:has(.aw-transfer-target,fieldset) .cancel-link{right:117px}
   & .simple-form:has(input[name=amount]:invalid) .sheet-footer>button{background:#60bfd9}
   & .simple-form textarea{height:120px!important;min-height:120px!important;padding-top:10px!important}
   & .simple-form .field:not(:has(select))>span{font:500 12px/14px AgentReferenceRoboto,sans-serif}
   & .simple-form .field:has(select)>span{line-height:18px}
   & .simple-form:has(.transfer-target) .sheet-footer>button{width:110px}
   & .simple-form:has(.transfer-target) .cancel-link{right:126px}
   & .simple-form .field select{background-color:#f7f7fc!important}
   & .simple-form .field select:focus:not(:focus-visible){outline:none}
   & .simple-form .field textarea[name=notes]{height:120px!important}
   & .simple-form .sw-staff-back{font-weight:500}
   & .sw-staff-back{min-height:20px;height:20px;font-size:14px;font-weight:500}
   & .aw-transfer-target{padding:16px;min-height:116px;border-radius:12px}
   & .aw-transfer-target header strong{font-size:16px}
   & .aw-transfer-target .sr-grid{column-gap:0}
  }
 }
 & .sw-to-agent fieldset{min-width:0;border:none;display:flex;flex-wrap:wrap;gap:10px 24px;padding:8px 0 0;margin:0}
 & .sw-to-agent legend{font:500 12px/14px AgentReferenceRoboto,sans-serif;color:#4e4b66;padding:0}
 & .sw-to-agent fieldset label{display:flex;align-items:center;gap:8px;font-size:14px;line-height:20px;color:#4e4b66}
 & .sw-to-agent fieldset label:nth-of-type(3){flex:1 0 100%}
 & .sw-to-agent fieldset input{appearance:auto!important;min-height:18px!important;height:18px!important;width:18px!important;margin:0;padding:0;accent-color:#181827}
 & .sw-to-agent .simple-form .field textarea[name=notes]{height:120px!important;min-height:120px!important;padding:10px 14px!important}
 & .transfer-target>p{display:none}
 & .sw-source-options{display:grid;grid-template-columns:1fr 1fr;min-height:32px;background:#fafaff;border-radius:6px}
 & .sw-source-options label{position:relative;display:grid;place-items:center;border:1px solid transparent;border-radius:6px;cursor:pointer;color:#181827;font:400 14px/20px AgentReferenceRoboto,sans-serif}
 & .sw-source-options label.selected{background:white;color:#0097c3;border-color:#0097c3}
 & .sw-source-options label:focus-within{outline:2px solid #0097c3}
 & .sw-source-options input{position:absolute;inset:0;opacity:0;width:100%;min-height:0!important;height:100%!important;margin:0;cursor:pointer}
 & .sw-managed .simple-form .field:has(select)>span{font:500 12px/14px AgentReferenceRoboto,sans-serif!important;color:#4e4b66!important}
 & .sw-managed .field :is(input,textarea,select):disabled{color:#a0a3bd;opacity:1;-webkit-text-fill-color:#a0a3bd}
 & .sw-managed .simple-form .sheet-footer button:disabled{opacity:.6;cursor:not-allowed}
 @media(max-width:699px){
  & .sw-to-agent .simple-form .sheet-footer>button{width:101px}
  & .sw-to-agent .simple-form .cancel-link{right:117px}
  & .sw-to-agent .simple-form .field select{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14'%3E%3Cpath d='M3 5L7 9L11 5' stroke='%23a0a3bd' stroke-linecap='round' stroke-width='2' fill='none'/%3E%3C/svg%3E")!important;background-position:right 14px center!important;background-repeat:no-repeat!important}
 }
 @media(min-width:700px){
  & .sw-staff-sheet:has(.sw-to-agent){width:500px}
  & .sw-staff-sheet:has(.sw-to-agent)>header button{visibility:hidden}
  & .sw-staff-sheet-body:has(.sw-to-agent){padding:24px}
  & .sw-to-agent .simple-form{display:flex;flex-direction:column;gap:16px;position:relative;padding:0}
  & .sw-to-agent .simple-form .field{display:grid;gap:8px}
  & .sw-to-agent .simple-form .field>span{font:500 12px/14px AgentReferenceRoboto,sans-serif;color:#4e4b66}
  & .sw-to-agent .simple-form .field :is(input,select,textarea){height:38px;min-height:38px;padding:0 14px;border:0;border-radius:6px;background:#f7f7fc;font:400 14px/18px AgentReferenceRoboto,sans-serif}
  & .sw-to-agent .simple-form .sheet-footer{display:flex;width:100%;justify-content:flex-end;padding:0;margin:8px 0 0}
  & .sw-to-agent .simple-form .sheet-footer button,& .sw-to-agent .simple-form .cancel-link{height:38px;min-height:38px;border:0;border-radius:6px;font:500 14px/20px AgentReferenceRoboto,sans-serif}
  & .sw-to-agent .simple-form .sheet-footer button{width:101px;background:#0097c3;color:white}
  & .sw-to-agent .simple-form .cancel-link{width:93px;position:absolute;bottom:0;right:117px;background:none;color:#4e4b66}
 }
 @media(prefers-reduced-motion:reduce){& .sw-fly,& .sw-staff-sheet[open]{animation:none!important}}
}
body:has(.sw-workspace.aw-wide .aw-mobile-scrim){overflow:hidden}
@keyframes sw-push{from{transform:translateX(100%)}}
@keyframes sw-show{from{opacity:0;transform:translateY(-4px)}}
`
