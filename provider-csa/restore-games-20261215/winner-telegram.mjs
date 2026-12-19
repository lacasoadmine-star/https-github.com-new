// Preserve the Home and support URLs and the publication schedule. Only
// existing winner headlines and the bot's navigation gain a direct target.
export function winnerLinks(source) {
  const patch = (from, to) => {
    if (source.split(from).length !== 2) throw Error('Unexpected Telegram navigation');
    source = source.replace(from, () => to);
  };
  patch("inline_keyboard:[[{text:'Superwin Games',url:'https://superwinn.net/'}",
    "inline_keyboard:[[{text:'Live Winners',url:'https://superwinn.net/?view=winners'}],[{text:'Superwin Games',url:'https://superwinn.net/?view=games'}");
  patch(' return caption_entities.length?{caption,caption_entities}:{caption};',
    String.raw` const headline=/^[🏆✨🎉] SUPERWIN  ·  (TOP WINNERS|WINNER SPOTLIGHT|ON THE BOARD|GAME HIGHLIGHT)\n/u.exec(caption);
 if(headline&&caption_entities.length){
  const label=headline[1];
  caption_entities.unshift({type:'text_link',offset:caption.indexOf(label),length:label.length,url:'https://superwinn.net/?view=winners'});
 }
 return caption_entities.length?{caption,caption_entities}:{caption};`);
  return source;
}
