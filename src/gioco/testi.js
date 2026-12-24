// Mani in pasta — le parole del gioco, in italiano e in inglese.
// Sulla lavagna ci stanno poche parole grosse: si leggono attraverso due lenti di plastica.

export const TESTI = {
  it: {
    passi: {
      stendi: ['1 · Stendi', 'Premi l’impasto e allargalo girandoci intorno. Il cornicione non si schiaccia.'],
      sugo: ['2 · Pomodoro', 'Prendi il mestolo, versa al centro e allarga a spirale col fondo.'],
      condisci: ['3 · Condisci', 'Pizzica dalle ciotole e lascia cadere sulla pizza.'],
      inforna: ['4 · Inforna', 'Pizzica la pala e spingila nel forno.'],
      lascia: ['4 · Inforna', 'In fondo. Poi tira indietro la pala.'],
      cuoci: ['5 · Cuoce', 'Il fuoco è a sinistra: a metà riprendila e rimettila giù, si gira.'],
      sforna: ['5 · Sforna', 'Portala sul banco. O rimettila giù in fondo: si gira.'],
    },
    sugoPoco: 'Ancora pomodoro: il disco è bianco.',
    mestoloVuoto: 'Mestolo vuoto: rituffalo nella pentola.',
    gira: 'girala',
    condimenti: {
      mozzarella: 'mozzarella', salame: 'salame', tonno: 'tonno', carciofi: 'carciofi', basilico: 'basilico',
      prosciutto: 'prosciutto', olive: 'olive', pomodorini: 'pomodorini', salamino: 'salamino', acciughe: 'acciughe',
      capperi: 'capperi', funghi: 'funghi', aglio: 'aglio', mele: 'mele', gorgonzola: 'gorgonzola',
    },
    cottura: { cruda: 'cruda', pallida: 'pallida', giusta: 'giusta', scura: 'scura', bruciata: 'bruciata' },
    voti: { stesa: 'Stesa', sugo: 'Pomodoro', condimento: 'Condimento', cottura: 'Cottura' },
    fasce: ['Da rifare', 'Onesta', 'Buona', 'Da Penzana'],
    ancora: 'Campanello: arriva la {pizza}.',
    bianca: 'È una pizza bianca: niente pomodoro, si condisce subito.',
    servizio: '{n} pizze · media {m}',
    mani: 'Tieni le mani davanti al telefono',
    record: 'Il tuo meglio',
  },
  en: {
    passi: {
      stendi: ['1 · Stretch', 'Press the dough and widen it, working all around. Leave the rim alone.'],
      sugo: ['2 · Tomato', 'Take the ladle, pour in the middle and spread in a spiral.'],
      condisci: ['3 · Top it', 'Pinch from the bowls, let go over the pizza.'],
      inforna: ['4 · Into the oven', 'Pinch the peel and push it into the oven.'],
      lascia: ['4 · Into the oven', 'All the way in. Then pull the peel back.'],
      cuoci: ['5 · Baking', 'The fire is on the left: halfway, pick it up and set it down to turn it.'],
      sforna: ['5 · Out', 'Bring it to the counter. Or set it back down: it turns.'],
    },
    sugoPoco: 'More tomato: the disc is still white.',
    mestoloVuoto: 'Empty ladle: dip it in the pot again.',
    gira: 'turn it',
    condimenti: {
      mozzarella: 'mozzarella', salame: 'salami', tonno: 'tuna', carciofi: 'artichokes', basilico: 'basil',
      prosciutto: 'ham', olive: 'olives', pomodorini: 'cherry tomatoes', salamino: 'spicy salami', acciughe: 'anchovies',
      capperi: 'capers', funghi: 'mushrooms', aglio: 'garlic', mele: 'apple', gorgonzola: 'gorgonzola',
    },
    cottura: { cruda: 'raw', pallida: 'pale', giusta: 'just right', scura: 'dark', bruciata: 'burnt' },
    voti: { stesa: 'Stretch', sugo: 'Tomato', condimento: 'Toppings', cottura: 'Bake' },
    fasce: ['Try again', 'Honest', 'Good', 'Penzana-grade'],
    ancora: 'Bell: next order, {pizza}.',
    bianca: 'A white pizza: no tomato, straight to the toppings.',
    servizio: '{n} pizzas · average {m}',
    mani: 'Keep your hands in front of the phone',
    record: 'Your best',
  },
};
