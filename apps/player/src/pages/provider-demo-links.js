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
const pragmaticPages = Object.freeze({
  "big-bass-christmas-blast-1000": "https://www.pragmaticplay.com/en/games/big-bass-christmas-blast-1000/",
  "super-golden-spins": "https://www.pragmaticplay.com/en/games/super-golden-spins/",
  "chronos-sands-of-eternity": "https://www.pragmaticplay.com/en/games/chronos-sands-of-eternity/",
  "starlight-princess-pop": "https://www.pragmaticplay.com/en/games/starlight-princess-pop/?cur=USD&gamelang=en",
  "xmas-guardians-megaways": "https://www.pragmaticplay.com/en/games/xmas-guardians-megaways/?cur=USD&gamelang=en",
  "sugar-megarush": "https://www.pragmaticplay.com/en/games/sugar-megarush/?cur=USD&gamelang=en",
  "jewels-of-ra": "https://www.pragmaticplay.com/en/games/jewels-of-ra/?cur=USD&gamelang=en"
});
const catalogues = Object.freeze({
  smartsoft:"https://www.smartsoftgaming.com/games",
  pragmaticplay:"https://www.pragmaticplay.com/en/games/",
  galaxsys:"https://galaxsys.co/games/all/all/",
  tada:"https://tadagaming.com/games",
});
export function providerLinks(game) {
  const studio = game?.studio;
  const catalogue = Object.hasOwn(catalogues, studio) ? catalogues[studio] : "";
  if (studio === "pragmaticplay" && game.id_kind === "local_discovery" && typeof game.game_id === "string") {
    const prefix = "local:pragmaticplay:";
    const slug = game.game_id.startsWith(prefix) ? game.game_id.slice(prefix.length) : "";
    if (Object.hasOwn(pragmaticPages, slug)) return {catalogue,demo:pragmaticPages[slug],status:"published_demo_page"};
  }
  if (studio !== "smartsoft" || game.id_kind !== "local_discovery") return {catalogue, demo:"", status:"pending_review"};
  const prefix = "local:smartsoft:";
  if (typeof game.game_id !== "string" || !game.game_id.startsWith(prefix)) return {catalogue,demo:"",status:"pending_review"};
  const slug = game.game_id.slice(prefix.length);
  if (!Object.hasOwn(smartsoft, slug)) return {catalogue,demo:"",status:"pending_review"};
  // Imported metadata cannot supply a launch URL. Only the reviewed map can.
  const [category, name, suffix] = smartsoft[slug];
  return {catalogue,demo:origin+"GameCategory="+category+"&GameName="+name+suffix,status:"published_url_only"};
}
