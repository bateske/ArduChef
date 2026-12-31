# Biscuit

The [kitchen tour](WEB.md#meet-biscuit) lives in the website and the offline cookbook. It takes no space on the handheld.

## Drawing and posing

[Biscuit.blend](../art/Biscuit/Biscuit.blend) contains the painted mesh, toque, gingham scarf and a 30-bone armature. The eyelids are tucked away in the neutral pose. In Blender, use Pose Mode to move a joint. The live performance comes from [kitten.js](../web/kitten.js). To regenerate the source scene and the exported model from scratch with Blender 4.5, run this command from the project root. It replaces both files.

```sh
blender --background --factory-startup --python-exit-code 1 --python art/Biscuit/build.py
```

The generator uses X to the right, Y up and Z towards the viewer. Each bone’s rest orientation converts the same axes into local rotations at run time. Stride phase advances with distance travelled. The shoulders and hips take turns carrying the weight, the hocks fold as the paws pass, and the six tail joints follow with a delay. The [Rusty Animator cat walk study](https://rustyanimator.com/cat-walk-cycle/) informed the timing.

The rendering experiments drew on the [Three.js fur demo](https://threejsdemos.com/demos/shaders/fur), a [WebGL fur lighting example](https://github.com/AEspinosaDev/WebGL-RealTimeFur-SEDDI) and [AMD’s TressFX strand renderer](https://gpuopen.com/tressfx/). Biscuit has his own implementation. The eyes and highlights fit the curve of the cheek inside shallow sockets. A comb map keeps the muzzle clear, lifts the crown and sends longer hairs out over the cheeks. Individual guard hairs reach 0.69 model units, ten times the previous limit. Warm light comes through the tips and a soft key light follows the underlying skin normals.

JavaScript prepares up to 65,536 curved ribbons on desktop or 24,576 with a coarse primary pointer. Each strand reads its root, direction, pigment, smooth normal, skin weights and bone indices from six texels. All hairs share one indexed draw. The groom uses progressively distributed roots so smaller or slower displays can draw fewer, wider strands with even coverage. A vertex shader animates the strands without simulating individual hair collisions.

The transparent canvas never takes input. A separate touch target follows Biscuit. Ordinary controls remain live around him, and opening a native dialog puts the guide away temporarily. The browser pauses the drawing loop while the document is hidden or Biscuit is gone. A WebGL failure switches to a [render of the same model](../web/biscuit/poster.webp) with simpler motion.

## Scratches and purring

An upward stroke lifts the coat. Stroke down to smooth it or sweep sideways to brush the hair across a cheek. Each stroke finds the visible roots under the fingertip in the current pose. A depth grid protects the far side of the body. A second texture stores direction, lift and time for each touched strand so the patch goes with Biscuit when he turns. The shader lets it settle over about four seconds. Reduced motion leaves the coat undisturbed.

The [purr](../web/biscuit/purr.mp3) is a local audio loop. Repeated strokes keep the same breath going, with a little more volume for faster scratches. The sound fades as you stop. The kitchen sound switch mutes the purr independently of the tour’s voice setting.

## Glove and droplets

The [glove rig](GLOVE.md) has articulated fingers. The thumb meets the middle finger for the snap, then rubs against the index finger. It stays visible over the ticks in the recipe. Text fields keep the native text cursor.

The [glove](../web/glove.js) is a separate Three.js mesh. The fingertip tracks the real pointer and the cuff swings behind it. [Pointer handling](../web/pointer.js) uses a small transparent canvas above the page. Its movement follows the approach in [Digital Candle](https://digitalcandle.ai/). One to three little drops take their color from the button, label or illustration under a tap. Only the wrist and fingers react to a press. The native button still receives the event.

A right click makes Biscuit glance at the snap. His feet stay put and a sleepy glance never counts as waking him. The click keeps its usual menu on links, text fields and selected text. Shift with right click also leaves the menu available. Touch, reduced motion, forced colors or a missing WebGL context keep the system pointer.

## Playing with yarn

[Yarn](../web/yarn.js) tracks two distances along a tilted floor and a separate height above it. The floor position determines the ball’s size and the center of its shadow. A flick sets the travel direction and gives the ball lift. The [wound wool](../web/wool.js) spins around an axis perpendicular to its path, in its own Three.js group so Biscuit keeps his usual camera angle.

Biscuit follows the shadow, waits for the ball to come within reach and bats it again. A held ball stays in your hand. Reduced motion advances one turn per tap. The [physics tests](../tests/yarn.test.mjs) cover dragging, rolling, rebounds and repeated chases through changes in screen size.

## Voice and replay

See the [recordings and script](VOICE.md) for the eight clips. The jaw follows a volume sample every 40 milliseconds. Each speech bubble doubles as a play button. A refused autoplay request leaves the line on screen.

On a first visit the greeting waits about four seconds, then for a pause in clicking, scrolling and typing. His model loads during the wait so that he can run in smoothly. The greeting sets `ArduChef.tour.v1` in local storage. Skip or finish sets it to `done`. Use the curved arrow in Biscuit’s tray or **Help & recipe credits** to replay the tour without affecting any saved recipes. `ArduChef.voice` remembers whether Biscuit can speak. The kitchen sound switch mutes him too.

The [browser checks](../tests/kitten-browser.mjs) exercise the interactive tour and games. [Build notes](../BUILDING.md#website) cover the standalone HTML, release checks and local Three.js dependency.
