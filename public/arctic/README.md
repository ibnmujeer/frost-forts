# Frost Forts

Start the shared game server with `npm start` from the project root. Open [Frost Forts](http://localhost:3000/arctic/) on the host computer. On a TV, use the Wi-Fi address printed in the terminal with `/arctic/` appended.

## Play

- **TV Party.** For local play, put the TV and phones on the same Wi-Fi as the server. On Netlify, everyone can join over the internet. Pick the map on the TV, then scan the QR code on each phone to choose a side and one of eight bear colors. Each color is claimed by one player at a time. Use **Side & color** to change your choices in the lobby. Four bears occupy four levels on each side, and every player can fire at the same time. AI fills vacant seats and takes over if a phone disconnects mid-round. Scan again in the same browser to rejoin. A dropped seat is reserved for eight seconds mid-round. A waiting player can then take control, keeping the bear’s HP and cooldowns. New players can join any open living AI bear during play.
- **Solo vs AI.** Choose **Play solo**, pick the map, side, and color, then play with seven AI bears. Drag across the battlefield and release to fire. You can also aim with the arrow keys and fire with Enter. Keys 1–4 select an animal, Space activates its airborne move, and D ducks.
- **Phone controls.** Drag away from the other side to build power and pull down to raise the arc. Your phone opens the full match. Only you see your dotted aim line. Tap **Joystick** to use the phone as a controller and show a colored aim circle on the TV. Tap **Full game** to switch back. Your phone remembers this choice. Line up a bear, then release to throw a snowball or launch an animal. Tap the aiming area or the action button to split airborne penguins or drop the walrus. **Duck** briefly keeps you below high shots. The phone warns when a hit is headed your way and vibrates on supported devices when you land or take a hit.

Each bear starts with 480 HP. It takes 24 regular snowball hits to knock one out. Light hits cause a flinch. A seal strike or heavy walrus impact sends the bear sliding into the water. With HP left it climbs back up to its own ledge, protected for 2.75 seconds including the fall. At zero HP a bear falls for good. The last team with a bear standing wins. Simultaneous final knockouts draw. If both sides survive three minutes, overtime speeds up reloads and increases damage until one side is out.

| Animal | Move | First charge | Recharge |
| --- | --- | --- | --- |
| Polar Bear | Snowball that deals 20 HP on a direct hit | Ready | 3s |
| Penguin Trio | Tap mid-flight to split into three penguins for 23 HP per hit, or keep them together for 37 HP | 4s | 9s |
| Bouncy Seal | Skips off the ice and bowls through opponents for 48 HP each | 7s | 12s |
| Mighty Walrus | Tap mid-flight to drop straight down and deal up to 64 HP in a wide blast | 11s | 15s |

## Party edition

Choose **Classic Battle** above the TV to open the mode picker. The first connected phone can change the mode, map or weather settings and start or end rounds in **Host controls**. If it disconnects, control passes to another connected phone. Vote for a map, tap **Jump!** or shake on supported devices, and mark yourself ready. A unique top vote overrides the host map. A tie keeps the host map. Ready indicators are optional. There is a three-second countdown.

**Customize bear** changes your nickname, class, ultimate, outfit, style and three animal slots. Tap an equipped animal to free a slot. Solo players use **My bear**. Cosmetics unlock after one to four completed games in this browser. The first 8 active players occupy the mountain seats. Mid-round arrivals inherit the available bear’s abilities and health. Use the lobby to change abilities for the next round.

- **Classic Battle**, **Snowball Frenzy**, **Golden Snowball** and **Tournament** use elimination. Frenzy cuts the snowball recharge to half a second. Gold moves the bonus between players every eight seconds or on launch. Tournament carries the score across rounds until one side wins a best-of-three or best-of-five series.
- **Free for All** lets you cycle a target to curve shots back toward rivals on your own mountain. **King of the Mountain** awards control time for capturing the central summit. **Protect the King** ends when a crowned bear goes down.
- In **Boss Battle** and **Survival**, both mountains work together. Shoot the Yeti or clear five waves before the timer ends. Duck the falling ice markers.
- Charge lightning by dealing damage. Tap **Catch** within 0.44 seconds of an incoming snowball. Tap **Rescue** to aid a fallen ally. Tap the smile to react. Team shots can merge in flight. Four teammates landing hits within 1.2 seconds trigger an avalanche. Heavy impacts can fracture the ledges permanently for the round.
- The eight themed maps introduce vents, low gravity, rolling ships, jelly bounces, moving bridges, extra gifts, reflecting crystals and city updrafts. Hosts can turn optional weather, supply balloons and orca interceptions off.
- **Awards & replay** offers a final clip plus automatic highlights when available. A rolling buffer of game snapshots stays on the device. A compatible browser can export a vertical MP4 or WebM and open its native share sheet. No automatic posting, file uploads, sign-in or online ranking. Nicknames appear in clips.
- Rooms and live tournament scores remain in memory. Restarting or deploying the server resets open rooms. With a new version, reload the TV and phones before joining again.

## Artwork

The image generation tool created the new transparent animal and expression atlases and two landscape sheets. The renderer crops individual sprites, colors clothing for each player, and animates them using the state of the match.


The renderer draws two snowy mountains with fir trees and four launch ledges per side. Each map has its own snow palette. The mountains are cached, and hats, scarves, badges and aiming guides use eight bright player colors.

The [Sunbreak Strait](assets/sunbreak-strait.webp) prompt asked for a hand-painted golden Arctic sunrise, ice arches, and warm reflections between the two shelves. The [Moonlit Fjord](assets/moonlit-fjord.webp) prompt asked for a full moon under indigo skies, lavender ice spires, and a purple water channel. The two maps have different firing ledge heights and spacing. The built-in image generation tool created both backdrops using Glacier Bay as the stage composition reference.

Three new [climbing poses](assets/bear-climb.png) animate the return from the water, one ledge at a time. The [knockout sprite sheet](assets/bear-knockout.webp) uses two generated poses of the original bear. It starts sitting dazed with a heap of snow on its cap and settles on its back with a goofy smile. Both poses are available in all eight colors. The wildlife prompt asked for a [beluga](assets/beluga.webp), [orca](assets/orca.webp), [puffin](assets/puffin.webp), and [shoal of Arctic fish](assets/fish-shoal.webp) as isolated sprites. A background extraction pass added transparency around the generated wildlife. The creatures swim, bob, and surface across the channel during play.

The built-in image generation tool produced the [Glacier Bay backdrop](assets/glacier-bay.webp), the character art, and the new move art. The new bear prompt used the standing bear as a reference and asked for four transparent right-facing poses for scooping, winding up, following through, and bracing for recoil. Those poses and the standing bear were assembled into an [eight-color sprite sheet](assets/bear-moves.webp).

The animal prompt used the original animals as reference and asked for a right-facing [belly-sliding penguin](assets/penguin-slide.webp), a [curled ricocheting seal](assets/seal-bounce.webp), a [headfirst diving walrus](assets/walrus-dive.webp), and a [snow-capped toy cannon](assets/cannon-barrel.webp). The game pairs these poses with distinct trails, puffs, and shockwaves.
