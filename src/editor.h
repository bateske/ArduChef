// A single 495-byte draft, no heap. Separators inside the buffer are the
// same ones used over USB. Pick a word, type a character, or advance field.
const char names[] PROGMEM="Title\0Ingredients\0Directions";
const char keys[] PROGMEM="ABCDEFGHIJKLM""NOPQRSTUVWXYZ""1234567890./-"" ,:;()!?+%&*'";
const char pantry[] PROGMEM=
  "flour\0sugar\0milk\0eggs\0butter\0salt\0pepper\0oil\0water\0"
  "rice\0onion\0garlic\0tomato\0cheese\0bread\0lemon\0chicken\0beef\0"
  "potatoes\0carrots\0beans\0pasta\0stock\0yogurt\0cream\0honey\0oats\0"
  "apples\0chocolate\0baking powder\0cinnamon\0vanilla\0";
const char measures[] PROGMEM=
  "1 \0" "2 \0" "1/2 \0" "1/4 \0" "3/4 \0" "cup \0" "cups \0" "tbsp \0" "tsp \0"
  "g \0kg \0ml \0oz \0lb \0";
const char verbs[] PROGMEM=
  "Mix \0Add \0Stir \0Heat \0Bake \0Cook \0Simmer \0Chop \0Preheat \0"
  "Boil \0Fry \0Drain \0Whisk \0Serve \0until \0for \0minutes.\0";
PGM_P nth(PGM_P p,uint8_t i) {
  while(i--) p+=strlen_P(p)+1;
  return p;
}
void keyboard() {
  char *start=draft.text;
  if(field) start=strchr(start,'\n')+1;
  if(field==2) start=strstr(start,"\n\n")+2;
  char *end=field==2?draft.text+draft.size:(field==1?strstr(start,"\n\n"):strchr(start,'\n'));
  if(btn&B) {
    if(end>start && end[-1]=='\r') {
      memmove(end-1,end,draft.text+draft.size-end+1);draft.size--;
    }
    action=0;enter(OPTIONS);return;
  }
  if(btn&UP) ky=(ky+5)%6;
  if(btn&DOWN) ky=(ky+1)%6;
  uint8_t optionsCount=group==0?32:group==1?14:17;
  if(ky==0) {
    if(btn&LEFT) sample=(sample+optionsCount-1)%optionsCount;
    if(btn&RIGHT) sample=(sample+1)%optionsCount;
  } else {
    uint8_t width=ky==5?5:13;
    kx%=width;
    if(btn&LEFT) kx=(kx+width-1)%width;
    if(btn&RIGHT) kx=(kx+1)%width;
  }
  PGM_P word=nth(group==0?pantry:group==1?measures:verbs,sample);
  if(btn&A) {
    uint8_t len=0;
    char c=0;
    if(!ky) len=strlen_P(word);
    else if(ky<5) {
      c=pgm_read_byte(keys+13*(ky-1)+kx);
      if(caps==false && c>='A' && c<='Z' && end!=start && end[-1]!='\r') c+=32;
      len=1;
    } else if(kx==0) {
      group=(group+1)%3; sample=0; ky=0;return;
    } else if(kx==1) caps=!caps;
    else if(kx==2) {
      if(end!=start) {
        memmove(end-1,end,draft.text+draft.size-end+1);draft.size--;
        if(end-start>1 && end[-2]=='\n') end[-2]='\r';
      }
      return;
    } else if(kx==3) {
      if(field && end!=start && end[-1]!='\r') {c='\r';len=1;}
    } else {
      if(end>start && end[-1]=='\r') {
        memmove(end-1,end,draft.text+draft.size-end+1);draft.size--;
      }
      field=(field+1)%3;group=field==2?2:field==1?1:0;sample=ky=0;return;
    }
    if(len) {
      if(draft.size+len<=LIMIT && (field || end-start+len<=60)) {
        memmove(end+len,end,draft.text+draft.size-end+1);
        if(end>start && end[-1]=='\r') end[-1]='\n';
        if(!ky) memcpy_P(end,word,len); else *end=c;
        draft.size+=len; end+=len;
      } else message=18;
    }
  }
  label(1,0,nth(names,field));
  digits(87,0,draft.size);txt(94,0,"B Opt");
  if(message) {message--;txt(1,0,"Full!       ");}
  invert(0);
  if(end-start>20) start=end-20;
  uint8_t x=0;
  while(start<end) {glyph(x,1,(*start=='\n'||*start=='\r')?'|':*start);x+=6;start++;}
  if(tick&4) glyph(x,1,'_');
  txt(1,2,"<"); label(14,2,word);txt(121,2,">");
  if(!ky) invert(2);
  for(uint8_t i=0;i<52;i++) {
    char c=pgm_read_byte(keys+i);
    if(!caps && c>='A'&&c<='Z' && x!=0 && end[-1]!='\r') c+=32;
    glyph(7+9*(i%13),3+i/13,c==' '?'_':c);
  }
  txt(0,7,"Set Aa Del Line Next");
  if(ky>0 && ky<5) invert(ky+2,5+kx*9,9);
  if(ky==5) {
    static const uint8_t stops[] PROGMEM={0,24,42,66,96,125};
    uint8_t a=pgm_read_byte(stops+kx);
    invert(7,a,pgm_read_byte(stops+kx+1)-a);
  }
}
void commitDraft(uint16_t size) {
  // Flash page verification uses only the first 512 bytes of the framebuffer.
  // Keep the unsaved form in its other half, including on failed deletion.
  memcpy(screen+512,&draft,sizeof(draft));
  if(storeSlot(myPos,size)) {enter(LIST);return;}
  memcpy(&draft,screen+512,sizeof(draft));
  enter(OPTIONS);message=2;
}
void options() {
  if(scene==DELETE_SLOT) {
    top(PSTR("DELETE RECIPE?"));
    txt(2,3,"Erase this slot?");
    txt(2,7,"A Erase    B Cancel");
    if(btn&B) enter(OPTIONS);
    else if(btn&A) commitDraft(0);
    return;
  }
  if(btn&B) {enter(EDIT); return;}
  uint8_t actions=occupied?4:3;
  if(btn&UP) action=(action+actions-1)%actions;
  if(btn&DOWN) action=(action+1)%actions;
  if(btn&A) {
    if(action==0) enter(EDIT);
    if(action==1) {
      if(!validText(draft.size)) message=1;
      else commitDraft(draft.size);
    }
    if(action==2) enter(LIST);
    if(action==3) enter(DELETE_SLOT);
    return;
  }
  top(PSTR("MY RECIPE"));
  txt(6,1,"Keep editing");txt(6,2,"Save to slot");
  digits(113,2,myPos+1);
  txt(6,3,"Discard changes"); if(occupied) txt(6,4,"Delete slot");
  invert(1+action);
  if(message==1) {txt(1,6,"Fill all 3 fields");txt(1,7,"Use Next to switch");}
  else if(message) txt(1,7,"Save failed");
  else if(FX_BUILD) txt(2,7,"A Select  B Edit");
  else {txt(1,6,"Save replaces other");txt(1,7,"game EEPROM here!");}
}
