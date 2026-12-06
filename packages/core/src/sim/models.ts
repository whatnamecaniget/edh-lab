/**
 * Hand models for cards whose Oracle-text profile (profile.ts) is wrong or empty in a goldfish game, usually
 * because the effect depends on opponents. A model's fields replace the text profile's fields; `note` states
 * the goldfish assumption in one plain sentence. Keys are oracle ids. T-051 seeded three entries; T-057 filled
 * the top ~300 cards by EDHREC rank (scripts/sim/top-cards.mjs lists them). A card the model fields cannot
 * express gets `{ note: "not modelled: <why>" }`, so its profile stays as the text reads it.
 */
import { type CardProfile, MANA } from "./types.ts";

const { B, G, R, U, W } = MANA;

/** Any colour (a Treasure's mana). The payment solver only ever asks for identity colours. */
const ANY = MANA.W | MANA.U | MANA.B | MANA.R | MANA.G;

/** A hand model: any `CardProfile` behaviour fields, plus the goldfish assumption it makes. */
export type CardModel = Partial<Omit<CardProfile, "oid" | "name" | "cost" | "source">> & { note: string };

export const HAND_MODELS: Readonly<Record<string, CardModel>> = {
  // Rhystic Study
  "53236dd7-845a-444c-96d5-f41ed7325d8f": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn: assumes one opponent declines to pay per turn.",
  },
  // Smothering Tithe
  "153376c9-dffd-458c-8ce3-a4c8269bc4e9": {
    mana: { amount: 1, colours: ANY, sick: true, once: false },
    note: "One Treasure per turn from the next turn on: assumes one opponent declines to pay for one draw per turn.",
  },
  // Exploration
  "0c2841bb-038c-4fbf-8360-bc0a1522b58d": {
    extraLandDrops: 1,
    note: "One extra land drop per turn.",
  },

  // Esper Sentinel
  "5def9f38-0a0b-4e8d-9f9d-29dcb46520b4": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn: assumes one opponent casts a noncreature spell each turn and declines to pay.",
  },
  // Dockside Extortionist
  "697bcfe1-ecbf-42a1-bfc7-0766d48ca56b": {
    mana: { amount: 3, colours: ANY, sick: false, once: true, treasure: true },
    note: "Three Treasures once: assumes opponents control three artifacts and enchantments between them (banned in Commander).",
  },
  // Mystic Remora
  "8a52f3c0-2552-4425-b2e3-5496eb2232a7": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn: assumes one opponent casts a noncreature spell each turn and declines to pay; the cumulative upkeep is ignored.",
  },
  // Black Market Connections
  "d2664f28-49e1-46f8-a863-b217e961a57c": {
    mana: { amount: 1, colours: ANY, sick: true, once: false },
    draw: { onCast: 0, perTurn: 1 },
    note: "Each turn from the next one: one Treasure and one card (the first two modes); the life loss and the 3/2 token are ignored.",
  },
  // Jeska's Will
  "0fd114c4-092b-4e28-b0dc-ef529f3bc73e": {
    mana: { amount: 4, colours: R, sick: false, once: true },
    note: "One-shot {R}{R}{R}{R}: assumes four cards in an opponent's hand; the impulse-draw mode is ignored.",
  },
  // Tireless Provisioner
  "ab8d5f5c-1976-4f77-8ed2-8d28ee666741": {
    mana: { amount: 1, colours: ANY, sick: true, once: false },
    note: "One Treasure per turn from the next turn on: one land drop a turn, always choosing the Treasure.",
  },
  // Bloom Tender
  "0c23fefe-9891-4dd8-9bb1-eebdb3274e31": {
    mana: { amount: 1, colours: G, sick: true, once: false },
    note: "One {G} per turn: counts only its own colour; other colours among your permanents are ignored.",
  },
  // Wild Growth
  "706ae742-1807-44b7-a4fa-f2e26f61519a": {
    mana: { amount: 1, colours: G, sick: true, once: false },
    note: "One extra {G} per turn from the next turn on: assumes a land to enchant that is tapped for mana every turn.",
  },
  // Harrow
  "705509e9-a034-4a5a-9c65-66f58748b8a2": {
    rampLands: { battlefield: 1, tapped: false, hand: 0, types: 0 },
    note: "Net one untapped basic land: two come in untapped, one land is sacrificed (always available).",
  },
  // Sylvan Library
  "92eed395-62ca-4293-882b-8565c40daab5": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One extra card per turn: draws two extra, pays 4 life to keep one and puts the other back (own life is not tracked).",
  },
  // Reflecting Pool
  "67f43ac6-2a58-4b53-b5d7-0330e2a252e2": {
    land: { colours: ANY, amount: 1, tapped: "never" },
    note: "Taps for one mana of any colour of the deck: assumes another land in play that can make each colour.",
  },
  // Urborg, Tomb of Yawgmoth
  "db6174d7-211d-4817-b8e4-8384594c83f9": {
    land: { colours: B, amount: 1, tapped: "never" },
    note: "Taps for {B} as a Swamp; making every other land a Swamp is ignored.",
  },
  // Yavimaya, Cradle of Growth
  "8dd5f5af-d2d8-4356-8617-8381081b930c": {
    land: { colours: G, amount: 1, tapped: "never" },
    note: "Taps for {G} as a Forest; making every other land a Forest is ignored.",
  },

  // Draw spells and engines the text profile does not read (T-090): plain draws, net draws after a discard or a
  // look-and-keep, and symmetric per-turn engines. Engines that need the board or opponents stay unmodelled.
  // Dig Through Time
  "f8b17b89-26ce-4208-874a-9e1d66514640": {
    draw: { onCast: 2, perTurn: 0 },
    note: "Two cards net: looks at seven and keeps two; delve is ignored, so the full cost is paid.",
  },
  // Fact or Fiction
  "437b2dab-15e0-4b9a-a204-58622d37a3b3": {
    draw: { onCast: 3, perTurn: 0 },
    note: "Three cards net: optimistic, assumes the opponent's split leaves you a pile of three; the other pile is lost.",
  },
  // Stock Up
  "2251e34e-4ce8-4452-9dc6-d8cce8583996": {
    draw: { onCast: 2, perTurn: 0 },
    note: "Two cards net: looks at five and keeps two.",
  },
  // Experimental Augury
  "2ee08dcd-5558-45be-b619-8a550f3865ad": {
    draw: { onCast: 1, perTurn: 0 },
    note: "One card net: looks at three and keeps one; proliferate is ignored.",
  },
  // Expressive Iteration
  "c7aecca5-2f67-4245-ab2d-e723d8b23a67": {
    draw: { onCast: 1, perTurn: 0 },
    note: "One card net: the card exiled to play this turn is ignored.",
  },
  // Tezzeret's Gambit
  "b33d2b77-f068-4fdc-a1a8-0353a35e3973": {
    draw: { onCast: 2, perTurn: 0 },
    note: "Draws two; proliferate is ignored.",
  },
  // Demand Answers
  "c11e84a1-dbda-429b-8cd6-fd0deaefc689": {
    draw: { onCast: 1, perTurn: 0 },
    note: "Draws two and discards a card (the discard is chosen over sacrificing an artifact), so one card net.",
  },
  // Spelunking
  "2962fe4c-bf48-454b-8a6b-0f8253352ae8": {
    draw: { onCast: 1, perTurn: 0 },
    note: "Draws one; the land put onto the battlefield from hand is ignored.",
  },
  // Ichor Wellspring
  "5b5ef43b-13fd-4461-8d2d-18be65e9a790": {
    draw: { onCast: 1, perTurn: 0 },
    note: "Draws one when it enters; the draw when it goes to the graveyard is ignored.",
  },
  // Secret Rendezvous
  "34b90d3e-f48c-41ff-b3e4-5cab7a9cd597": {
    draw: { onCast: 3, perTurn: 0 },
    note: "Draws three; the opponent's draw does not matter in a goldfish.",
  },
  // Cut a Deal
  "8b5cffd5-5db3-4151-9275-d91387554412": {
    draw: { onCast: 1, perTurn: 0 },
    note: "Draws one: counts one opponent, like the default goldfish (opponents: 1); every opponent draws and you draw one per opponent, so it is pessimistic with 3 opponents.",
  },
  // Flame of Anor
  "ecd49d85-9c8c-4cc9-9a83-072ecd433677": {
    draw: { onCast: 2, perTurn: 0 },
    note: "Draws two (the first mode); the destroy-artifact mode and the two-mode option for a Wizard are ignored.",
  },
  // Combustible Gearhulk
  "3494a575-f68e-4e78-9f6b-142cd8a0edea": {
    draw: { onCast: 3, perTurn: 0 },
    note: "Draws three: optimistic, assumes the opponent chooses to let you draw rather than mill and cast.",
  },
  // Kozilek, Butcher of Truth
  "7b8528b0-71eb-4c9e-bed9-aa2d2e84038f": {
    draw: { onCast: 4, perTurn: 0 },
    note: "Draws four when cast; annihilator is ignored.",
  },
  // Howling Mine
  "d26b27db-a567-4631-b4b6-7294222fbdd1": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One extra card per turn: assumes it is untapped in your draw step; opponents' extra draws are ignored.",
  },
  // Dictate of Kruphix
  "be74a4c1-d569-4203-b28a-3e2ac6a82990": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One extra card per turn; opponents' extra draws and flash are ignored.",
  },
  // Kami of the Crescent Moon
  "38cfe4a0-6ead-435b-9f86-928205c0a52c": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One extra card per turn; opponents' extra draws are ignored.",
  },
  // Font of Mythos
  "7194a262-5e7a-4c12-b271-2bc5e0799477": {
    draw: { onCast: 0, perTurn: 2 },
    note: "Two extra cards per turn; opponents' extra draws are ignored.",
  },
  // Spiteful Visions
  "922cf963-2b1b-43ad-819e-6e49133e6aae": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One extra card per turn; the 1 damage per draw to every player is ignored (own life is not tracked).",
  },
  // Scrawling Crawler
  "1d60c80d-9a95-4051-bbf7-02ca51ee1be2": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn at your upkeep; the opponents' draws and life loss are ignored.",
  },
  // Stormfist Crusader
  "0d3bebc6-662a-4cd4-ad1e-aeed0c5e04f6": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn at your upkeep; the 1 life lost each upkeep is ignored (own life is not tracked).",
  },
  // Dark Confidant
  "2068185c-1b50-47d0-aa3f-bf505d199428": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn from your upkeep; the life lost equal to its mana value is ignored (own life is not tracked).",
  },
  // Bloodgift Demon
  "e64b184d-9746-4723-a928-d459b5c3ee6c": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn at your upkeep (you are the target player); the 1 life lost is ignored.",
  },
  // Vision Skeins
  "6d42dff5-97ec-4768-b112-84a3584d0b87": {
    draw: { onCast: 2, perTurn: 0 },
    note: "Draws two; the opponent's draws do not matter in a goldfish.",
  },

  // Cards that cannot be expressed in CardModel's fields: the profile stays as the text reads it.
  // Path to Exile
  "d683d985-9888-4d21-8b5f-69e69ce4a03b": {
    note: "not modelled: removal spell; the basic land goes to an opponent.",
  },
  // Skullclamp
  "65986c1b-8e51-4604-b685-d82fa7d1263a": {
    note: "not modelled: draws only when an equipped creature dies, and equip costs mana.",
  },
  // Arcane Denial
  "ab1cc360-b9de-48d9-9983-4dfe4a7d2a37": {
    note: "not modelled: a counterspell: needs an opposing spell to counter.",
  },
  // Garruk's Uprising
  "3127ae9b-a7a7-43ec-89d7-688f8445b33d": {
    note: "not modelled: draws only when a creature with power 4 or more enters, which depends on the board.",
  },
  // The One Ring
  "3aa83ed2-f48b-4ce6-a614-2c54ddf50538": {
    note: "not modelled: draws more each turn as burden counters build up; a model draws a fixed number per turn.",
  },
  // Frantic Search
  "16e015b2-f8a3-4b1a-80be-58a8f5fb5e8c": {
    note: "not modelled: draws two and discards two, so no net cards; untapping lands is ignored.",
  },
  // Faithless Looting
  "3d6fa57a-aa53-4b5c-b8af-a7612c823117": {
    note: "not modelled: draws two and discards two, so no net cards.",
  },
  // Mana Drain
  "74d3277a-38e5-4732-afed-084a56148f20": {
    note: "not modelled: a counterspell: needs an opposing spell, and the mana comes only after a counter.",
  },
  // Eternal Witness
  "30b24e8e-3b0e-4d8e-90f3-f66eb7c1858c": {
    note: "not modelled: returns a card from the graveyard, which the sim does not track.",
  },
  // Wayfarer's Bauble
  "31f15274-301b-47c5-ba19-0ced04520878": {
    note: "not modelled: the land comes from an activation costing {2} and a sacrifice, which the sim cannot pay.",
  },
  // Deadly Dispute
  "457af74a-02b3-4659-846d-63e482667f34": {
    note: "not modelled: needs a creature or artifact to sacrifice, which the sim cannot pay.",
  },
  // Ashnod's Altar
  "4d18bcba-a346-445e-a182-6cc30b7e066d": {
    note: "not modelled: needs a creature to sacrifice for its mana.",
  },
  // Herald's Horn
  "c02c5547-b9c9-4b2d-9d12-e87bfba8f2d2": {
    note: "not modelled: a cost reducer plus a creature-type look at the top card.",
  },
  // Chrome Mox
  "ec3d4466-547c-4e02-b1b5-a156ec4637e9": {
    note: "not modelled: the card it exiles from hand can't be charged, so a model would be a free rock.",
  },
  // Mox Diamond
  "f3c5978a-70fa-431f-933b-b954bd0db0ea": {
    note: "not modelled: the land it discards can't be charged, so a model would be a free rock.",
  },
  // Mox Opal
  "de2440de-e948-4811-903c-0bbe376ff64d": {
    note: "not modelled: needs metalcraft (three artifacts), which the sim can't check, so a model would be a free rock.",
  },
  // Mox Amber
  "7a43bd27-fdd8-41f0-9bc4-92568f3408f1": {
    note: "not modelled: needs a legendary creature or planeswalker, which the sim can't check, so a model would be a free rock.",
  },
  // Windfall
  "08becc07-28bc-4a2f-a6b0-28a2998d2f50": {
    note: "not modelled: a wheel: the cards drawn depend on the most cards any player discards.",
  },
  // Return of the Wildspeaker
  "2b76f9e9-cd28-4eaf-8674-215c34263f96": {
    note: "not modelled: draws as many cards as the greatest power among your non-Human creatures, which depends on the board.",
  },
  // Idol of Oblivion
  "c232d974-9c65-4bce-b045-e5a7cc0c62e0": {
    note: "not modelled: draws only after a token was created this turn.",
  },
  // Storm-Kiln Artist
  "a145ff8c-5812-4bcb-bd16-9839dc25121d": {
    note: "not modelled: makes Treasure when you cast or copy an instant or sorcery, which the sim does not track.",
  },
  // Village Rites
  "365548fb-5acc-4a8a-b20b-26d28b7d029f": {
    note: "not modelled: needs a creature to sacrifice, which the sim cannot pay.",
  },
  // Professional Face-Breaker
  "04152e7a-969c-4858-841b-0a569a9fc1bf": {
    note: "not modelled: makes Treasure when its creatures deal combat damage, which depends on combat.",
  },
  // Beast Whisperer
  "5da7eea8-bb9e-47ce-a554-8a1ee058bd7a": {
    note: "not modelled: draws when you cast creature spells, which the sim does not track.",
  },
  // Pitiless Plunderer
  "a784481f-eccb-4112-bb38-04a659319660": {
    note: "not modelled: makes Treasure when your creatures die, which depends on the board.",
  },
  // Sensei's Divining Top
  "13575cf9-65c1-4861-b21e-eb2155e07766": {
    note: "not modelled: card selection and a draw by activation, which costs mana and decisions the sim cannot make.",
  },
  // Sword of the Animist
  "d79cbc61-6c15-48ea-bbba-3cffb819ccba": {
    note: "not modelled: fetches a land on attack and needs equipping and an attack.",
  },
  // Rishkar's Expertise
  "97407cd0-2bd2-4074-94d3-4ec3d243fa78": {
    note: "not modelled: draws as many cards as the greatest power among your creatures, which depends on the board.",
  },
  // Morbid Opportunist
  "322f44f0-e6da-4ee0-b474-e7d5e9a461c5": {
    note: "not modelled: draws when a creature dies, which depends on the board.",
  },
  // Everflowing Chalice
  "0a79237e-0811-4a8a-bd4d-db3ca91bff22": {
    note: "not modelled: its mana comes from multikicker {2}, which the sim can't pay, so a model would be a free rock.",
  },
  // Archmage Emeritus
  "8305d576-21d8-4ce7-8eda-a7cd9793aca5": {
    note: "not modelled: draws when you cast an instant or sorcery, which the sim does not track.",
  },
  // Bolas's Citadel
  "2bd111bb-ce02-414c-b5b7-e0e037d8d96b": {
    note: "not modelled: plays cards from the top of the library by paying life, which the sim cannot do.",
  },
  // Inspiring Call
  "9b9a10ff-5a5d-4df8-88aa-18d84ff9117c": {
    note: "not modelled: draws one card per creature with a +1/+1 counter, which depends on the board.",
  },
  // Faerie Mastermind
  "a984db23-40ea-428d-829f-e944267280f8": {
    note: "not modelled: draws when an opponent draws their second card each turn, which depends on opponents.",
  },
  // Etali, Primal Storm
  "078def07-ae5d-4591-8db6-d156834aab97": {
    note: "not modelled: casts free spells from every library when it attacks.",
  },
  // Ragavan, Nimble Pilferer
  "37108cd4-bbab-4ce3-9ed6-f60e8422e703": {
    note: "not modelled: makes Treasure and exiles a card when it deals combat damage, which depends on combat.",
  },
  // Mana Geyser
  "a8dba58b-2956-492e-ae30-49db2ae68e53": {
    note: "not modelled: mana depends on the tapped lands your opponents control.",
  },
  // Braids, Arisen Nightmare
  "e0445c80-fa53-4c3e-881e-940e9fce7f57": {
    note: "not modelled: an end step trigger that depends on opponents' choices.",
  },
  // Temple of the False God
  "cfdd5dc6-593e-495a-8cfe-3a56b3c4c7df": {
    note: "not modelled: taps for {C}{C} only with five other lands, a condition a land model cannot state.",
  },
  // Urza's Saga
  "4c6a0c30-b547-4eff-8ff4-0ca25803c076": {
    note: "not modelled: gains its mana ability after chapter I and is sacrificed after chapter III, which a land model cannot state.",
    unmodelled: ["ramp", "tutor"],
  },
  // Cabal Coffers
  "7358e164-5704-4e78-9b21-6a9bf2a968ce": {
    note: "not modelled: mana scales with your Swamps and costs {2} to activate.",
  },
  // Modal double-faced cards with a land back: played as the land, the goldfish-faithful choice.
  // Sink into Stupor // Soporific Springs
  "bcc6eece-75ea-494c-b33a-d4477d504e0b": {
    kind: "land",
    power: 0,
    haste: false,
    land: { colours: U, amount: 1, tapped: "never" },
    note: "Played as the land back (a goldfish has no use for the spell): taps for {U}, pays 3 life to enter untapped.",
  },
  // Fell the Profane // Fell Mire
  "053a69d8-2b5e-4f14-8b02-ca405891dc4a": {
    kind: "land",
    power: 0,
    haste: false,
    land: { colours: B, amount: 1, tapped: "never" },
    note: "Played as the land back (a goldfish has no use for the spell): taps for {B}, pays 3 life to enter untapped.",
  },
  // Malakir Rebirth // Malakir Mire
  "a731e87b-8d99-4b64-8ee3-8e540d652366": {
    kind: "land",
    power: 0,
    haste: false,
    land: { colours: B, amount: 1, tapped: "always" },
    note: "Played as the land back (a goldfish has no use for the spell): taps for {B}, enters tapped.",
  },
  // Witch Enchanter // Witch-Blessed Meadow
  "0355249a-8e4e-41db-9cea-1b901faffbe6": {
    kind: "land",
    power: 0,
    haste: false,
    land: { colours: W, amount: 1, tapped: "never" },
    note: "Played as the land back (a goldfish has no use for the spell): taps for {W}, pays 3 life to enter untapped.",
  },
};
