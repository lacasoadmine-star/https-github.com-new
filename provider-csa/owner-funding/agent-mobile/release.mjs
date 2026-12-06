export const revision = 'agent-mobile-20261206-r5';

function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw Error('Agent wrapper changed: '+from.slice(0,75));
  return source.replace(from,to);
}

export function patchAgentWrapper(source) {
  let wrapper = "import {patchAgentMobile} from './agent-mobile/workflows.mjs';\n"+
    "import {mobileWorkflowCss} from './agent-mobile/style.mjs';\n"+source;
  const pipeline = 'patchAgentReferenceUi(patchAgentRoleUi(patchPortalEntry(patchAgentFinanceUi(patchOverviewUi(patchOwnerFundingUi(source))))))';
  wrapper = replaceOnce(wrapper,pipeline,'patchAgentMobile('+pipeline+')');
  wrapper = replaceOnce(wrapper,"agentReferenceCss+compactReferenceCss","agentReferenceCss+compactReferenceCss+mobileWorkflowCss");
  return replaceOnce(wrapper,'agent-reference-20261206-r4',revision);
}
