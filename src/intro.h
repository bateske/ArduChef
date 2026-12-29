// The uncompressed Classic cover doubles as the FX poster and fallback.
// See tools/reel.mjs for the AF1 opcodes. Display() leaves the old frame
// in RAM so the decoder never needs a second 1 KiB buffer.
#if FX_BUILD
#include "foley.h"
namespace Intro {
constexpr uint8_t FRAMES=125, STOP=255;
uint32_t first, cursor;
uint8_t frame=STOP, startupKeys;
inline bool playing() {return frame!=STOP;}

// A read-only FX pass checks the film once, before any of it is displayed.
// Generate the CRC-32 table at compile time and leave it in program memory.
constexpr uint32_t crcEntry(uint32_t x,uint8_t n=8) {
  return n?crcEntry((x>>1)^((x&1)?0xEDB88320UL:0),n-1):x;
}
#define CRC4(x) crcEntry(x),crcEntry(x+1),crcEntry(x+2),crcEntry(x+3)
#define CRC16(x) CRC4(x),CRC4(x+4),CRC4(x+8),CRC4(x+12)
const uint32_t crcTable[] PROGMEM={
  CRC16(0),CRC16(16),CRC16(32),CRC16(48),CRC16(64),CRC16(80),CRC16(96),CRC16(112),
  CRC16(128),CRC16(144),CRC16(160),CRC16(176),CRC16(192),CRC16(208),CRC16(224),CRC16(240)
};
#undef CRC16
#undef CRC4

inline uint32_t endAddress() {return base+BOOK_BYTES-16;}
void begin() {
  struct {uint32_t length,crc; char magic[8];} footer;
  readAt(endAddress(),&footer,sizeof(footer));
  if(memcmp_P(footer.magic,PSTR("ACMOVIE1"),8) || footer.length<4+FRAMES ||
      footer.length>4+1040UL*FRAMES || used+footer.length+16>BOOK_BYTES) return;
  uint32_t start=endAddress()-footer.length;
  uint8_t header[4];
  readAt(start,header,4);
  if(header[0]!='A' || header[1]!='F' || header[2]!=1 || header[3]!=FRAMES)return;
  uint32_t crc=0xFFFFFFFFUL;
  // A can still be down from launching the game in the cart menu. Only
  // count a fresh press during the integrity check as a skip request.
  old=ab.buttonsState();
  cmd(3,start);
  for(uint32_t left=footer.length;left;left--) {
    const uint8_t i=uint8_t(crc)^spi(0);
    crc=(crc>>8)^pgm_read_dword(crcTable+i);
    if(!uint8_t(left)) {
      uint8_t held=ab.buttonsState();
      startupKeys|=held&~old&(A|B);
      old=held;
    }
  }
  csOff();
  if(~crc==footer.crc) {first=start+4;frame=0;}
}

bool take(void* dst,uint8_t n) {
  if(cursor+n>endAddress())return false;
  readAt(cursor,dst,n);cursor+=n;
  return true;
}
bool decode() {
  if(frame==0) {cursor=first;memset(screen,0,1024);}
  const uint32_t start=cursor;
  for(uint16_t pos=0;pos<1024;) {
    uint8_t op;
    if(!take(&op,1))return false;
    if(!op)break;
    const uint8_t n=op<64?op:op<128?(op&63)+1:op<192?(op&31)+2:op<224?(op&15)+3:(op&31)+4;
    if(pos+n>1024)return false;
    uint8_t* out=screen+pos;
    if(op>=224) {
      uint16_t distance;
      const uint32_t opcode=cursor-1;
      if(!take(&distance,2) || distance>opcode-first)return false;
      const uint32_t at=opcode-distance;
      if(at+n>start)return false;
      readAt(at,out,n);
    } else if(op>=208) {
      int8_t delta;
      if(!take(&delta,1))return false;
      const int16_t at=int16_t(pos)+delta;
      if(at<0 || at+n>1024)return false;
      memmove(out,screen+at,n);
    } else if(op>=192) {
      uint8_t byte;
      if(!take(&byte,1))return false;
      memset(out,byte,n);
    } else if(op>=128)memset(out,op&32?255:0,n);
    else if(op>=64 && !take(out,n))return false;
    pos+=n;
  }
  return (frame==FRAMES-1)==(cursor==endAddress());
}
void stop() {
  if(playing()) {frame=STOP;foley(STOP);}
}
} // namespace Intro
#endif

void opening() {
#if FX_BUILD
  btn|=Intro::startupKeys;
  Intro::startupKeys=0;
  if(Intro::frame==Intro::FRAMES)Intro::stop();
  if(btn&A) {Intro::stop();enter(MENU);return;}
  if(btn&B) {
    if(Intro::playing())Intro::stop();
    else if(Intro::first)Intro::frame=0;
    else {enter(MENU);return;}
  }
  if(Intro::playing()) {
    if(Intro::decode()) {
      foley(Intro::frame++);
      return;
    }
    Intro::stop();
    Intro::first=0;
  }
#else
  if(btn&(A|B)) {enter(MENU);return;}
#endif
  memcpy_P(screen,cover,1024);
}
