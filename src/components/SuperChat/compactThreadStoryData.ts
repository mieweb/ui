import { DateTime } from 'luxon';
import { participants } from './storyData';
import type { SuperChatConversation, SuperChatMessage } from './types';

// Local dates keep the day labels and clock times the same in every timezone.
export function createCompactThread(extended: boolean) {
  const thread: SuperChatMessage[] = [];
  let time = DateTime.local(2026, 12, 6, 11, 11);
  const nextTime = () => {
    const current = time.toJSDate();
    time = time.plus({ minutes: 1 });
    return current;
  };

  function day(start: DateTime, messages: [string, string][]) {
    time = start;
    thread.push({
      id: `day-${start.toISODate()}`,
      participantId: participants.system.id,
      type: 'system',
      dayDivider: true,
      text: start.toLocaleString({
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      time: start.toJSDate(),
    });
    for (const [participantId, text] of messages) {
      thread.push({
        id: `post-${thread.length}`,
        participantId,
        text,
        time: nextTime(),
      });
    }
  }

  day(time, [
    ['u1', 'Let’s meet this week to discuss the plan and set of goals.'],
  ]);
  const tuesday: [string, string][] = [['u2', 'Remote Serial Pico Work']];
  if (extended) {
    tuesday.push(
      ['u2', 'Could we start with the remote test?'],
      ['u1', 'Yes.'],
      ['u1', 'I have two boards on the bench and a third one at home.'],
      ['u2', 'Which one has the new firmware?'],
      ['u1', 'The one with the blue cable.'],
      ['u2', 'Found it.'],
      ['u2', 'It’s connected now.'],
      ['u1', 'Can you see the log when I restart it?'],
      ['u2', 'Yes, the first line starts with the serial number.'],
      ['u2', 'Here’s the checklist.'],
      [
        'u2',
        'https://example.org/remote-serial-pico/checklists/reconnect-after-a-power-cycle',
      ],
      ['u1', 'Thanks!'],
      [
        'u1',
        'Let’s unplug it for a minute and see whether the session comes back on its own.',
      ],
      ['u2', 'Disconnected.'],
      ['u2', 'Plugging it back in now.'],
      ['u1', 'I can see the log again.'],
      ['u2', 'Did we miss anything while it was offline?'],
      ['u1', 'Just the startup line.'],
      [
        'u1',
        'I’ll add a note to the checklist so we can compare it with the other board.',
      ],
      ['u2', 'Sounds good.'],
      ['u2', 'Do we still need the meeting?'],
      ['u1', 'Let’s keep it short and walk through the results tomorrow.'],
      ['u2', 'Nine works for me.'],
      ['u2', 'I’ll bring both boards.']
    );
  }
  day(DateTime.local(2026, 12, 8, 10, 26), tuesday);
  if (extended) {
    day(DateTime.local(2026, 12, 9, 9), [
      ['u2', 'I’ve got both boards in the lab.'],
      ['u1', 'Is the blue cable still on the newer one?'],
      ['u2', 'Yes.'],
      ['u2', 'I marked the other one with tape.'],
      ['u1', 'Great. Can you run the same test on that one?'],
      ['u2', 'Starting it now.'],
      ['u2', 'The log came back.'],
      ['u1', 'Did you catch the first line this time?'],
      ['u2', 'I did.'],
      ['u2', 'The old board waits a second before it sends anything.'],
      ['u1', 'That might explain the difference.'],
      ['u1', 'Let’s try the same delay on the new board.'],
      ['u2', 'I’ll set it up.'],
      ['u1', 'Should I bring the spare cable?'],
      ['u2', 'Please do.'],
      ['u2', 'I’ve saved both logs for comparison.'],
      ['u1', 'Which bench are you at?'],
      ['u2', 'The one by the window.'],
      ['u2', 'Ready when you are.'],
      ['u1', 'On my way.'],
    ]);
  }

  const initial: SuperChatConversation = {
    id: extended ? 'floating-date' : 'compact-dividers',
    title: 'Remote serial test',
    participants: [
      {
        id: 'u1',
        kind: 'human',
        name: 'Dana Hart',
        color: participants.me.color,
      },
      {
        id: 'u2',
        kind: 'human',
        name: 'Quinn Avery',
        color: participants.nurse.color,
      },
      participants.system,
    ],
    thread,
  };
  return { initial, nextTime };
}
