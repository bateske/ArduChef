// USB CDC. Commands are accepted only on the USB Sync screen.
// Responses end with a NUL. Writes must contain a complete CRC-checked frame.
int16_t readByte() {
  uint32_t start=millis();
  do {
    if(Serial.available()) return Serial.read();
  } while(millis()-start<800);
  return -1;
}
bool number(uint16_t &v, char delim) {
  v=0;
  for(uint8_t i=0; i<6; i++) {
    int16_t c=readByte();
    if(c==delim && i) return true;
    if(c<'0'||c>'9'||v>6553||(v==6553&&c>'5')) return false;
    v=v*10+c-'0';
  }
  return false;
}
void sendNum(uint16_t n) {
  if(n>9) sendNum(n/10);
  Serial.write('0'+n%10);
}
bool validText(uint16_t n) {
  if(!n || n>LIMIT || draft.text[n-1]=='\n') return false;
  uint8_t breaks=0;
  bool content=false;
  for(uint16_t i=0;i<n;i++) {
    uint8_t c=draft.text[i];
    if(c=='\n') {
      if(!i || (!breaks && i>60)) return false;
      if(draft.text[i-1]=='\n') {
        if(breaks!=2) return false;
        breaks=3;
      } else {
        if(!content) return false;
        if(breaks<2) breaks++;
      }
      content=false;
    } else if(c<32 || c>126) return false;
    else if(c!=' ') content=true;
  }
  return breaks==3 && content;
}
bool respond() {
  int16_t op=Serial.read();
  uint16_t i,n,crc;
  if(op=='?' && readByte()=='\n') {
    Serial.print(F("AC1 ")); sendNum(SLOTS); Serial.write(' '); sendNum(count);
    return true;
  }
  if(op=='W') {
    if(!number(i,',') || i>=SLOTS || !number(n,',') || n>LIMIT || !number(crc,'\n')) return false;
    for(uint16_t j=0;j<n;j++) {
      int16_t c=readByte(); if(c<0) return false;
      draft.text[j]=c;
    }
    if((n && !validText(n)) || checksum(draft.text,n)!=crc || !storeSlot(i,n)) return false;
    Serial.print(F("OK")); return true;
  }
  if((op!='G' && op!='R') || !number(i,'\n')) return false;
  if(op=='G' && i<SLOTS) {
    Serial.write('D');
    if(loadSlot(i)) Serial.write((uint8_t*)draft.text,draft.size);
    return true;
  }
  if(op=='R' && i<count) {
    Serial.write('D');
    Reader r; r.open(i);
    for(uint16_t n=0;n<8191;n++) {
      char c=r.get();
      if(!c || !Serial.write(c)) break;
    }
    return true;
  }
  return false;
}
void usb() {
  if(!Serial.available()) return;
  if(!respond()) Serial.write('E');
  Serial.write(uint8_t(0)); Serial.flush();
}
