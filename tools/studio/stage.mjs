import {at,star,scale} from './ink.mjs';
import {chef,jacket,stack} from './chef.mjs';
import {ardu,chefWord,prompt} from './lettering.mjs';
export function title(label='A START'){
  return jacket()+at(1,0,scale(.93,94,0,chef()))+stack(93,45)+star(67,5,3)+star(120,5,3)+
    star(124,40,3)+ardu()+chefWord()+prompt(label);
}
