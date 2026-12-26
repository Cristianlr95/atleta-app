/* ATLETA Tactical HUD: regenerate from the installed MIT Ionicons source.
 * No network/downloads required. Preserve the public PNG names and brand icon.
 * Run: node tools/atleta-tactical-icons.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const base = path.resolve(__dirname, '../src/assets/icons/atleta-raster-v1');
const source = path.resolve(__dirname, '../node_modules/ionicons/dist/svg');
const palette = { neutral:'#dcebf0', cyan:'#55dff4', lime:'#d7ff00', gold:'#ffd45c', warn:'#ffb45e', bad:'#ff8c88' };
const icons = {
  action_accept:['checkmark-outline','lime'], action_add:['add-outline','lime'],
  action_edit:['pencil-outline','neutral'],action_filter:['funnel-outline','cyan'],
  action_hide:['eye-off-outline','neutral'], action_open_match:['enter-outline','cyan'],
  action_reject:['close-outline','bad'], action_remove:['trash-outline','bad'],
  action_save:['save-outline','lime'], action_search:['search-outline','cyan'], action_view:['eye-outline','neutral'],
  auth_security:['shield-checkmark-outline','cyan'],
  comp_best_role:['locate-outline','cyan'], comp_effectiveness:['speedometer-outline','lime'],
  comp_goal_contribution:['football-outline','lime'], comp_level:['layers-outline','cyan'],
  comp_level_up:['trending-up-outline','lime'], comp_medal:['medal-outline','gold'],
  comp_mvp:['star-outline','gold'],comp_overall:['stats-chart-outline','cyan'],
  comp_stats:['bar-chart-outline','cyan'],comp_streak:['flame-outline','gold'],
  comp_trophy:['trophy-outline','gold'],comp_versatility:['shuffle-outline','cyan'],
  comp_xp:['flash-outline','lime'],event_assist:['custom-assist','cyan'],event_goal:['custom-scored','lime'],
  match_calendar:['calendar-outline','cyan'],match_create:['custom-calendar-add','lime'],
  match_format:['custom-field','cyan'],match_invite:['mail-outline','cyan'],
  match_lineup:['custom-lineup','lime'],match_location:['location-outline','cyan'],
  match_participants:['people-outline','cyan'],match_play:['play-outline','lime'],
  match_rules:['document-text-outline','neutral'],match_teams:['people-circle-outline','cyan'],match_time:['time-outline','cyan'],
  nav_home:['home-outline','cyan'],nav_matches:['calendar-outline','cyan'],
  nav_profile:['person-circle-outline','cyan'],nav_ranking:['podium-outline','cyan'],
  notification:['notifications-outline','warn'], position_unselected:['help-outline','neutral'],
  rating_star_filled:['star','gold'],rating_star_outline:['star-outline','gold'],
  result_draw:['remove-outline','warn'], result_loss:['arrow-down-outline','bad'], result_win:['arrow-up-outline','lime'],
  role_attack:['custom-attack','lime'],role_coach:['clipboard-outline','gold'],
  role_defense:['shield-outline','cyan'],role_goalkeeper:['custom-glove','cyan'],
  role_midfield:['custom-midfield','lime'],role_wingback:['custom-wing','cyan'],
  social_friends:['people-outline','cyan'],
  status_canceled:['ban-outline','bad'],status_confirmed:['checkmark-circle-outline','lime'],
  status_finished:['flag-outline','neutral'],status_in_assembly:['hourglass-outline','warn'],
  status_in_progress:['pulse-outline','lime'],status_pending:['time-outline','warn'],status_ready:['checkmark-done-outline','lime'],
  status_rejected:['close-circle-outline','bad'],
};
const custom = {
  'custom-assist':'<circle cx="112" cy="368" r="44"/><path d="M156 348C240 260 270 220 390 148M291 144h103v103"/><circle cx="397" cy="112" r="24" fill="currentColor" stroke="none"/>',
  'custom-field':'<rect x="72" y="112" width="368" height="288" rx="20"/><path d="M256 112v288M72 196h68v120H72m368-120h-68v120h68"/><circle cx="256" cy="256" r="55"/>',
  'custom-lineup':'<rect x="84" y="72" width="344" height="368" rx="22"/><path d="M84 256h344"/><circle cx="256" cy="128" r="26" fill="currentColor"/><circle cx="164" cy="214" r="22" fill="currentColor"/><circle cx="348" cy="214" r="22" fill="currentColor"/><circle cx="164" cy="350" r="22" fill="currentColor"/><circle cx="348" cy="350" r="22" fill="currentColor"/>',
  'custom-attack':'<path d="M94 350l162-162 162 162M94 244l162-162 162 162"/><circle cx="256" cy="398" r="38"/>',
  'custom-scored':'<path d="M72 396V104h368v292M72 316h82m204 0h82M152 104v98m104-98v98m104-98v98M72 202h368"/><circle cx="256" cy="350" r="76"/><path d="M256 274v32l42 30-15 45h-54l-15-45 42-30"/>',
  'custom-glove':'<path d="M180 444v-63l-67-111c-18-31 18-57 43-30l30 36V99c0-38 47-37 47 0v117-154c0-39 51-41 51 0v154-134c0-36 46-36 46 0v150-92c0-38 48-38 48 0v142c0 51-18 81-57 103v59zM180 394h141M224 319c18-23 45-36 77-36"/>',
  'custom-calendar-add':'<rect x="72" y="105" width="368" height="330" rx="32"/><path d="M156 65v80M356 65v80M72 198h368M256 250v137m-68-68h136"/>',
  'custom-midfield':'<rect x="72" y="94" width="368" height="324" rx="20"/><path d="M256 94v324"/><circle cx="256" cy="256" r="68"/><circle cx="256" cy="256" r="25" fill="currentColor"/>',
  'custom-wing':'<path d="M104 405V110h298M104 336c95 0 178-65 250-182m-99 18h105v105"/><circle cx="104" cy="405" r="28" fill="currentColor"/>'
};
function glyph(name) {
  if (custom[name]) return '<g fill="none" stroke="currentColor" stroke-width="30" stroke-linecap="round" stroke-linejoin="round">'+custom[name]+'</g>';
  const svg = fs.readFileSync(path.join(source,name+'.svg'),'utf8');
  return svg.replace(/^[\s\S]*?<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'');
}
function badge(key,name,tone) {
  const c=palette[tone];
  const award=['comp_medal','comp_mvp','comp_trophy','comp_streak','comp_level','comp_level_up'].includes(key);
  const shell=award?'M48 3 88 26 88 70 48 93 8 70 8 26Z':'M19 5H77L91 19V77L77 91H19L5 77V19Z';
  const detailing=award
    ? '<path d="M13 28 48 8 83 28M13 68 48 88 83 68" fill="none" stroke="'+c+'" stroke-width="1.5" opacity=".7"/>'
    : '<path d="M22 11H74M39 85H57" stroke="'+c+'" stroke-width="2" opacity=".75" stroke-linecap="round"/>';
  const symbol = award ? glyph(name).replaceAll('stroke="currentColor"','stroke="url(#reward)"') : glyph(name);
  const size=award?65:78, inset=(96-size)/2;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><defs>'+
    '<linearGradient id="base" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#193844"/><stop offset=".55" stop-color="#102630"/><stop offset="1" stop-color="#07141b"/></linearGradient>'+
    '<linearGradient id="reward" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f7fbef"/><stop offset=".42" stop-color="'+c+'"/><stop offset="1" stop-color="'+c+'"/></linearGradient></defs>'+
    '<path d="'+shell+'" fill="url(#base)" stroke="'+c+'" stroke-opacity="'+(award?'.7':'.45')+'" stroke-width="2"/>'+
    detailing+'<svg x="'+inset+'" y="'+inset+'" width="'+size+'" height="'+size+'" viewBox="0 0 512 512" fill="currentColor" color="'+c+'">'+symbol+'</svg></svg>';
}
(async()=>{
  const actual=fs.readdirSync(base).filter(n=>/^ic_.*_96\.png$/.test(n)&&n!=='ic_brand_google_96.png');
  const intended=Object.keys(icons).map(k=>'ic_'+k+'_96.png');
  if(actual.sort().join('|')!==intended.sort().join('|')) throw Error('Asset coverage mismatch '+actual.filter(n=>!intended.includes(n))+' / '+intended.filter(n=>!actual.includes(n)));
  // Prevalidate all referenced glyphs before writing any assets.
  const svgs=Object.entries(icons).map(([k,[g,t]])=>[k,badge(k,g,t)]);
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({viewport:{width:96,height:96},deviceScaleFactor:1});
    for(const [key,svg] of svgs){
      await page.setContent('<html><body style="margin:0;background:transparent;overflow:hidden">'+svg+'</body></html>');
      await page.screenshot({path:path.join(base,'ic_'+key+'_96.png'),omitBackground:true});
    }
  } finally { await browser.close(); }
  console.log('Regenerated '+svgs.length+' / '+actual.length+' icons; official Google untouched.');
})().catch(e=>{console.error(e);process.exitCode=1;});