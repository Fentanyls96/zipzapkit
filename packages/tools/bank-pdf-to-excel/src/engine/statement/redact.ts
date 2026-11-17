function keepFour(text: string): string {
  const digits = text.replace(/\D/g,'');
  let remaining = digits.length - 4;
  return text.replace(/\d/g,digit => remaining-- > 0 ? '*' : digit);
}
export function redactDescription(text: string): string {
  // ISO 13616 country lengths bound a spaced IBAN so the following words survive.
  const lengths: Record<string,number> = {AD:24,AE:23,AL:28,AT:20,AZ:28,BA:20,BE:16,BG:22,BH:22,BR:29,BY:28,CH:21,CR:22,CY:28,CZ:24,DE:22,DK:18,DO:28,EE:20,EG:29,ES:24,FI:18,FO:18,FR:27,GB:22,GE:22,GI:23,GL:18,GR:27,GT:28,HR:21,HU:28,IE:22,IL:23,IS:26,IT:27,JO:30,KZ:20,KW:30,LB:28,LC:32,LI:21,LT:20,LU:20,LV:21,MC:27,MD:24,ME:22,MK:19,MR:27,MT:31,MU:30,NL:18,NO:15,PK:24,PL:28,PS:29,PT:25,QA:29,RO:24,RS:22,SA:24,SC:31,SE:24,SI:19,SK:24,SM:27,ST:25,SV:28,TL:23,TN:24,TR:26,UA:29,VA:22,VG:24,XK:20};
  return text
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/gi, candidate => {
      const length = lengths[candidate.slice(0,2).toUpperCase()];
      if (!length) return candidate;
      let count = 0, end = 0;
      while (end < candidate.length && count < length) {if (candidate[end] !== ' ') count++; end++;}
      if (count !== length) return candidate;
      const iban = candidate.slice(0,end).replace(/ /g,'');
      return '*'.repeat(length-4)+iban.slice(-4)+candidate.slice(end);
    })
    .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi,'***@***')
    .replace(/\+?\d[\d ().-]{5,}\d/g, match => match.replace(/\D/g,'').length >= 7 ? keepFour(match) : match)
    .replace(/\d{7,}/g,keepFour);
}
