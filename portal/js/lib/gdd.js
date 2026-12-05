// Design documents: the categories, the module library (with guidance for each module), and the
// starting templates. A module is a one-line summary plus a few building blocks (text, a list, a table,
// a loop, images, a palette, and so on), so every module, built-in or custom, works the same way.
import { rid } from './util.js';

export const GDD_CATEGORIES = [
  { id: 'overview', label: 'Overview' },
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'rules', label: 'Rules' },
  { id: 'ui', label: 'Controls and UI' },
  { id: 'story', label: 'Story' },
  { id: 'art', label: 'Art' },
  { id: 'audio', label: 'Audio' },
  { id: 'market', label: 'Market' },
  { id: 'production', label: 'Production' },
  { id: 'other', label: 'Other' },
];
export const categoryLabel = (id) => GDD_CATEGORIES.find((c) => c.id === id)?.label ?? 'Other';

export const MODULE_STATUSES = [
  { id: 'draft', label: 'Draft' },
  { id: 'review', label: 'Needs review' },
  { id: 'done', label: 'Done' },
];
export const moduleStatusLabel = (id) => MODULE_STATUSES.find((x) => x.id === id)?.label ?? 'Draft';

// The parts anyone can add to a module.
export const PART_KINDS = [
  { kind: 'text', label: 'Text', icon: 'edit', hint: 'Paragraphs, lists, and links' },
  { kind: 'list', label: 'List', icon: 'list', hint: 'Named items, each with a short description' },
  { kind: 'table', label: 'Table', icon: 'checklist', hint: 'Rows with columns you name' },
  { kind: 'loop', label: 'Loop', icon: 'loop', hint: 'Steps that lead back to the start' },
  { kind: 'gallery', label: 'Images', icon: 'image', hint: 'Concept art, references, or model sheet views' },
  { kind: 'palette', label: 'Palette', icon: 'palette', hint: 'Colors, with a colorblind check' },
];

export const LIMITS = { title: 120, summary: 200, text: 20000, cell: 500, itemTitle: 80, itemText: 600, rows: 100, columns: 8, items: 40, steps: 10, comment: 2000, note: 200, tagline: 160, images: 24, caption: 120, colors: 24, colorName: 40, colorUse: 120, snapshotName: 80 };

// Block factories. Library entries describe blocks with these; ids are given when a module is made.
const text = (hint = '', label = '') => ({ kind: 'text', label, hint, text: '' });
const list = (label, { max = 0, item = 'Item', titleHint = '', textHint = '' } = {}) => ({ kind: 'list', label, max, item, titleHint, textHint, items: [] });
const table = (label, columns, rows = []) => ({ kind: 'table', label, columns, rows });
const loop = (label = '') => ({ kind: 'loop', label, steps: [] });
const charter = () => ({ kind: 'charter', label: '', values: {} });
const milestones = () => ({ kind: 'milestones', label: '', items: [] });
const choice = (name, options) => ({ name, type: 'choice', options });
/** Images. A `sheet` lays them out side by side, like a model sheet's views; `slots` are its empty, named places. */
const gallery = (label = '', { layout = 'grid', slots = [] } = {}) => ({ kind: 'gallery', label, layout, items: slots.map((caption) => ({ imageId: null, caption })) });
const palette = (label = '') => ({ kind: 'palette', label, colors: [] });

export const TIERS = ['Primary', 'Secondary', 'Tertiary'];

/**
 * The module library. Each has a guide: what it's for, questions to answer, a short example, and how to
 * tell it's good enough. `summary` is the hint for the module's one-line summary.
 */
export const MODULES = [
  // Overview
  {
    type: 'coreConcept', title: 'Core Concept', category: 'overview',
    summary: 'The whole game in one sentence',
    blocks: () => [text('Describe the game in a paragraph or two.')],
    guide: {
      what: 'The game in a paragraph: what it is, what the player does, and what makes it worth making. Everything else in this document grows from here.',
      ask: ['What is the game about?', 'What does the player spend most of their time doing?', 'What’s the one thing that makes it different?'],
      example: 'A cozy puzzle platformer where you play a moth finding its way home through a house that rearranges itself each night. You move lamps to bend shadows into paths, and every room you light stays lit, so the house slowly fills with warmth.',
      done: ['Someone who’s never heard of the game could explain it back to you.', 'It fits on one screen without scrolling.'],
    },
  },
  {
    type: 'elevatorPitch', title: 'Elevator Pitch', category: 'overview',
    summary: 'The pitch itself, in under 40 words',
    blocks: () => [text('Optional: other ways to say it, or who you’d pitch it to.')],
    guide: {
      what: 'What you’d say if you had ten seconds. A common shape is “It’s X meets Y, where you Z.” Put the pitch itself in the one-line summary.',
      ask: ['If someone asked “what’s your game?”, what would you say?', 'Which well-known games or ideas help people get it fast?', 'What would make them want to hear more?'],
      example: 'Limbo’s mood meets Monument Valley’s puzzles: guide a lost moth home by lighting up a house that rearranges itself every night.',
      done: ['Under about 40 words.', 'No jargon a player wouldn’t know.'],
    },
  },
  {
    type: 'essentials', title: 'Essentials', category: 'overview',
    summary: 'Platform, genre, and audience at a glance',
    blocks: () => [charter(), table('Tools', [{ name: 'Used for' }, { name: 'Tool' }], [['Game engine', ''], ['Art', ''], ['Audio', ''], ['Version control', '']])],
    guide: {
      what: 'The basic facts: where it’s played, what kind of game it is, who it’s for, and what it’s made with. For a project, these are the same facts as its charter, so changing one changes both.',
      ask: ['Which platforms come first, and which later?', 'Who is the player? Think about age, tastes, and what else they play.', 'Which engine and tools will the team use?'],
      example: 'Platform: Web first, then Windows and Mac. Genre: Narrative puzzle. Audience: Players who love short, story-driven games. Engine: Godot 4.',
      done: ['Platform, genre, and audience are filled in.', 'The people who’ll use each tool agree on it.'],
    },
  },
  {
    type: 'pillars', title: 'Design Pillars', category: 'overview',
    summary: 'The 3 to 5 ideas the game can’t lose',
    blocks: () => [list('', { max: 5, item: 'Pillar', titleHint: 'e.g. Exploration', textHint: 'What the player does, and how it should make them feel' })],
    guide: {
      what: 'The 3 to 5 core ideas that make the game what it is: what the player does, and how it should make them feel. They’re broad, like Exploration, Combat, Crafting, Teamwork, Discovery, or Creativity. Every feature should support at least one.',
      ask: ['What will the player be doing most of the time?', 'How should those moments make them feel?', 'If you cut this pillar, would it still be the same game?'],
      example: 'Discovery: every room hides something new, and finding it should feel like a quiet gasp.\nWarmth: progress is visible, because the house literally gets brighter.\nGentle challenge: puzzles make you think, never panic.',
      done: ['3 to 5 pillars, each with an action and a feeling.', 'Broad ideas, not single features.', 'You’d say no to a feature that serves none of them.'],
    },
  },
  {
    type: 'playerExperience', title: 'Player Experience', category: 'overview',
    summary: 'How playing it should feel',
    blocks: () => [text('How should the game feel, from the first minute to the credits?'),
      table('At a glance', [{ name: 'Topic' }, { name: 'Answer' }], [['Session length', ''], ['Time to finish', ''], ['Difficulty', ''], ['Replay value', '']])],
    guide: {
      what: 'How the game should feel to play, from the first minute to the credits, and how long people will play it.',
      ask: ['What should players feel in the first five minutes?', 'How long is one sitting, and the whole game?', 'How hard is it, and who is it hard for?', 'Why would someone play again?'],
      example: 'Calm and curious, with small moments of wonder. Sittings of 20 to 30 minutes, and about 3 hours to finish. Easy to pick up; the last floor asks for some lateral thinking.',
      done: ['Someone could tell from this whether the game is for them.'],
    },
  },
  {
    type: 'inspirations', title: 'Inspirations and Similar Games', category: 'overview',
    summary: 'What shaped it, and what it’ll be compared to',
    blocks: () => [table('', [{ name: 'Game or work' }, { name: 'What we take from it' }, { name: 'How we’re different' }])],
    guide: {
      what: 'Games, films, books, or art that shaped the idea, and the games players will compare it to. Saying what you take from each keeps the team pointed the same way.',
      ask: ['What inspired this game?', 'What will players compare it to?', 'What do we do differently, or better?'],
      example: 'Limbo | Silhouettes and wordless storytelling | Ours is warm and hopeful, not grim',
      done: ['Each entry says what we take from it, not only its name.'],
    },
  },
  // Gameplay
  {
    type: 'coreLoop', title: 'Core Gameplay Loop', category: 'gameplay',
    summary: 'The loop in one line',
    blocks: () => [loop(), text('Optional: how the loop changes over the game, or longer loops around it.')],
    guide: {
      what: 'The cycle of actions the player repeats, minute to minute. A good loop leads naturally back to its start, and each step gives a reason to do the next.',
      ask: ['What does the player do first?', 'What does that give them?', 'How does that pull them back to the start?'],
      example: 'Explore a room → Find a light → Solve the shadow puzzle → Light the room and open the next door → Explore again',
      done: ['3 to 6 steps.', 'Each step leads to the next, and the last leads back to the first.'],
    },
  },
  {
    type: 'mechanics', title: 'Mechanics', category: 'gameplay',
    summary: 'The main things the player can do',
    blocks: () => [table('', [{ name: 'Mechanic' }, { name: 'What the player does' }, choice('Tier', TIERS), { name: 'Serves pillar', type: 'pillar' }])],
    guide: {
      what: 'Every action or system the player uses, sorted by how essential it is. Primary mechanics are the game. Secondary ones support them. Tertiary ones are nice to have: the game would still work without them, like Zelda without rupees.',
      ask: ['Which mechanics are the game (Primary)?', 'Which support them (Secondary)?', 'Could we ship without it? If yes, it’s Tertiary.', 'Which design pillar does each one serve?'],
      example: 'Move lamps | Drag a lamp to change where shadows fall | Primary | Discovery',
      done: ['Every Primary mechanic serves a pillar.', 'Anything that serves no pillar has been questioned.'],
    },
  },
  {
    type: 'uniqueSystems', title: 'Unique Systems', category: 'gameplay',
    summary: 'The systems only this game has',
    blocks: () => [table('', [{ name: 'Name' }, { name: 'What it does' }, { name: 'Interacts with' }]), text('How the system works as a whole.')],
    guide: {
      what: 'Systems specific to this game, like elements to mix, ingredients for potions, or spells to combine. Rename this module to fit, for example “Elements” or “Ingredients.”',
      ask: ['What are the pieces?', 'What does each one do?', 'How do they combine, or cancel out?'],
      example: 'Fire | Lights dry things and melts ice | Water puts it out; wind spreads it',
      done: ['A programmer could build it from this, and a player could guess how it works.'],
    },
  },
  {
    type: 'combat', title: 'Combat and Enemies', category: 'gameplay', optional: true,
    summary: 'How fighting works',
    blocks: () => [text('How the player attacks, defends, and avoids damage.'), table('Enemies', [{ name: 'Enemy' }, { name: 'Behavior' }, { name: 'How to beat it' }])],
    guide: {
      what: 'How fighting works and how enemies think. Skip this module if your game has no combat.',
      ask: ['How does the player attack, defend, and avoid damage?', 'What does each enemy do, and how do players beat it?', 'How does the challenge grow over the game?'],
      example: 'Moth-eaten sweater | Drifts toward the light and smothers it | Lure it into a draft with a second lamp',
      done: ['Every enemy has a behavior and a way to beat it.'],
    },
  },
  {
    type: 'puzzles', title: 'Puzzles and Quests', category: 'gameplay', optional: true,
    summary: 'The challenges players solve',
    blocks: () => [table('', [{ name: 'Puzzle or quest' }, { name: 'Goal' }, { name: 'Teaches or tests' }]), text('How hints work, and what happens when players get stuck.')],
    guide: {
      what: 'The challenges players solve and the goals they chase, and what each one teaches.',
      ask: ['What kinds of puzzles or quests are there?', 'What does each one teach or test?', 'How do players get help when they’re stuck?'],
      example: 'The first lamp | Light the attic door | Teaches that lamps can be dragged',
      done: ['Each puzzle has a clear goal and a reason to exist.'],
    },
  },
  {
    type: 'levels', title: 'Levels and Areas', category: 'gameplay', optional: true,
    summary: 'The places players go',
    blocks: () => [table('', [{ name: 'Area' }, { name: 'Mood' }, { name: 'What happens here' }])],
    guide: {
      what: 'The places players go, in order, and what each one is for.',
      ask: ['What are the main areas, and in what order?', 'How should each one feel?', 'What does the player learn or do in each?'],
      example: 'The attic | Dusty, quiet, a little lonely | The first lamp puzzles',
      done: ['Every area has a purpose.'],
    },
  },
  {
    type: 'progression', title: 'Progression', category: 'gameplay',
    summary: 'How the game opens up over time',
    blocks: () => [table('', [{ name: 'Stage' }, { name: 'What unlocks' }, { name: 'New challenges' }, { name: 'Not possible yet' }])],
    guide: {
      what: 'What the player unlocks, in what order, and what they can and can’t do at each stage.',
      ask: ['How does the game open up over time?', 'What’s locked early, and why?', 'What makes the player more capable as they go?'],
      example: 'Floor 1 | Moving lamps | Single-light puzzles | Mirrors don’t exist yet',
      done: ['You can tell what the player can do at any point in the game.'],
    },
  },
  // Tabletop rules
  {
    type: 'rulesOverview', title: 'Rules Overview', category: 'rules',
    summary: 'How to play, in one line',
    blocks: () => [text('The goal, what happens on a turn, and how the game ends.')],
    guide: {
      what: 'How the game is played, in plain words: the goal, what players do, and how it ends.',
      ask: ['How do you win, or what’s the goal?', 'What do players do on a turn?', 'How does the game end?'],
      example: 'Players crew a derelict station. Each round, everyone picks a room to explore, then rolls to see what they find. The game ends when the reactor fails or the crew escapes.',
      done: ['A new player could start a game from this alone.'],
    },
  },
  {
    type: 'turnStructure', title: 'Turn Structure', category: 'rules',
    summary: 'A turn, step by step',
    blocks: () => [loop(), text('Exceptions, and what happens between rounds.')],
    guide: {
      what: 'What happens on a turn, step by step, and how the round comes back around.',
      ask: ['What happens first on a turn?', 'When do players make choices, and when do dice or cards decide?', 'What happens between rounds?'],
      example: 'Draw a card → Move up to two rooms → Explore or fight → Pass the reactor die',
      done: ['Each step is one clear action.'],
    },
  },
  {
    type: 'components', title: 'Components', category: 'rules',
    summary: 'What’s in the box',
    blocks: () => [table('', [{ name: 'Component' }, { name: 'How many' }, { name: 'Notes' }])],
    guide: {
      what: 'Everything players need: cards, dice, maps, tokens, sheets, and so on.',
      ask: ['What’s in the box or the PDF?', 'How many of each?', 'What can be printed at home?'],
      example: 'Character sheets | 4 | One per pre-generated character',
      done: ['Someone could pack or print the game from this list.'],
    },
  },
  // Controls and UI
  {
    type: 'controls', title: 'Controls', category: 'ui',
    summary: 'How players control the game',
    blocks: () => [table('', [{ name: 'Action' }, { name: 'Keyboard and mouse' }, { name: 'Controller' }, { name: 'Touch' }])],
    guide: {
      what: 'Which input does what, on each platform. Delete the columns for platforms you won’t support.',
      ask: ['What are the main actions?', 'Can players remap controls?', 'Is everything reachable with one hand, or a controller alone?'],
      example: 'Move | WASD | Left stick | Drag',
      done: ['Every action in Mechanics has a control.'],
    },
  },
  {
    type: 'hud', title: 'HUD and Feedback', category: 'ui',
    summary: 'What players see on screen, and how the game responds',
    blocks: () => [table('On screen', [{ name: 'Element' }, { name: 'What it shows' }, choice('In the world?', ['Diegetic', 'Non-diegetic'])]), text('How the game reacts to the player: sounds, flashes, shakes, and so on.')],
    guide: {
      what: 'What the player sees on screen, and how the game tells them what happened. Diegetic UI exists inside the game world, like a health bar on the character’s back. Non-diegetic UI sits on top of it, like a health bar in the corner.',
      ask: ['What does the player need to know at all times?', 'How does the game react to good and bad actions?', 'Which information lives in the world, and which sits on top?'],
      example: 'Moth’s glow | How much light the moth has left | Diegetic',
      done: ['Nothing important relies on color alone.'],
    },
  },
  {
    type: 'menus', title: 'Menus', category: 'ui',
    summary: 'Every screen outside of play',
    blocks: () => [table('', [{ name: 'Menu' }, { name: 'What’s in it' }]), text('How saving works.')],
    guide: {
      what: 'Every menu and screen outside of play: title, pause, settings, saves, and credits.',
      ask: ['What can players change in settings (sound, controls, accessibility)?', 'How do saves work?', 'What can players do from the pause menu?'],
      example: 'Settings | Volume, text size, colorblind modes, remapping',
      done: ['Accessibility settings are listed.'],
    },
  },
  // Story
  {
    type: 'storyOutline', title: 'Story Outline', category: 'story',
    summary: 'The story in one sentence',
    blocks: () => [text('Beginning, middle, and end, in plain words.')],
    guide: {
      what: 'The story’s beginning, middle, and end, in plain words. Keep it short, and add sub-modules (acts, chapters, or scenes) to flesh it out over time.',
      ask: ['Who is the story about, and what do they want?', 'What stands in their way?', 'How does it end, and how has the character changed?'],
      example: 'A moth wakes in an unfamiliar house and tries to find the porch light it was born under. Each floor holds a memory of the family who lived there. At the top, it learns the light went out years ago, and chooses to stay and light the house instead.',
      done: ['The whole story fits on one page.', 'Details live in sub-modules.'],
    },
  },
  {
    type: 'characters', title: 'Characters', category: 'story',
    summary: 'Who’s in the story',
    subModule: { type: 'modelSheet', label: 'model sheet', hint: 'e.g. Emily' },
    blocks: () => [table('', [{ name: 'Name' }, { name: 'Role' }, { name: 'Personality' }, { name: 'What they want' }])],
    guide: {
      what: 'Who’s in the story and what drives them. Add a sub-module for each main character when they need more detail, or a model sheet for how they look.',
      ask: ['Who are the main characters?', 'What does each one want?', 'How do they change?'],
      example: 'Emily | The girl who lived here | Curious, stubborn | To be remembered',
      done: ['Every main character wants something.'],
    },
  },
  {
    type: 'world', title: 'World and Setting', category: 'story',
    summary: 'Where and when it happens',
    blocks: () => [text('Where and when the game happens, and what’s unusual about it.')],
    guide: {
      what: 'Where and when the game happens, and the rules of that world.',
      ask: ['What’s the place like?', 'What’s unusual about it?', 'What does the player learn about it over time?'],
      example: 'An old family house at night, seen from the size of a moth. Each night the rooms rearrange themselves around the family’s memories.',
      done: ['An artist and a writer would picture the same place.'],
    },
  },
  // Art
  {
    type: 'artDirection', title: 'Art Direction', category: 'art',
    summary: 'The look, in a few words',
    blocks: () => [text('The style, the references that capture it, and the mood.'), gallery('Mood and references'), table('Do and don’t', [{ name: 'Do' }, { name: 'Don’t' }])],
    guide: {
      what: 'The look of the game, so every artist draws in the same style. Do and don’t pairs are the quickest way to keep several artists consistent.',
      ask: ['What’s the style in a few words (hand-painted, pixel art, low-poly)?', 'Which references capture it? Add them as images.', 'What should we always do, and never do?'],
      example: 'Soft hand-painted textures with warm light against cool shadow. Do: round, friendly shapes. Don’t: pure black.',
      done: ['A new artist could match the style from this.'],
    },
  },
  {
    type: 'colorAccess', title: 'Color and Accessibility', category: 'art',
    summary: 'How color is used, and who can see it',
    blocks: () => [palette('Main palette'), table('What colors mean', [{ name: 'Color' }, { name: 'Means' }, { name: 'Also shown by' }]), text('Colorblind and low-vision considerations.')],
    guide: {
      what: 'How color is used, and how players with colorblindness or low vision can still play. About 1 in 12 men and 1 in 200 women have some colorblindness. Use “See it as” on the palette to check it.',
      ask: ['Which colors mean something (danger, items, teams)?', 'Do any colors that mean different things look alike with “See it as”?', 'Does anything rely on color alone? Add shapes, icons, or patterns too.', 'Is text readable against the background?'],
      example: 'Lamp amber | Safe, lit rooms | A warm glow and a soft hum. Night blue | Shadows and danger | Danger also flickers, so it doesn’t rely on color.',
      done: ['The palette’s colorblind check shows no look-alikes, or each one is also shown another way.', 'Nothing important relies on color alone.'],
    },
  },
  {
    type: 'designBible', title: 'Design Bible', category: 'art',
    summary: 'The visual rules every character, prop, and place follows',
    subModule: { type: 'modelSheet', label: 'model sheet', hint: 'e.g. Emily' },
    blocks: () => [text('Shape language, proportions, and how things are built, so everything looks like it belongs in the same game.'),
      table('Scale', [{ name: 'Thing' }, { name: 'Size compared to the player' }]), gallery('Approved examples')],
    guide: {
      what: 'The visual rulebook: how characters, props, and places are shaped, sized, and colored, so everything looks like it belongs in the same game. Give each main character and important prop its own model sheet with “Add a model sheet.”',
      ask: ['What shapes define the game (round and soft, or sharp and angular)?', 'How big is everything compared to the player character?', 'Which finished pieces show the style done right?', 'What would make something look out of place?'],
      example: 'Everything in the house is built from soft rectangles with rounded corners. Furniture is drawn a little too big, the way a child remembers it. Rooms in 1998 use warm, saturated colors; rooms today use cool, faded ones.',
      done: ['A new artist could make a prop that fits without asking.', 'Every main character has a model sheet.'],
    },
  },
  {
    type: 'modelSheet', title: 'Model Sheet', category: 'art', multiple: true,
    summary: 'One character or prop, from every side',
    blocks: () => [gallery('Turnaround', { layout: 'sheet', slots: ['Front', 'Three-quarter', 'Side', 'Back'] }), gallery('Expressions and poses'), palette('Colors'),
      table('Details', [{ name: 'Detail' }, { name: 'Notes' }], [['Height', ''], ['Proportions', ''], ['Silhouette', ''], ['Materials', '']]),
      text('What must never change, and where artists can have fun.')],
    guide: {
      what: 'Everything an artist or animator needs to draw one character or prop the same way every time: how it looks from each side, its exact colors, and its proportions.',
      ask: ['How does it look from the front, side, back, and three-quarter view?', 'What are its exact colors?', 'How tall is it, and how do its parts compare (for example, how many heads tall)?', 'What must always stay the same, like a scar, a logo, or the silhouette?'],
      example: 'Emily: 7 heads tall. Always wears Grandma June’s yellow raincoat, open, with the left pocket torn. Hair tied back today, loose in 1998.',
      done: ['Two artists drawing from it would draw the same thing.', 'Every color is in the palette, with a name.'],
    },
  },
  {
    type: 'conceptArt', title: 'Concept Art', category: 'art', optional: true,
    summary: 'Explorations of how the game could look',
    blocks: () => [gallery('Concept art'), text('What each piece explores, and which ideas were kept.')],
    guide: {
      what: 'Early paintings and sketches that explore the look. They don’t need to be finished. Say what each one was testing, and which ideas made it into the game.',
      ask: ['What is each piece exploring?', 'Which ideas were kept, and which were dropped?'],
      example: 'The attic at dusk: testing warm lamp light against cold moonlight. Kept the two-light contrast; dropped the purple sky.',
      done: ['Every piece says what it was for.'],
    },
  },
  {
    type: 'vfx', title: 'Visual Effects and Lighting', category: 'art', optional: true,
    summary: 'Effects and light',
    blocks: () => [text('Particles, screen effects, and how lighting sets the mood.')],
    guide: {
      what: 'Effects and lighting: particles, screen effects, and how light sets the mood. Not every game needs this.',
      ask: ['Which moments need effects?', 'How does lighting change across the game?', 'Are there effects to tone down for players sensitive to flashing?'],
      example: 'Lighting a room blooms warm light outward from the lamp over about a second.',
      done: ['Flashing effects can be reduced in settings.'],
    },
  },
  // Audio
  {
    type: 'music', title: 'Music', category: 'audio',
    summary: 'The soundtrack’s style',
    blocks: () => [text('Style, instruments, and references.'), table('Where it plays', [{ name: 'Place or moment' }, { name: 'Mood' }, { name: 'Notes' }])],
    guide: {
      what: 'The soundtrack’s style, and where each piece plays.',
      ask: ['What does the music sound like (instruments, tempo, references)?', 'Does it change with what the player does?', 'Where does each track play?'],
      example: 'Sparse piano and music box, slow and warm. Each floor adds an instrument as rooms are lit.',
      done: ['The composer knows what to write first.'],
    },
  },
  {
    type: 'sfx', title: 'Sound Effects', category: 'audio',
    summary: 'What the game sounds like',
    blocks: () => [table('', [{ name: 'Sound' }, { name: 'When it plays' }, { name: 'Notes' }]), text('The overall sound style.')],
    guide: {
      what: 'The sounds of the world and the interface, and when they play.',
      ask: ['What does the player hear when they act?', 'What does the world sound like when nothing happens?', 'Which sounds matter most for feedback?'],
      example: 'Lamp switch | A room lights up | Soft click with a warm hum after',
      done: ['Every important action has a sound.'],
    },
  },
  {
    type: 'voice', title: 'Voice and Cinematics', category: 'audio', optional: true,
    summary: 'Voices and cutscenes',
    blocks: () => [table('', [{ name: 'Character or scene' }, { name: 'Notes' }])],
    guide: {
      what: 'Voice acting and cinematics: who speaks, how they sound, and which scenes play as cutscenes.',
      ask: ['Which characters have voices?', 'How should each sound?', 'Which moments are cutscenes, and can players skip them?'],
      example: 'Emily | Around 10, curious, whispers when nervous',
      done: ['A voice actor could audition from this.'],
    },
  },
  // Market
  {
    type: 'marketing', title: 'Audience and Marketing', category: 'market',
    summary: 'Who it’s for, and how they’ll find it',
    blocks: () => [text('Who will play or buy it, and what they already like.'), table('How they’ll find it', [{ name: 'Channel' }, { name: 'Plan' }])],
    guide: {
      what: 'Who will play or buy the game, and how they’ll hear about it.',
      ask: ['Who exactly is the audience?', 'Where do they find new games?', 'What will we show them first (trailer, demo, devlog)?'],
      example: 'itch.io | A free demo floor with a link to wishlist',
      done: ['Every channel has a plan, not only a name.'],
    },
  },
  {
    type: 'whySucceed', title: 'Why It Will Succeed', category: 'market',
    summary: 'Why this game, why now, why us',
    blocks: () => [list('', { item: 'Reason', titleHint: 'e.g. A proven audience', textHint: 'Why it matters, and the proof' })],
    guide: {
      what: 'Why the lead believes in this game: the gap it fills, the team’s strengths, and proof that people want it.',
      ask: ['What’s missing in the market that this fills?', 'Why is our team the one to make it?', 'What proof do we have that people want it (jam results, playtests, wishlists)?'],
      example: 'A proven start: our jam version placed in the top 2% and players asked for more.',
      done: ['Each reason has proof, not only hope.'],
    },
  },
  // Production
  {
    type: 'timeline', title: 'Timeline', category: 'production',
    summary: 'Rough milestones',
    blocks: () => [milestones()],
    guide: {
      what: 'Rough milestones you’re hoping to hit. They don’t need to be exact. For a project, these are the same milestones as on its project page.',
      ask: ['When should something be playable?', 'When is it feature complete?', 'When does it ship?'],
      example: 'Vertical slice: March. Feature complete: July. Launch: October.',
      done: ['The big milestones have rough dates.'],
    },
  },
  {
    type: 'risks', title: 'Scope and Risks', category: 'production', optional: true,
    summary: 'What could go wrong',
    blocks: () => [table('', [{ name: 'Risk' }, { name: 'Plan' }])],
    guide: {
      what: 'What could go wrong, and what we’d do about it.',
      ask: ['What’s the hardest thing to build?', 'What would we cut if we ran out of time?', 'Who or what are we depending on?'],
      example: 'The shadow system is new to us | Prototype it first, before any art',
      done: ['Every risk has a plan.'],
    },
  },
  {
    type: 'openQuestions', title: 'Open Questions', category: 'production',
    summary: 'What isn’t decided yet',
    blocks: () => [list('', { item: 'Question', titleHint: 'e.g. Do we have a map?', textHint: 'Options, and who will decide' })],
    guide: {
      what: 'Things that aren’t decided yet. Writing them down keeps them from being forgotten, or decided by accident. Remove each one once it’s answered, and put the answer where it belongs.',
      ask: ['What are we unsure about?', 'What are the options?', 'Who decides, and by when?'],
      example: 'Do we have a map? Either a hand-drawn one the moth fills in, or none at all. Ivy decides after the first playtest.',
      done: ['Every question has someone who’ll decide it.'],
    },
  },
  {
    type: 'glossary', title: 'Glossary', category: 'production', optional: true,
    summary: 'Words specific to this game',
    blocks: () => [table('', [{ name: 'Term' }, { name: 'Meaning' }])],
    guide: {
      what: 'Words specific to this game, so everyone uses them the same way.',
      ask: ['Which words does the team use that an outsider wouldn’t know?', 'Do two words mean the same thing? Pick one.'],
      example: 'Shift | When the house rearranges itself at the end of a night',
      done: ['The whole team uses these words the same way.'],
    },
  },
];

export const CUSTOM = {
  type: 'custom', title: 'Custom module', category: 'other',
  summary: 'What this module is about, in one line',
  blocks: () => [text('Write anything here. Add lists, tables, or loops below with “Add a part.”')],
  guide: {
    what: 'A module of your own. Give it a clear name, a one-line summary, and only the parts it needs.',
    ask: ['What question does this module answer?', 'Who on the team needs it?'],
    example: '',
    done: ['Its name says what’s inside.'],
  },
};

export const moduleDef = (type) => MODULES.find((m) => m.type === type) ?? CUSTOM;

const CORE = ['coreConcept', 'elevatorPitch', 'essentials', 'pillars', 'playerExperience', 'inspirations'];
const MARKET_AND_PLAN = ['marketing', 'whySucceed', 'timeline', 'openQuestions'];
export const GDD_TEMPLATES = [
  {
    id: 'narrative', label: 'Narrative', blurb: 'Story-driven games: adventures, visual novels, and walking sims.',
    modules: [...CORE, 'coreLoop', 'mechanics', 'puzzles', 'progression', 'controls', 'hud', 'menus', 'storyOutline', 'characters', 'world', 'artDirection', 'designBible', 'colorAccess', 'music', 'sfx', 'voice', ...MARKET_AND_PLAN],
  },
  {
    id: 'action', label: 'Action', blurb: 'Games about skill and reflexes: platformers, shooters, and brawlers.',
    modules: [...CORE, 'coreLoop', 'mechanics', 'combat', 'levels', 'progression', 'controls', 'hud', 'menus', 'artDirection', 'designBible', 'colorAccess', 'vfx', 'music', 'sfx', ...MARKET_AND_PLAN],
  },
  {
    id: 'puzzle', label: 'Puzzle', blurb: 'Games about thinking: logic, physics, and systems puzzles.',
    modules: [...CORE, 'coreLoop', 'mechanics', 'uniqueSystems', 'puzzles', 'progression', 'controls', 'hud', 'menus', 'artDirection', 'designBible', 'colorAccess', 'music', 'sfx', ...MARKET_AND_PLAN],
  },
  {
    id: 'tabletop', label: 'Tabletop', blurb: 'Board, card, and roleplaying games, printed or played online.',
    modules: [...CORE, 'rulesOverview', 'turnStructure', 'mechanics', 'components', 'progression', 'storyOutline', 'artDirection', 'designBible', 'colorAccess', ...MARKET_AND_PLAN],
  },
  {
    id: 'blank', label: 'Just the basics', blurb: 'Only the core modules. Add the rest as you need them.',
    modules: ['coreConcept', 'elevatorPitch', 'essentials', 'pillars'],
  },
];
export const templateOf = (id) => GDD_TEMPLATES.find((t) => t.id === id) ?? GDD_TEMPLATES[GDD_TEMPLATES.length - 1];

/** A fresh block, with ids. `spec` is a library block or a part kind. */
export function makeBlock(spec) {
  const b = typeof spec === 'string' ? blankPart(spec) : spec;
  const out = { ...structuredClone(b), id: rid(6) };
  if (b.kind === 'table') {
    out.columns = b.columns.map((c) => ({ type: 'text', ...c, id: rid(5) }));
    out.rows = (b.rows ?? []).map((vals) => ({ id: rid(6), cells: Object.fromEntries(out.columns.map((c, i) => [c.id, vals[i] ?? ''])) }));
  }
  if (b.kind === 'gallery') out.items = (b.items ?? []).map((x) => ({ ...x, id: rid(6) }));
  if (b.kind === 'palette') out.colors = (b.colors ?? []).map((x) => ({ ...x, id: rid(6) }));
  return out;
}
function blankPart(kind) {
  if (kind === 'list') return list('', { item: 'Item' });
  if (kind === 'table') return table('', [{ name: 'Name' }, { name: 'Notes' }]);
  if (kind === 'loop') return loop();
  if (kind === 'gallery') return gallery();
  if (kind === 'palette') return palette();
  return text();
}

/** A new module's data, ready to save. */
export function makeModule(type, { order = 0, parentId = null, editors = [], title, category } = {}) {
  const def = moduleDef(type);
  return {
    type: def.type, title: title || def.title, category: category || def.category, parentId, order,
    summary: '', blocks: def.blocks().map(makeBlock), editors: [...editors], status: 'draft', frozen: false, version: 0,
  };
}

/** The modules a template starts with, in order. */
export const templateModules = (templateId) => templateOf(templateId).modules.map((type, i) => makeModule(type, { order: (i + 1) * 10 }));

export const isStarted = (m) => (m?.version ?? 0) > 0;

/** Modules in reading order: by category, then their order. Sub-modules come with their parent. */
export function moduleTree(modules) {
  const all = Object.values(modules ?? {});
  const kids = (id) => all.filter((m) => m.parentId === id).sort(byOrder);
  const top = all.filter((m) => !m.parentId || !modules[m.parentId]);
  return GDD_CATEGORIES.map((c) => ({ ...c, modules: top.filter((m) => (GDD_CATEGORIES.some((x) => x.id === m.category) ? m.category : 'other') === c.id).sort(byOrder).map((m) => ({ ...m, children: kids(m.id) })) }))
    .filter((c) => c.modules.length);
}
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.title ?? '').localeCompare(b.title ?? '');

/** The order for a module added at the end of its category (or under its parent). */
export function nextOrder(modules, { category, parentId = null }) {
  const same = Object.values(modules ?? {}).filter((m) => (parentId ? m.parentId === parentId : !m.parentId && m.category === category));
  return same.length ? Math.max(...same.map((m) => m.order ?? 0)) + 10 : 10;
}

/** Pillar names, for the "Serves pillar" column. */
export function pillarNames(modules) {
  const p = Object.values(modules ?? {}).find((m) => m.type === 'pillars');
  return (p?.blocks ?? []).filter((b) => b.kind === 'list').flatMap((b) => b.items.map((i) => i.title.trim())).filter(Boolean);
}

const CHARTER_FIELDS = [['platform', 'Platform'], ['genre', 'Genre'], ['audience', 'Target audience'], ['budget', 'Budget']];
export const charterFields = CHARTER_FIELDS;

/** A module as plain text, for comparing versions and searching. */
export function moduleText(m) {
  const lines = [];
  if (m.title) lines.push(`# ${m.title}`);
  if (m.summary) lines.push(m.summary);
  for (const b of m.blocks ?? []) {
    if (b.label) lines.push(`## ${b.label}`);
    if (b.kind === 'text' && b.text) lines.push(...b.text.split('\n'));
    if (b.kind === 'list') b.items.forEach((it, i) => lines.push(`${i + 1}. ${it.title}${it.text ? `: ${it.text}` : ''}`));
    if (b.kind === 'table') {
      lines.push(b.columns.map((c) => c.name).join(' | '));
      for (const r of b.rows) lines.push(b.columns.map((c) => r.cells?.[c.id] ?? '').join(' | '));
    }
    if (b.kind === 'loop') lines.push(b.steps.map((s) => s.text).join(' → '));
    if (b.kind === 'charter') for (const [k, label] of CHARTER_FIELDS) if (b.values?.[k]) lines.push(`${label}: ${b.values[k]}`);
    if (b.kind === 'milestones') for (const it of b.items) lines.push(`${it.date || 'No date'}: ${it.name}`);
    if (b.kind === 'gallery') for (const it of b.items) if (it.imageId) lines.push(`[Image] ${it.caption || 'No caption'}`);
    if (b.kind === 'palette') for (const c of b.colors) lines.push(`${c.hex} ${c.name || 'Unnamed'}${c.use ? `: ${c.use}` : ''}`);
  }
  return lines.join('\n');
}

// The task every project's lead gets for writing its design document.
export const GDD_TASK_TITLE = 'Write the design document';
const GDD_TASK_STEPS = ['Start it from a template', 'Write the Core Concept and Elevator Pitch', 'Set the Design Pillars', 'Choose who edits each module', 'Mark the core modules Done'];
export function gddTaskData({ projectId, team, lead, startDate }) {
  return {
    projectId, team, kind: 'gdd', gddLead: lead, title: GDD_TASK_TITLE,
    description: 'Start this project’s design document from a template, write the core modules, and choose who edits the rest. Open it from the project page.',
    status: 'todo', priority: 'normal', startDate, dueDate: null, assigneeIds: [lead], primaryAssignee: lead,
    requiresFile: false, attachments: [], timeLogs: [],
    subtasks: GDD_TASK_STEPS.map((title) => ({ id: rid(6), title, assignee: lead, done: false, doneAt: null, doneBy: null })),
  };
}

/** A project's design document starts with the project's charter and milestones in it. */
export function withProjectFacts(m, p) {
  return {
    ...m,
    blocks: m.blocks.map((b) => (b.kind === 'charter' ? { ...b, values: Object.fromEntries(CHARTER_FIELDS.map(([k]) => [k, p[k] ?? ''])) }
      : b.kind === 'milestones' ? { ...b, items: (p.milestones ?? []).map((x) => ({ id: x.id, name: x.name, date: x.date })) } : b)),
  };
}
