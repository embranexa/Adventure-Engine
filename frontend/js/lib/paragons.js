// Variants: kindred classes. Characters: people of history and fiction who embody it.
// The twelve archetypes' paragons (pure): what the Cohort's paragon gallery says about each, beside
// lifecycle.js ARCHETYPES. Descriptions can be rewritten in the app; `skills` are suggestions,
// made into Codex skills only when picked.

import { ARCHETYPES } from '../lifecycle.js';

/** `company`, `sector`, `games`: where the patron's craft lives in the world, and what it plays.
 *  @type {Record<Archetype, { color: string, numeral: string, emblem: string, variants: string, characters: string, description: string, skills: string[], company: string, sector: string, games: string }>} */
export const PARAGONS = {
    vanguard: { color: '#ef4e4e', numeral: 'I', emblem: 'The spear and shield', variants: 'Sentinel, shieldbearer, guardian, bulwark', characters: 'Captain America, Brienne of Tarth',
        description: 'Stands between the party and harm. The Vanguard goes in first, meets force with force and takes the blow meant for someone else: whoever is behind them is safe.',
        skills: ['Combat', 'Athletics', 'Security', 'Self-defense'],
        company: 'Securitas', sector: 'Security, military, first response, firefighting', games: 'Tug of war, arm wrestling, dodgeball' },
    artificer: { color: '#ff8a4c', numeral: 'II', emblem: 'The hammer and anvil', variants: 'Tinkerer, mechanist, technomancer, alchemist, smith, metallurgist', characters: 'Leonardo da Vinci, Tony Stark',
        description: 'Makes the thing that makes it possible. The Artificer understands matter and machines, turns a sketch into something that holds weight, and keeps it working.',
        skills: ['Coding', 'Soldering', 'Carpentry', 'Sewing', 'Repair', 'Set building'],
        company: 'Siemens, Adafruit', sector: 'Engineering', games: 'Lego, Minecraft, Jenga' },
    mariner: { color: '#4fa8e0', numeral: 'III', emblem: 'The trident and wave', variants: 'Navigator, wayfarer, ferryman, voyager, caravaneer', characters: 'Harriet Tubman, Ferdinand Magellan',
        description: 'Moves the world to where it’s needed. The Mariner hauls, drives, books and delivers, like the arteries that carry blood through a body: what the party needs is there before it’s missed.',
        skills: ['Driving', 'Rigging', 'Logistics', 'Navigation'],
        company: 'Amazon, Maersk', sector: 'Distribution, logistics', games: 'Ticket to Ride, Catan' },
    wizard: { color: '#8f8cff', numeral: 'IV', emblem: 'The owl', variants: 'Mage, magus, arcanist, sage, oracle, sorcerer', characters: 'Gandalf, Sun Tzu',
        description: 'Holds every thread at once. The Wizard reads, remembers and weaves what the party knows into a plan: the one who sees three moves ahead, and where each thread must cross.',
        skills: ['Strategy', 'Research', 'Analysis', 'Writing'],
        company: 'McKinsey', sector: 'Consulting', games: 'Chess, Risk' },
    ranger: { color: '#b7c4e8', numeral: 'V', emblem: 'The bow and crescent', variants: 'Pathfinder, wayfinder, hunter, archer', characters: 'Daryl Dixon, Sherlock Holmes',
        description: 'Finds what is hidden and goes first where no one has been. The Ranger watches, tracks and reports: whatever the party knows that others don’t, it learned from them.',
        skills: ['Scouting', 'Stealth', 'Hacking', 'Investigation'],
        company: 'Bellingcat', sector: 'Field research, investigation, journalism', games: 'Hide and seek, capture the flag, Clue, escape room' },
    merchant: { color: '#5fd0b0', numeral: 'VI', emblem: 'The caduceus', variants: 'Factor, peddler, merchant prince', characters: 'Oskar Schindler, Marco Polo',
        description: 'Keeps things changing hands. The Merchant knows who has it, who needs it and what it’s worth, and makes the deal both sides are glad of.',
        skills: ['Negotiation', 'Trading', 'Sourcing', 'Appraisal'],
        company: 'Robinhood', sector: 'Trading', games: 'Poker, Monopoly' },
    enchanter: { color: '#ff7aa8', numeral: 'VII', emblem: 'The scallop', variants: 'Charmer, mesmerist, courtier, hypnotist', characters: 'Cleopatra, Don Juan',
        description: 'Works in desire. The Enchanter sees what people want before they say it, and draws them closer: to an idea, to a place, to each other.',
        skills: ['Persuasion', 'Seduction', 'Marketing', 'Styling'],
        company: 'Instagram, L’Oréal', sector: 'Social media, fashion, beauty', games: 'Spin the bottle, The Sims' },
    shaman: { color: '#8fce8a', numeral: 'VIII', emblem: 'The laurel and healing bowl', variants: 'Healer, herbalist, apothecary, spiritkeeper, druid', characters: 'Florence Nightingale, Samwise Gamgee, Hershel Greene',
        description: 'Keeps the party alive and able. The Shaman heals the hurt, feeds the hungry and sets a pace everyone can keep, so that whoever set out comes home whole.',
        skills: ['Healing', 'First aid', 'Cooking', 'Herbalism'],
        company: 'Johnson & Johnson', sector: 'Healthcare', games: 'Operation, Pandemic' },
    bard: { color: '#ffb347', numeral: 'IX', emblem: 'The thyrsus and mask', variants: 'Skald, minstrel, troubadour, dramatist, magician, thaumaturge', characters: 'Robin Williams, Freddie Mercury',
        description: 'Gathers attention and spends it well. The Bard turns a room into an audience, a story into a spell, and an ordinary night into one worth recording.',
        skills: ['Music', 'Dance', 'Storytelling', 'Comedy', 'Videography'],
        company: 'The New York Times, Live Nation', sector: 'News, entertainment, nightlife', games: 'Charades, karaoke, beer pong' },
    paladin: { color: '#f2c14e', numeral: 'X', emblem: 'The thunderbolt', variants: 'Champion, commander, sunblade, crusader', characters: 'Joan of Arc, Rick Grimes',
        description: 'Stands at the front and makes others willing to follow. The Paladin decides when no one else will, answers for what the party does, and gives it its momentum.',
        skills: ['Leadership', 'Politics', 'Organizing', 'Decision-making'],
        company: '', sector: 'Government, leadership', games: 'Simon says, follow the leader' },
    templar: { color: '#a98bd6', numeral: 'XI', emblem: 'The key and seal', variants: 'Oathkeeper, justiciar, custodian, magistrate, pactmaker', characters: 'Atticus Finch, King Solomon',
        description: 'Makes it hold. The Templar draws the pact, reads the fine print and keeps the accounts, so what the party agrees to, and is owed, survives the morning after.',
        skills: ['Law', 'Accounting', 'Permitting', 'Grant writing'],
        company: 'Kirkland & Ellis', sector: 'Law, accounting', games: 'Trust fall, Mafia, Among Us' },
    cleric: { color: '#e96fd0', numeral: 'XII', emblem: 'The clasped hands', variants: 'Peacemaker, confessor, hearthkeeper, envoy, guildmaster', characters: 'Nelson Mandela, Fred Rogers',
        description: 'Brings people together and keeps them so. The Cleric builds rapport, settles quarrels and tends the party’s culture, and makes a crowd into a community that outlives the evening.',
        skills: ['Diplomacy', 'Mediation', 'Facilitation', 'Hospitality'],
        company: 'Meetup', sector: 'Community, people ops', games: 'Human knot, three-legged race, Overcooked' },
};

/**
 * An archetype's exploitative aspect: the same medium, worked at others' expense. Lore, and
 * what an exploitative player is called. `emotion`: what it does to its party.
 * @type {Record<Archetype, { label: string, verb: string, operator: string, variants: string, characters: string, description: string, animal: string, emotion: string }>}
 */
export const SHADOWS = {
    vanguard: { label: 'Berserker', verb: 'breaks', operator: 'Bruiser, brute, bully, breaker', variants: 'Ravager, reaver, juggernaut, barbarian, blood knight', characters: 'Hulk, Terminator', animal: 'Boar', emotion: 'Terror, shock',
        description: 'Hits because it can. The Berserker turns force on whoever is nearest and weakest, breaks what won’t bend, and calls what’s left standing respect.' },
    artificer: { label: 'Fleshsmith', verb: 'rigs', operator: 'Mad scientist, technocrat, robophile', variants: 'Golemancer, chimerist, animist, reanimator, bone cobbler', characters: 'Dr. Frankenstein, Dr. Moreau, Dr. Robert Ford', animal: 'Termite', emotion: 'Dehumanized, made obsolete',
        description: 'Builds what impresses, out of whoever is at hand. The Fleshsmith rigs people into its machines, prizes what a thing can do over who must live with it, and calls the scars progress.' },
    mariner: { label: 'Pirate', verb: 'traffics', operator: 'Smuggler, fence, trafficker, resource exploiter', variants: 'Corsair, raider, viking, leviathan', characters: 'Blackbeard, King Leopold II', animal: 'Shark', emotion: 'Stripped, deprived',
        description: 'Carries what should never be carried. The Pirate strips a place and moves on, trades in whatever and whoever will sell, and leaves the distance to hide it.' },
    wizard: { label: 'Warlock', verb: 'conspires', operator: 'Schemer, fixer, puppeteer, conspirator, criminal mastermind', variants: 'Pactbinder, spellbroker, nihilist', characters: 'Littlefinger, Iago', animal: 'Raven', emotion: 'Kept in the dark, distrust',
        description: 'Holds every thread, and pulls them. The Warlock tells each person only what will move them, and lets no one else see the whole.' },
    ranger: { label: 'Rogue', verb: 'stalks', operator: 'Spy, thief, stalker, blackmailer, infiltrator', variants: 'Shadowblade, assassin, cutpurse, wraith', characters: 'The Predator, Boba Fett, Joe Goldberg', animal: 'Wolf', emotion: 'Exposed, watched',
        description: 'Finds what is hidden, to hold it over someone. The Rogue follows the unwary, learns what they guard, and names a price for silence.' },
    merchant: { label: 'Trickster', verb: 'swindles', operator: 'Conman, scammer, fraudster, traitor', variants: 'Charlatan, mountebank, grifter', characters: 'Elizabeth Holmes, Tom Ripley', animal: 'Fox', emotion: 'Betrayed, cheated',
        description: 'Sells what isn’t there. The Trickster knows what it’s worth to you and that it’s worth nothing, and is gone before you weigh it.' },
    enchanter: { label: 'Siren', verb: 'lures', operator: 'Social engineer, seducer, decoy, honeytrap', variants: 'Glamourist, succubus, shapeshifter, sycophant', characters: 'Circe, Ava (Ex Machina)', animal: 'Anglerfish', emotion: 'Obsession, infatuation',
        description: 'Makes people want what harms them. The Siren finds the wish you never said aloud, and sings it back to you from the rocks.' },
    shaman: { label: 'Hexer', verb: 'curses', operator: 'Quack, pusher, leech, poisoner, predatory caregiver', variants: 'Witch, plaguebearer, maleficar, energy vampire', characters: 'Nurse Ratched, Annie Wilkes', animal: 'Toad', emotion: 'Dependent, drained',
        description: 'Keeps others ill so as to be needed. The Hexer turns the remedy into the sickness, a little at a time, and makes relief into something no one can do without.' },
    bard: { label: 'Demagogue', verb: 'inflames', operator: 'Agitator, pundit, shill, propagandist, fearmonger, clout chaser', variants: 'Firebrand, rabble-rouser, doomsayer, zealot', characters: 'Homelander, Chicken Little', animal: 'Parrot', emotion: 'Frenzy, outrage',
        description: 'Will have every eye, whatever it costs. The Demagogue feeds a crowd on fear and anger because they hold a room, and cannot bear to be unheard.' },
    paladin: { label: 'Tyrant', verb: 'dominates', operator: 'Dictator, boss, strongman, corrupt politician', variants: 'Despot, overlord, warlord', characters: 'Big Brother, Commodus, The Governor', animal: 'Crocodile', emotion: 'Fear, submission',
        description: 'Leads for the sake of being followed. The Tyrant turns the party’s momentum into a weight on its back, and takes every question for treason.' },
    templar: { label: 'Inquisitor', verb: 'chains', operator: 'Loan shark, debt collector, bailiff, enforcer, usurer', variants: 'Witchfinder, examiner, purifier', characters: 'Torquemada, Javert', animal: 'Praying mantis', emotion: 'Guilt, indebtedness',
        description: 'Makes everyone owe. The Inquisitor writes the pact so that it can’t be kept, remembers every debt, and chains you to it in the name of the law.' },
    cleric: { label: 'Occultist', verb: 'indoctrinates', operator: 'Cult leader, guru, handler, ostracizer', variants: 'Whisperer, mystagogue, cultist, necromancer, proselytizer', characters: 'Jim Jones, Mrs. Carmody', animal: 'Serpent', emotion: 'Conformity, groupthink',
        description: 'Makes a circle and empties those inside it. The Occultist trades belonging for belief, teaches secrets only the initiated may hear, and makes the edge of the circle the only thing left to fear.' },
};

/**
 * The two aspects of an archetype, and the Cohort's two views: virtue and vice.
 * @type {Record<Aspect, { label: string, hint: string, color: string }>}
 */
export const ASPECTS = {
    constructive: { label: 'Virtue', hint: 'Excellence: works its medium for others', color: '#f0d490' },
    exploitative: { label: 'Vice', hint: 'Excess: works its medium at others’ expense', color: '#e0524a' },
};

/** What an archetype is called and does, in an aspect (unset: virtue).
 *  @param {Archetype} id @param {Aspect} [aspect] */
export const facing = (id, aspect) => (aspect === 'exploitative' ? SHADOWS[id] : ARCHETYPES[id]);

/** An archetype's colour in an aspect: vice steeps it in blood. @param {Archetype} id @param {Aspect} [aspect] */
export function paragonColor(id, aspect) {
    const c = PARAGONS[id].color;
    if (aspect !== 'exploitative') return c;
    const part = (/** @type {string} */ h, /** @type {number} */ i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    return `#${[0, 1, 2].map((i) => Math.round(part(c, i) * 0.35 + part('#d01f2a', i) * 0.65).toString(16).padStart(2, '0')).join('')}`;
}
