import {preparePlayLink} from '/csa-assets-r3/preferences.mjs?v=unified-back-20261206-r8';
for(const link of document.querySelectorAll('a[data-play]'))preparePlayLink(link);
