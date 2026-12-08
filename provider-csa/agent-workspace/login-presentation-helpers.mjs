// Replace only the public Agent sign-in wrapper. The retained bm form owns
// credentials, password visibility, validation, submission, busy and error state.
export function AWLogin(props) {
  m.useEffect(()=>{document.title='Superwin Agent System';},[]);
  return AWEl('section',{className:'aw-login-page','aria-label':'Agent sign in'},
    AWEl('aside',{className:'aw-login-aside','aria-hidden':true},AWEl(AWLogo,{})),
    AWEl('div',{className:'aw-login-panel'},
      AWEl('header',{className:'aw-login-header'},AWEl(AWLogo,{}),AWEl('span',{className:'aw-login-language'},'🇺🇸')),
      AWEl('div',{className:'aw-login-content'},AWEl('div',{className:'aw-login-card'},
        AWEl('p',{className:'aw-login-eyebrow'},'Sign In'),
        AWEl('h1',{className:'aw-login-title'},'Welcome Back!'),
        AWEl(bm,props)))));
}
