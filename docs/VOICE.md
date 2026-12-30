# Biscuit’s kitchen tour

[Chatterbox](https://github.com/resemble-ai/chatterbox) performs Biscuit’s eight lines in his own voice, which began as a take from OpenAI Sound. Listen for the pause after “Surprise me!” before he lets slip what he really wants for breakfast.

| Clip | What Biscuit says |
| --- | --- |
| [Hello](../web/biscuit/say/hi.mp3) | Oh! Hi! I’m Biscuit. Welcome to ArduChef! |
| [Surprise](../web/biscuit/say/pick.mp3) | Surprise me! Ooh, I hope it’s pancakes! |
| [Search](../web/biscuit/say/find.mp3) | Got a banana? Let’s see what we can make! |
| [Cookbook](../web/biscuit/say/save.mp3) | Into the cookbook it goes. For keeps! |
| [Timer](../web/biscuit/say/cook.mp3) | You stir. I’ll keep an eye on the timer! |
| [Arduboy](../web/biscuit/say/pocket.mp3) | Look, a tiny kitchen! I fit in there, too! |
| [Scratches](../web/biscuit/say/pet.mp3) | A little scratch behind the ears? Pretty please? |
| [Goodbye](../web/biscuit/say/bye.mp3) | Happy cooking! Drop me a treat and I’ll come running. Bye! |

## Updating a line

The site plays local recordings at normal speed. To give Biscuit a kitten-sized voice, we raised the original take by 4.5 semitones and shortened it to match, then used that as the Chatterbox reference with `exaggeration` 0.75, `cfg_weight` 0.32 and `temperature` 0.78. Make about a dozen readings of a new line and keep the most natural one. Trim the silence and match the loudness, but leave the pitch and speed alone. Bending single syllables made him sound less human. Each clip is a mono MP3 at 48 kHz, around −20 LUFS.

For the greeting, give Chatterbox “Ardoo Chef.” Keep “ArduChef” in the speech bubble. Listen through each full line at normal speed before updating the site.

Keep each clip’s filename, update its speech bubble and enter its decoded length in milliseconds in [timing.json](../web/biscuit/say/timing.json). Use the filename without `.mp3` as the key. Run `node tools/biscuit-mouth.mjs` with FFmpeg on the path to update the jaw movements, then rebuild the [offline copy](WEB.md#take-it-offline).
