// Personal records occupy 504 B. The first 16 B of EEPROM are reserved
// by the system. FX uses a pair of sectors per eight recipes, so a power
// cut while updating the inactive copy leaves its predecessor intact.
#include <util/crc16.h>
struct Record {
  uint16_t magic, size, crc, reserved;
  char text[496];
};
static_assert(sizeof(Record)==504, "record layout");
Record draft;
constexpr uint16_t MAGIC=0xC41F, LIMIT=495;
uint16_t checksum(const char* s,uint16_t len) {
  uint16_t crc=0xffff;
  while(len--) crc=_crc16_update(crc,*s++);
  return crc;
}
constexpr uint16_t SLOTS=FX_BUILD ? SAVE_BYTES / 1024UL : 2;
uint16_t count;
uint32_t used, indexAt;

#if FX_BUILD
// PD1 on FX, PE2 on FX-C and Mini. Detection and SPI conventions
// follow Dab FX (Kevin Bates, MIT, see deps/DabFX-LICENSE.txt).
bool mini, mounted;
uint32_t base, saveBase;
inline uint8_t portE() {
  uint8_t x=PORTE;
  asm volatile("" : "+r"(x));
  return x;
}
void csOff() {
  if(mini) PORTE=portE()|_BV(PE2); else PORTD|=_BV(PD1);
}
void csOn() {
  if(mini) PORTE=portE()&~_BV(PE2); else PORTD&=~_BV(PD1);
}
uint8_t spi(uint8_t val) {
  SPDR=val;
  asm volatile("nop");
  while(!(SPSR&_BV(SPIF))) {}
  return SPDR;
}
void cmd(uint8_t op, uint32_t p) {
  csOn(); spi(op); spi(p>>16); spi(p>>8); spi(p);
}
void readAt(uint32_t p, void* dst, uint16_t n) {
  cmd(3,p);
  uint8_t* b=(uint8_t*)dst;
  while(n--) *b++=spi(0);
  csOff();
}
uint8_t book(uint32_t p) {
  uint8_t v;
  readAt(base+p,&v,1);
  return v;
}
uint32_t vectorPage(uint8_t addr) {
  return (uint32_t(pgm_read_byte_near(addr+2))<<16) | (uint16_t(pgm_read_byte_near(addr+3))<<8);
}
uint32_t pageAddress(const uint8_t* p) {
  return (uint32_t(p[0])<<16) | (uint16_t(p[1])<<8);
}
// The interrupt vectors give starts, not extents. Confirm that even the
// last personal sector belongs to this slot before allowing any erases.
bool ownsSaveArea() {
  uint32_t slot=0;
  while(slot<base) {
    uint8_t h[23]; readAt(slot,h,sizeof(h));
    uint32_t size=pageAddress(h+12);
    if(memcmp_P(h,PSTR("ARDUBOY"),7) || size<1280) return false;
    if(pageAddress(h+17)==base) {
      return h[14] && pageAddress(h+19)==saveBase && pageAddress(h+21)==BOOK_BYTES &&
             slot+size==saveBase+SAVE_BYTES;
    }
    slot+=size;
  }
  return false;
}
bool mount() {
  mini=(DDRE&_BV(PE2)) && !(DDRD&_BV(PD1));
  csOff();
  if(mini) DDRE|=_BV(PE2); else DDRD|=_BV(PD1);
  csOn(); spi(0xab); csOff(); delayMicroseconds(10);
  base=16777216UL-SAVE_BYTES-BOOK_BYTES;
  saveBase=16777216UL-SAVE_BYTES;
  bool patched=pgm_read_word_near(0x14)==0x9518;
  if(patched) {
    if(pgm_read_word_near(0x18)!=0x9518) return false;
    base=vectorPage(0x14); saveBase=vectorPage(0x18);
  }
  if((saveBase&4095) || ((base+BOOK_BYTES+4095UL)&~4095UL)!=saveBase ||
      saveBase+SAVE_BYTES>16777216UL) return false;
  if(patched && !ownsSaveArea()) return false;
  uint8_t h[32]; readAt(base,h,32);
  if(memcmp_P(h,PSTR("ARDUCHEF\1\0"),10) || *(uint32_t*)(h+16)!=BOOK_BYTES ||
    *(uint32_t*)(h+20)!=SAVE_BYTES) return false;
  count=*(uint16_t*)(h+10); used=*(uint32_t*)(h+12); indexAt=*(uint32_t*)(h+28);
  return mounted=(indexAt>=32 && indexAt<=65535 && indexAt+count*3UL<=used && used<=BOOK_BYTES);
}
bool updateFlash(uint32_t p, const uint8_t* src, uint16_t n) {
  if(!mounted || p<saveBase || p+(n?n:4096)>saveBase+SAVE_BYTES ||
    (n ? (p&255)+n>256 : (p&4095)!=0)) return false;
  csOn(); spi(6); csOff();
  cmd(n?2:0x20,p);
  while(n--) spi(*src++);
  csOff();
  uint32_t start=millis();
  csOn(); spi(5);
  while(spi(0)&1) if(millis()-start>700) {csOff(); return false;}
  csOff();
  return true;
}
struct Commit {uint16_t magic, seq, inverse;};
uint32_t activeSector(uint16_t slot, uint16_t &seq) {
  uint32_t a=saveBase+(uint32_t(slot>>3)<<13);
  bool have=false;
  seq=0;
  uint32_t best=a;
  for(uint8_t i=0;i<2;i++,a+=4096) {
    Commit c;
    readAt(a+4080,&c,sizeof(c));
    if(c.magic==MAGIC && c.inverse==uint16_t(~c.seq) && (!have || int16_t(c.seq-seq)>0)) {
      best=a; seq=c.seq; have=true;
    }
  }
  return best;
}
#else
uint8_t book(uint32_t p) {return pgm_read_byte(embedded+uint16_t(p));}
bool mount() {
  count=pgm_read_word(embedded+10); used=pgm_read_dword(embedded+12);
  indexAt=pgm_read_dword(embedded+28); return true;
}
#endif

uint32_t slotPos(uint16_t slot) {
#if FX_BUILD
  uint16_t seq;
  return activeSector(slot,seq) + (slot&7)*504;
#else
  return EEPROM_STORAGE_SPACE_START+slot*504;
#endif
}
void slotRead(uint16_t slot, void *buf, uint16_t n) {
#if FX_BUILD
  readAt(slotPos(slot),buf,n);
#else
  eeprom_read_block(buf,(const void*)uint16_t(slotPos(slot)),n);
#endif
}
bool loadSlot(uint16_t slot) {
  slotRead(slot,&draft,sizeof(draft));
  return draft.magic==MAGIC && draft.size && draft.size<=LIMIT && !draft.text[draft.size]
      && checksum(draft.text,draft.size)==draft.crc;
}
bool storeSlot(uint16_t slot, uint16_t n) {
  if(slot>=SLOTS || n>LIMIT) return false;
  draft.magic=MAGIC; draft.size=n; draft.crc=checksum(draft.text,n); draft.reserved=0;
  memset(draft.text+n,0,sizeof(draft.text)-n);
  uint16_t expected=draft.crc;
#if FX_BUILD
  // Screen RAM is scratch until the next frame. Check each page before
  // writing a new commit marker. The original bank is never erased here.
  uint16_t seq;
  uint32_t prev=activeSector(slot,seq);
  uint32_t next=saveBase+((prev-saveBase)^4096UL);
  if(!updateFlash(next,nullptr,0)) return false;
  int16_t start=(slot&7)*504;
  for(int16_t p=0;p<4032;p+=256) {
    uint16_t len=p==3840?192:256;
    readAt(prev+p,screen,len);
    int16_t lo=max(p,start), hi=min(int16_t(p+len),int16_t(start+504));
    if(hi>lo) memcpy(screen+(lo-p),((uint8_t*)&draft)+(lo-start),hi-lo);
    if(!updateFlash(next+p,screen,len)) return false;
    readAt(next+p,screen+256,len);
    if(memcmp(screen,screen+256,len)) return false;
  }
  Commit marker={MAGIC,uint16_t(seq+1),uint16_t(~(seq+1))};
  if(!updateFlash(next+4080,(uint8_t*)&marker,sizeof(marker))) return false;
#else
  uint8_t* dst=(uint8_t*)uint16_t(slotPos(slot));
  eeprom_update_word((uint16_t*)dst,0);
  eeprom_update_block(((uint8_t*)&draft)+2,dst+2,sizeof(draft)-2);
  eeprom_update_word((uint16_t*)dst,MAGIC);
#endif
  slotRead(slot,&draft,sizeof(draft));
  return draft.magic==MAGIC && draft.size==n && draft.crc==expected && checksum(draft.text,n)==expected;
}

// Bytewise decompression. Even an 8 KiB recipe never has to fit in SRAM.
struct Reader {
  uint32_t p;
  uint16_t word;
  bool personal;
  void open(uint16_t i, bool mine=false) {
    personal=mine; word=0;
    if(mine) p=0;
    else {
      uint32_t off=indexAt+i*3UL;
      p=book(off) | (uint16_t(book(off+1))<<8) | (uint32_t(book(off+2))<<16);
    }
  }
  char stop() {p=used;word=0;return 0;}
  char get() {
    if(personal) return p<draft.size ? draft.text[p++] : 0;
    if(word) {
      if(word>=indexAt) return stop();
      char c=book(word++);
      if(c) return c;
      word=0;
    }
    if(p>=used) return 0;
    uint8_t c=book(p++);
    if(c==10 || (c>=32 && c<127)) return c;
    // A page can request more lines after consuming the record terminator.
    // Keep EOF sticky even when the next record is adjacent.
    if(c<11 || c==127 || (c<32 && p>=used)) return stop();
    uint16_t i=c>=128 ? c-128 : 128+(c-11)*256+book(p++);
    uint16_t off=32+i*2;
    if(off+1>=indexAt) return stop();
    word=book(off) | (uint16_t(book(off+1))<<8);
    if(word>=indexAt || word<32) return stop();
    return book(word++);
  }
};
