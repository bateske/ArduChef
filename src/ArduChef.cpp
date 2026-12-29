// ArduChef, ATmega32U4 at 16 MHz. One page of text per 8 OLED pixels.
#include <Arduboy2.h>
#include <avr/eeprom.h>
#include "generated.h"
Arduboy2Base ab;
BeepPin1 beep;
uint8_t *const screen=ab.getBuffer();
#include "storage.h"
#include "usb.h"

enum Scene : uint8_t {TITLE, MENU, LIST, FIND, RECIPE, TIMER, EDIT, OPTIONS, DELETE_SLOT, SYNC, MISSING};
Scene scene=TITLE, timerBack;
uint16_t tick, pos, myPos, page;
uint8_t menu, btn, old, repeatAge, message;
bool mine, hasMore;
uint8_t findPos;
char prefix[7]="A";
constexpr uint8_t UP=UP_BUTTON, DOWN=DOWN_BUTTON, LEFT=LEFT_BUTTON, RIGHT=RIGHT_BUTTON;
constexpr uint8_t A=A_BUTTON, B=B_BUTTON;
uint32_t remaining=300000UL, preset=300000UL, lastTick;
bool running, alarm;
uint16_t secondsLeft() {return (remaining+999)/1000;}
void enter(Scene s) {scene=s; tick=0; message=0;}
void invert(uint8_t row, uint8_t x=0, uint8_t width=128) {
  uint8_t *p=screen+row*128+x;
  while(width--) {*p^=255; p++;}
}
void glyph(uint8_t x,uint8_t row,char c) {
  if(c<32 || c>126 || x>123 || row>=8) return;
  memcpy_P(screen+128*row+x, glyphs+uint16_t(c-32)*5, 5);
}
void label(uint8_t x,uint8_t row,PGM_P s) {
  char c;
  while((c=pgm_read_byte(s++)) && x<124) {glyph(x,row,c); x+=6;}
}
#define txt(x,y,t) label(x,y,PSTR(t))
void digits(uint8_t x,uint8_t row,uint16_t val) {
  do {glyph(x,row,'0'+val%10); x-=6; val/=10;} while(val && x<128);
}
void two(uint8_t x,uint8_t row, uint8_t value) {
  glyph(x,row,'0'+value/10); glyph(x+6,row,'0'+value%10);
}
void clockAt(uint8_t x,uint8_t y) {
  uint16_t secs=secondsLeft();
  two(x,y,secs/60); glyph(x+12,y,':'); two(x+18,y,secs%60);
}
void top(PGM_P title) {
  label(2,0,title);
  if(running || alarm) clockAt(97,0);
  invert(0);
}
void bigClock() {
  clockAt(0,7);
  for(uint8_t x=0;x<29;x++) for(uint8_t y=0;y<7;y++)
    if(screen[896+x]&(1<<y)) for(uint8_t i=0;i<3;i++) {
      uint16_t k=(2+y*3/8)*128+21+x*3+i;
      screen[k]|=7<<((y*3)&7);
      screen[k+128]|=(uint16_t(7)<<((y*3)&7))>>8;
    }
  memset(screen+896,0,30);
}
#include "intro.h"
void timerOpen() {timerBack=scene; enter(TIMER);}
void timerUpdate() {
  uint32_t now=millis();
  if(running) {
    uint32_t dt=now-lastTick;
    if(dt>=remaining) {remaining=0; running=false; alarm=true;}
    else remaining-=dt;
  }
  lastTick=now;
#if FX_BUILD
  if(alarm)Intro::stop();
#endif
  beep.timer();
  if(alarm && (tick%24==0 || tick%24==6) && ab.audio.enabled()) beep.tone(500,3);
}
void timerScreen() {
  if(btn&B) {enter(timerBack); return;}
  if(btn&A) {if(remaining) running=!running;}
  if(!running) {
    int32_t change=btn&UP ? 60000L : btn&DOWN ? -60000L : btn&RIGHT ? 10000L : btn&LEFT ? -10000L : 0;
    if(change) {
      remaining=constrain(int32_t(remaining)+change,0L,5999000L);
      if(remaining) preset=remaining;
    }
  }
  top(running?PSTR("COUNTING DOWN"):PSTR("KITCHEN TIMER"));
  bigClock();
  if(!running) txt(4,5,"^v 1 min   <> 10 sec");
  else txt(13,5,"Browse while on");
  label(1,7,running?PSTR("A Pause       B Back"):PSTR("A Start       B Back"));
}
uint16_t lowerBound() {
  uint16_t lo=0,hi=count;
  while(lo<hi) {
    uint16_t mid=lo+(hi-lo)/2;
    Reader r; r.open(mid);
    int8_t cmp=0;
    for(uint8_t i=0;prefix[i];i++) {
      char c=r.get();
      if(c>='a' && c<='z') c-=32;
      cmp=c-prefix[i]; if(cmp) break;
    }
    if(cmp<0) lo=mid+1; else hi=mid;
  }
  return lo;
}
void titleLine(uint16_t id,uint8_t row,bool selected) {
  Reader r;
  if(mine) {
    slotRead(id,&draft,8+61);
    if(draft.magic!=MAGIC || !draft.size || draft.size>LIMIT) {
      txt(4,row,"+ New recipe"); return;
    }
  }
  r.open(id,mine);
  uint8_t start=selected && tick>20 ? (tick-20)/5%66 : 0;
  uint8_t len=0;
  char tmp[61];
  while(len<60) {
    char c=r.get(); if(!c||c=='\n') break;
    tmp[len++]=c;
  }
  if(len<=21) start=0;
  else start=start%(len+4);
  for(uint8_t j=0;j<21;j++) {
    uint8_t i=(start+j)%(len+4);
    if(i<len && (len>21 || j<len)) glyph(1+j*6,row,tmp[i]);
  }
}
void home() {
  if(btn&DOWN) menu=(menu+1)%5;
  if(btn&UP) menu=(menu+4)%5;
  if(btn&B) {enter(TITLE); return;}
  if(btn&A) {
    mine=menu==2;
    if(menu==3) timerOpen();
    else if(menu==4) {while(Serial.available()) Serial.read(); enter(SYNC);}
    else enter(menu==1?FIND:LIST);
    return;
  }
  top(PSTR("ARDUCHEF"));
  if(!running) digits(120,0,count);
  txt(19,1,"Cookbook"); txt(19,2,"Find title"); txt(19,3,"My recipes");
  txt(19,4,"Timer"); txt(19,5,"USB sync");
  glyph(4+(tick/6)%3,menu+1,'>'); invert(menu+1,0,85);
  uint16_t pose=0;
#if FX_BUILD
  pose=menu+(tick%62>=59?5:0);
#endif
  for(uint8_t r=0;r<6;r++)
    memcpy_P(screen+128*(r+1)+88,poses+pose*240+40*r,40);
  txt(2,7,"A Select     B Title");
}
void search() {
  if(btn&B) {enter(MENU); return;}
  if(btn&LEFT && findPos) prefix[findPos--]=0;
  if(btn&RIGHT && findPos<5) prefix[++findPos]='A';
  static const char alphabet[] PROGMEM=" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  if(btn&(UP|DOWN)) {
    uint8_t i=0; while(pgm_read_byte(alphabet+i)!=prefix[findPos]) i++;
    prefix[findPos]=pgm_read_byte(alphabet+(i+(btn&UP?36:1))%37);
  }
  uint16_t first=lowerBound();
  if(btn&A && count) {pos=first<count?first:count-1;enter(LIST);return;}
  top(PSTR("JUMP TO TITLE"));
  for(uint8_t i=0;i<=findPos;i++) glyph(5+i*9,2,prefix[i]);
  invert(2,3+findPos*9,9);
  for(uint8_t i=0;i<3 && uint32_t(first)+i<count;i++) titleLine(first+i,3+i,false);
  if(first>=count) txt(2,4,"End of library");
  txt(1,7,"^v ABC   <> Move  A>");
}
uint8_t field, kx, ky, sample, action, group;
bool caps, occupied;
void startEdit(bool blank) {
  occupied=!blank;
  if(blank) {memcpy_P(draft.text,PSTR("\n\n\n"),4);draft.size=3;}
  field=kx=ky=sample=action=group=0; caps=false;
  enter(EDIT);
}
void listing() {
  uint16_t &id=mine?myPos:pos, total=mine?SLOTS:count;
  if(btn&B) {enter(MENU);return;}
  if(!total) {top(PSTR("COOKBOOK"));txt(4,3,"Empty library");txt(2,7,"B Menu");return;}
  if(btn&(UP|DOWN|LEFT|RIGHT)) {
    int16_t step=btn&DOWN?1:btn&UP?-1:btn&RIGHT?10:-10;
    id=(int32_t(id)+total*10UL+step)%total;
    tick=0;
  }
  if(btn&A) {
    if(mine && (!loadSlot(id) || !validText(draft.size))) {startEdit(true);return;}
    page=0; hasMore=false; enter(RECIPE);return;
  }
  top(mine?PSTR("MY RECIPES"):PSTR("COOKBOOK"));
  if(!running) {
    digits(84,0,id+1); glyph(90,0,'/');digits(120,0,total);
  }
  uint16_t first=id/6*6;
  for(uint8_t i=0; i<6 && uint32_t(first)+i<total; i++) {
    titleLine(first+i,i+1,id==first+i);
    if(id==first+i) invert(i+1);
  }
  txt(1,7,"<> 10   A Open  B Up");
}

// Wrap at spaces, keeping each ingredient and step on its own line.
// Rewind to the last break by copying the two decompression cursors.
char line[22];
bool nextLine(Reader &r, uint8_t &section) {
  if(section==0) {
    strcpy_P(line,PSTR("- Ingredients -"));section=1;return true;
  }
  uint8_t n=0, cut=0;
  Reader boundary;
  while(true) {
    Reader before=r;
    char c=r.get();
    if(!c || c=='\n') {
      if(!c && !n) return false;
      if(!n) {
        strcpy_P(line,section==1?PSTR("- Directions -"):PSTR("- Source -"));
        section++; return true;
      }
      break;
    }
    if(!n && c==' ') continue;
    if(c==' ') {cut=n; boundary=r;}
    if(n==21) {
      if(cut) {n=cut;r=boundary;} else r=before;
      break;
    }
    line[n++]=c;
  }
  line[n]=0;return true;
}
void reading() {
  if(btn&B) {enter(LIST);return;}
  if(btn&A) {timerOpen();return;}
  if(mine && btn&RIGHT) {startEdit(false);return;}
  if(btn&UP && page) page--;
  if(btn&DOWN && hasMore) page++;
  uint16_t i=mine?myPos:pos;
  titleLine(i,0,true);
  invert(0);
  Reader r;r.open(i,mine);
  for(uint8_t k=0;k<=60;k++) if(r.get()=='\n') break;
  uint8_t section=0;
  uint16_t n=page*6;
  for(uint16_t j=0;j<n;j++) if(!nextLine(r,section)) break;
  for(uint8_t row=1;row<=6;row++) {
    if(!nextLine(r,section)) break;
    for(uint8_t x=0;line[x];x++) glyph(1+x*6,row,line[x]);
  }
  hasMore=nextLine(r,section);
  if(page) glyph(1,7,'^');
  if(hasMore) glyph(7,7,'v');
  txt(17,7,"A Time");
  if(running) clockAt(60,7);
  else if(mine) txt(59,7,">Edit");
  else digits(86,7,page+1);
  txt(98,7,"B Up");
  invert(7);
}

#include "editor.h"
void setup() {
  ab.boot(); ab.flashlight(); ab.audio.begin(); beep.begin(); Serial.begin(115200);
  CS_PORT|=_BV(CS_BIT);
  if(!mount()) enter(MISSING);
#if FX_BUILD
  else Intro::begin();
#endif
}
void loop() {
  static uint32_t lastFrame;

  if(scene==SYNC) usb();
  const uint32_t now=millis();
  const uint32_t elapsed=now-lastFrame;
#if FX_BUILD
  if(Intro::playing()) {
    // Keep the cinematic on an absolute 25 Hz grid without accumulating
    // rounding error from millis(). The rest of the UI stays at 20 Hz.
    if(elapsed<40) {ab.idle();return;}
    lastFrame=Intro::frame && elapsed<80?lastFrame+40:now;
  } else
#endif
  {
    if(elapsed<50) {ab.idle();return;}
    lastFrame=now;
  }
  tick++;
  timerUpdate();
  uint8_t held=ab.buttonsState();
  btn=held&~old;
  if(old!=held) repeatAge=0;
  else if(repeatAge>=8) {
    if(!(tick&1)) btn|=held&(LEFT|RIGHT|UP|DOWN);
  } else repeatAge++;
  old=held;
#if FX_BUILD
  if(!Intro::playing())
#endif
    memset(screen,0,1024);
  if(alarm) {
    top(PSTR("KITCHEN TIMER"));
    txt(28,3,"Time is up!");
    txt(17,6,"A / B Dismiss");
    if(tick&8) for(uint8_t i=1;i<8;i++) invert(i);
    if(btn&(A|B)) {alarm=false;beep.noTone();remaining=preset;}
  } else switch(scene) {
    case TITLE: opening();break;
    case MENU: home();break;
    case LIST: listing();break;
    case FIND: search();break;
    case RECIPE: reading();break;
    case TIMER: timerScreen();break;
    case EDIT: keyboard();break;
    case OPTIONS: case DELETE_SLOT: options();break;
    case SYNC:
      top(PSTR("USB SYNC"));
      txt(4,2,"Connect in the web"); txt(4,3,"editor to read and"); txt(4,4,"write my recipes.");
      txt(3,7,"B Disconnect");
      if(btn&B) enter(MENU);
      break;
    case MISSING: txt(1,2,"No matching FX book");txt(1,4,"Check data and save");break;
  }
  if(!tick && !alarm) return;
  CS_PORT&=~_BV(CS_BIT);
  ab.display();
  CS_PORT|=_BV(CS_BIT);
}
