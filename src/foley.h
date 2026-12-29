// Non-musical effects synthesized at 8 kHz. Timer 3 clocks this interrupt
// only during the opening, then goes back to the kitchen timer's BeepPin1.
#include <util/atomic.h>
namespace Foley {
volatile uint16_t rate;
volatile uint8_t hiss,hit;
uint16_t phase,randomBits=0x5A31;
}

ISR(TIMER3_COMPA_vect) {
  using namespace Foley;
  randomBits=(randomBits>>1)^((randomBits&1)?0xB400:0);
  phase+=rate;
  int8_t tri=int16_t(uint8_t((phase&0x8000)?~(phase>>7):phase>>7))-128;
  int16_t mix=int8_t(randomBits)*hiss + tri*hit;
  TC4H=0; OCR4A=128+(mix>>7);
}

void foley(uint8_t frame) {
  using namespace Foley;
  if(!ab.audio.enabled()) return;
  if(frame==255) {
    ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
      TIMSK3=0; TCCR3B=0;
      TCCR4A=0; TCCR4B=0;
      PORTC&=~(_BV(PC6)|_BV(PC7));
      TCNT3=0;
      beep.begin();
    }
    return;
  }
  uint8_t noise=0,amp=0;
  uint16_t pitch=0;
  // Oil sizzling, then a quick swish up and away from the pan.
  if(frame<20)noise=10+((frame*13)%8);
  if(frame>=15 && frame<30) {
    uint8_t t=frame-15;
    noise=4+(t<7?t:14-t)*4;
    amp=noise;
    pitch=820+210*t;
  }
  // The spinning pancake passes ear level twice on its way down.
  if(frame>=32 && frame<60) {
    uint8_t t=(frame-32)%14;
    uint8_t air=t<7?t:14-t;
    noise=air+air/2;
    amp=2*air;
    pitch=3900-(frame-32)*85;
  }
  // A soft landing, a syrup trickle, a bouncing pat of butter.
  if(frame>=68 && frame<72) {
    amp=87-21*(frame-68);pitch=1850-400*(frame-68);noise=amp/5;
  } else if(frame>=72 && frame<80) {
    amp=18;pitch=3100+(frame%3)*730;noise=6;
  } else if(frame>=85 && frame<91) {
    uint8_t t=(frame-85)%3;
    amp=(frame<88?65:38)-14*t;pitch=3450-810*t;
  } else if(frame>=98 && frame<=110) {
    uint8_t t=(frame-98)%7;
    noise=t<=4?5*t:4*(7-t);
  } else if(frame>=113) {
    // Single glint with a short decay.
    pitch=14700;
    amp=80>>(uint8_t(frame-113)/2);
  }
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    if(!frame) {
      TCCR4B=0; TCCR4A=0; TCCR4C=0; TCCR4D=0; TCCR4E=0;
      TC4H=0; OCR4C=255; TC4H=0; OCR4A=128; TC4H=0; TCNT4=0;
      TCCR4A=_BV(COM4A0)|_BV(PWM4A); TCCR4B=_BV(CS40);
      TCCR3B=TCCR3A=0; TCNT3=0; OCR3A=1999;
      TIFR3=_BV(OCF3A); TIMSK3=_BV(OCIE3A);
      TCCR3B=_BV(WGM32)|_BV(CS30);
    }
    hiss=noise;hit=amp;rate=pitch;
  }
}
