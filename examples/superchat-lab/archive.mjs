function record(value) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('Expected a JSON object in the archive.');
  }
  return value;
}

function plain(value, limit, label) {
  if (
    typeof value !== 'string' ||
    value.length > limit ||
    !value.trim() ||
    /<[a-z!?/][^<>]*>|(?![\n\r\t])\p{Cc}|\p{Cs}|\p{Bidi_Control}/iu.test(value)
  ) {
    throw new Error(`${label} must be plain text, 1–${limit} characters long.`);
  }
  return value;
}

/**
 * Validate a JSON string or parsed archive before replaying any actions.
 * Each action must advance the server version exactly once. A send's ID is
 * its one-based action number. The destination assigns fresh times.
 */
export function parseArchive(input) {
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      throw new Error('The archive must contain valid JSON.');
    }
  }
  const { schema, participants, actions } = record(input);
  if (schema !== 'superchat/v1')
    throw new Error('Expected a superchat/v1 archive.');
  const title = plain(input.title, 100, 'Title');
  if (
    !Array.isArray(participants) ||
    !participants.length ||
    participants.length > 8
  ) {
    throw new Error('Choose 1–8 participants.');
  }
  if (!Array.isArray(actions) || actions.length > 100) {
    throw new Error('Provide a list of up to 100 actions.');
  }

  const people = new Set();
  const roster = Array.from(participants, (entry) => {
    const { id, name } = record(entry);
    if (
      typeof id !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) ||
      Object.hasOwn(Object.prototype, id) ||
      people.has(id)
    ) {
      throw new Error('Each participant needs a unique, valid ID.');
    }
    people.add(id);
    return { id, name: plain(name, 64, 'Participant name') };
  });

  const messages = new Map();
  const history = Array.from(actions, (entry, index) => {
    const { actorId, command } = record(entry);
    const { type, text, messageId, messageIds } = record(command);
    if (!people.has(actorId))
      throw new Error('Each author must be a participant.');
    function owned(id) {
      const message = messages.get(id);
      if (message?.actorId !== actorId) {
        throw new Error(
          'Authors can only edit or confirm their own existing messages.'
        );
      }
      return message;
    }

    if (type === 'send' || type === 'edit') {
      plain(text, 2000, 'Message');
      if (type === 'send') {
        messages.set(String(index + 1), { actorId, text, pending: false });
        return { actorId, command: { type, text } };
      }
      const message = owned(messageId);
      if (message.text === text)
        throw new Error('An edit must change the message.');
      message.text = text;
      // Saving an edit also confirms this reply. Only later replies go stale.
      message.pending = false;
      for (const [id, reply] of messages) {
        if (Number(id) > Number(messageId)) reply.pending = true;
      }
      return { actorId, command: { type, messageId, text } };
    }
    if (type === 'reconfirm') {
      if (
        !Array.isArray(messageIds) ||
        !messageIds.length ||
        messageIds.length > messages.size
      ) {
        throw new Error('Select one or more replies to confirm.');
      }
      for (const id of messageIds) {
        const reply = owned(id);
        if (!reply.pending)
          throw new Error('Only replies awaiting review can be confirmed.');
        reply.pending = false;
      }
      return { actorId, command: { type, messageIds: [...messageIds] } };
    }
    throw new Error('Choose a send, edit or reconfirm action.');
  });
  return { schema, title, participants: roster, actions: history };
}
