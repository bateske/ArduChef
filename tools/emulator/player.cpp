// Minimal Ardens WebAssembly host. Only the ordinary AVR game, the FX data
// area and our eight private save sectors cross the JavaScript boundary.
#include <absim.hpp>
#include <emscripten/emscripten.h>

namespace absim {
// The headless player takes raw code from the release HEX and starts at
// address zero. No bootloader, interactive debugger or file loader is linked.
std::string arduboy_t::load_bootloader_hex(uint8_t const*, size_t) { return {}; }
elf_data_t::~elf_data_t() = default;
}

namespace {
absim::arduboy_t board;
constexpr size_t dataSize=440*1024, saveSize=32*1024;
constexpr size_t saveBase=absim::w25q128_t::DATA_BYTES-saveSize;
constexpr size_t dataBase=saveBase-dataSize;
uint8_t data[dataSize];
uint8_t saves[saveSize];
uint8_t screen[8192];
}

extern "C" {
EMSCRIPTEN_KEEPALIVE uint8_t* sketch() {return board.cpu.prog.data();}
EMSCRIPTEN_KEEPALIVE uint8_t* book() {return data;}
EMSCRIPTEN_KEEPALIVE uint8_t* storage() {return saves;}
EMSCRIPTEN_KEEPALIVE uint8_t* pixels() {return screen;}
EMSCRIPTEN_KEEPALIVE int16_t* samples() {return board.cpu.sound_buffer.data();}

EMSCRIPTEN_KEEPALIVE void syncIn() {
    board.fx.write_bytes(saveBase,saves,saveSize);
}

EMSCRIPTEN_KEEPALIVE bool syncOut() {
    if (!board.savedata_dirty) return false;
    board.savedata_dirty=false;
    for (size_t i=0;i<saveSize;i++)
        saves[i]=board.fx.read_byte(saveBase+i);
    return true;
}

EMSCRIPTEN_KEEPALIVE void boot(unsigned fxC) {
    board.cfg.bootloader=false;
    board.cfg.fxport_reg=fxC?0x2e:0x2b;
    board.cfg.fxport_mask=fxC?4:2;
    board.cpu.program_loaded=true;
    board.cpu.last_addr=28671;
    board.reset();
    // Mirror the direction and chip select level left by Cathy3K. The
    // unmodified release sketch discovers PD1 or PE2 in mount().
    if(fxC) {
        board.cpu.DDRE()|=4;
        board.cpu.PORTE()|=4;
    } else {
        board.cpu.DDRD()|=2;
        board.cpu.PORTD()|=2;
    }
    board.display.enable_filter=false;
    board.display.enable_current_limiting=false;
    memset(screen,0,sizeof(screen));
    board.fx.min_page=dataBase/256;
    board.fx.max_page=65535;
    board.fx.write_bytes(dataBase,data,dataSize);
    syncIn();
}

// One call advances at most 64 ms. The native ADC, OLED and sound samples
// remain synchronized to emulated CPU cycles.
EMSCRIPTEN_KEEPALIVE unsigned advance(unsigned ms, unsigned buttons) {
    auto& c=board.cpu;
    c.PINE()=(buttons&1)?0:0x40;
    c.PINB()=(buttons&2)?0:0x10;
    c.PINF()=0xf0 & ~(buttons<<2);
    c.sound_buffer.clear();
    board.advance(std::min(ms,64u)*1000000000ull);
    // Browser frames can fall halfway through an OLED scan. The sketch
    // always writes all 1,024 bytes. Hold the last complete image during
    // an SPI burst, then map the real controller RAM into upright pixels.
    const auto& d=board.display;
    if (d.data_col==0 && d.data_page==0) {
        for (int y=0;y<64;y++) {
            const int row=((d.com_scan_direction?y:63-y)+d.display_start+d.display_offset)&63;
            for (int x=0;x<128;x++) {
                const uint8_t byte=d.ram[(row>>3)*128+(d.segment_remap?127-x:x)];
                const bool set=d.entire_display_on || !!(byte&(1<<(row&7)));
                screen[y*128+x]=d.display_on && set!=d.inverse_display ? 255 : 0;
            }
        }
    }
    return c.sound_buffer.size();
}
}
