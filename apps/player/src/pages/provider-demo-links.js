// Exact published demo targets, observed on SmartSoft's public catalogue.
// Publication is evidence of a link, not evidence of successful gameplay.
// No account data, wallet credentials, or real-money sessions are passed.
const origin = "https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?";
const standard = "&Lang=en&PortalName=DEMO&ReturnUrl=https%3A%2F%2Fwww.smartsoftgaming.com&Token=DEMO";
const short = "&PortalName=demo&Token=DEMO";
const alternate = "&PortalName=DEMO&ReturnUrl=https%3A%2F%2Fwww.smartsoftgaming.com%2F&Token=DEMO";
const smartsoft = {
  "multi-hot-5": ["Slots","MultiHot5",standard],
  "foxy-hot-20": ["Slots","FoxyHot20",standard],
  "multi-hot-100": ["Slots","MultiHot100",short],
  "multi-hot-20": ["Slots","MultiHot20",short],
  "multi-hot-40": ["Slots","MultiHot40",short],
  "multi-hot-5-super-wilds": ["","MultiHot5SuperWilds",alternate],
  "multi-hot-5-burn-wilds": ["","MultiHot5BurnWilds",alternate],
  "multi-hot-5-deluxe": ["Slots","MultiHot5Deluxe",standard],
  "jetx": ["JetX","JetX",standard],
  "helicopter-x": ["XGames","HelicopterX",standard],
  "plinko-x": ["","PlinkoX",alternate],
  "mine-island": ["Games","MineIsland",standard],
  "balloon": ["Games","Balloon",standard],
  "habesha-fortune-5": ["","HabeshaFortune5",standard],
  "multi-hot-ways": ["Slots","MultiHotWays",standard],
  "multi-hot-wheel": ["Games","MultiHotWheel",standard],
  "safari-simba": ["Slots","SafariSimba",standard],
  "football-x": ["Games","FootballX",standard],
  "cricket-x": ["XGames","CricketX",standard],
  "burning-ice-40": ["Slots","BlazingHot40",standard],
  "burning-ice-10": ["Slots","BlazingHot10",standard],
  "hot-samba": ["Slots","HotSamba",standard],
};
const catalogues = Object.freeze({
  smartsoft:"https://www.smartsoftgaming.com/games",
  pragmaticplay:"https://www.pragmaticplay.com/en/games/",
  galaxsys:"https://galaxsys.co/games/all/all/",
  tada:"https://tadagaming.com/games",
});
export function providerLinks(game) {
  const studio = game?.studio;
  const catalogue = Object.hasOwn(catalogues, studio) ? catalogues[studio] : "";
  if (studio !== "smartsoft" || game.id_kind !== "local_discovery") return {catalogue, demo:"", status:"pending_review"};
  const prefix = "local:smartsoft:";
  if (typeof game.game_id !== "string" || !game.game_id.startsWith(prefix)) return {catalogue,demo:"",status:"pending_review"};
  const slug = game.game_id.slice(prefix.length);
  if (!Object.hasOwn(smartsoft, slug)) return {catalogue,demo:"",status:"pending_review"};
  // Imported metadata cannot supply a launch URL. Only the reviewed map can.
  const [category, name, suffix] = smartsoft[slug];
  return {catalogue,demo:origin+"GameCategory="+category+"&GameName="+name+suffix,status:"published_url_only"};
}
