// Builds the game's whole story ahead of time. The site never calls Gemini:
// it only serves what this script wrote to levels/.
//
//   node scripts/generate.mjs --pilot     one level, prints token usage
//   node scripts/generate.mjs             everything (resumes; skips what exists)
//
// Shape: each character has six districts. Each district is a small tree
// (an arrival, three second steps, nine third steps). Every third step ends
// with three ways to travel on, one to each of that character's other
// districts, so a session keeps one character and never runs out of story.
import "dotenv/config";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { GoogleGenAI } from "@google/genai";

const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash";
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1";
const BUDGET = Number(process.env.BUDGET_USD) || 9.5;
const PILOT = process.argv.includes("--pilot");
const OUT = new URL("../levels/", import.meta.url);
const LEDGER = new URL("../.cache/generate-cost.json", import.meta.url);

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// USD per million tokens. Deliberately on the high side, so the real bill
// comes in at or under what this script counts.
const PRICE = {
  text: { input: 0.75, output: 3.75, image: 3.75 },
  image: { input: 1.5, output: 7.5, image: 30 },
};
let ledger = { usd: 0, calls: 0 };
try { ledger = JSON.parse(await readFile(LEDGER, "utf8")); } catch {}
function spend(kind, usage = {}) {
  if (PILOT) console.log(kind, "usage:", JSON.stringify(usage));
  // Picture tokens cost far more than the text and thinking tokens beside them.
  const picture = (usage.output_tokens_by_modality || []).filter((m) => m.modality === "image").reduce((n, m) => n + m.tokens, 0);
  const other = (usage.total_output_tokens || 0) - picture + (usage.total_thought_tokens || 0);
  const price = PRICE[kind];
  ledger.usd += ((usage.total_input_tokens || 0) * price.input + other * price.output + picture * price.image) / 1e6;
  ledger.calls += 1;
}
const saveLedger = async () => {
  await mkdir(new URL("../.cache/", import.meta.url), { recursive: true });
  await writeFile(LEDGER, JSON.stringify(ledger));
};

// One player per session, a different one each time.
const CHARACTERS = [
  "a young Black woman with a round afro, in a bright yellow raincoat and green boots, carrying a red umbrella",
  "an elderly East Asian man with a white beard, in a blue flat cap and orange cardigan, walking with a wooden cane",
  "a South Asian girl with a long black braid, in a teal hoodie, riding a purple wheelchair",
  "a tall Latino man with short curly hair and a trimmed beard, in a teal bomber jacket, dark jeans and white sneakers, with a messenger bag",
  "a Middle Eastern woman in a lilac headscarf and long mustard coat, with a brown satchel over her shoulder",
  "a young boy with messy dark hair and bright blue eyes, in a green striped T-shirt and red sneakers, carrying a skateboard",
  "a teenage boy with dark curly hair, blue eyes and round glasses, in a denim jacket, with a camera around his neck",
  "a lanky boy with straight black hair and blue eyes, in an orange puffer vest and white scarf, with a kite strapped to his back",
  "a silver-haired grandmother with big round glasses, in a pink tracksuit, walking a small white dog on a lead",
  // Plays the East Asian-themed districts; the same person as the roller
  // skater further down, who also has a set of her own.
  "a young Chinese woman with a long black ponytail, in a red bomber jacket and white roller skates",
  "a young Chinese woman with a long black ponytail, in a red bomber jacket and white roller skates",
  "a Korean teenage boy with dyed silver hair, in a mint-green hoodie, with big headphones and a dance bag",
  "a Japanese grandfather with round glasses and a grey moustache, in a navy work apron, pushing a bicycle with a crate of plants",
  "a Pacific Islander teenage girl with wavy black hair in a high bun, in a sky-blue windbreaker and cargo shorts, with a sketchbook under her arm",
  "a middle-aged Black man with a short grey beard and a prosthetic leg, in a burnt-orange corduroy jacket and a knitted beanie, with a brass telescope slung over his shoulder",
];

// Four districts per character: [name, how you arrive, what it is like].
const DISTRICTS = [
  [["Neon Harbor", "harbour ferry", "a night port of cranes, fishing boats and glowing fish stalls"],
   ["Rooftop Gardens", "cable car", "greenhouses, beehives and vegetable plots strung across tower rooftops"],
   ["Undercity Market", "subway train", "a crowded underground bazaar lit by lanterns and old signals"],
   ["Clocktower Square", "street tram", "a cobbled square of clockmakers under a giant ticking tower"]],
  [["Canal Quarter", "water taxi", "narrow canals, arched bridges and floating tea houses"],
   ["Arcade Alley", "monorail", "a lane of buzzing game arcades, prize machines and pinball parlours"],
   ["Observatory Hill", "funicular railway", "a hilltop of telescopes, star charts and sleepy astronomers"],
   ["Paper Lantern Row", "rickshaw", "a street of lantern makers, kite shops and dumpling steamers"]],
  [["Sky Dock", "airship", "a high platform where patched airships moor among the clouds"],
   ["Robot Repair Yard", "delivery truck", "a yard of friendly broken robots, spare parts and sparking workbenches"],
   ["Glass Aquarium Hall", "glass elevator", "a vast hall of tanks with glowing jellyfish and a sleepy octopus"],
   ["Candy Foundry", "steam train", "a factory district of sweet smoke, taffy pullers and sugar furnaces"]],
  [["Midnight Carnival", "ferris wheel gondola", "a fairground of striped tents, fortune machines and a carousel"],
   ["Old Library Stacks", "book cart lift", "towering shelves, rolling ladders and whispering librarians"],
   ["Jazz Basement", "night bus", "a smoky-blue cellar club with a brass band and tiny round tables"],
   ["Windmill Flats", "bicycle rickshaw", "a breezy rooftop plain of spinning windmills and laundry lines"]],
  [["Spice Bridge", "river barge", "a covered bridge packed with spice sellers and copper pots"],
   ["Tailors' Arcade", "glass-roofed trolley", "a covered arcade of tailors, looms and bolts of bright cloth"],
   ["Pigeon Post Tower", "spiral lift", "a tall mail tower of pigeon lofts, parcels and brass chutes"],
   ["Hot Spring Terraces", "mountain cable tram", "steaming pools, bathhouses and snack carts on stone terraces"]],
  [["Skate Plaza", "skate-park shuttle", "ramps, graffiti walls and a snack van under buzzing floodlights"],
   ["Comic Book Lane", "double-decker bus", "tiny comic shops, poster walls and a rooftop cartoon cinema"],
   ["Treehouse Heights", "rope-bridge lift", "treehouses, rope bridges and lantern-lit platforms in giant trees"],
   ["Pinball Pier", "paddle steamer", "a pier of pinball halls, ice-cream kiosks and a lighthouse"]],
  [["Photo Bazaar", "night tram", "camera stalls, darkroom tents and walls of drying photographs"],
   ["Radio Tower Roof", "service elevator", "aerials, blinking dishes and a pirate radio studio in a shed"],
   ["Flooded Subway Garden", "rowing boat", "an old station turned water garden, with lilies between the platforms"],
   ["Vinyl Vaults", "freight lift", "underground record shops, listening booths and a spinning neon disc"]],
  [["Kite Hill", "hillside chairlift", "a windy hill of kite flyers, wind socks and a tea hut"],
   ["Snow Globe Works", "sleigh tram", "a workshop street making snow globes, music boxes and wind-up toys"],
   ["Lighthouse Reef", "glass-bottomed boat", "a rocky reef with a lighthouse, tide pools and a seal colony"],
   ["Balloon Fields", "hot-air balloon", "a meadow of tethered balloons, basket weavers and ribbon stalls"]],
  // European-themed, still whimsical and futuristic.
  [["Nouveau Paris Rooftops", "hover metro", "a French quarter of zinc rooftops and cafe terraces, where pastry robots, accordion automatons and a lace-iron tower strung with lights glow under drifting balloons"],
   ["Piazza Nova", "flying scooter", "an Italian piazza of ochre arcades, a marble fountain, gelato carts, pasta-spinning machines, laundry lines and hovering scooters"],
   ["New Albion Clockworks", "double-decker hover bus", "an English street of rainy cobbles, red call boxes that teleport, tea rooms, umbrella stands, bowler-hatted robots and a great clock tower"],
   ["Carnival Canals", "gondola drone", "a Venetian maze of canals and arched bridges, with masked revellers, glassblowers and lantern-lit gondolas that float just above the water"]],
  // East Asian-themed, still whimsical and futuristic.
  [["Dragon Lantern Market", "maglev dragon train", "a Chinese night market of red lanterns, moon gates, tea-pouring robots, steaming dumpling towers and a holographic dragon winding overhead"],
   ["Korean Sky Village", "cloud cable pod", "a Korean village of curved tiled hanok roofs on floating platforms, with kimchi-jar gardens, rice-cake carts, paper lamps and a hologram pop stage"],
   ["Sakura Circuit Arcade", "bullet train", "a Japanese street of cherry blossoms, neon-lit torii gates, capsule-toy machines, ramen robots and waving lucky-cat machines"],
   ["Jade Junk Harbour", "solar-sail junk", "a harbour of Chinese junks with glowing solar sails, jade-green water, pagoda lighthouses and floating tea barges"]],
  [["Roller Rink Rooftop", "rooftop escalator", "a neon roller rink on a tower roof, with a disco-ball drone, skate rental robots and a bubble-tea bar"],
   ["Cloud Noodle Factory", "noodle-cart monorail", "a factory where noodles are pulled between towers like bridges, with flour clouds, wok robots and tasting counters"],
   ["Panda Cable Park", "bamboo cable car", "a bamboo forest park in the sky, with robot pandas, swinging bridges and a steamed-bun kiosk"],
   ["Firework Workshop Lane", "paper-lantern balloon", "a lane of firework makers, spark-proof robots, paper dragons and test rockets fizzing over tiled roofs"]],
  [["Hologram Dance Studio Row", "light-rail pod", "a street of mirrored dance studios, hologram instructors, sticker-photo booths and a rooftop stage"],
   ["Starlight Convenience Arcade", "moving walkway", "an all-night arcade of glowing convenience stores, instant-noodle bars, claw machines and vending robots"],
   ["Han River Sky Deck", "river hover ferry", "a riverside deck of picnic mats, fried-chicken drones, kite lights and a rainbow fountain bridge"],
   ["Vinyl Karaoke Tower", "glass karaoke lift", "a tower of tiny karaoke rooms, each a different colour, with a robot DJ and a spinning rooftop sign"]],
  [["Bonsai Sky Nursery", "garden tram", "terraces of giant bonsai on floating pots, with watering drones, moss paths and a tea shed"],
   ["Bathhouse Chimney Street", "retro streetcar", "an old street under a tall bathhouse chimney, with steam pipes, wooden clogs, a milk vending robot and sleepy cats"],
   ["Bullet Train Bento Station", "bento express", "a gleaming station of bento stalls, ticket-punching robots, model trains and a clock with dancing figures"],
   ["Koi Canal Workshop", "koi-shaped boat", "a canal of glowing koi, bicycle repair sheds, paper umbrellas drying and a robot heron"]],
  [["Mural Mile", "paint-splattered tram", "a long street of giant murals, scaffolding painters, spray-can drones and a mural that changes every hour"],
   ["Upside-Down Museum", "revolving door lift", "a museum where the paintings hang on the ceiling, visitors walk in gravity boots and robot guards whisper"],
   ["Cloud Cinema Rooftop", "rooftop gondola", "an open-air cinema on a tower roof that projects films onto passing clouds, with popcorn drones and deckchairs"],
   ["Clockwork Zoo", "clockwork carousel train", "a zoo of wind-up brass animals, giraffe-necked cranes, keeper robots and a ticking aviary"]],
  [["Comet Watch Rooftop", "night funicular", "a rooftop of telescopes and deckchairs where people wait for a comet, with cocoa robots and a star map wall"],
   ["Gear Bridge", "bridge crawler", "a huge bridge that slowly turns on giant gears, lined with repair stalls, tool shops and soup carts"],
   ["Rainmaker Rooftops", "window-cleaner gondola", "rooftops of weather machines, cloud tanks, rain barrels and rainbow sprinklers"],
   ["Lost Property Depot", "mail train", "a cavernous depot of shelves piled with lost umbrellas, hats and teddy bears, with a sorting robot"]],
];
// Extra districts that are only ever starting points: nothing travels to
// them, and their last steps travel on to the character's main four.
DISTRICTS[0].push(["Moonlit Laundromat", "night bus", "a glowing laundromat of tumbling machines, lost socks and a sleeping cat"]);
DISTRICTS[2].push(["Planetarium Dome", "star shuttle", "a dark dome of projected stars, model planets and reclining seats"]);
DISTRICTS[4].push(["Tea Garden Steps", "garden gondola", "terraced tea bushes, a pavilion and kettles steaming on charcoal"]);
// More districts, so every character has six starting points. Their endings
// can travel to any of the character's other districts.
const MORE_STARTS = [
  [["Puddle Park", "rain-cloud tram", "a park of giant puddles that reflect other cities, frog fountains and umbrella-shaped shelters"]],
  [["Chess Pavilion", "slow lift", "a garden pavilion of giant chessboards, mechanical chess players and tea-sipping spectators"],
   ["Fountain Pen Lane", "hand-cranked trolley", "a lane of ink shops, writing robots and paper mills with sheets drying on lines"]],
  [["Wind Turbine Racetrack", "sky gondola", "a ramped racetrack between huge wind turbines where wheelchairs, go-karts and robots race"]],
  [["Mapmakers' Gallery", "spiral staircase lift", "a gallery of floating maps, globe-spinning robots and mapmakers at drafting tables"],
   ["Night Bakery Street", "milk float", "a street of all-night bakeries, bread conveyor belts and pastry robots under warm windows"]],
  [["Moonlight Roller Garden", "garden escalator", "a night garden of glowing flower beds, gardeners on roller blades and a fountain that plays music"]],
  [["Bouncy Castle Block", "trampoline lift", "a block of giant inflatable buildings, bouncing paths and a robot lifeguard"],
   ["Dinosaur Museum Roof", "school bus", "a museum roof where robot dinosaur skeletons walk, with fossil sandpits and a gift shop"]],
  [["Movie Set Backlot", "golf-cart shuttle", "a film backlot of fake shopfronts, cameras on cranes, robot extras and a giant green screen"],
   ["Hologram Billboard Alley", "scissor lift", "an alley stacked with flickering hologram billboards, sign painters and a billboard repair crew"]],
  [["Paper Plane Airport", "propeller trolley", "a tiny rooftop airport where paper planes take off, with folding robots and a control tower"],
   ["Frozen Pond Fair", "ice sled", "a frozen pond fair of skaters, hot chestnut carts, ice sculptures and a robot penguin band"]],
  [["Teapot Tower", "spiral tram", "a tower shaped like a stack of teapots, with tea rooms on every floor and steam-powered lifts"],
   ["Hedge Maze Mansion", "hover carriage", "a garden maze of talking hedges, robot gardeners and a mansion full of a hundred clocks"]],
  [["Skate Ramp Skyway", "sky rail", "a skyway of looping skate ramps between towers, with cheering drones and a smoothie bar"],
   ["Thunderstorm Laboratory", "weather balloon", "a hilltop lab catching lightning in glass jars, with rain machines and robot scientists"]],
  [["Neon Bowling Alley", "bowling-ball monorail", "a glowing bowling alley with pin-setting robots, a disco ceiling and a milkshake counter"],
   ["Puzzle Box Hotel", "revolving door", "a hotel where every room is a sliding puzzle, with a bellhop robot and staircases that rearrange"]],
  [["Mirror Maze Mall", "escalator pod", "a shopping mall of mirror mazes, sneaker shops, a slime fountain and selfie robots"],
   ["Rooftop Recording Studio", "freight elevator", "a studio on a tower roof with glowing mixing desks, a robot drummer and a sound-wave light show"]],
  [["Seed Library Vault", "garden lift", "an underground vault of seed drawers, sprouting shelves, a moss reading room and a robot librarian"],
   ["Night Greenhouse Market", "glass tram", "a huge greenhouse lit up at night with plant stalls, giant pumpkins, misting robots and a juice bar"]],
  [["Origami Wind Tunnel", "pneumatic tube pod", "a hall where paper birds and kites loop through wind tunnels past folding machines"],
   ["Bubble Laboratory", "bubble lift", "a lab of giant floating bubbles, bubble-blowing machines and scientists in goggles"]],
  [["Neon Sign Hospital", "tow truck", "a workshop where broken neon signs are mended, flickering in every colour, with glass-bending benches"],
   ["Midnight Radio Repair", "sidecar motorbike", "a tiny shop stacked with old radios, glowing valves and a parrot-shaped robot tester"]],
];
// Districts made before these, per character. Their endings were written to
// travel among the main four and are kept. Everything newer, and every
// district of the two newest characters, travels to any other district.
const OLD_ENDINGS = DISTRICTS.slice(0, 13).map((ds) => ds.length);
MORE_STARTS.forEach((more, c) => DISTRICTS[c].push(...more));

const storySystem = (PLAYER) => `You are the narrator of Pixel City 3.0, an endless choose-your-own-adventure game set in a sprawling, strange, lively pixel-art city.
Given the story so far and the player's latest choice, write what happens next and offer three ways to continue.
The text is shown in a small retro dialogue box, in large type, so keep it very short.

Continuity comes first. This is one continuous story, not a series of unrelated scenes:
- The new scene is the direct, immediate result of the player's latest choice, and says so: someone reading only the previous scene, the choice and the new scene must see how one led to the next.
- The new scene happens where that choice plainly takes the player. A choice about something in front of them plays out right there; a choice to go somewhere (climb, board, enter, follow, ride) arrives at that new place.
- Go inside. When the choice is to board a train, tram, boat, airship or any vehicle, or to enter a shop, tent, tower, workshop or any building, the next scene is the interior: the player is inside it, among its seats, passengers, shelves, machines and windows, and the picture shows that interior, not the outside again.
- Keep the story moving. Every step changes something that matters: a discovery, a new character, a new place. Never offer again an option that was offered before; options not taken are gone, so leave those things out of the new picture unless the story needs them. At least one of the three options leads away to a different place, and the story never lingers in one spot for more than two steps.
- Whatever the player has picked up, whoever is travelling with them, the weather and the time of day all carry over until the story changes them. Refer back to earlier events when it fits.
- The player is always ${PLAYER}.

Fields:
- "scene": at most 12 words and 85 characters (it must fit four short lines on a phone), in second person, present tense, describing a single place or moment that would make a good picture. Just the moment: do not end with a question such as "What next?", "Where to?" or "What now?", because the options below already ask it.
- "options": exactly three distinct actions the player could take next. Each has:
  - "label": 2 or 3 short words and at most 21 characters (it must fit one line on a phone), starting with a verb, no trailing punctuation. The three lead in genuinely different directions.
  - "shown": 6 to 14 words naming the specific thing in the picture this option acts on, where it is in the picture (far left, left, centre, right, far right, or up high) and the state it is in BEFORE the option is taken. Three different things in three different parts of the picture.
- "picture": 35 to 55 words for the illustrator, never shown to the player, describing exactly what is visible at the moment the question is asked: the place, the player and where they stand, anything carried over from the previous picture, and all three "shown" things. Every wide picture is drawn as a flat side view, like a side-scrolling game: one level ground line along the bottom with everything arranged left to right along it, facing the viewer. Describe it that way, and never mention foreground, background, distance, depth or anything receding.
- "view": "close" or "wide". Use "close" when the player's latest choice was to look closely at, read, study, play or work one particular thing: a notebook, a letter, a map, a game cabinet, a telescope, a puzzle box, a machine's controls. The picture is then a first-person view through the player's eyes, zoomed right in on that thing so it fills the frame, and the scene describes what they see in it. The three options act on parts of that thing or on things lying right beside it, and "shown" says where each sits in the close-up. For a close view the "picture" describes only what is seen up close (the player's own figure is not in it, at most their hands), and the side-view rule below does not apply. Otherwise use "wide". Never use "close" twice in a row: the step after a close view pulls back to "wide".

The picture and the options must agree. Every option refers to something plainly visible in the picture, in its state before the option is taken: if an option is "Open garage door", the garage door is there and shut; if an option is "Board the tram", the tram is waiting with the player still on the platform. Never offer an option about something that is not in the picture, or that the picture shows as already done or impossible. Do not offer vague options with nothing to draw ("Look around", "Keep going"): name the thing.
Keep the tone playful and curious, keep it suitable for all ages, and never end the story.`;

const STORY_FORMAT = {
  type: "text",
  mime_type: "application/json",
  schema: {
    type: "object",
    properties: {
      scene: { type: "string" },
      options: {
        type: "array",
        minItems: 3,
        maxItems: 3,
        items: {
          type: "object",
          properties: { label: { type: "string" }, shown: { type: "string" } },
          required: ["label", "shown"],
        },
      },
      picture: { type: "string" },
      view: { type: "string", enum: ["wide", "close"] },
    },
    required: ["scene", "options", "picture", "view"],
  },
};

// Drop a stock closing question ("What next?", "Where to now?"): the options
// under the scene already ask it.
function tidyScene(scene) {
  const cut = scene.trim().replace(/(?<=[.!…])\s+(?:\S+\s+){0,4}\S+\?$/, "");
  return cut || scene.trim();
}

// The page sends each past step as "Player chose: <option> Then: <scene>".
// The last one is the scene the player was just looking at.
function previousScene(history) {
  const last = history[history.length - 1];
  if (!last) return "";
  const at = last.indexOf(" Then: ");
  return at === -1 ? last : last.slice(at + " Then: ".length);
}

// `previous` is the level the player was looking at when they chose: its
// picture description, the options it offered and the picture itself.
async function generateStory(player, prompt, history, previous, extra = "") {
  const past = history.length
    ? `Story so far:\n${history.map((h, i) => `${i + 1}. ${h}`).join("\n")}\n\n`
    : "";
  const seen = previous?.picture ? `\nThe picture they were looking at: ${previous.picture}` : "";
  const wasClose = previous?.view === "close" ? `\nThat picture was a close view, so this step must be "wide".` : "";
  const offered = previous?.options?.length ? `\nThey were offered: ${previous.options.join("; ")}` : "";
  const interaction = await ai.interactions.create({
    model: TEXT_MODEL,
    system_instruction: storySystem(player),
    // Spell out the question just asked and the answer given, so the next
    // scene follows directly from that exchange.
    input: history.length
      ? `${past}The player was just shown: "${previousScene(history)}"${seen}${offered}\nThe player answered: "${prompt}"\nContinue directly from that answer: show its immediate result, in or leading on from that same picture.${wasClose}${extra}`
      : `${prompt}${extra}`,
    response_format: STORY_FORMAT,
    // Heavy thinking tripled the cost of a level for no visible gain.
    generation_config: { thinking_level: "low" },
    store: false,
  });
  spend("text", interaction.usage);
  const story = JSON.parse(interaction.output_text);
  if (typeof story.scene !== "string" || !Array.isArray(story.options) || story.options.length < 3) {
    throw new Error("Story model returned an unexpected shape");
  }
  story.scene = tidyScene(story.scene);
  const options = story.options.slice(0, 3).map((o) => ({
    label: String(o?.label ?? o),
    shown: typeof o?.shown === "string" ? o.shown : "",
  }));
  return {
    scene: story.scene,
    picture: typeof story.picture === "string" ? story.picture : "",
    // Never two close views running, whatever the model says.
    view: story.view === "close" && previous?.view !== "close" && !extra ? "close" : "wide",
    options,
  };
}

const wideView = (PLAYER) => `
Camera: always a flat, straight-on side view, like a side-scrolling game background, exactly as in the style reference. Orthographic front elevation: the ground or floor is a level horizontal band along the bottom, buildings and objects face the viewer squarely, all horizontal lines are perfectly horizontal and all vertical lines perfectly vertical. No perspective, no vanishing point, no isometric or three-quarter angle, no aerial or tilted view. The same camera indoors, on rooftops, underground and inside vehicles.
Scale: a wide shot, never a close-up. People are small, each about one tenth of the image height, exactly as in the reference, and the place around them fills the picture. Even when the story is about one small object, show the whole place with the object in it. A low space such as a train carriage, corridor, shop or small room is only a few people tall, so it takes up a horizontal band of the picture and the rest of the square is filled with detailed artwork of what lies above and below it, seen through the same flat side view: the storey above with its lit windows, rooftops, signs, sky and skyline; and below, the wheels, tracks, pipes, basement, street or water. Never leave plain dark or empty space above or below the scene.
Player: the player is ${PLAYER}, the same in every picture, about one tenth of the image height, standing on the ground or floor, never a large foreground character.`;

// A first-person look at one thing, for steps where the player reads,
// studies or plays something.
const closeView = (PLAYER) => `
Camera: a first-person close-up. We look through the player's eyes at the one thing they are examining, which fills most of the square and faces the viewer squarely, flat and straight-on, with a little of its surroundings visible around the edges. This is the one case where the style reference's wide camera and small people do not apply; its pixel size, outlines, shading and palette still do.
Scale: the thing is large and drawn in rich detail, so each part of it is easy to make out. Any writing on it appears as tiny illegible marks, symbols or little drawings, never readable letters.
Player: the player's own figure is not in the picture. At most their hands and sleeves reach in from the bottom edge, matching ${PLAYER}.`;

// Inside a moving vehicle, for rides: the same flat camera, but in among the
// passengers, so the trip feels like being there rather than a cutaway.
const interiorView = (PLAYER) => `
Camera: we are inside the vehicle with the player. A flat, straight-on side view of the cabin interior that fills the whole square edge to edge: the far wall with its windows runs across the middle, the floor along the bottom, the ceiling with its lamps, handrails and luggage racks along the top. Nothing outside the vehicle's body is drawn: no wheels, roof, tracks, street or sky above or below the cabin, only what is seen through its windows. Through the windows the passing scenery streams by, with a few horizontal speed streaks. No perspective, no vanishing point, no tilted angle.
Scale: much closer than the usual wide shot. People are about one third of the image height, so faces, clothes and what they hold read clearly, and the cabin is packed with small, lived-in details: tickets, bags, cups, worn seats, pictogram signs, a pet in a basket, warm lamplight.
Player: the player is ${PLAYER}, about one third of the image height, sitting or standing in the cabin among the other passengers, not posed in the exact centre.`;

// Riding something that is not a carriage (a scooter, a sled, a balloon, a
// rickshaw, a lift): drawn as the thing it is, with the player on it.
const aboardView = (PLAYER) => `
Camera: a flat, straight-on side view, close in, of the player riding the vehicle named in the scene. Draw that vehicle as exactly what it is, with its own true shape and size: a scooter is a small scooter the player sits astride, a sled is a low sled, a balloon is a basket hanging under its balloon, a chairlift is an open hanging chair, a rickshaw is a small cart with its puller, a lift is a small cage or platform, a barge is a low open deck, a moving walkway is a belt people stand on. It is never a train, tram, bus or subway carriage: no long cabin wall of windows, no rows of seated passengers, no hanging straps, handrails or luggage racks unless that vehicle really has them. The vehicle and whoever rides it sit in the middle of the square, and the scenery it is passing fills everything around it, edge to edge, with a few horizontal speed streaks. No perspective, no vanishing point, no tilted angle.
Scale: much closer than the usual wide shot. People are about one third of the image height, so faces, clothes and what they hold read clearly, and the whole vehicle fits in the picture.
Player: the player is ${PLAYER}, about one third of the image height, plainly the one riding the vehicle, with at most the few other riders such a vehicle could really carry.`;

// One fixed art direction for every level, so the game reads as a single
// world. Words alone drift (camera angle, pixel size, how big the people are),
// so every picture is also generated against the same reference image.
const camera = (PLAYER, view) => (view === "close" ? closeView(PLAYER) : view === "interior" ? interiorView(PLAYER) : view === "aboard" ? aboardView(PLAYER) : wideView(PLAYER));
const artStyle = (PLAYER, view) => `Draw a new scene for a pixel art video game, in exactly the art style of the STYLE REFERENCE image (the first attached image). The reference shows the style only: match its pixel size, outline weight, shading, colour palette, lighting, level of detail, camera and the scale of its people, but draw the new scene described below from scratch. Do not copy any of the reference's content: not its buildings, shopfronts, tram, tram stop, people or main character.${camera(PLAYER, view)}
Style: highly detailed 16-bit pixel art with the reference's fine, uniform pixel size, clean dark outlines, flat shading with a little dithering, and its dusk palette of deep purples and blues with warm window and neon accents, indoors as well as outdoors. Many small characters and props. No text, no letters, no UI: never write captions, labels, subtitles, option names or numbers anywhere in the picture, and draw any sign, screen, ticket or poster with pictograms or tiny illegible marks instead of readable words.
Framing: a square, full-bleed image. The scene fills the whole canvas edge to edge on all four sides, with detailed artwork right up to every edge. No border, frame, vignette, letterbox bars, or empty black or blank bands at the top, bottom or sides; the ground or street continues, fully drawn, to the bottom edge.`;

const STYLE_REFERENCE = (await readFile(new URL("../art/style-reference.jpg", import.meta.url))).toString("base64");

// A data URL the page sent back, as an image block for the model.
function imageBlock(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  return match ? { type: "image", mime_type: match[1], data: match[2] } : null;
}

async function generateImage(player, { scene, picture, options, view }, prompt, history, previous) {
  const close = view === "close";
  // The previous picture is attached as well as described, so the player,
  // companions, objects and place look the same from one step to the next.
  const last = imageBlock(previous?.image);
  // Tell the picture where the player has just come from and what they chose,
  // so it shows the outcome of that choice rather than an unrelated place.
  const context = history.length
    ? `\nStory so far: ${last ? "the second attached image is the PREVIOUS PICTURE, which" : "the previous picture"} showed "${previousScene(history)}"${previous?.picture ? ` (${previous.picture})` : ""}. The player then chose "${prompt}". The new picture is the next moment of the same story and shows what that choice led to.${last ? " Keep the player, any companions, carried objects, the weather and the time of day looking exactly as they do in the previous picture, drawn at the same size with the same camera. If the story stays in the same place, keep that place recognisably the same, changed by what the choice did. If the story moves somewhere new, draw the new place from scratch, in the same world. The previous picture is a guide to content only: the camera, flatness, pixel sharpness and style come from the style reference, even where the previous picture differs from it, so redraw everything with crisp, hard-edged pixels and never copy any blur or softness, and if the previous picture has dark empty bands along its top or bottom, do not reproduce them: fill the whole square." : " Keep whatever carries over (the same character, companions, objects, weather and time of day)."} Do not simply redraw the previous picture: the new picture must clearly show the result of the choice.`
    : "";
  const inside = view === "interior" && history.length
    ? `\nThis picture moves inside the vehicle. Its camera and scale come from the Camera and Scale rules above, not from the previous picture: draw the player much larger than there, but keep their face, hair, clothes and what they carry exactly as in the previous picture.`
    : "";
  const zoom = close
    ? `\nThis picture zooms in: it is the close first-person view of the thing the player chose to look at, drawn as that thing appears in the previous picture, only much larger and in more detail.`
    : previous?.view === "close"
      ? `\nThe previous picture was a first-person close-up. Pull back now to the usual wide, flat side view of the place it was in, and draw the player from their description.`
      : "";
  // The picture has to agree with the choices offered under it: each one's
  // subject is drawn, and a door the player can "open" is drawn shut.
  const choices = !options.length ? "" : `\nThe player will next choose one of these three options, so the picture must clearly show the subject of each one, large enough to recognise, each in a different part of the picture:\n${options
    .map((o, i) => `${i + 1}. "${o.label}"${o.shown ? `: ${o.shown}` : ""}`)
    .join("\n")}\nNone of these has happened yet. Show the moment before: all three subjects are visible and still in their untouched state. The option names above are only to tell you what to draw: do not write them, or any other words, in the picture, not as a caption strip and not on a sign.`;
  const interaction = await ai.interactions.create({
    model: IMAGE_MODEL,
    input: [
      { type: "image", mime_type: "image/jpeg", data: STYLE_REFERENCE },
      ...(history.length && last ? [last] : []),
      { type: "text", text: `${artStyle(player, view)}${context}${inside}${zoom}\nScene: ${scene}${picture ? `\nWhat is visible: ${picture}` : ""}${choices}` },
    ],
    // The page shows the picture small, so the smallest size is plenty, and
    // minimal thinking halves the wait and drops the thinking-token cost.
    response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: "1:1", image_size: "512" },
    generation_config: { thinking_level: "minimal" },
    store: false,
  });
  spend("image", interaction.usage);
  const image = interaction.output_image;
  if (!image?.data) throw new Error("Image model returned no image");
  return image.data;
}


const idOf = (c, d, path) => [`c${c}`, `d${d}`, ...path].join("-");

async function exists(id) {
  try { return JSON.parse(await readFile(new URL(`${id}.json`, OUT), "utf8")); } catch { return null; }
}

// At most this many levels in flight at once.
const LIMIT = 6;
let running = 0;
const queue = [];
async function slot(fn) {
  if (running >= LIMIT) await new Promise((r) => queue.push(r));
  running += 1;
  try { return await fn(); } finally { running -= 1; queue.shift()?.(); }
}

let made = 0, failed = 0, stopped = false;

// Make (or load) one level, then the three behind its options.
async function build(c, d, path, parent, history) {
  const id = idOf(c, d, path);
  const player = CHARACTERS[c];
  const [name, transport, flavour] = DISTRICTS[c][d];
  const last = path.length === 2;
  let node = await exists(id);
  if (!node) {
    if (stopped) return;
    node = await slot(async () => {
      if (ledger.usd >= BUDGET) { stopped = true; return null; }
      // The last step of a district offers travel to the other three.
      // An extra district (4 and up) has four to pick from: leave one out, a
      // different one for each path.
      let order = [];
      if (last && OLD_ENDINGS[c] && d < OLD_ENDINGS[c]) {
        // How the first districts were made: their endings travel among the
        // main four. An extra one there leaves out one of the four.
        const main = [0, 1, 2, 3].filter((x) => x !== d);
        const others = main.length > 3 ? main.filter((_, i) => i !== (path[0] + path[1]) % 4) : main;
        // Rotate so the same destination is not always the first option.
        order = others.map((_, i) => others[(i + path[0] + path[1]) % 3]);
      } else if (last) {
        // Any of the character's other districts. Three in a row, starting at
        // a different one for each of the nine endings, so all are reached.
        const others = DISTRICTS[c].map((_, x) => x).filter((x) => x !== d);
        const k = path[0] * 3 + path[1];
        order = [0, 1, 2].map((i) => others[(k + i) % others.length]);
      }
      const extra = last
        ? `\nThis is the last step in ${name}. Show the direct result of the player's answer, and make that result open up three ways to travel on, which are the three options, in this order:\n${order
            .map((o, i) => `${i + 1}. by ${DISTRICTS[c][o][1]} to ${DISTRICTS[c][o][0]}`)
            .join("\n")}\nEach option's label is 2 or 3 words and at most 21 characters, starting with a verb and naming that transport or destination. Each transport, or its stop, door, ticket or driver, is plainly visible in the picture, waiting, not yet boarded.`
        : "";
      const prompt = parent
        ? parent.options[path[path.length - 1]]
        : `Begin the story. The player arrives by ${transport} in ${name}: ${flavour}. The scene says they have just stepped off the ${transport} into ${name}, and the ${transport} is visible in the picture. The three options are things to do right here in ${name}. Use the wide view.`;
      const previous = parent && {
        picture: parent.picture,
        options: parent.options,
        view: parent.view,
        image: `data:image/jpeg;base64,${(await readFile(new URL(`${idOf(c, d, path.slice(0, -1))}.jpg`, OUT))).toString("base64")}`,
      };
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const story = await generateStory(player, prompt, history, previous, extra);
          const image = await generateImage(player, story, prompt, history, previous);
          const next = last
            ? order.map((o) => idOf(c, o, []))
            : [0, 1, 2].map((i) => idOf(c, d, [...path, i]));
          const made_ = { id, scene: story.scene, options: story.options.map((o) => o.label), next, picture: story.picture, shown: story.options.map((o) => o.shown), view: story.view };
          await writeFile(new URL(`${id}.jpg`, OUT), Buffer.from(image, "base64"));
          await writeFile(new URL(`${id}.json`, OUT), JSON.stringify(made_, null, 1));
          made += 1;
          await saveLedger();
          console.log(`${id}  $${ledger.usd.toFixed(2)}  ${story.scene}  [${made_.options.join(" | ")}]`);
          return made_;
        } catch (err) {
          console.error(`${id} attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
          await saveLedger();
          await new Promise((r) => setTimeout(r, 4000 * attempt));
        }
      }
      failed += 1;
      return null;
    });
  }
  if (!node || last || PILOT) return;
  await Promise.all([0, 1, 2].map((i) =>
    build(c, d, [...path, i], node, [...history, `Player chose: ${path.length ? parent.options[path[path.length - 1]] : "to arrive"} Then: ${node.scene}`])));
}

async function levelsOf(c) {
  const ids = [];
  for (let d = 0; d < DISTRICTS[c].length; d++) {
    for (const path of [[], ...[0, 1, 2].map((i) => [i]), ...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => [i, j]))]) {
      if (await exists(idOf(c, d, path))) ids.push(idOf(c, d, path));
    }
  }
  return ids;
}

// Rides: the trip between two districts. A last step's three options board
// waiting vehicles; each leads to a ride scene inside that vehicle (one per
// route, from district a to district b), whose three options are things to
// do on board. Each comes with a short "beat" of text, shown under the same
// picture, telling what happened as the ride pulls in; then the destination's
// arrival. Many paths share a route, so a ride only knows where it is from.
const RIDE_ID = /^c\d+-d\d+-t(\d+)$/;
const rideId = (c, a, b) => `c${c}-d${a}-t${b}`;
const LAST_STEPS = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => [i, j]));

async function ridesOf(c, districts = DISTRICTS[c].map((_, d) => d)) {
  const ids = [];
  for (const a of districts) for (let b = 0; b < DISTRICTS[c].length; b++) {
    if (b !== a && (await exists(rideId(c, a, b)))) ids.push(rideId(c, a, b));
  }
  return ids;
}

// Every route a character's last steps use, as [from, to] pairs.
async function routesOf(c) {
  const seen = new Map();
  for (let a = 0; a < DISTRICTS[c].length; a++) {
    for (const p of LAST_STEPS) {
      for (const id of (await exists(idOf(c, a, p)))?.next || []) {
        const b = RIDE_ID.exec(id)?.[1] ?? /^c\d+-d(\d+)$/.exec(id)?.[1];
        if (b !== undefined) seen.set(`${a}>${b}`, [a, Number(b)]);
      }
    }
  }
  return [...seen.values()];
}

const RIDE_FORMAT = structuredClone(STORY_FORMAT);
RIDE_FORMAT.schema.properties.options.items.properties.outcome = { type: "string" };
RIDE_FORMAT.schema.properties.options.items.required.push("outcome");

async function buildRide(c, a, b) {
  const id = rideId(c, a, b);
  if (await exists(id)) return;
  if (ledger.usd >= BUDGET) { stopped = true; return; }
  const player = CHARACTERS[c];
  const [fromName, , fromAbout] = DISTRICTS[c][a];
  const [toName, transport, toAbout] = DISTRICTS[c][b];
  const from = await exists(idOf(c, a, []));
  const prompt = `Board the ${transport} to ${toName}`;
  const input = `The player has just boarded the ${transport} in ${fromName} (${fromAbout}). It is taking them to ${toName}: ${toAbout}.
This scene is the ride itself, inside the ${transport}: its seats, passengers, crew, windows and luggage, with ${fromName} falling away outside. Something small, curious and particular to this ride happens on board. Use the wide view.
The player reaches this ride from many different paths, so do not mention anyone travelling with them, or anything they carry beyond their own description.
The three options are three different things to do on board, each about something visible in the picture. For each option also write "outcome": one or two short sentences, at most 15 words and 90 characters (it must fit four short lines on a phone), in second person, present tense, saying what happens when the player does it, and ending as the ${transport} arrives in ${toName} and they step off. Make each outcome a small surprise or payoff, not just a summary of the option.`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction: storySystem(player),
        input,
        response_format: RIDE_FORMAT,
        generation_config: { thinking_level: "low" },
        store: false,
      });
      spend("text", interaction.usage);
      const story = JSON.parse(interaction.output_text);
      const options = (story.options || []).slice(0, 3).map((o) => ({ label: String(o.label), shown: String(o.shown || ""), outcome: String(o.outcome || "") }));
      if (typeof story.scene !== "string" || options.length < 3 || options.some((o) => !o.outcome)) throw new Error("Ride model returned an unexpected shape");
      const ride = { scene: tidyScene(story.scene), picture: String(story.picture || ""), view: "interior", options };
      // The departure picture keeps the player looking the same.
      const previous = { picture: from.picture, options: from.options, view: from.view, image: `data:image/jpeg;base64,${(await readFile(new URL(`${idOf(c, a, [])}.jpg`, OUT))).toString("base64")}` };
      const image = await generateImage(player, ride, prompt, [`Player chose: to arrive Then: ${from.scene}`], previous);
      const made_ = { id, scene: ride.scene, options: options.map((o) => o.label), beats: options.map((o) => o.outcome), next: [0, 1, 2].map(() => idOf(c, b, [])), picture: ride.picture, shown: options.map((o) => o.shown), view: "interior" };
      await writeFile(new URL(`${id}.jpg`, OUT), Buffer.from(image, "base64"));
      await writeFile(new URL(`${id}.json`, OUT), JSON.stringify(made_, null, 1));
      made += 1;
      await saveLedger();
      console.log(`${id}  $${ledger.usd.toFixed(2)}  ${made_.scene}  [${made_.options.join(" | ")}]`);
      return;
    } catch (err) {
      console.error(`${id} attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
      await saveLedger();
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  failed += 1;
}

// The trip into a district, seen from inside its transport: one picture and
// one line of text per district, shown on the way in from any other district
// while the game counts down to the stop. Its id is the ride "from itself":
// c3-d2-t2 is the ride into c3-d2.
const interiorId = (c, b) => rideId(c, b, b);
// Transports with a carriage to sit inside. Anything else is ridden in the
// open and drawn as itself, not as a train.
const CARRIAGE = /train|tram|bus|metro|subway|monorail|streetcar|trolley|express|rail|cable car|shuttle|ferry|steamer|airship|truck|float/i;
const INTERIOR_FORMAT = {
  type: "text",
  mime_type: "application/json",
  schema: { type: "object", properties: { scene: { type: "string" }, picture: { type: "string" } }, required: ["scene", "picture"] },
};
async function buildInterior(c, b) {
  const id = interiorId(c, b);
  if (await exists(id)) return;
  if (ledger.usd >= BUDGET) { stopped = true; return; }
  const player = CHARACTERS[c];
  const [toName, transport, toAbout] = DISTRICTS[c][b];
  const carriage = CARRIAGE.test(transport);
  const input = `The player is riding the ${transport} to ${toName}: ${toAbout}. They boarded it somewhere else in the city and it has not arrived yet.
${carriage
    ? `This is the ride itself, seen from inside the ${transport}: its seats or deck, its passengers and crew, its windows and what streams past them, with the first hints of ${toName} coming into view outside.`
    : `This is the ride itself: the player on the ${transport}, seen from the side as it travels, with the first hints of ${toName} coming into view around it. A ${transport} is not a train, tram or bus: describe it as exactly the kind of thing it is, at its true small size, with only the riders it could really carry, and never give it a carriage's rows of seats, windows, straps or luggage racks.`}
The player reaches this ride from many different places, so do not mention where they came from, anyone travelling with them, or anything they carry beyond their own description.
Reply with JSON:
- "scene": one sentence, at most 8 words and 45 characters, in second person, present tense, about the feel of the ride: a sound, a sway, a glimpse through the window. Do not name ${toName} and do not say the ride has arrived: the game adds "Arriving at ${toName} in 3... 2... 1..." after it.
- "picture": 35 to 55 words for the illustrator, never shown to the player, describing exactly what is visible ${carriage ? `inside the ${transport}: the player and where they sit or stand, the other passengers, the fittings, and what is seen through the windows` : `: the ${transport} itself and what it looks like, the player and how they ride it, anyone riding with them, and the scenery passing around it`}.`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction: storySystem(player),
        input,
        response_format: INTERIOR_FORMAT,
        generation_config: { thinking_level: "low" },
        store: false,
      });
      spend("text", interaction.usage);
      const story = JSON.parse(interaction.output_text);
      if (typeof story.scene !== "string" || typeof story.picture !== "string") throw new Error("Interior model returned an unexpected shape");
      const scene = tidyScene(story.scene);
      if (scene.length > 60) throw new Error(`Scene too long (${scene.length}): ${scene}`);
      const image = await generateImage(player, { scene: `${scene} (The player is riding a ${transport}.)`, picture: story.picture, view: carriage ? "interior" : "aboard", options: [] }, "", [], null);
      const made_ = { id, scene, arrive: toName, options: [], next: [idOf(c, b, [])], picture: story.picture, shown: [], view: "interior" };
      await writeFile(new URL(`${id}.jpg`, OUT), Buffer.from(image, "base64"));
      await writeFile(new URL(`${id}.json`, OUT), JSON.stringify(made_, null, 1));
      made += 1;
      await saveLedger();
      console.log(`${id}  $${ledger.usd.toFixed(2)}  ${scene}  -> ${toName}`);
      return;
    } catch (err) {
      console.error(`${id} attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
      await saveLedger();
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  failed += 1;
}

// Draw an existing level's picture again, keeping its text and choices: for
// a picture that came out wrong, such as one with its options written on it.
async function redrawLevel(id) {
  const level = await exists(id);
  if (!level) return console.error(`${id}: no such level`);
  if (ledger.usd >= BUDGET) { stopped = true; return; }
  const [, c, , steps] = /^c(\d+)-d(\d+)((?:-\d)*)$/.exec(id);
  const path = steps.split("-").filter(Boolean).map(Number);
  const parentId = path.length ? id.slice(0, -2) : null;
  const parent = parentId && await exists(parentId);
  const previous = parent && { picture: parent.picture, options: parent.options, view: parent.view, image: `data:image/jpeg;base64,${(await readFile(new URL(`${parentId}.jpg`, OUT))).toString("base64")}` };
  const story = { scene: level.scene, picture: level.picture, view: level.view, options: level.options.map((label, i) => ({ label, shown: level.shown?.[i] || "" })) };
  const prompt = parent ? parent.options[path[path.length - 1]] : "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const image = await generateImage(CHARACTERS[Number(c)], story, prompt, parent ? [`Player chose: to arrive Then: ${parent.scene}`] : [], previous);
      await writeFile(new URL(`${id}.jpg`, OUT), Buffer.from(image, "base64"));
      made += 1;
      await saveLedger();
      console.log(`${id} redrawn  $${ledger.usd.toFixed(2)}`);
      return;
    } catch (err) {
      console.error(`${id} redraw attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  failed += 1;
}

// Draw an existing ride's picture again with the interior camera, keeping
// its text and choices.
async function redrawRide(c, a, b) {
  const id = rideId(c, a, b);
  const ride = await exists(id);
  if (!ride) return;
  if (ledger.usd >= BUDGET) { stopped = true; return; }
  const from = await exists(idOf(c, a, []));
  const [toName, transport] = DISTRICTS[c][b];
  const previous = { picture: from.picture, options: from.options, view: from.view, image: `data:image/jpeg;base64,${(await readFile(new URL(`${idOf(c, a, [])}.jpg`, OUT))).toString("base64")}` };
  const story = { scene: ride.scene, picture: ride.picture, view: "interior", options: ride.options.map((label, i) => ({ label, shown: ride.shown?.[i] || "" })) };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const image = await generateImage(CHARACTERS[c], story, `Board the ${transport} to ${toName}`, [`Player chose: to arrive Then: ${from.scene}`], previous);
      await writeFile(new URL(`${id}.jpg`, OUT), Buffer.from(image, "base64"));
      await writeFile(new URL(`${id}.json`, OUT), JSON.stringify({ ...ride, view: "interior" }, null, 1));
      made += 1;
      await saveLedger();
      console.log(`${id} redrawn  $${ledger.usd.toFixed(2)}`);
      return;
    } catch (err) {
      console.error(`${id} redraw attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  failed += 1;
}

// What a ride offers once its beat has played: step off where it arrives, or
// stay on. Staying on is text only: a second beat rides past the stop and
// changes onto the vehicle that serves another district, whose arrival
// already begins by stepping off that vehicle.
const STOPS_FORMAT = {
  type: "text",
  mime_type: "application/json",
  schema: {
    type: "object",
    properties: {
      beats: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
      ride_on: { type: "string" },
    },
    required: ["beats", "ride_on"],
  },
};

async function addStops(c, a, b) {
  const id = rideId(c, a, b);
  const ride = await exists(id);
  if (!ride || ride.after) return;
  if (ledger.usd >= BUDGET) { stopped = true; return; }
  const others = DISTRICTS[c].map((_, x) => x).filter((x) => x !== a && x !== b);
  const onward = others[a % others.length];
  const [toName, transport] = DISTRICTS[c][b];
  const [onName, onTransport, onAbout] = DISTRICTS[c][onward];
  const input = `The player is riding the ${transport} to ${toName}. The scene: "${ride.scene}" (${ride.picture})
They were offered three things to do on board, and each has an outcome:
${ride.options.map((o, i) => `${i + 1}. "${o}": ${ride.beats[i]}`).join("\n")}
Write two things, in second person, present tense, playful and suitable for all ages:
- "beats": the three outcomes again, in the same order, each one or two short sentences and at most 15 words and 90 characters, keeping what happens, but ending as the ${transport} pulls into ${toName} and its doors open. The player has not stepped off yet.
- "ride_on": one or two short sentences, at most 16 words and 90 characters, for when the player stays aboard instead: the ${transport} carries on past ${toName}, something small happens, and at the end of the line they change onto the ${onTransport}, which brings them to ${onName} (${onAbout}). End just as it arrives. Do not mention anything the player picked up on board.`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction: `You write short lines for the text box of Pixel City 3.0, a choose-your-own-adventure pixel-art game. The player is always ${CHARACTERS[c]}.`,
        input,
        response_format: STOPS_FORMAT,
        generation_config: { thinking_level: "low" },
        store: false,
      });
      spend("text", interaction.usage);
      const out = JSON.parse(interaction.output_text);
      if (!Array.isArray(out.beats) || out.beats.length !== 3 || out.beats.some((x) => typeof x !== "string" || !x) || typeof out.ride_on !== "string" || !out.ride_on) {
        throw new Error("Stops model returned an unexpected shape");
      }
      const after = [
        { label: "Step off", next: idOf(c, b, []) },
        { label: "Stay on", beat: out.ride_on, then: "Step off", next: idOf(c, onward, []) },
      ];
      await writeFile(new URL(`${id}.json`, OUT), JSON.stringify({ ...ride, beats: out.beats, after }, null, 1));
      await saveLedger();
      console.log(`${id} stops  $${ledger.usd.toFixed(2)}  stay on → ${onName}: ${out.ride_on}`);
      return;
    } catch (err) {
      console.error(`${id} stops attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
      await saveLedger();
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  failed += 1;
}

// Variants: three more wordings of each level's text, so no two playthroughs
// read alike. Each is written while looking at the level's own picture, and
// keeps its choices meaning the same thing in the same order, since the
// picture behind each choice shows that exact result. The page picks one at
// random each time a level is shown.
//
// Slots are filled once per playthrough, from these lists, and are never
// drawn, so they can never disagree with a picture.
const SLOTS = {
  // Something the player is looking for. It is never found or seen.
  quest: ["a lost brass key", "the city's best dumpling", "a song they heard in a dream", "a runaway paper kite", "the lighthouse keeper's missing hat", "a postcard that came with no return address", "the oldest clock in the city", "a cat named Biscuit", "a recipe for midnight soup", "a door that only opens at dusk", "the end of a very long scarf", "a map with one street missing", "a firefly that glows green", "a lucky blue marble", "the person who whistles every evening", "a library book ten years overdue", "the shop that sells bottled thunder", "a ticket to a show nobody remembers", "the reason the pigeons fly in circles", "a seed that grows overnight"],
  // A pen pal they keep writing to.
  friend: ["Ama", "Bao", "Camila", "Dev", "Elif", "Farida", "Gus", "Hana", "Ines", "Jun", "Kofi", "Leila", "Mateo", "Nia", "Oskar", "Priya", "Quinn", "Rosa", "Sami", "Tomas", "Yara", "Zeke"],
  // A tune stuck in their head.
  tune: ["a jingle from a cereal advert", "a lullaby with no words", "the theme from an old cartoon", "a busker's accordion waltz", "a bouncy ice-cream-van tune", "a song about a moon made of cheese", "a march played on kazoos", "a slow jazz melody", "a tune their grandmother used to hum", "the beeping of a crosswalk"],
};
const SLOT_NOTE = `You may use these slots, written exactly like this, braces included. Each is filled once per playthrough with something different:
- {quest}: something the player is searching the city for, such as "a lost brass key". It is never found, never seen and never in the picture: you may only say they are still looking, wonder where it is, or ask about it.
- {friend}: the first name of a pen pal the player writes to about the trip.
- {tune}: a tune stuck in the player's head, such as "a lullaby with no words".
Most levels should use no slot at all. Use one only when the moment invites it (arriving somewhere, a quiet pause, writing or looking around), in at most one of the three versions, only in its scene, and only in a sentence that reads naturally with any of the examples filled in. Never use any other braces.`;

const VARIANTS_FORMAT = (ride) => ({
  type: "text",
  mime_type: "application/json",
  schema: {
    type: "object",
    properties: {
      versions: {
        type: "array",
        minItems: 3,
        maxItems: 3,
        items: {
          type: "object",
          properties: {
            scene: { type: "string" },
            options: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
            ...(ride ? { beats: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } }, ride_on: { type: "string" } } : {}),
          },
          required: ["scene", "options", ...(ride ? ["beats", "ride_on"] : [])],
        },
      },
    },
    required: ["versions"],
  },
});

// What led to a level, so its variants still read as the result of it.
async function leadIn(id) {
  const ride = RIDE_ID.exec(id);
  if (ride) {
    const [c, a] = id.split("-").map((x) => Number(x.slice(1)));
    return `The player has just boarded this vehicle, leaving ${DISTRICTS[c][a][0]}.`;
  }
  const parts = id.split("-");
  if (parts.length === 2) {
    const [c, d] = parts.map((x) => Number(x.slice(1)));
    return `The player has just arrived in ${DISTRICTS[c][d][0]} by ${DISTRICTS[c][d][1]}.`;
  }
  const parent = await exists(parts.slice(0, -1).join("-"));
  const chose = parent?.options?.[Number(parts.at(-1))];
  return parent ? `Just before this, the player saw: "${parent.scene}" and chose "${chose}". This level shows the result.` : "";
}

const slotsIn = (text) => [...String(text).matchAll(/\{([^}]*)\}/g)].map((m) => m[1]);

async function addVariants(id) {
  const level = await exists(id);
  if (!level || level.variants) return;
  if (ledger.usd >= BUDGET) { stopped = true; return; }
  const c = Number(id.split("-")[0].slice(1));
  const ride = Boolean(level.beats);
  const image = (await readFile(new URL(`${id}.jpg`, OUT))).toString("base64");
  const input = `The attached image is this level's picture. ${await leadIn(id)}
The level's text now:
- scene: "${level.scene}"
- options, in order: ${level.options.map((o, i) => `${i + 1}. "${o}" (acts on: ${level.shown?.[i] || "see the picture"})`).join("; ")}
${ride ? `- what happens after each option, as the vehicle pulls in: ${level.beats.map((b, i) => `${i + 1}. ${b}`).join(" ")}
- if they stay on past the stop: ${level.after?.[1]?.beat || ""}\n` : ""}
Write three new versions of this text. Each describes exactly the same moment and the same picture, in different words: notice different things that are really in the picture, or sounds, smells and feelings that fit it. Keep the playful tone and second person, present tense.
- "scene": at most 12 words and 85 characters (it must fit four short lines on a phone). Do not end with a question.
- "options": the same three actions, in the same order, each acting on the same thing as before and meaning the same thing, reworded (name the action the player takes, never its result: "Play claw machine", not "Win prize cat"): 2 or 3 short words and at most 21 characters, starting with a verb, no trailing punctuation.${ride ? `
- "beats": the same three outcomes, in the same order, reworded, each at most 15 words and 90 characters, keeping what happens and ending as the vehicle pulls in and its doors open.
- "ride_on": the stay-on line reworded, at most 16 words and 90 characters, keeping where they change and where they arrive.` : ""}
Each version must be a clear, natural sentence a child could read aloud and understand. Never draw attention to anyone's body or disability; if the player's own prosthetic leg comes up at all, call it a prosthetic leg.
Never add a person, animal or object that is not in the picture, never give anyone a name, and never move or change anything: later scenes depend on the picture exactly as it is.
${SLOT_NOTE}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction: `You write the text for Pixel City 3.0, a choose-your-own-adventure pixel-art game, shown in a small retro dialogue box. The player is always ${CHARACTERS[c]}. Keep it suitable for all ages.`,
        input: [{ type: "image", mime_type: "image/jpeg", data: image }, { type: "text", text: input }],
        response_format: VARIANTS_FORMAT(ride),
        generation_config: { thinking_level: "low" },
        store: false,
      });
      spend("text", interaction.usage);
      const versions = JSON.parse(interaction.output_text).versions || [];
      const ok = versions.length === 3 && versions.every((v) =>
        typeof v.scene === "string" && v.scene.trim() &&
        Array.isArray(v.options) && v.options.length === level.options.length && v.options.every((o) => typeof o === "string" && o.trim() && !slotsIn(o).length) &&
        slotsIn(v.scene).every((s) => s in SLOTS) &&
        (!ride || (Array.isArray(v.beats) && v.beats.length === 3 && v.beats.every((b) => typeof b === "string" && b.trim() && !slotsIn(b).length) && typeof v.ride_on === "string" && v.ride_on.trim() && !slotsIn(v.ride_on).length)));
      if (!ok) throw new Error("Variants model returned an unexpected shape");
      const variants = versions.map((v) => ({ scene: tidyScene(v.scene), options: v.options.map((o) => o.trim().replace(/[.!]$/, "")), ...(ride ? { beats: v.beats, ride_on: v.ride_on } : {}) }));
      await writeFile(new URL(`${id}.json`, OUT), JSON.stringify({ ...level, variants }, null, 1));
      await saveLedger();
      console.log(`${id} variants  $${ledger.usd.toFixed(2)}  ${variants.map((v) => v.scene).join(" / ")}`);
      return;
    } catch (err) {
      console.error(`${id} variants attempt ${attempt} failed: ${String(err.message).slice(0, 200)}`);
      await saveLedger();
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  failed += 1;
}

// Point every last step's options at the ride for that route, where one exists.
async function rewireRides(c) {
  for (let a = 0; a < DISTRICTS[c].length; a++) {
    for (const p of LAST_STEPS) {
      const id = idOf(c, a, p);
      const node = await exists(id);
      if (!node) continue;
      const next = await Promise.all(node.next.map(async (n) => {
        const b = /^c\d+-d(\d+)$/.exec(n)?.[1];
        return b !== undefined && (await exists(rideId(c, a, Number(b)))) ? rideId(c, a, Number(b)) : n;
      }));
      if (next.join() !== node.next.join()) await writeFile(new URL(`${id}.json`, OUT), JSON.stringify({ ...node, next }, null, 1));
    }
  }
}

// The districts a character can be played in: all 13 levels exist, and every
// ending travels to another such district.
async function readyDistricts(c) {
  const ids = new Set(await levelsOf(c));
  const whole = (d) => ids.size && [[], [0], [1], [2], ...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => [i, j]))].every((p) => ids.has(idOf(c, d, p)));
  let ready = DISTRICTS[c].map((_, d) => d).filter(whole);
  // Drop any district with an ending that travels somewhere not ready, until
  // nothing changes, so no option ever leads nowhere.
  for (let changed = true; changed;) {
    changed = false;
    for (const d of ready) {
      const ends = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => [i, j]));
      const goes = (await Promise.all(ends.map((p) => exists(idOf(c, d, p))))).flatMap((n) => n.next);
      const reaches = async (id) => {
        const ride = RIDE_ID.exec(id);
        if (!ride) return ready.includes(Number(id.split("-")[1].slice(1)));
        const node = await exists(id);
        return Boolean(node) && [Number(ride[1]), ...(node.after || []).map((s) => Number(s.next.split("-")[1].slice(1)))].every((x) => ready.includes(x));
      };
      if (!(await Promise.all(goes.map(reaches))).every(Boolean)) {
        ready = ready.filter((x) => x !== d);
        changed = true;
        break;
      }
    }
  }
  return ready;
}

async function writeIndex() {
  const starts = [];
  for (let c = 0; c < CHARACTERS.length; c++) starts.push(...(await readyDistricts(c)).map((d) => idOf(c, d, [])));
  // Pictures are cached by browsers for a day. The pages add this number to
  // every picture address, so a rebuilt story is never shown with old pictures.
  const version = Date.now();
  // The rides into districts that have been drawn; the game plays one on the
  // way into its district.
  const interiors = [];
  for (let c = 0; c < CHARACTERS.length; c++) for (let b = 0; b < DISTRICTS[c].length; b++) {
    if (await exists(interiorId(c, b))) interiors.push(interiorId(c, b));
  }
  await writeFile(new URL("index.json", OUT), JSON.stringify({ version, starts, slots: SLOTS, interiors }));
  // Everything in one file for the gallery page: who plays where, and every
  // playable level's text and links.
  const characters = [];
  const levels = {};
  for (let c = 0; c < CHARACTERS.length; c++) {
    const ready = await readyDistricts(c);
    if (!ready.length) continue;
    const ids = (await levelsOf(c)).filter((id) => ready.includes(Number(id.split("-")[1].slice(1))));
    characters.push({
      id: `c${c}`,
      player: CHARACTERS[c],
      districts: ready.map((d) => { const [name, transport, about] = DISTRICTS[c][d]; return { id: idOf(c, d, []), name, transport, about }; }),
    });
    for (const id of [...ids, ...(await ridesOf(c, ready)), ...ready.map((b) => interiorId(c, b)).filter((x) => interiors.includes(x))]) {
      const { scene, options, next, picture, shown, view, beats, after, arrive } = await exists(id);
      levels[id] = { scene, options, next, picture, shown, view, ...(beats ? { beats, after } : {}), ...(arrive ? { arrive } : {}) };
    }
  }
  await writeFile(new URL("gallery.json", OUT), JSON.stringify({ version, characters, levels }));
}

await mkdir(OUT, { recursive: true });
const startedAt = ledger.usd;
if (PILOT) {
  await build(0, 0, [], null, []);
} else if (process.argv.includes("--rides")) {
  //   node scripts/generate.mjs --rides 14 3   rides for characters 14 and 3
  const who = process.argv.slice(process.argv.indexOf("--rides") + 1).filter((x) => /^\d+$/.test(x)).map(Number);
  for (const c of who.length ? who : CHARACTERS.map((_, c) => c)) {
    const routes = await routesOf(c);
    const missing = (await Promise.all(routes.map(([a, b]) => exists(rideId(c, a, b))))).filter((x) => !x).length;
    const each = made ? (ledger.usd - startedAt) / made : 0.04;
    if (missing && ledger.usd + missing * each > BUDGET) {
      console.log(`Skipping rides for character ${c}: ${missing} at about $${each.toFixed(3)} would pass the budget`);
      continue;
    }
    await Promise.all(routes.map(([a, b]) => slot(() => buildRide(c, a, b))));
    await Promise.all(routes.map(([a, b]) => slot(() => addStops(c, a, b))));
    await rewireRides(c);
    await writeIndex();
  }
} else if (process.argv.includes("--interiors")) {
  //   node scripts/generate.mjs --interiors 0 3   the ride into each district of characters 0 and 3
  // A character whose endings already have full rides of their own is skipped.
  const who = process.argv.slice(process.argv.indexOf("--interiors") + 1).filter((x) => /^\d+$/.test(x)).map(Number);
  for (const c of who.length ? who : CHARACTERS.map((_, c) => c)) {
    if ((await ridesOf(c)).length) { console.log(`Skipping character ${c}: it has full rides`); continue; }
    const ready = await readyDistricts(c);
    const missing = (await Promise.all(ready.map((b) => exists(interiorId(c, b))))).filter((x) => !x).length;
    const each = made ? (ledger.usd - startedAt) / made : 0.045;
    if (missing && ledger.usd + missing * each > BUDGET) {
      console.log(`Skipping interiors for character ${c}: ${missing} at about $${each.toFixed(3)} would pass the budget`);
      continue;
    }
    await Promise.all(ready.map((b) => slot(() => buildInterior(c, b))));
  }
  await writeIndex();
} else if (process.argv.includes("--variants")) {
  //   node scripts/generate.mjs --variants 14 3   more wordings for characters 14 and 3
  const who = process.argv.slice(process.argv.indexOf("--variants") + 1).filter((x) => /^\d+$/.test(x)).map(Number);
  const ids = [];
  for (const c of who.length ? who : CHARACTERS.map((_, c) => c)) ids.push(...(await levelsOf(c)), ...(await ridesOf(c)));
  // Arrivals, then rides, then the first choices, then the last steps.
  const depth = (id) => (RIDE_ID.test(id) ? 1.5 : id.split("-").length - 2);
  ids.sort((x, y) => depth(x) - depth(y));
  await Promise.all(ids.map((id) => slot(() => addVariants(id))));
  await writeIndex();
} else if (process.argv.includes("--redraw")) {
  //   node scripts/generate.mjs --redraw c14-d0-t3 c6-d5 c6-d5-0
  // Redraw these pictures, in the order given (a level before the ones after
  // it, so each is drawn from its new previous picture).
  for (const id of process.argv.filter((x) => /^c\d+-d\d+(-\d)*$/.test(x))) await redrawLevel(id);
  for (const id of process.argv.filter((x) => RIDE_ID.test(x))) {
    const [, c, a, b] = /^c(\d+)-d(\d+)-t(\d+)$/.exec(id).map(Number);
    await slot(() => redrawRide(c, a, b));
  }
  await writeIndex();
} else if (process.argv.includes("--index")) {
  // Only rewrite index.json and gallery.json from what is already on disk.
} else {
  // Arrivals first, so every district exists before anything links to it.
  // One character at a time, and only if the budget covers all of theirs:
  // a half-built character would leave options that lead nowhere.
  // Whoever is missing the most goes first, so brand-new characters are
  // never the ones left out when the budget runs short.
  const missingOf = async (c) => DISTRICTS[c].length * 13 - (await levelsOf(c)).length;
  const gaps = await Promise.all(CHARACTERS.map((_, c) => missingOf(c)));
  for (const c of CHARACTERS.map((_, c) => c).sort((a, b) => gaps[b] - gaps[a])) {
    const missing = DISTRICTS[c].length * 13 - (await levelsOf(c)).length;
    const each = made ? (ledger.usd - startedAt) / made : 0.04;
    if (missing && ledger.usd + missing * each > BUDGET) {
      console.log(`Skipping character ${c}: ${missing} levels at about $${each.toFixed(3)} would pass the budget`);
      continue;
    }
    await Promise.all(DISTRICTS[c].map((_, d) => build(c, d, [], null, [])));
    // Each finished character becomes playable straight away.
    await writeIndex();
  }
}
await writeIndex();
await saveLedger();
console.log(`\nMade ${made}, failed ${failed}, ${stopped ? "STOPPED at budget, " : ""}counted spend $${ledger.usd.toFixed(2)} over ${ledger.calls} calls`);
