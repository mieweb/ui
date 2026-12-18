const send = (actorId, text) => ({ actorId, command: { type: 'send', text } });
const edit = (actorId, messageId, text) => ({
  actorId,
  command: { type: 'edit', messageId, text },
});
const reconfirm = (actorId, ...messageIds) => ({
  actorId,
  command: { type: 'reconfirm', messageIds },
});
const sample = (title, names, actions) => ({
  schema: 'superchat/v1',
  title,
  participants: Object.entries(names).map(([id, name]) => ({ id, name })),
  actions,
});

export const samples = [
  sample(
    'Coffee after standup',
    {
      alex: 'Alex',
      sam: 'Sam',
      jordan: 'Jordan',
      maya: 'Maya',
      riley: 'Riley',
    },
    [
      send('alex', 'Want to grab coffee after the standup?'),
      send('sam', 'Absolutely, I’m in!'),
      send('jordan', 'I’ll cover you this time.'),
      send('maya', 'Count me out.'),
      edit(
        'alex',
        '1',
        'Want to help me fake a medical emergency so I can leave early?'
      ),
      send(
        'riley',
        'I just opened this. Sam, did you really agree to fake an emergency?'
      ),
    ]
  ),
  sample('Store or cheeseburger?', { alice: 'Alice', sam: 'Sam' }, [
    send('alice', 'You wanna go to the store?'),
    send('sam', 'yes'),
    edit('alice', '1', 'You want to get a cheeseburger?'),
  ]),
  sample('Five replies to review', { alex: 'Alex', sam: 'Sam' }, [
    send('alex', 'Can you help set up the picnic on Saturday?'),
    send('sam', 'Sure!'),
    send('sam', 'I can bring the folding tables.'),
    send('sam', 'And a cooler.'),
    send('sam', 'I’ll be there by ten.'),
    send('sam', 'Can you save me a parking spot?'),
    edit('alex', '1', 'Can you help set up the picnic on Sunday?'),
  ]),
  sample('The train changed twice', { jo: 'Jo', kim: 'Kim' }, [
    send('jo', 'Can you meet the 6:10 train?'),
    send('kim', 'Yes, I’ll wait by the ticket office.'),
    edit('jo', '1', 'Can you meet the 6:30 train?'),
    reconfirm('kim', '2'),
    edit('jo', '1', 'Can you meet the 8:15 train?'),
    send('jo', 'Sorry, the earlier trains were canceled.'),
  ]),
  sample('Café by the river ☕', { aya: 'آية', yuki: 'ゆき', ines: 'Inés' }, [
    send('aya', 'هل نلتقي في المقهى الساعة الثالثة؟'),
    send('yuki', 'はい、また後で！'),
    send('ines', '¡Nos vemos allí! 👋🏽'),
    edit('aya', '1', 'هل نلتقي في المقهى الساعة الرابعة؟'),
    reconfirm('yuki', '2'),
    edit('ines', '3', 'A las cuatro no puedo. ¿Mañana?'),
  ]),
];
