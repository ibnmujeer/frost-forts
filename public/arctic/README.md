# Frost Forts

Start the shared game server with `npm start` from the project root. Open [Frost Forts](http://localhost:3000/arctic/) on the host computer. On a TV, use the Wi-Fi address printed in the terminal with `/arctic/` appended.

## Play

- **TV Party.** Put the TV and phones on the same Wi-Fi as the server. Pick the map on the TV, then scan the QR code on each phone to choose a side and one of eight bear colors. Each color is claimed by one player at a time. Use **Side & color** to change your choices in the lobby. Four bears occupy four levels on each side, and every player can fire at the same time. AI fills vacant seats and takes over if a phone disconnects mid-round. Reconnecting returns control to the player.
- **Solo vs AI.** Choose **Play solo**, pick the map, side, and color, then play with seven AI bears. Drag across the battlefield and release to fire. You can also aim with the arrow keys and fire with Enter. Keys 1–4 select an animal, Space activates its airborne move, and D ducks.
- **Phone controls.** Drag away from the other side to build power and pull down to raise the arc. Your controller and the TV show the trajectory in your chosen color. Line up a bear, then release to throw a snowball or launch an animal. Tap the aiming area or the action button to split airborne penguins or drop the walrus. **Duck** briefly keeps you below high shots. The phone warns when a hit is headed your way and vibrates on supported devices when you land or take a hit.

Every bear starts with 150 HP. Five direct snowball hits knock out a full-health bear in regulation. At zero, that bear is out until the next round. The last team with a bear standing wins. Simultaneous final knockouts draw. If both sides survive three minutes, overtime speeds up reloads and increases damage until one side is out. The forts can still chip and break during the fight.

| Animal | Move | First charge | Recharge |
| --- | --- | --- | --- |
| Polar Bear | Snowball that deals 34 HP on a direct hit | Ready | 3s |
| Penguin Trio | Tap mid-flight to split into three penguins for 18 HP per hit, or keep them together for 27 HP | 4s | 9s |
| Bouncy Seal | Skips off the ice and bowls through opponents for 43 HP each | 7s | 12s |
| Mighty Walrus | Tap mid-flight to drop straight down and deal up to 56 HP in a wide blast | 11s | 15s |

## Artwork

The [Sunbreak Strait](assets/sunbreak-strait.webp) prompt asked for a hand-painted golden Arctic sunrise, ice arches, and warm reflections between the two shelves. The [Moonlit Fjord](assets/moonlit-fjord.webp) prompt asked for a full moon under indigo skies, lavender ice spires, and a purple water channel. The two maps have different firing ledge heights and spacing. The built-in image generation tool created both backdrops using Glacier Bay as the stage composition reference.

The [knockout sprite sheet](assets/bear-knockout.webp) uses two generated poses of the original bear. It starts sitting dazed with a heap of snow on its cap and settles on its back with a goofy smile. Both poses are available in all eight colors. The wildlife prompt asked for a [beluga](assets/beluga.webp), [orca](assets/orca.webp), [puffin](assets/puffin.webp), and [shoal of Arctic fish](assets/fish-shoal.webp) as isolated sprites. A background extraction pass added transparency around the generated wildlife. The creatures swim, bob, and surface across the channel during play.

The built-in image generation tool produced the [Glacier Bay backdrop](assets/glacier-bay.webp), the character art, and the new move art. The new bear prompt used the standing bear as a reference and asked for four transparent right-facing poses for scooping, winding up, following through, and bracing for recoil. Those poses and the standing bear were assembled into an [eight-color sprite sheet](assets/bear-moves.webp).

The animal prompt used the original animals as reference and asked for a right-facing [belly-sliding penguin](assets/penguin-slide.webp), a [curled ricocheting seal](assets/seal-bounce.webp), a [headfirst diving walrus](assets/walrus-dive.webp), and a [snow-capped toy cannon](assets/cannon-barrel.webp). The game pairs these poses with distinct trails, puffs, and shockwaves.
