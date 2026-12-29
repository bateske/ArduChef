# ArduChef USB sync

Run ArduChef and choose **USB sync** from its menu. Keep that screen open and connect the Arduboy to the computer with a USB data cable. In the local editor, connect to the running app and select its serial port. If the port is missing, close other serial monitors and verify that the app is running. The browser chooser looks for the Leonardo application USB ID `2341:8036` used by all five builds. See [Web Serial in Chrome](https://developer.chrome.com/docs/capabilities/serial) for browser requirements. Use localhost or HTTPS.

The first time, choose **My Arduboy → Connect an Arduboy** and approve the port. Later connections to a permitted ArduChef port default to the physical device after a successful handshake. If the emulator is open, choose **Use my Arduboy** or **Keep using the emulator**. The latter choice lasts until you disconnect and reconnect. On unplug, transfers return to the emulator. Neither destination receives a recipe until you send one.

You can read a recipe from the built-in book or read, replace and clear personal recipes. Check the selected destination before writing. Preserve any recipes already there by downloading them first. The editor checks each update against a fresh read of that slot. Keep the cable connected until verification completes. If interrupted, reconnect and inspect the slot before retrying. Close the editor connection and press **B** to leave USB sync.

| Edition | Personal slots | Storage |
| --- | ---: | --- |
| Classic | 2 | EEPROM, 1,008 bytes after the system settings |
| FX 512 KiB | 32 | External flash |
| FX 1 MiB | 64 | External flash |
| FX 8 MiB | 512 | External flash |
| FX 16 MiB | 1,024 | External flash |

Each personal slot holds up to 495 bytes of text. It stores the title, ingredients and directions. Keep a separate copy of the original source details. To replace the FX book itself, follow the [cart instructions](CART.md). The running app has no USB command for editing the book partition.

## AC1 protocol

The [firmware](../src/usb.h) listens on USB CDC at 115200 baud with DTR asserted. Send one request at a time. Decimal indices start at zero. Use LF (`\n`, byte 10) without a carriage return. Every response ends in NUL (`\0`, byte 0). `E\0` signals rejection.

| Request | Response | Meaning |
| --- | --- | --- |
| `?\n` | `AC1 slots count\0` | Personal slot capacity and built-in recipe count |
| `Gindex\n` | `Dtext\0` or `D\0` | Personal recipe or empty slot |
| `Rindex\n` | `Dtext\0` | Built-in recipe, up to 8,191 text bytes |
| `Windex,length,crc\ntext` | `OK\0` | Replace one personal slot |
| `Windex,0,65535\n` | `OK\0` | Clear one personal slot |

Text uses printable ASCII. Put the title (up to 60 bytes) first, one ingredient per following line, a blank line, then one step per line. Built-in records may append a blank line and source credit. Omit the final newline. The write header gives the exact byte length of the text and its decimal CRC-16 using AVR `_crc16_update` (initial `0xffff`, reflected polynomial `0xa001`, no final XOR). The firmware waits up to 800 ms for each byte. Send the entire write as a single frame.

For example, this single request fills the first personal slot. Each `\n` represents one LF byte.

```text
W0,33,44661\nTea\n1 tea bag\n1 cup water\n\nSteep.
```

The [browser client](../web/serial.js) exposes `await connectDevice()`. Its result has numeric `slots` and `count` properties and async methods `get(i)`, `read(i)`, `put(i, recipeOrNull)` and `close()`. Writes read the same slot back and compare every text byte. Unexpected replies or timeouts close the connection. The client never retries a write on its own.

Run `node --test tests/serial.test.mjs` for protocol checks using simulated ports and real Web Streams. The tests cover fragmented replies, bounds, CRC framing, ordering, readback failures and disconnection. Verify on a physical device before relying on transfers.
