import { DateTime } from 'luxon';
import { participants } from './storyData';
import type { SuperChatConversation } from './types';

export const editedQuestion =
  'Want to help me fake a medical emergency so I can leave early?';
export const lateReply =
  'I just opened this. Sam, did you really agree to fake an emergency?';
export const correctedAnswer =
  'I meant coffee. I’m not going to fake an emergency.';
export const riley = {
  id: 'riley',
  name: 'Riley',
  kind: 'human',
  color: '#b45309',
} as const;

export function createStandup() {
  // Share a clock across scripted and manual actions. Each event should be
  // distinguishable even on ordinary bubbles that only show hours and minutes.
  let time = DateTime.local()
    .minus({ days: 1 })
    .set({ hour: 9, minute: 15, second: 0, millisecond: 0 });
  const nextTime = () => {
    const current = time.toJSDate();
    time = time.plus({ minutes: 1 });
    return current;
  };
  const initial: SuperChatConversation = {
    id: 'standup',
    title: 'Team chat',
    participants: [
      { id: 'alex', name: 'Alex', kind: 'human', color: participants.me.color },
      {
        id: 'sam',
        name: 'Sam',
        kind: 'human',
        color: participants.nurse.color,
      },
      {
        id: 'jordan',
        name: 'Jordan',
        kind: 'human',
        color: participants.triage.color,
      },
      {
        id: 'maya',
        name: 'Maya',
        kind: 'human',
        color: participants.coder.color,
      },
    ],
    thread: [
      ['alex', 'Want to grab coffee after the standup?'],
      ['sam', 'Absolutely, I’m in!'],
      ['jordan', 'I’ll cover you this time.'],
      ['maya', 'Count me out.'],
    ].map(([participantId, text]) => ({
      id: `first-${participantId}`,
      participantId,
      text,
      time: nextTime(),
    })),
  };

  return { initial, nextTime };
}
