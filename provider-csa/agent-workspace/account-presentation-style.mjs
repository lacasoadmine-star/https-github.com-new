export const accountPresentationCss = `
.aw-app .aw-account-reference>.aw-account-heading{min-height:58px;padding:5px 16px;margin:0;background:#faf9fd;gap:10px}
.aw-app .aw-account-reference>.aw-account-heading h1{flex:1;margin:0;font-size:18px;line-height:1.35;font-weight:700;color:#171727;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-app .aw-account-reference>.aw-account-heading>button{flex:none;width:28px;min-width:28px;height:44px;padding:0;color:#a6a3b4;font-size:30px;line-height:1;background:none;border:0}
.aw-account-record-tools,.aw-account-record-search{display:none}
.aw-app .aw-account-reference>.sr-tabs{gap:30px;padding:0 16px;background:#faf9fd;border:0;margin:0;overflow-x:auto;scrollbar-width:none}
.aw-app .aw-account-reference>.sr-tabs::-webkit-scrollbar{display:none}
.aw-app .aw-account-reference>.sr-tabs button{font-size:16px;min-height:52px;font-weight:400;padding:10px 2px;flex:none}
.aw-app .aw-account-reference>.sr-tabs button.active{font-weight:500;color:#0096c3;box-shadow:inset 0 -3px #0096c3}
.aw-app .aw-account-reference .aw-general.aw-account-general{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;padding:18px 16px 26px;border:0;border-radius:0;max-width:680px;background:#fff}
.aw-app .aw-account-general>label{display:grid;gap:8px;margin:0;color:#aaa5b7;font-size:14px;line-height:1.4}
.aw-app .aw-account-general>label>input,.aw-app .aw-account-general>label>textarea{box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:11px 16px;background:#f6f5fa!important;border:1px solid #eeedf3!important;border-radius:5px;color:#8f8b9c!important;opacity:1!important;font:400 16px/1.4 Roboto,Arial,sans-serif!important;-webkit-text-fill-color:#8f8b9c}
.aw-app .aw-account-general>label>textarea{min-height:110px;resize:vertical}
.aw-account-id-row{display:flex;align-items:center;gap:8px;min-height:36px;grid-column:1/-1}
.aw-account-id-chip{display:inline-flex;align-items:center;gap:5px;background:#f3f1fa;color:#565164;padding:5px 8px;border-radius:4px;font-size:13px;line-height:1.4}
.aw-account-copy{display:grid;place-items:center;width:36px;height:36px;border:0;background:none;color:#aaa5b7;font-size:21px}
.aw-account-general-settings{display:grid;gap:20px;padding:2px 0;grid-column:1/-1}
.aw-account-setting{display:flex;align-items:center;gap:12px;min-height:28px;color:#aaa5b7;font-size:14px;line-height:1.45}
.aw-account-setting-unavailable{display:inline-grid;place-items:center;flex:none;width:34px;height:20px;background:#f6f5fa;border-radius:4px;color:#aaa5b7}
.aw-account-setting input[role=switch]{appearance:none;-webkit-appearance:none;width:34px;min-width:34px;height:20px;min-height:20px;padding:0;border:0!important;background:#d9d7e1!important;border-radius:11px;position:relative;opacity:.7!important}
.aw-account-setting input[role=switch]::after{content:'';position:absolute;width:14px;height:14px;border-radius:50%;background:#fff;top:3px;left:3px}
.aw-account-setting input[role=switch]:checked{background:#0096c3!important}
.aw-account-setting input[role=switch]:checked::after{left:17px}
.aw-account-parent-editor{border-top:1px solid #eeedf3;padding-top:20px;grid-column:1/-1}
.aw-app .aw-account-preview>.sr-tabs{margin:-8px 0 10px;padding:0;gap:0;border:0}
.aw-app .aw-account-preview>.sr-tabs>button{width:50%;font-size:14px;min-height:44px;text-align:center}
.aw-app .aw-account-preview .sr-details>.sr-field{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:12px;align-items:start;min-height:32px;padding:7px 0;border:0}
.aw-app .aw-account-preview .sr-details .sr-field>span{color:#aaa5b7;font-size:14px;line-height:1.4}
.aw-app .aw-account-preview .sr-details .sr-field>strong{font-size:14px;line-height:1.4;color:#171727;font-weight:500;overflow-wrap:anywhere}
.aw-app .aw-account-preview .sr-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.aw-app .aw-account-preview .sr-grid>div{display:grid;align-content:start;gap:5px;min-height:45px}
.aw-app .aw-account-preview .sr-grid small{color:#aaa5b7;font-size:14px}
.aw-app .aw-account-preview .sr-grid strong{font-size:16px;color:#171727;font-weight:500}
.aw-app .aw-account-limits{border:0;border-radius:0;padding:16px;background:#fff;max-width:680px}
.aw-account-currency{display:flex;justify-content:flex-end;margin-bottom:14px}
.aw-account-currency>span{display:inline-block;border-radius:5px;background:#434b69;color:#fff;font-size:14px;padding:8px 18px}
.aw-app .aw-account-limits .account-operation-limits{padding:0;border:0;border-radius:0;box-shadow:none}
.aw-app .aw-account-limits .account-operation-limits h3{color:#0096c3;font-size:16px;font-weight:500}
.aw-app .aw-account-limits .account-operation-limits .field{font-size:14px;color:#aaa5b7}
.aw-app .aw-account-limits .account-operation-limits input{background:#f6f5fa;border:1px solid #eeedf3;border-radius:5px;font-size:16px;min-height:44px}
.aw-account-credit{padding-top:18px;border-top:1px solid #eeedf3;margin-top:20px}
@media(max-width:699px){
 .aw-app .aw-account-reference>.aw-data>.aw-toolbar,.aw-app .aw-account-reference>.aw-data>.aw-panel>.aw-toolbar{display:none}
 .aw-app .aw-account-reference>.aw-data>.aw-panel>.aw-table-body{padding:16px;min-height:calc(100dvh - 164px)}
 .aw-app .aw-account-reference .aw-account-record-tools{display:flex;flex:none;gap:6px;margin-left:auto}
 .aw-account-record-tools .aw-icon-button{width:38px;min-width:38px;height:38px;min-height:38px;padding:8px}
 .aw-account-record-tools .aw-icon-button>svg{width:23px;height:23px}
 .aw-app .aw-account-reference>.aw-account-record-search{display:flex;align-items:center;gap:10px;margin:0;padding:5px 16px 12px;background:#faf9fd;color:#a0a3bd}
 .aw-account-record-search>input{flex:1;min-width:0;width:100%;min-height:40px;border:0!important;border-radius:5px;background:#eeeef6!important;color:#171727!important;padding:8px 12px!important;font:400 16px/1.4 Roboto,Arial,sans-serif!important}
 .aw-app .aw-account-reference .aw-table td{font-weight:500}
 .aw-app .aw-account-reference .aw-table td[data-column=date],.aw-app .aw-account-reference .aw-table td[data-column=start],.aw-app .aw-account-reference .aw-table td[data-column=end],.aw-app .aw-account-reference .aw-table td[data-column=next]{font-size:14px}
 .aw-app .aw-account-reference .aw-table td[data-column=id] .aw-id-value{max-width:100%;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
}
`;
