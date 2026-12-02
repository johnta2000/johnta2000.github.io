import {JSDOM} from 'jsdom';

// Published Affil bullets may contain encoded entities and inline links. Compare what those strings display.
export function publishedText(value) {
  if(typeof value!=='string' || value.length>12000)throw Error('Invalid published marketing bullet.');
  const content=JSDOM.fragment(value);
  for(const el of content.querySelectorAll('*')){
    if(!/^(A|STRONG|B|EM|I|SUP|SUB|SPAN|U|BR)$/.test(el.tagName) ||
       el.hasAttribute('hidden') || el.hasAttribute('style') || el.getAttribute('aria-hidden')==='true')
      throw Error('The published bullet contains markup that needs review.');
    if(el.tagName==='BR')el.replaceWith(' ');
  }
  return content.textContent;
}
